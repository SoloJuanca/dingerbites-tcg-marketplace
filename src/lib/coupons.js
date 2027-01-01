// Coupon rules with no database access, so they can be tested on their own.

const SCOPE_TYPES = ['global', 'game', 'set', 'card'];
const TARGET_TYPES = ['all', 'user', 'email_segment'];
const DISCOUNT_TYPES = ['percentage', 'fixed'];
const USAGE_MODES = ['single_use', 'multi_use'];

const SCOPE_ITEM_FIELD = { game: 'tcg_category_id', set: 'tcg_group_id', card: 'card_id' };

export class CouponValidationError extends Error {}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function pick(value, allowed, fallback, label) {
  if (value === undefined || value === null || value === '') return fallback;
  if (!allowed.includes(value)) throw new CouponValidationError(`${label} no válido`);
  return value;
}

function toDate(value, label) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new CouponValidationError(`${label} no es una fecha válida`);
  return date.toISOString();
}

function toAmount(value, label, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new CouponValidationError(`${label} no es válido`);
  return roundMoney(amount);
}

function toCount(value, label) {
  if (value === undefined || value === null || value === '') return null;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1) throw new CouponValidationError(`${label} no es válido`);
  return count;
}

export function normalizeCoupon(raw = {}) {
  const coupon = {
    code: String(raw.code || '').trim().toUpperCase(),
    active: raw.active !== false,
    valid_from: toDate(raw.valid_from, 'El inicio'),
    expires_at: toDate(raw.expires_at, 'El vencimiento'),
    discount_type: pick(raw.discount_type, DISCOUNT_TYPES, 'percentage', 'Tipo de descuento'),
    discount_value: toAmount(raw.discount_value, 'El descuento', 0),
    max_discount_amount: toAmount(raw.max_discount_amount, 'El descuento máximo'),
    min_order_amount: toAmount(raw.min_order_amount, 'El pedido mínimo', 0),
    scope_type: pick(raw.scope_type, SCOPE_TYPES, 'global', 'Alcance'),
    scope_ids: [...new Set((raw.scope_ids || []).map((id) => String(id).trim()).filter(Boolean))],
    target_type: pick(raw.target_type, TARGET_TYPES, 'all', 'Destinatario'),
    target_user_id: raw.target_user_id || null,
    target_email_normalized: String(raw.target_email_normalized || '').trim().toLowerCase() || null,
    usage_mode: pick(raw.usage_mode, USAGE_MODES, 'single_use', 'Modo de uso'),
    max_redemptions_total: toCount(raw.max_redemptions_total, 'El máximo de usos'),
    max_redemptions_per_user: toCount(raw.max_redemptions_per_user, 'El máximo por usuario'),
    source: raw.source || null,
    metadata: raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {}
  };

  if (!coupon.code) throw new CouponValidationError('El código es requerido');
  if (coupon.discount_value <= 0) throw new CouponValidationError('El descuento debe ser mayor a 0');
  if (coupon.discount_type === 'percentage' && coupon.discount_value > 100) {
    throw new CouponValidationError('El porcentaje debe estar entre 0 y 100');
  }
  if (coupon.scope_type !== 'global' && coupon.scope_ids.length === 0) {
    throw new CouponValidationError('Indica a qué juegos, sets o cartas aplica');
  }
  if (coupon.target_type === 'user' && !coupon.target_user_id) {
    throw new CouponValidationError('Indica el usuario al que aplica');
  }
  if (coupon.target_type === 'email_segment' && !coupon.target_email_normalized) {
    throw new CouponValidationError('Indica el correo al que aplica');
  }
  if (coupon.usage_mode === 'single_use') {
    coupon.max_redemptions_total ??= 1;
    coupon.max_redemptions_per_user ??= 1;
  }
  return coupon;
}

function isForCustomer(coupon, { userId, customerEmail }) {
  if (coupon.target_type === 'user') return Boolean(userId) && coupon.target_user_id === userId;
  if (coupon.target_type === 'email_segment') {
    return Boolean(customerEmail) && coupon.target_email_normalized === customerEmail.trim().toLowerCase();
  }
  return true;
}

function isInScope(coupon, item) {
  if (coupon.scope_type === 'global') return true;
  return coupon.scope_ids.includes(String(item[SCOPE_ITEM_FIELD[coupon.scope_type]]));
}

/**
 * `items` need unit_price, quantity, card_id, tcg_category_id and tcg_group_id.
 * `redemptions` is { total, byCustomer }, counted from coupon_redemptions.
 */
export function evaluateCoupon(coupon, { userId, customerEmail, items = [], redemptions, now = Date.now() }) {
  const reject = (reason_code) => ({ valid: false, reason_code });

  if (!coupon.active) return reject('INACTIVE');
  if (coupon.valid_from && new Date(coupon.valid_from).getTime() > now) return reject('NOT_STARTED');
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < now) return reject('EXPIRED');
  if (!isForCustomer(coupon, { userId, customerEmail })) return reject('NOT_ALLOWED_FOR_CUSTOMER');
  if (coupon.max_redemptions_total !== null && redemptions.total >= coupon.max_redemptions_total) {
    return reject('TOTAL_REDEMPTIONS_EXCEEDED');
  }
  if (coupon.max_redemptions_per_user !== null && redemptions.byCustomer >= coupon.max_redemptions_per_user) {
    return reject('CUSTOMER_REDEMPTIONS_EXCEEDED');
  }

  const sum = (lines) => roundMoney(lines.reduce((total, line) => total + line.unit_price * line.quantity, 0));
  if (sum(items) < coupon.min_order_amount) return reject('MIN_ORDER_NOT_MET');

  const eligibleSubtotal = sum(items.filter((item) => isInScope(coupon, item)));
  if (eligibleSubtotal <= 0) return reject('NO_ELIGIBLE_ITEMS');

  const gross = coupon.discount_type === 'fixed'
    ? coupon.discount_value
    : eligibleSubtotal * (coupon.discount_value / 100);
  const discount = roundMoney(Math.min(gross, eligibleSubtotal, coupon.max_discount_amount ?? Infinity));
  if (discount <= 0) return reject('NO_DISCOUNT');

  return { valid: true, reason_code: 'OK', discount_amount: discount, eligible_subtotal: eligibleSubtotal };
}
