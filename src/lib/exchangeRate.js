import { query } from './db/index';

const RATE_URL = 'https://api.frankfurter.dev/v2/rate/usd/mxn';

/** Saves today's USD to MXN rate. Throws when the service fails; the last saved rate stays in use. */
export async function refreshExchangeRate() {
  const response = await fetch(RATE_URL, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Exchange rate service answered ${response.status}`);
  const { rate, date } = await response.json();
  // A rate outside this range is a broken answer, and it would misprice the whole catalog.
  if (!(rate > 5 && rate < 60) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Exchange rate service sent an unexpected answer');
  }
  await query(
    `INSERT INTO exchange_rates (base, quote, day, rate) VALUES ('USD', 'MXN', $1, $2)
     ON CONFLICT (base, quote, day) DO UPDATE SET rate = EXCLUDED.rate, fetched_at = NOW()`,
    [date, rate]
  );
}

/** Returns { rate, day }. Before the first sync it uses TCG_USD_TO_MXN; without it, rate is null. */
export async function getUsdToMxn() {
  const { rows } = await query(
    `SELECT rate, to_char(day, 'YYYY-MM-DD') AS day FROM exchange_rates
     WHERE base = 'USD' AND quote = 'MXN' ORDER BY exchange_rates.day DESC LIMIT 1`
  );
  if (rows[0]) return rows[0];
  const fallback = Number(process.env.TCG_USD_TO_MXN);
  return { rate: fallback > 0 ? fallback : null, day: null };
}

export function toMxn(usd, rate) {
  return usd === null || usd === undefined || !rate ? null : Math.round(usd * rate * 100) / 100;
}
