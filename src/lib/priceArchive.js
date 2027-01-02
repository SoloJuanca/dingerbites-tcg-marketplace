import SevenZip from '7z-wasm';
import { DAY_MS, weekDay } from './priceWeeks.js';

/**
 * Past prices, from the daily archives of tcgcsv.com (https://tcgcsv.com/faq). We take one a week.
 * Used by scripts/backfill-prices.mjs, never by the site.
 */
const WEEKS_PER_SAVE = 26;
const ROWS_PER_QUERY = 5000;

export async function downloadArchive(day) {
  const response = await fetch(`https://tcgcsv.com/archive/tcgplayer/prices-${day}.ppmd.7z`, {
    headers: { 'User-Agent': process.env.TCGCSV_USER_AGENT || 'Dingerbites/1.0 (https://dingerbites.com)' },
    signal: AbortSignal.timeout(120000)
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`tcgcsv answered ${response.status} to the archive of ${day}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Prices of some games in an archive: [{ categoryId, productId, printing, marketUsd }]. */
export async function readArchive(archive, day, categoryIds) {
  const errors = [];
  // A new instance each time: its memory grows with every archive and is never given back.
  const sevenZip = await SevenZip({ print() {}, printErr: (line) => errors.push(line) });
  sevenZip.FS.writeFile('prices.7z', archive);
  let exitCode = 0;
  try {
    exitCode = sevenZip.callMain(['x', 'prices.7z', '-y', ...categoryIds.map((id) => `${day}/${id}`)]) || 0;
  } catch (error) {
    errors.push(error.message);
    exitCode = error.status ?? 2;
  }
  const folders = (path) => (sevenZip.FS.analyzePath(path).exists ? sevenZip.FS.readdir(path).filter((name) => !name.startsWith('.')) : []);
  if (exitCode !== 0) {
    throw new Error(`The archive of ${day} could not be opened: ${errors.join(' ').trim()}`);
  }

  const prices = [];
  for (const categoryId of categoryIds) {
    for (const groupId of folders(`${day}/${categoryId}`)) {
      const { results } = JSON.parse(sevenZip.FS.readFile(`${day}/${categoryId}/${groupId}/prices`, { encoding: 'utf8' }));
      if (!Array.isArray(results)) throw new Error(`The archive of ${day} has an unexpected format`);
      for (const price of results) {
        if (price.marketPrice > 0) {
          prices.push({
            categoryId, productId: price.productId, printing: (price.subTypeName || 'Normal').trim(), marketUsd: price.marketPrice
          });
        }
      }
    }
  }
  return prices;
}

async function listMissingWeeks(pool, until) {
  const { rows: games } = await pool.query(
    `SELECT g.category_id, g.name,
            COUNT(s.group_id) FILTER (WHERE s.prices_version IS NULL AND s.sync_error IS NULL)::int AS pending,
            COUNT(s.prices_version)::int AS imported
     FROM tcg_games g LEFT JOIN tcg_sets s USING (category_id)
     WHERE g.is_enabled GROUP BY g.category_id ORDER BY g.category_id`
  );
  const incomplete = games.filter((game) => game.imported === 0 || game.pending > 0);
  if (games.length === 0 || incomplete.length > 0) {
    throw new Error(`Import the catalog first, in /admin/catalog: ${incomplete.map((game) => game.name).join(', ') || 'no games'} is not complete`);
  }
  const { rows: done } = await pool.query(`SELECT category_id, to_char(day, 'YYYY-MM-DD') AS day FROM price_weeks`);
  const isDone = new Set(done.map((row) => `${row.category_id}:${row.day}`));
  const weeks = [];
  for (let position = 1; Date.parse(weekDay(position)) <= until.getTime(); position += 1) {
    const day = weekDay(position);
    const categoryIds = games.map((game) => Number(game.category_id)).filter((id) => !isDone.has(`${id}:${day}`));
    if (categoryIds.length > 0) weeks.push({ position, day, categoryIds });
  }
  return weeks.reverse();
}

/** What is already saved wins: a week is only filled where it was empty. */
async function saveWeeks(pool, series, weeks) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rows = [...series.values()];
    for (let start = 0; start < rows.length; start += ROWS_PER_QUERY) {
      await client.query(
        `INSERT INTO card_price_weeks AS w (card_id, printing, market_usd)
         SELECT r.card_id, r.printing, r.prices::real[]
         FROM jsonb_to_recordset($1::jsonb) AS r(card_id uuid, printing text, prices text)
         ORDER BY r.card_id, r.printing
         ON CONFLICT (card_id, source, printing) DO UPDATE SET market_usd = (
           SELECT array_agg(COALESCE(w.market_usd[i], EXCLUDED.market_usd[i]) ORDER BY i)
           FROM generate_series(1, GREATEST(cardinality(w.market_usd), cardinality(EXCLUDED.market_usd))) AS i)`,
        [JSON.stringify(rows.slice(start, start + ROWS_PER_QUERY).map((row) => ({
          card_id: row.cardId,
          printing: row.printing,
          prices: `{${Array.from(row.prices, (price) => price ?? 'NULL').join(',')}}`
        })))]
      );
    }
    await client.query(
      `INSERT INTO price_weeks (category_id, day)
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS d(category_id bigint, day date) ON CONFLICT DO NOTHING`,
      [JSON.stringify(weeks.flatMap((week) => week.categoryIds.map((id) => ({ category_id: id, day: week.day }))))]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Fills the weeks that are missing for the enabled games, newest first. It can be stopped and run
 * again: it continues from what was saved.
 */
export async function backfillPrices(pool, { until = new Date(Date.now() - DAY_MS), pauseMs = 500, log = () => {} } = {}) {
  const weeks = await listMissingWeeks(pool, until);
  const { rows: cards } = await pool.query('SELECT id, tcg_product_id FROM cards WHERE tcg_product_id IS NOT NULL');
  const cardIds = new Map(cards.map((card) => [Number(card.tcg_product_id), card.id]));
  const result = { weeks: 0, unavailable: [] };

  for (let start = 0; start < weeks.length; start += WEEKS_PER_SAVE) {
    const series = new Map();
    const read = [];
    for (const week of weeks.slice(start, start + WEEKS_PER_SAVE)) {
      if (result.weeks + result.unavailable.length + read.length > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));
      const archive = await downloadArchive(week.day);
      if (!archive) {
        result.unavailable.push(week.day);
        log(`${week.day}: tcgcsv does not have this day`);
        continue;
      }
      const prices = await readArchive(archive, week.day, week.categoryIds);
      for (const price of prices) {
        const cardId = cardIds.get(price.productId);
        if (!cardId) continue;
        const key = `${cardId}:${price.printing}`;
        if (!series.has(key)) series.set(key, { cardId, printing: price.printing, prices: [] });
        series.get(key).prices[week.position - 1] = price.marketUsd;
      }
      read.push(week);
      log(`${week.day}: ${prices.length} prices`);
    }
    await saveWeeks(pool, series, read);
    result.weeks += read.length;
    log(`Saved ${result.weeks} of ${weeks.length} weeks`);
  }
  return result;
}
