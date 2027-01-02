import { timingSafeEqual } from 'crypto';
import { query, withTransaction, isUuid, toPage, toLimit, buildPagination } from './index';
import { formatShippingAddress } from '../orderAddress';
import { getPaymentLabel } from '../orderStatus';

function generateOrderNumber() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `MKT-${ts}-${rand}`;
}

export function createOrder(data, client = null) {
  const create = async (client) => {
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
          application_fee, isr_withheld, iva_withheld, total, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        RETURNING *`,
        [
          order.id,
          slice.vendor_id,
          slice.is_platform || false,
          slice.subtotal,
          slice.shipping_amount || 0,
          slice.application_fee || 0,
          slice.isr_withheld || 0,
          slice.iva_withheld || 0,
          slice.total,
          slice.status || 'pending'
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
  };
  return client ? create(client) : withTransaction(create);
}

export async function getOrderById(id) {
  if (!isUuid(id)) return null;
  const { rows } = await query(
    'SELECT o.*, (SELECT method FROM payments WHERE order_id = o.id) AS payment_method FROM orders o WHERE id = $1',
    [id]
  );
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

/** The status of an order is the summary of its packages. Call it after changing any of them. */
export async function refreshOrderStatus(client, orderId) {
  await client.query(
    `UPDATE orders SET updated_at = NOW(), status = (
       SELECT CASE
         WHEN COUNT(*) FILTER (WHERE s.status = 'pending') > 0 THEN 'pending'
         WHEN COUNT(*) FILTER (WHERE s.status IN ('captured', 'disputed')) = 0
           THEN CASE WHEN COUNT(*) FILTER (WHERE s.status = 'refunded') > 0 THEN 'refunded' ELSE 'cancelled' END
         WHEN COUNT(*) FILTER (WHERE s.status IN ('captured', 'disputed') AND s.delivered_at IS NULL) = 0 THEN 'completed'
         WHEN COUNT(*) FILTER (WHERE s.status IN ('captured', 'disputed') AND s.shipped_at IS NOT NULL) > 0 THEN 'shipped'
         ELSE 'paid' END
       FROM order_slices s WHERE s.order_id = orders.id)
     WHERE id = $1`,
    [orderId]
  );
}

/** True for the signed-in buyer, or for whoever has the private link of the order. */
export function isOrderBuyer(order, user, key) {
  if (!order) return false;
  if (user && order.user_id === user.id) return true;
  if (typeof key !== 'string' || !order.access_key || key.length !== order.access_key.length) return false;
  return timingSafeEqual(Buffer.from(key), Buffer.from(order.access_key));
}

/** What a seller has to send, with the address only while the sale stands. */
export async function listVendorSlices(vendorId, { limit = 50 } = {}) {
  const { rows } = await query(
    `SELECT s.id, o.order_number, s.status, s.subtotal, s.shipping_amount, s.shipping_paid_by,
            s.application_fee, s.isr_withheld + s.iva_withheld AS withheld, s.captured_at, s.ship_by_at,
            s.shipped_at, s.delivered_at, s.payout_eligible_at, s.credited_at,
            CASE WHEN s.status IN ('captured', 'disputed') THEN o.shipping_address END AS shipping_address,
            o.customer_name,
            (SELECT json_agg(json_build_object('name', i.card_name, 'condition', i.condition, 'printing', i.finish,
                                               'language', i.language, 'quantity', i.quantity))
             FROM order_items i WHERE i.slice_id = s.id) AS items,
            sh.carrier, sh.tracking_number, sh.label_url
     FROM order_slices s
     JOIN orders o ON o.id = s.order_id
     LEFT JOIN LATERAL (
       SELECT * FROM shipments WHERE slice_id = s.id ORDER BY created_at DESC LIMIT 1) sh ON true
     WHERE s.vendor_id = $1 AND s.status IN ('captured', 'disputed', 'refunded')
     ORDER BY s.captured_at DESC NULLS LAST, s.id LIMIT $2`,
    [vendorId, limit]
  );
  return rows;
}

/** Marks a package as sent. Returns null if it is not waiting to be sent. */
export async function shipSlice({ sliceId, vendor, carrier, trackingNumber, label = null }) {
  return withTransaction(async (client) => {
    const { rows: [slice] } = await client.query(
      `UPDATE order_slices SET shipped_at = NOW(), shipping_paid_by = $3, updated_at = NOW()
       WHERE id = $1 AND vendor_id = $2 AND status = 'captured' AND shipped_at IS NULL RETURNING *`,
      [sliceId, vendor.id, label ? 'platform' : 'vendor']
    );
    if (!slice) return null;
    await client.query(
      `INSERT INTO shipments (slice_id, order_id, vendor_id, origin, destination, envia_shipment_id,
                              tracking_number, carrier, label_url, shipping_cost, status)
       SELECT $1, o.id, $2, $3, COALESCE(o.shipping_address, '{}'), $4, $5, $6, $7, $8, 'in_transit'
       FROM orders o WHERE o.id = $9`,
      [slice.id, vendor.id, JSON.stringify(vendor.ship_from || {}), label?.shipmentId || null, trackingNumber,
        carrier, label?.labelUrl || null, label?.cost ?? slice.shipping_amount, slice.order_id]
    );
    await refreshOrderStatus(client, slice.order_id);
    return slice;
  });
}

/** The buyer (or an admin) has the package: the days before paying the seller start to count. */
export async function confirmDelivery({ sliceId, orderId, by }) {
  if (!isUuid(sliceId)) return null;
  return withTransaction(async (client) => {
    const { rows: [slice] } = await client.query(
      `UPDATE order_slices SET delivered_at = NOW(), delivered_by = $3, updated_at = NOW(),
         payout_eligible_at = NOW() + (SELECT payout_hold_days FROM platform_settings WHERE id = 'default') * INTERVAL '1 day'
       WHERE id = $1 AND order_id = $2 AND status = 'captured'
         AND shipped_at IS NOT NULL AND delivered_at IS NULL RETURNING *`,
      [sliceId, orderId, by]
    );
    if (!slice) return null;
    await client.query(`UPDATE shipments SET status = 'delivered', updated_at = NOW() WHERE slice_id = $1`, [slice.id]);
    await refreshOrderStatus(client, slice.order_id);
    return slice;
  });
}

/** Opens a claim, which stops the seller's payment. Null if it is not paid, or was already paid out. */
export async function openDispute({ sliceId, orderId, openedBy, userId = null, reason, description = null }) {
  if (!isUuid(sliceId)) return null;
  return withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE order_slices SET status = 'disputed', updated_at = NOW()
       WHERE id = $1 AND order_id = $2 AND status = 'captured' AND credited_at IS NULL`,
      [sliceId, orderId]
    );
    if (rowCount === 0) return null;
    const { rows } = await client.query(
      `INSERT INTO disputes (slice_id, order_id, opened_by, opened_by_user_id, reason, description)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [sliceId, orderId, openedBy, userId, reason, description]
    );
    return rows[0];
  });
}

/** Closes a claim in favor of the seller. If it was already sent, the payment is released now. */
export async function releaseDispute(disputeId, notes) {
  if (!isUuid(disputeId)) return null;
  return withTransaction(async (client) => {
    const { rows: [dispute] } = await client.query(
      `UPDATE disputes SET status = 'resolved_release', resolution_notes = $2, resolved_at = NOW()
       WHERE id = $1 AND status = 'open' RETURNING *`,
      [disputeId, notes || null]
    );
    if (!dispute) return null;
    await client.query(
      `UPDATE order_slices SET status = 'captured', updated_at = NOW(),
         delivered_by = CASE WHEN shipped_at IS NOT NULL THEN COALESCE(delivered_by, 'admin') END,
         delivered_at = CASE WHEN shipped_at IS NOT NULL THEN COALESCE(delivered_at, NOW()) END,
         payout_eligible_at = CASE WHEN shipped_at IS NOT NULL THEN NOW() END
       WHERE id = $1 AND status = 'disputed'`,
      [dispute.slice_id]
    );
    await client.query('UPDATE payments SET chargeback_at = NULL WHERE order_id = $1', [dispute.order_id]);
    await refreshOrderStatus(client, dispute.order_id);
    return dispute;
  });
}

export async function getDisputeById(id) {
  if (!isUuid(id)) return null;
  const { rows } = await query('SELECT * FROM disputes WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function listDisputes({ limit = 100 } = {}) {
  const { rows } = await query(
    `SELECT d.*, o.order_number, o.customer_name, o.customer_email, v.display_name AS vendor_name,
            s.total, s.shipped_at, s.delivered_at
     FROM disputes d JOIN orders o ON o.id = d.order_id
     JOIN order_slices s ON s.id = d.slice_id JOIN vendors v ON v.id = s.vendor_id
     ORDER BY (d.status = 'open') DESC, d.created_at DESC LIMIT $1`,
    [limit]
  );
  return rows;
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
    payment_method: row.payment_method === 'spei' ? 'Transferencia SPEI' : 'Tarjeta',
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
      `SELECT o.*, (SELECT method FROM payments WHERE order_id = o.id) AS payment_method,
              (SELECT COALESCE(SUM(quantity), 0) FROM order_items WHERE order_id = o.id) AS item_count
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
export async function getOrderDetails(id, loaded = null) {
  const order = loaded || (await getOrderById(id));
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
    can_confirm: slice.status === 'captured' && Boolean(slice.shipped_at) && !slice.delivered_at,
    can_refund: ['captured', 'disputed'].includes(slice.status),
    can_claim: slice.status === 'captured' && !slice.credited_at,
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
