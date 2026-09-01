import { query, withTransaction } from './index';

function generateOrderNumber() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `MKT-${ts}-${rand}`;
}

export async function createOrder(data) {
  return withTransaction(async (client) => {
    const orderNumber = data.order_number || generateOrderNumber();
    const { rows: orderRows } = await client.query(
      `INSERT INTO orders (order_number, user_id, status, subtotal, shipping_total, total, customer_email, customer_name, shipping_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        orderNumber,
        data.user_id || null,
        data.status || 'pending',
        data.subtotal || 0,
        data.shipping_total || 0,
        data.total || 0,
        data.customer_email || null,
        data.customer_name || null,
        data.shipping_address ? JSON.stringify(data.shipping_address) : null
      ]
    );
    const order = orderRows[0];
    const slices = [];

    for (const slice of data.slices || []) {
      const { rows: sliceRows } = await client.query(
        `INSERT INTO order_slices (
          order_id, vendor_id, is_platform, subtotal, shipping_amount,
          application_fee, stripe_fee_estimate, total, payment_intent_id, status, ship_by_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        RETURNING *`,
        [
          order.id,
          slice.vendor_id,
          slice.is_platform || false,
          slice.subtotal,
          slice.shipping_amount || 0,
          slice.application_fee || 0,
          slice.stripe_fee_estimate || 0,
          slice.total,
          slice.payment_intent_id || null,
          slice.status || 'pending',
          slice.ship_by_at || null
        ]
      );
      const createdSlice = sliceRows[0];
      slices.push(createdSlice);

      for (const item of slice.items || []) {
        await client.query(
          `INSERT INTO order_items (order_id, slice_id, offer_id, card_id, card_name, condition, language, finish, quantity, unit_price, line_total)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            order.id,
            createdSlice.id,
            item.offer_id,
            item.card_id,
            item.card_name,
            item.condition,
            item.language,
            item.finish,
            item.quantity,
            item.unit_price,
            item.line_total
          ]
        );
      }
    }

    return { order, slices };
  });
}

export async function getOrderById(id) {
  const { rows } = await query('SELECT * FROM orders WHERE id = $1', [id]);
  if (!rows[0]) return null;

  const { rows: slices } = await query(
    `SELECT os.*, v.display_name AS vendor_name, v.slug AS vendor_slug
     FROM order_slices os
     JOIN vendors v ON v.id = os.vendor_id
     WHERE os.order_id = $1`,
    [id]
  );

  const { rows: items } = await query(
    'SELECT * FROM order_items WHERE order_id = $1',
    [id]
  );

  return { ...rows[0], slices, items };
}

export async function getOrderByNumber(orderNumber) {
  const { rows } = await query('SELECT * FROM orders WHERE order_number = $1', [orderNumber]);
  if (!rows[0]) return null;
  return getOrderById(rows[0].id);
}

export async function updateSlice(id, updates) {
  const fields = [];
  const values = [];
  let idx = 1;
  const allowed = [
    'status', 'payment_intent_id', 'charge_id', 'shipped_at', 'captured_at',
    'delivered_at', 'payout_eligible_at', 'payout_id'
  ];
  for (const key of allowed) {
    if (updates[key] !== undefined) {
      fields.push(`${key} = $${idx}`);
      values.push(updates[key]);
      idx += 1;
    }
  }
  if (fields.length === 0) return null;
  fields.push('updated_at = NOW()');
  values.push(id);
  const { rows } = await query(
    `UPDATE order_slices SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
    values
  );
  return rows[0];
}

export async function getSlicesForPayoutRelease() {
  const { rows } = await query(
    `SELECT * FROM order_slices
     WHERE status = 'captured'
       AND delivered_at IS NOT NULL
       AND payout_eligible_at IS NOT NULL
       AND payout_eligible_at <= NOW()
       AND payout_id IS NULL
       AND is_platform = false`
  );
  return rows;
}

export async function getSlicesNeedingShipDispute() {
  const { rows } = await query(
    `SELECT * FROM order_slices
     WHERE status = 'authorized'
       AND ship_by_at IS NOT NULL
       AND ship_by_at < NOW()
       AND shipped_at IS NULL`
  );
  return rows;
}

export async function createDispute(data) {
  const { rows } = await query(
    `INSERT INTO disputes (slice_id, order_id, opened_by, opened_by_user_id, reason, description)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING *`,
    [
      data.slice_id,
      data.order_id,
      data.opened_by,
      data.opened_by_user_id || null,
      data.reason,
      data.description || null
    ]
  );
  await query(
    `UPDATE order_slices SET status = 'disputed', updated_at = NOW() WHERE id = $1`,
    [data.slice_id]
  );
  return rows[0];
}

export async function listOrdersByVendor(vendorId, { limit = 50, offset = 0 } = {}) {
  const { rows } = await query(
    `SELECT DISTINCT o.* FROM orders o
     JOIN order_slices os ON os.order_id = o.id
     WHERE os.vendor_id = $1
     ORDER BY o.created_at DESC
     LIMIT $2 OFFSET $3`,
    [vendorId, limit, offset]
  );
  return rows;
}

export async function listAllOrders({ limit = 50, offset = 0 } = {}) {
  const { rows } = await query(
    'SELECT * FROM orders ORDER BY created_at DESC LIMIT $1 OFFSET $2',
    [limit, offset]
  );
  return rows;
}
