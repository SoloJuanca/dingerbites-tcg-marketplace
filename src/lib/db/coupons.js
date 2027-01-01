import { randomUUID } from 'crypto';
import { query, isUuid } from './index';
import { normalizeCoupon, evaluateCoupon, CouponValidationError } from '../coupons';

const FIELDS = [
  'code', 'active', 'valid_from', 'expires_at', 'discount_type', 'discount_value',
  'max_discount_amount', 'min_order_amount', 'scope_type', 'scope_ids', 'target_type',
  'target_user_id', 'target_email_normalized', 'usage_mode', 'max_redemptions_total',
  'max_redemptions_per_user', 'source', 'metadata'
];

const WITH_COUNT = `
  SELECT c.*, (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id = c.id) AS redemptions_count
  FROM coupons c`;

function toValues(coupon) {
  if (coupon.target_user_id && !isUuid(coupon.target_user_id)) {
    throw new CouponValidationError('El usuario indicado no es válido');
  }
  return FIELDS.map((field) => (field === 'metadata' ? JSON.stringify(coupon.metadata) : coupon[field]));
}

function translateError(error) {
  if (error.code === '23505') return new CouponValidationError('Ya existe un cupón con ese código');
  if (error.code === '23503') return new CouponValidationError('El usuario indicado no existe');
  return error;
}

export async function listCoupons({ q, active, scope_type: scopeType } = {}) {
  const { rows } = await query(
    `${WITH_COUNT}
     WHERE ($1::text IS NULL OR c.code ILIKE $1 OR c.source ILIKE $1)
       AND ($2::boolean IS NULL OR c.active = $2)
       AND ($3::text IS NULL OR c.scope_type = $3)
     ORDER BY c.created_at DESC`,
    [
      q ? `%${q.trim()}%` : null,
      active === 'true' ? true : active === 'false' ? false : null,
      scopeType || null
    ]
  );
  return rows;
}

export async function getCouponById(id) {
  if (!isUuid(id)) return null;
  const { rows } = await query(`${WITH_COUNT} WHERE c.id = $1`, [id]);
  return rows[0] || null;
}

export async function createCoupon(data, actorUserId, client = { query }) {
  const values = toValues(normalizeCoupon(data));
  try {
    const { rows } = await client.query(
      `INSERT INTO coupons (${FIELDS.join(', ')}, created_by, last_updated_by)
       VALUES (${FIELDS.map((_, i) => `$${i + 1}`).join(', ')}, $${FIELDS.length + 1}, $${FIELDS.length + 1})
       RETURNING *`,
      [...values, actorUserId]
    );
    return { ...rows[0], redemptions_count: 0 };
  } catch (error) {
    throw translateError(error);
  }
}

export async function updateCoupon(id, changes, actorUserId) {
  const existing = await getCouponById(id);
  if (!existing) return null;
  const values = toValues(normalizeCoupon({ ...existing, ...changes }));
  try {
    await query(
      `UPDATE coupons
       SET ${FIELDS.map((field, i) => `${field} = $${i + 2}`).join(', ')},
           last_updated_by = $${FIELDS.length + 2}, updated_at = NOW()
       WHERE id = $1`,
      [id, ...values, actorUserId]
    );
  } catch (error) {
    throw translateError(error);
  }
  return getCouponById(id);
}

export async function createFirstReviewCoupon(client, userId) {
  return createCoupon(
    {
      code: `RESENA5-${randomUUID().slice(0, 8)}`,
      discount_type: 'percentage',
      discount_value: 5,
      target_type: 'user',
      target_user_id: userId,
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      source: 'FIRST_REVIEW'
    },
    userId,
    client
  );
}

/** Coupons shown in the profile: the customer's own ones and the public ones still in force. */
export async function listCouponsForUser(userId, email) {
  const { rows } = await query(
    `SELECT c.id, c.code, c.discount_type, c.discount_value, c.discount_type AS type,
            c.discount_value AS value, c.expires_at, c.min_order_amount, c.source, c.created_at,
            (SELECT MAX(r.created_at) FROM coupon_redemptions r
             WHERE r.coupon_id = c.id AND r.actor_user_id = $1) AS used_at
     FROM coupons c
     WHERE (c.target_type = 'user' AND c.target_user_id = $1)
        OR (c.target_type = 'email_segment' AND c.target_email_normalized = $2)
        OR (c.target_type = 'all' AND c.active
            AND (c.valid_from IS NULL OR c.valid_from <= NOW())
            AND (c.expires_at IS NULL OR c.expires_at >= NOW()))
     ORDER BY c.created_at DESC`,
    [userId, email.toLowerCase()]
  );
  return rows;
}

/** Prices come from the offers in the database, never from the browser. */
async function priceItems(lines) {
  const quantities = new Map();
  for (const line of lines) {
    const quantity = Number(line?.quantity);
    if (isUuid(line?.offer_id) && Number.isInteger(quantity) && quantity > 0) {
      quantities.set(line.offer_id, (quantities.get(line.offer_id) || 0) + quantity);
    }
  }
  const { rows } = await query(
    `SELECT o.id, o.price AS unit_price, o.card_id, c.tcg_category_id, c.tcg_group_id
     FROM offers o JOIN cards c ON c.id = o.card_id
     WHERE o.id = ANY($1::uuid[]) AND o.is_active`,
    [[...quantities.keys()]]
  );
  return rows.map((row) => ({ ...row, quantity: quantities.get(row.id) }));
}

/** Returns the coupon with its discount, or null when it cannot be used. */
export async function validateCoupon({ code, userId, customerEmail, lines }) {
  const { rows } = await query('SELECT * FROM coupons WHERE code = $1', [code.trim().toUpperCase()]);
  const coupon = rows[0];
  if (!coupon) return null;

  const [items, counts] = await Promise.all([
    priceItems(lines),
    query(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE actor_user_id = $2 OR actor_email = $3) AS by_customer
       FROM coupon_redemptions WHERE coupon_id = $1`,
      [coupon.id, userId, customerEmail]
    )
  ]);

  const result = evaluateCoupon(coupon, {
    userId,
    customerEmail,
    items,
    redemptions: { total: counts.rows[0].total, byCustomer: counts.rows[0].by_customer }
  });
  return result.valid ? { ...coupon, ...result } : null;
}
