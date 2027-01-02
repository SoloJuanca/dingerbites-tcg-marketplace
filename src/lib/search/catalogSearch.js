import { query, toPage, toLimit } from '../db/index';
import { getRarityOptions, getRarityValues } from '../cardDetails';
import { getUsdToMxn, toMxn } from '../exchangeRate';

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Filters arrive as comma separated lists: "1,2". */
function toList(value) {
  return String(value ?? '').split(',').map((item) => item.trim()).filter(Boolean);
}

function toIdList(value) {
  return toList(value).map(Number).filter(Number.isSafeInteger);
}

function buildWhereClause(filters) {
  const conditions = ['c.is_active = true'];
  const params = [];
  let idx = 1;

  if (filters.q) {
    const q = String(filters.q).trim();
    conditions.push(`(
      c.search_vector @@ plainto_tsquery('simple', unaccent($${idx}))
      OR similarity(c.name, $${idx + 1}) > 0.2
      OR c.name ILIKE $${idx + 2}
    )`);
    params.push(q, q, `%${q}%`);
    idx += 3;
  }

  const categoryIds = toIdList(filters.tcgCategoryId);
  if (categoryIds.length > 0) {
    conditions.push(`c.tcg_category_id = ANY($${idx}::bigint[])`);
    params.push(categoryIds);
    idx += 1;
  }

  const groupIds = toIdList(filters.tcgGroupId);
  if (groupIds.length > 0) {
    conditions.push(`c.tcg_group_id = ANY($${idx}::bigint[])`);
    params.push(groupIds);
    idx += 1;
  }

  // Both must be true of the same offer.
  const offerConditions = toList(filters.condition);
  const offerLanguages = toList(filters.language);
  if (offerConditions.length > 0 || offerLanguages.length > 0) {
    conditions.push(`EXISTS (
      SELECT 1 FROM sellable_offers o2
      WHERE o2.card_id = c.id
        AND (cardinality($${idx}::text[]) = 0 OR o2.condition = ANY($${idx}::text[]))
        AND (cardinality($${idx + 1}::text[]) = 0 OR o2.language = ANY($${idx + 1}::text[]))
        AND (o2.stock_quantity - o2.reserved_quantity) > 0
    )`);
    params.push(offerConditions, offerLanguages);
    idx += 2;
  }

  const rarityKeys = toList(filters.rarity);
  if (rarityKeys.length > 0) {
    const { values, letterLGames } = getRarityValues(rarityKeys);
    conditions.push(`(c.rarity = ANY($${idx}::text[]) OR (c.rarity = 'L' AND c.tcg_category_id = ANY($${idx + 1}::bigint[])))`);
    params.push(values, letterLGames);
    idx += 2;
  }

  if (filters.minPrice) {
    conditions.push(`agg.min_price >= $${idx}`);
    params.push(toNumber(filters.minPrice));
    idx += 1;
  }

  if (filters.maxPrice) {
    conditions.push(`agg.min_price <= $${idx}`);
    params.push(toNumber(filters.maxPrice));
    idx += 1;
  }

  if (String(filters.inStockOnly) !== 'false') {
    // The list of ids keeps this fast: almost every card of the catalog has no offers.
    conditions.push('c.id IN (SELECT card_id FROM sellable_offers)', 'agg.total_available > 0');
  }

  if (filters.hasPlatformStock) {
    conditions.push('agg.platform_available > 0');
  }

  return { conditions, params, idx };
}

function buildOrderBy(sortBy, q) {
  if (sortBy === 'price_asc' || sortBy === 'price-low') {
    return 'agg.min_price ASC NULLS LAST, c.name ASC';
  }
  if (sortBy === 'price_desc' || sortBy === 'price-high') {
    return 'agg.min_price DESC NULLS LAST, c.name ASC';
  }
  if (sortBy === 'oldest') {
    return 'c.created_at ASC';
  }
  if (sortBy === 'name_asc') {
    return 'c.name ASC';
  }
  if (sortBy === 'name_desc') {
    return 'c.name DESC';
  }
  if (q) {
    return 'rank DESC, agg.platform_available DESC, agg.min_price ASC';
  }
  return 'c.created_at DESC';
}

export async function searchCards(filters = {}, options = {}) {
  const page = toPage(filters.page);
  const limit = toLimit(filters.limit, 24, 48);
  const offset = (page - 1) * limit;

  const { conditions, params, idx: startIdx } = buildWhereClause(filters);
  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy = buildOrderBy(filters.sortBy, filters.q);

  const rankSelect = filters.q
    ? `, ts_rank(c.search_vector, plainto_tsquery('simple', unaccent($1))) AS rank`
    : ', 0 AS rank';

  const baseFrom = `
    FROM cards c
    JOIN LATERAL (
      SELECT
        MIN(o.price) FILTER (WHERE (o.stock_quantity - o.reserved_quantity) > 0) AS min_price,
        SUM(GREATEST(0, o.stock_quantity - o.reserved_quantity)) AS total_available,
        SUM(GREATEST(0, o.stock_quantity - o.reserved_quantity)) FILTER (
          WHERE v.is_platform
        ) AS platform_available,
        array_agg(DISTINCT o.condition) FILTER (WHERE (o.stock_quantity - o.reserved_quantity) > 0) AS conditions,
        array_agg(DISTINCT o.language) FILTER (WHERE (o.stock_quantity - o.reserved_quantity) > 0) AS languages
      FROM sellable_offers o
      JOIN vendors v ON v.id = o.vendor_id
      WHERE o.card_id = c.id
    ) agg ON true
  `;

  const countSql = `
    SELECT COUNT(*)::int AS total
    ${baseFrom}
    ${whereSql}
  `;

  const dataSql = `
    SELECT c.*, agg.min_price, agg.total_available, agg.platform_available, agg.conditions, agg.languages
    ${rankSelect}
    ${baseFrom}
    ${whereSql}
    ORDER BY ${orderBy}
    LIMIT $${startIdx} OFFSET $${startIdx + 1}
  `;

  const countParams = [...params];
  const dataParams = [...params, limit, offset];

  const [countRes, dataRes, { rate }] = await Promise.all([
    query(countSql, countParams),
    query(dataSql, dataParams),
    getUsdToMxn()
  ]);

  const total = countRes.rows[0]?.total || 0;
  const products = dataRes.rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    image: row.image_url,
    price: row.min_price || toMxn(row.market_price_usd, rate) || 0,
    stock_quantity: row.total_available || 0,
    platform_stock: row.platform_available || 0,
    tcg_product_id: row.tcg_product_id,
    tcg_category_id: row.tcg_category_id,
    tcg_group_id: row.tcg_group_id,
    tcg_group_name: row.tcg_group_name,
    tcg_category_name: row.tcg_category_name,
    collector_number: row.collector_number,
    rarity: row.rarity,
    conditions: row.conditions || [],
    languages: row.languages || [],
    category_slug: 'tcg'
  }));

  return {
    products,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    hasNextPage: page * limit < total,
    hasPrevPage: page > 1
  };
}

export async function getSearchSuggestions(q, { limit = 8 } = {}) {
  const term = String(q || '').trim();
  if (!term) return [];

  const { rows } = await query(
    `SELECT c.id, c.slug, c.name, c.tcg_group_name, c.image_url,
            similarity(c.name, $1) AS sim
     FROM cards c
     WHERE c.is_active = true
       AND (similarity(c.name, $1) > 0.15 OR c.name ILIKE $2)
     ORDER BY sim DESC, c.name ASC
     LIMIT $3`,
    [term, `%${term}%`, limit]
  );

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    label: row.name,
    category: row.tcg_group_name,
    image: row.image_url
  }));
}

const HAS_STOCK = 'id IN (SELECT card_id FROM sellable_offers WHERE stock_quantity > reserved_quantity)';

export async function getCategoryFacetCounts() {
  const { rows: categoryRows } = await query(
    `SELECT tcg_category_id AS id, tcg_category_name AS name, COUNT(*)::int AS count
     FROM cards WHERE is_active = true AND tcg_category_id IS NOT NULL AND ${HAS_STOCK}
     GROUP BY tcg_category_id, tcg_category_name
     ORDER BY count DESC`
  );

  const { rows: groupRows } = await query(
    `SELECT tcg_group_id AS id, tcg_group_name AS name, tcg_category_id, COUNT(*)::int AS count
     FROM cards WHERE is_active = true AND tcg_group_id IS NOT NULL AND ${HAS_STOCK}
     GROUP BY tcg_group_id, tcg_group_name, tcg_category_id
     ORDER BY count DESC
     LIMIT 200`
  );

  const { rows: conditionRows } = await query(
    `SELECT o.condition AS name, COUNT(DISTINCT o.card_id)::int AS count
     FROM sellable_offers o
     WHERE (o.stock_quantity - o.reserved_quantity) > 0
     GROUP BY o.condition
     ORDER BY count DESC`
  );

  const { rows: languageRows } = await query(
    `SELECT language AS name, COUNT(DISTINCT card_id)::int AS count
     FROM sellable_offers WHERE stock_quantity > reserved_quantity
     GROUP BY language ORDER BY count DESC`
  );

  const { rows: rarityRows } = await query(
    `SELECT DISTINCT rarity AS name, tcg_category_id FROM cards
     WHERE is_active AND rarity IS NOT NULL AND ${HAS_STOCK}`
  );

  return {
    languages: languageRows,
    rarities: getRarityOptions(rarityRows),
    tcgCategories: categoryRows,
    tcgGroups: groupRows,
    conditions: conditionRows
  };
}

/** Sets of a game that have cards here, newest first. */
export async function listSetsWithCards(tcgCategoryIds, limit = 12) {
  const { rows } = await query(
    `SELECT c.tcg_group_id AS id, c.tcg_group_name AS name, COUNT(*)::int AS count
     FROM cards c LEFT JOIN tcg_sets s ON s.group_id = c.tcg_group_id
     WHERE c.is_active AND c.tcg_category_id = ANY($1::bigint[])
       AND c.tcg_group_id IS NOT NULL AND c.tcg_group_name IS NOT NULL
     GROUP BY c.tcg_group_id, c.tcg_group_name, s.published_on
     ORDER BY s.published_on DESC NULLS LAST, c.tcg_group_id DESC
     LIMIT $2`,
    [tcgCategoryIds, limit]
  );
  return rows;
}
