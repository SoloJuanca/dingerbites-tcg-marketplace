const DAY_MS = 86400000;

/** The points of the last days, starting at the exact limit with the price it had that day. */
export function cutToRange(points, days) {
  if (!days || points.length === 0) return points;
  const start = new Date(Date.parse(points.at(-1).day) - days * DAY_MS).toISOString().slice(0, 10);
  const inside = points.filter((point) => point.day >= start);
  const before = points.filter((point) => point.day < start).at(-1);
  return before && inside[0].day !== start ? [{ ...before, day: start }, ...inside] : inside;
}

/** Round values that cover the prices: getTicks(12, 47) is [0, 20, 40, 60]. */
export function getTicks(min, max, count = 4) {
  const spread = max - min || max * 0.2 || 1;
  const rough = spread / (count - 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((size) => size * power >= rough) * power;
  const first = Math.max(0, Math.floor((min === max ? min - spread / 2 : min) / step));
  const last = Math.max(first + 1, Math.ceil((min === max ? max + spread / 2 : max) / step));
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toFixed(6)));
}
