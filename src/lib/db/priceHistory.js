import { query } from './index';
import { FIRST_DAY, weekPosition } from '../priceWeeks';
import { getUsdToMxn, toMxn } from '../exchangeRate';

/** Keeps today's price of every printing of a set, when today is the day of the week we keep. */
export async function saveWeekPrices(client, groupId, version) {
  const position = weekPosition(version.toISOString().slice(0, 10));
  if (!position) return;
  await client.query(
    `INSERT INTO card_price_weeks AS w (card_id, printing, source, market_usd)
     SELECT p.card_id, p.printing, p.source, array_fill(NULL::real, ARRAY[$2::int - 1]) || p.market_usd::real
     FROM card_prices p JOIN cards c ON c.id = p.card_id
     WHERE c.tcg_group_id = $1 AND p.market_usd IS NOT NULL
     ON CONFLICT (card_id, source, printing) DO UPDATE SET market_usd[$2::int] = EXCLUDED.market_usd[$2::int]`,
    [groupId, position]
  );
}

/** Notes that a week is complete for the games whose sets all have the prices of that day. */
export async function markWeekComplete(version) {
  const day = version.toISOString().slice(0, 10);
  if (!weekPosition(day)) return;
  await query(
    `INSERT INTO price_weeks (category_id, day)
     SELECT g.category_id, $2 FROM tcg_games g
     WHERE g.is_enabled AND NOT EXISTS (
       SELECT 1 FROM tcg_sets s WHERE s.category_id = g.category_id AND s.prices_version IS DISTINCT FROM $1)
     ON CONFLICT DO NOTHING`,
    [version, day]
  );
}

/**
 * Market price of each printing of a card over time: [{ printing, points: [{ day, price }] }].
 * It joins the weekly prices, the daily ones and today's. The whole line uses today's exchange rate,
 * so it moves only when the card does.
 */
export async function getPriceHistory(cardId) {
  const [{ rows }, { rate }] = await Promise.all([
    query(
      `SELECT DISTINCT ON (printing, day) printing, to_char(day, 'YYYY-MM-DD') AS day, usd FROM (
         SELECT printing, $2::date + 7 * (position::int - 1) AS day, price::float8::numeric(12,2) AS usd, 3 AS priority
         FROM card_price_weeks, unnest(market_usd) WITH ORDINALITY AS u(price, position)
         WHERE card_id = $1 AND source = 'tcgplayer' AND price IS NOT NULL
         UNION ALL
         SELECT printing, day, market_usd, 2 FROM card_price_history WHERE card_id = $1 AND source = 'tcgplayer'
         UNION ALL
         SELECT printing, (source_updated_at AT TIME ZONE 'UTC')::date, market_usd, 1
         FROM card_prices WHERE card_id = $1 AND source = 'tcgplayer' AND market_usd IS NOT NULL
       ) prices
       ORDER BY printing, day, priority`,
      [cardId, FIRST_DAY]
    ),
    getUsdToMxn()
  ]);
  const byPrinting = Map.groupBy(rows, (row) => row.printing);
  return {
    currency: rate ? 'MXN' : 'USD',
    series: [...byPrinting].map(([printing, points]) => ({
      printing,
      points: points.map(({ day, usd }) => ({ day, price: rate ? toMxn(usd, rate) : Number(usd) }))
    })).sort((a, b) => (b.printing === 'Normal') - (a.printing === 'Normal'))
  };
}
