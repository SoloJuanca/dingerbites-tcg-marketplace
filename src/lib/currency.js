const DEFAULT_TCG_MIN_PRICE_MXN = 15;
const DEFAULT_TCG_MIN_PRICE_FOIL_MXN = 18;

function resolveEnvNumber(...keys) {
  for (const key of keys) {
    const value = process.env[key];
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function getTcgMinPriceMxn() {
  return (
    resolveEnvNumber('TCG_MIN_PRICE_MXN', 'NEXT_PUBLIC_TCG_MIN_PRICE_MXN') ??
    DEFAULT_TCG_MIN_PRICE_MXN
  );
}

export function getTcgMinPriceFoilMxn() {
  return (
    resolveEnvNumber('TCG_MIN_PRICE_FOIL_MXN', 'NEXT_PUBLIC_TCG_MIN_PRICE_FOIL_MXN') ??
    DEFAULT_TCG_MIN_PRICE_FOIL_MXN
  );
}

export function getTcgMinPriceForSubType(subTypeName) {
  const normalized = String(subTypeName || 'normal').toLowerCase();
  if (/(foil|holo|holographic)/i.test(normalized)) {
    return getTcgMinPriceFoilMxn();
  }
  return getTcgMinPriceMxn();
}
