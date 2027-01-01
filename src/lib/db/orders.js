import { query, withTransaction, isUuid, toPage, toLimit, buildPagination } from './index';
import { formatShippingAddress } from '../orderAddress';
import { getPaymentLabel } from '../orderStatus';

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
  if (!isUuid(id)) return null;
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
  // The review link belongs to the buyer: a seller must not be able to review with it.
  return rows.map(({ review_token: _token, ...order }) => order);
}

/** Order as the screens read it. */
function toOrderView(row) {
  const address = row.shipping_address || {};
  return {
    id: row.id,
    order_number: row.order_number,
    user_id: row.user_id,
    status_id: row.status,
    status_name: row.status,
    subtotal: row.subtotal,
    shipping_amount: row.shipping_total,
    total_amount: row.total,
    customer_name: row.customer_name,
    customer_email: row.customer_email,
    customer_phone: address.phone || null,
    payment_method: 'Tarjeta',
    shipping_address_formatted: formatShippingAddress(address),
    item_count: row.item_count,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

/** Lists orders for the admin, or the ones of one buyer when `userId` is given. */
export async function listOrders({ userId, status, search, dateFrom, dateTo, ...options } = {}) {
  const page = toPage(options.page);
  const limit = toLimit(options.limit);
  const conditions = ['true'];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    conditions.push(sql.replaceAll('?', `$${params.length}`));
  };

  if (userId) add('o.user_id = ?', userId);
  if (status) add('o.status = ?', status);
  if (search) {
    add('(o.order_number ILIKE ? OR o.customer_email ILIKE ? OR o.customer_name ILIKE ?)', `%${search.trim()}%`);
  }
  // Days are calendar days in Mexico, where the store operates.
  if (isDay(dateFrom)) add("o.created_at >= ?::date::timestamp AT TIME ZONE 'America/Mexico_City'", dateFrom);
  if (isDay(dateTo)) add("o.created_at < (?::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City'", dateTo);
  const where = `WHERE ${conditions.join(' AND ')}`;

  const [list, count] = await Promise.all([
    query(
      `SELECT o.*, (SELECT COALESCE(SUM(quantity), 0) FROM order_items WHERE order_id = o.id) AS item_count
       FROM orders o ${where}
       ORDER BY o.created_at DESC, o.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit]
    ),
    query(`SELECT COUNT(*) AS total FROM orders o ${where}`, params)
  ]);

  return { orders: list.rows.map(toOrderView), pagination: buildPagination(count.rows[0].total, page, limit) };
}

function isDay(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value));
}

/** Order with its items and one package per seller. Fees and payout data stay out of it. */
export async function getOrderDetails(id) {
  const order = await getOrderById(id);
  if (!order) return null;

  const { rows: shipments } = await query(
    `SELECT DISTINCT ON (slice_id) slice_id, tracking_number, carrier, status
     FROM shipments WHERE order_id = $1 ORDER BY slice_id, created_at DESC`,
    [id]
  );
  const shipmentBySlice = new Map(shipments.map((shipment) => [shipment.slice_id, shipment]));
  const sliceById = new Map(order.slices.map((slice) => [slice.id, slice]));

  const packages = order.slices.map((slice) => ({
    id: slice.id,
    vendor_name: slice.vendor_name,
    status: slice.status,
    payment_label: getPaymentLabel(slice.status),
    subtotal: slice.subtotal,
    shipping_amount: slice.shipping_amount,
    total: slice.total,
    ship_by_at: slice.ship_by_at,
    shipped_at: slice.shipped_at,
    delivered_at: slice.delivered_at,
    carrier: shipmentBySlice.get(slice.id)?.carrier || null,
    tracking_number: shipmentBySlice.get(slice.id)?.tracking_number || null
  }));

  return {
    order: {
      ...toOrderView(order),
      payment_status: [...new Set(packages.map((pack) => pack.payment_label))].join(', ')
    },
    packages,
    items: order.items.map((item) => ({
      id: item.id,
      package_id: item.slice_id,
      product_name: item.card_name,
      variant_name: [item.condition, item.finish, item.language, sliceById.get(item.slice_id)?.vendor_name]
        .filter(Boolean)
        .join(' · '),
      quantity: item.quantity,
      unit_price: item.unit_price,
      total_price: item.line_total
    }))
  };
}

export async function getOrderByPaymentIntent(paymentIntentId) {
  const { rows } = await query(
    `SELECT o.* FROM orders o JOIN order_slices os ON os.order_id = o.id
     WHERE os.payment_intent_id = $1 LIMIT 1`,
    [paymentIntentId]
  );
  return rows[0] ? toOrderView(rows[0]) : null;
}
