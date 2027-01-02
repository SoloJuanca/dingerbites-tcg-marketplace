// The days kept in card_price_weeks: one a week, from the first one tcgcsv has.
export const FIRST_DAY = '2024-02-08';
export const DAY_MS = 86400000;

/** Position of a day in card_price_weeks.market_usd, or null when it is not a day we keep. */
export function weekPosition(day) {
  const days = (Date.parse(day) - Date.parse(FIRST_DAY)) / DAY_MS;
  return days >= 0 && days % 7 === 0 ? days / 7 + 1 : null;
}

export function weekDay(position) {
  return new Date(Date.parse(FIRST_DAY) + (position - 1) * 7 * DAY_MS).toISOString().slice(0, 10);
}
