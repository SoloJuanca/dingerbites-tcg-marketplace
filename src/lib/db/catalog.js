import { query, withTransaction } from './index';
import { cardSlug } from '../cardSlug';
import { getUsdToMxn, toMxn } from '../exchangeRate';
import { getTcgMinPriceForSubType } from '../currency';
import { pickMainPrice } from '../printing';
import { readAttributes } from '../cardDetails';
import { saveWeekPrices } from './priceHistory';

// The imported catalog: games, sets, cards and their market prices.

const PRODUCTS_MAX_AGE = '7 days';
const CLAIM_TIME = '5 minutes';
const ERROR_WAIT = '6 hours';

export async function saveGames(games) {
  await query(
    `INSERT INTO tcg_games (category_id, name)
     SELECT * FROM jsonb_to_recordset($1::jsonb) AS g(category_id bigint, name text)
     ON CONFLICT (category_id) DO UPDATE SET name = EXCLUDED.name`,
    [JSON.stringify(games.map((game) => ({ category_id: game.categoryId, name: game.displayName || game.name })))]
  );
}

export async function getCatalogStatus() {
  const [games, sync, rate] = await Promise.all([
    query(
      `SELECT g.category_id, g.name, g.is_enabled,
              COUNT(s.group_id) AS sets,
              COUNT(s.prices_version) AS imported_sets,
              COUNT(*) FILTER (WHERE s.sync_error IS NOT NULL) AS failed_sets,
              MAX(s.prices_version) AS updated_at
       FROM tcg_games g LEFT JOIN tcg_sets s USING (category_id)
       GROUP BY g.category_id ORDER BY g.is_enabled DESC, g.name`
    ),
    query(
      `SELECT version, finished_at,
              (SELECT COUNT(*) FROM tcg_sets s JOIN tcg_games g USING (category_id)
               WHERE g.is_enabled AND s.prices_version IS DISTINCT FROM version) AS pending_sets
       FROM catalog_sync`
    ),
    getUsdToMxn()
  ]);
  return { games: games.rows, ...sync.rows[0], exchange_rate: rate };
}

export async function setGameEnabled(categoryId, isEnabled) {
  const { rowCount } = await query('UPDATE tcg_games SET is_enabled = $2 WHERE category_id = $1', [categoryId, isEnabled]);
  return rowCount > 0;
}

export async function saveBuild(version) {
  await query('UPDATE catalog_sync SET version = $1', [version]);
}

export async function markSyncFinished() {
  await query('UPDATE catalog_sync SET finished_at = NOW()');
}

export async function listGamesWithOldSets(version) {
  const { rows } = await query(
    'SELECT category_id FROM tcg_games WHERE is_enabled AND sets_version IS DISTINCT FROM $1 ORDER BY category_id',
    [version]
  );
  return rows.map((row) => row.category_id);
}

export async function saveSets(categoryId, sets, version) {
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO tcg_sets (group_id, category_id, name, abbreviation, published_on, source_modified_on)
       SELECT s.group_id, $2, s.name, s.abbreviation, s.published_on, s.modified_on
       FROM jsonb_to_recordset($1::jsonb)
         AS s(group_id bigint, name text, abbreviation text, published_on date, modified_on text)
       ON CONFLICT (group_id) DO UPDATE SET
         name = EXCLUDED.name, abbreviation = EXCLUDED.abbreviation,
         published_on = EXCLUDED.published_on, source_modified_on = EXCLUDED.source_modified_on`,
      [
        JSON.stringify(sets.map((set) => ({
          group_id: set.groupId, name: set.name, abbreviation: set.abbreviation || null,
          published_on: set.publishedOn || null, modified_on: set.modifiedOn || null
        }))),
        categoryId
      ]
    );
    await client.query('UPDATE tcg_games SET sets_version = $2 WHERE category_id = $1', [categoryId, version]);
  });
}

/** Takes the next set to update, newest first. Two syncs at once never take the same one. */
export async function claimSet(version) {
  const { rows } = await query(
    `UPDATE tcg_sets s SET retry_at = NOW() + $2::interval
     FROM tcg_games g
     WHERE g.category_id = s.category_id AND s.group_id = (
       SELECT s2.group_id FROM tcg_sets s2 JOIN tcg_games g2 USING (category_id)
       WHERE g2.is_enabled AND s2.prices_version IS DISTINCT FROM $1
         AND (s2.retry_at IS NULL OR s2.retry_at < NOW())
       ORDER BY s2.prices_version NULLS FIRST, s2.published_on DESC NULLS LAST, s2.group_id
       LIMIT 1 FOR UPDATE OF s2 SKIP LOCKED
     )
     RETURNING s.group_id, s.category_id, s.name, s.source_modified_on, g.name AS game_name,
       (s.products_synced_at IS NULL OR s.products_synced_at < NOW() - $3::interval
        OR s.products_modified_on IS DISTINCT FROM s.source_modified_on) AS needs_products`,
    [version, CLAIM_TIME, PRODUCTS_MAX_AGE]
  );
  return rows[0] || null;
}

export async function releaseSet(groupId, error = null) {
  await query(
    `UPDATE tcg_sets SET sync_error = $2, retry_at = CASE WHEN $2::text IS NULL THEN NULL ELSE NOW() + $3::interval END
     WHERE group_id = $1`,
    [groupId, error, ERROR_WAIT]
  );
}

export async function hasUnknownProducts(productIds) {
  const { rows } = await query(
    `SELECT EXISTS (
       SELECT 1 FROM unnest($1::bigint[]) AS p(id)
       WHERE NOT EXISTS (SELECT 1 FROM cards c WHERE c.tcg_product_id = p.id)
     ) AS has_unknown`,
    [productIds]
  );
  return rows[0].has_unknown;
}

const extended = (product, name) =>
  product.extendedData?.find((item) => item.name === name)?.value?.trim() || null;

/** Saves the products (when given) and prices of one set, all or nothing. */
export async function saveSet(set, { products, prices, version }) {
  await withTransaction(async (client) => {
    if (products) {
      await client.query(
        `INSERT INTO cards (tcg_product_id, tcg_category_id, tcg_group_id, tcg_category_name, tcg_group_name,
                            name, slug, image_url, collector_number, rarity, attributes)
         SELECT p.id, $2, $3, $4, $5, p.name, p.slug, p.image_url, p.number, p.rarity, p.attributes
         FROM jsonb_to_recordset($1::jsonb)
           AS p(id bigint, name text, slug text, image_url text, number text, rarity text, attributes jsonb)
         ON CONFLICT (tcg_product_id) DO UPDATE SET
           tcg_category_id = EXCLUDED.tcg_category_id, tcg_group_id = EXCLUDED.tcg_group_id,
           tcg_category_name = EXCLUDED.tcg_category_name, tcg_group_name = EXCLUDED.tcg_group_name,
           name = EXCLUDED.name, image_url = COALESCE(EXCLUDED.image_url, cards.image_url),
           collector_number = EXCLUDED.collector_number, rarity = EXCLUDED.rarity,
           attributes = EXCLUDED.attributes
         WHERE (cards.tcg_category_id, cards.tcg_group_id, cards.tcg_category_name, cards.tcg_group_name,
                cards.name, cards.image_url, cards.collector_number, cards.rarity, cards.attributes)
           IS DISTINCT FROM
               (EXCLUDED.tcg_category_id, EXCLUDED.tcg_group_id, EXCLUDED.tcg_category_name, EXCLUDED.tcg_group_name,
                EXCLUDED.name, COALESCE(EXCLUDED.image_url, cards.image_url), EXCLUDED.collector_number, EXCLUDED.rarity,
                EXCLUDED.attributes)`,
        [
          JSON.stringify(products.map((product) => ({
            id: product.productId,
            name: product.name,
            slug: cardSlug(product.name, product.productId),
            image_url: product.imageUrl || null,
            number: extended(product, 'Number'),
            rarity: extended(product, 'Rarity'),
            attributes: readAttributes(product.extendedData)
          }))),
          set.category_id, set.group_id, set.game_name, set.name
        ]
      );
    }

    const rows = new Map();
    for (const price of prices) {
      const printing = (price.subTypeName || 'Normal').trim();
      rows.set(`${price.productId}:${printing}`, {
        id: price.productId, printing,
        low_usd: price.lowPrice ?? null, mid_usd: price.midPrice ?? null,
        high_usd: price.highPrice ?? null, market_usd: price.marketPrice ?? null
      });
    }
    await client.query(
      `INSERT INTO card_prices (card_id, printing, low_usd, mid_usd, high_usd, market_usd, source_updated_at)
       SELECT c.id, p.printing, p.low_usd, p.mid_usd, p.high_usd, p.market_usd, $2
       FROM jsonb_to_recordset($1::jsonb)
         AS p(id bigint, printing text, low_usd numeric, mid_usd numeric, high_usd numeric, market_usd numeric)
       JOIN cards c ON c.tcg_product_id = p.id
       ON CONFLICT (card_id, source, printing) DO UPDATE SET
         low_usd = EXCLUDED.low_usd, mid_usd = EXCLUDED.mid_usd, high_usd = EXCLUDED.high_usd,
         market_usd = EXCLUDED.market_usd, source_updated_at = EXCLUDED.source_updated_at`,
      [JSON.stringify([...rows.values()]), version]
    );
    // What TCGplayer stopped publishing must not stay as if it were today's price.
    await client.query(
      `DELETE FROM card_prices p USING cards c
       WHERE c.id = p.card_id AND c.tcg_group_id = $1 AND p.source = 'tcgplayer' AND p.source_updated_at < $2`,
      [set.group_id, version]
    );

    const byProduct = Map.groupBy(rows.values(), (row) => row.id);
    const main = [...byProduct].map(([id, list]) => ({ id, usd: pickMainPrice(list)?.market_usd ?? null }));
    await client.query(
      `UPDATE cards c SET market_price_usd = p.usd
       FROM cards old LEFT JOIN jsonb_to_recordset($1::jsonb) AS p(id bigint, usd numeric) ON p.id = old.tcg_product_id
       WHERE c.id = old.id AND old.tcg_group_id = $2 AND old.market_price_usd IS DISTINCT FROM p.usd`,
      [JSON.stringify(main), set.group_id]
    );

    await client.query(
      `INSERT INTO card_price_history (card_id, printing, source, day, market_usd)
       SELECT p.card_id, p.printing, p.source, ($2::timestamptz AT TIME ZONE 'UTC')::date, p.market_usd
       FROM card_prices p JOIN cards c ON c.id = p.card_id
       WHERE c.tcg_group_id = $1 AND p.market_usd IS NOT NULL
         AND EXISTS (SELECT 1 FROM offers o WHERE o.card_id = c.id)
         AND p.market_usd IS DISTINCT FROM (
           SELECT h.market_usd FROM card_price_history h
           WHERE h.card_id = p.card_id AND h.source = p.source AND h.printing = p.printing
           ORDER BY h.day DESC LIMIT 1)
       ON CONFLICT (card_id, source, printing, day) DO UPDATE SET market_usd = EXCLUDED.market_usd`,
      [set.group_id, version]
    );
    await saveWeekPrices(client, set.group_id, version);

    await client.query(
      `UPDATE tcg_sets SET prices_version = $2, retry_at = NULL, sync_error = NULL,
         products_synced_at = CASE WHEN $3 THEN NOW() ELSE products_synced_at END,
         products_modified_on = CASE WHEN $3 THEN $4 ELSE products_modified_on END
       WHERE group_id = $1`,
      [set.group_id, version, Boolean(products), set.source_modified_on]
    );
  });
}

export async function setHasPrices(groupId) {
  const { rows } = await query(
    `SELECT EXISTS (SELECT 1 FROM card_prices p JOIN cards c ON c.id = p.card_id WHERE c.tcg_group_id = $1) AS has_prices`,
    [groupId]
  );
  return rows[0].has_prices;
}

// What sellers and filters read.

export async function listEnabledGames() {
  const { rows } = await query('SELECT category_id, name FROM tcg_games WHERE is_enabled ORDER BY name');
  return rows;
}

export async function listSets(categoryId) {
  const { rows } = await query(
    `SELECT s.group_id, s.name, s.abbreviation FROM tcg_sets s JOIN tcg_games g USING (category_id)
     WHERE category_id = $1 AND g.is_enabled AND s.prices_version IS NOT NULL
     ORDER BY s.published_on DESC NULLS LAST, s.name`,
    [categoryId]
  );
  return rows;
}

/** Adds to each card its printings, with the market price in pesos and the price we suggest. */
async function withPrintings(cards) {
  if (cards.length === 0) return [];
  const [{ rows: prices }, { rate, day }] = await Promise.all([
    query(
      `SELECT card_id, printing, source, market_usd, source_updated_at FROM card_prices
       WHERE card_id = ANY($1::uuid[]) ORDER BY printing <> 'Normal', printing`,
      [cards.map((card) => card.id)]
    ),
    getUsdToMxn()
  ]);
  const byCard = Map.groupBy(prices, (price) => price.card_id);
  return cards.map((card) => ({
    ...card,
    exchange_rate: rate,
    exchange_rate_day: day,
    printings: (byCard.get(card.id) || []).map(({ card_id, ...price }) => {
      const marketMxn = toMxn(price.market_usd, rate);
      return {
        ...price,
        market_mxn: marketMxn,
        suggested_mxn: marketMxn === null ? null : Math.max(marketMxn, getTcgMinPriceForSubType(price.printing))
      };
    })
  }));
}

export async function listSetCards(groupId) {
  const { rows } = await query(
    `SELECT c.id, c.tcg_product_id, c.name, c.collector_number, c.rarity, c.image_url, c.tcg_category_id, c.tcg_group_name
     FROM cards c JOIN tcg_games g ON g.category_id = c.tcg_category_id
     WHERE c.tcg_group_id = $1 AND c.is_active AND g.is_enabled
     ORDER BY c.name, c.collector_number`,
    [groupId]
  );
  return withPrintings(rows);
}

/** The card a seller wants to list, or null when it is not in the catalog of an enabled game. */
export async function getListableCard(tcgProductId) {
  const { rows } = await query(
    `SELECT c.* FROM cards c JOIN tcg_games g ON g.category_id = c.tcg_category_id
     WHERE c.tcg_product_id = $1 AND c.is_active AND g.is_enabled`,
    [tcgProductId]
  );
  return (await withPrintings(rows))[0] || null;
}

export async function addPrintings(card) {
  return (await withPrintings([card]))[0];
}
