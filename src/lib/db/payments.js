import { query, withTransaction, isUuid } from './index';
import { commitOfferStock, releaseOfferStock, reserveOfferStock } from './offers';
import { createOrder, refreshOrderStatus } from './orders';

const SHIP_WITHIN = "INTERVAL '48 hours'";

/** Saves the order, keeps its stock aside and leaves the payment pending, all or nothing. */
export async function createPendingOrder({ order, method, expiresAt }) {
  return withTransaction(async (client) => {
    const created = await createOrder(order, client);
    // Always in the same order, so two buyers never wait for each other.
    const items = order.slices.flatMap((slice) => slice.items).sort((a, b) => (a.offer_id < b.offer_id ? -1 : 1));
    for (const { offer_id: offerId, quantity } of items) {
      await reserveOfferStock(client, offerId, quantity);
      await client.query(
        'INSERT INTO stock_reservations (checkout_id, offer_id, quantity, expires_at) VALUES ($1, $2, $3, $4)',
        [created.order.id, offerId, quantity, expiresAt]
      );
    }
    const { rows: [payment] } = await client.query(
      'INSERT INTO payments (order_id, method, amount, expires_at) VALUES ($1, $2, $3, $4) RETURNING *',
      [created.order.id, method, created.order.total, expiresAt]
    );
    return { order: created.order, payment };
  });
}

export async function saveCharge(paymentId, { providerId, redirectUrl = null, spei = null }) {
  const { rows } = await query(
    `UPDATE payments SET provider_id = $2, redirect_url = COALESCE($3, redirect_url), spei = COALESCE($4, spei), updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [paymentId, providerId, redirectUrl, spei && JSON.stringify(spei)]
  );
  return rows[0];
}

export async function getPayment(id) {
  if (!isUuid(id)) return null;
  return (await query('SELECT * FROM payments WHERE id = $1', [id])).rows[0] || null;
}

export async function getPaymentByOrder(orderId) {
  return (await query('SELECT * FROM payments WHERE order_id = $1', [orderId])).rows[0] || null;
}

export async function listExpiredPayments(limit = 20) {
  const { rows } = await query(
    `SELECT * FROM payments WHERE status = 'pending' AND expires_at < NOW() ORDER BY expires_at LIMIT $1`,
    [limit]
  );
  return rows;
}

/** Units of the Dingerbites store in an order: its stock also lives in the e-commerce. */
export async function getStoreLines(orderId) {
  const { rows } = await query(
    `SELECT i.offer_id, i.quantity, c.tcg_product_id FROM order_items i
     JOIN offers o ON o.id = i.offer_id JOIN cards c ON c.id = i.card_id
     WHERE i.order_id = $1 AND o.source = 'ecommerce_sync'`,
    [orderId]
  );
  return rows;
}

async function closeReservations(client, orderId, status, apply) {
  const { rows } = await client.query(
    `UPDATE stock_reservations SET status = $2 WHERE checkout_id = $1 AND status = 'pending' RETURNING *`,
    [orderId, status]
  );
  for (const { offer_id: offerId, quantity } of rows.sort((a, b) => (a.offer_id < b.offer_id ? -1 : 1))) {
    await apply(client, offerId, quantity);
  }
}

/** Nobody paid: gives the stock back. Returns null if the payment was no longer pending. */
export async function closeUnpaid(paymentId, status, error = null) {
  return withTransaction(async (client) => {
    const { rows: [payment] } = await client.query(
      `UPDATE payments SET status = $2, error = $3, updated_at = NOW()
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [paymentId, status, error]
    );
    if (!payment) return null;
    await closeReservations(client, payment.order_id, 'released', releaseOfferStock);
    await client.query(
      `UPDATE order_slices SET status = 'cancelled', updated_at = NOW() WHERE order_id = $1`,
      [payment.order_id]
    );
    await refreshOrderStatus(client, payment.order_id);
    return payment;
  });
}

/**
 * The money arrived. Returns null if that was already known, so repeated notices do nothing.
 * If it arrived after the stock was given back, tries to take it again; `hasStock` says if it could.
 */
export async function markPaid(paymentId) {
  return withTransaction(async (client) => {
    const { rows: [before] } = await client.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId]);
    if (!before || before.status === 'paid') return null;

    let hasStock = true;
    if (before.status === 'pending') {
      await closeReservations(client, before.order_id, 'committed', commitOfferStock);
    } else {
      await client.query('SAVEPOINT late');
      try {
        const { rows: items } = await client.query(
          'SELECT offer_id, quantity FROM order_items WHERE order_id = $1 ORDER BY offer_id',
          [before.order_id]
        );
        for (const item of items) {
          await reserveOfferStock(client, item.offer_id, item.quantity);
          await commitOfferStock(client, item.offer_id, item.quantity);
        }
      } catch (error) {
        if (error.code !== 'INSUFFICIENT_STOCK') throw error;
        await client.query('ROLLBACK TO SAVEPOINT late');
        hasStock = false;
      }
    }

    const { rows: [payment] } = await client.query(
      `UPDATE payments SET status = 'paid', error = NULL, paid_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
      [paymentId]
    );
    await client.query(
      `UPDATE order_slices SET status = 'captured', captured_at = NOW(), ship_by_at = NOW() + ${SHIP_WITHIN}, updated_at = NOW()
       WHERE order_id = $1`,
      [payment.order_id]
    );
    await refreshOrderStatus(client, payment.order_id);
    return { payment, hasStock, wasLate: before.status !== 'pending' };
  });
}

/** A card holder disputed the charge with their bank. Returns null if it was already registered. */
export async function markChargeback(paymentId) {
  const { rows } = await query(
    `UPDATE payments SET chargeback_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND chargeback_at IS NULL RETURNING *`,
    [paymentId]
  );
  return rows[0] || null;
}

/**
 * Cancels a paid package and registers the refund to the buyer. If the seller had already been
 * credited, the same amount is taken back. Returns null if there is nothing to refund.
 */
export async function createRefund({ sliceId, vendorId = null, reason, actorUserId = null, onlyUnshipped = false }) {
  if (!isUuid(sliceId)) return null;
  return withTransaction(async (client) => {
    const { rows: [slice] } = await client.query(
      `UPDATE order_slices SET status = 'refunded', updated_at = NOW()
       WHERE id = $1 AND status IN ('captured', 'disputed')
         AND ($2::uuid IS NULL OR vendor_id = $2) AND NOT ($3 AND shipped_at IS NOT NULL) RETURNING *`,
      [sliceId, vendorId, onlyUnshipped]
    );
    if (!slice) return null;
    const { rows: [refund] } = await client.query(
      // With a chargeback the bank already took the money: a person decides if anything is left to send.
      `INSERT INTO refunds (payment_id, slice_id, amount, reason, actor_user_id, status)
       SELECT id, $2, $3, $4, $5, CASE WHEN chargeback_at IS NULL THEN 'pending' ELSE 'manual' END FROM payments WHERE order_id = $1 AND status = 'paid' RETURNING *`,
      [slice.order_id, slice.id, slice.total, reason, actorUserId]
    );
    // Rolls everything back: a package must never look refunded without a refund.
    if (!refund) throw new Error(`Package ${slice.id} has no payment to refund`);
    if (slice.credited_at) {
      await client.query(
        `INSERT INTO ledger_entries (vendor_id, slice_id, type, amount)
         SELECT $1, $2, 'refund', -SUM(amount) FROM ledger_entries WHERE slice_id = $2 HAVING SUM(amount) <> 0`,
        [slice.vendor_id, slice.id]
      );
    }
    await client.query(
      `UPDATE disputes SET status = 'resolved_refund', resolution_notes = $2, resolved_at = NOW()
       WHERE slice_id = $1 AND status = 'open'`,
      [slice.id, reason]
    );
    await refreshOrderStatus(client, slice.order_id);
    return refund;
  });
}

/**
 * Takes a refund to send it. It becomes 'unconfirmed' before calling Openpay: if the server
 * stops halfway, it is not sent again until a person checks it.
 */
export async function claimRefund(id, { retry = false } = {}) {
  if (!isUuid(id)) return null;
  const { rows } = await query(
    `UPDATE refunds r SET status = 'unconfirmed', error = NULL, updated_at = NOW() FROM payments p
     WHERE r.id = $1 AND p.id = r.payment_id
       AND (r.status = 'pending' OR ($2 AND (r.status = 'failed' OR (r.status = 'unconfirmed' AND r.updated_at < NOW() - INTERVAL '2 minutes'))))
     RETURNING r.*, p.method, p.provider_id`,
    [id, retry]
  );
  return rows[0] || null;
}

export async function setRefundStatus(id, status, error = null, from = ['unconfirmed']) {
  if (!isUuid(id)) return null;
  const { rows } = await query(
    `UPDATE refunds SET status = $2, error = $3, updated_at = NOW() WHERE id = $1 AND status = ANY($4) RETURNING *`,
    [id, status, error && String(error).slice(0, 300), from]
  );
  return rows[0] || null;
}

export async function listPendingRefundIds() {
  return (await query("SELECT id FROM refunds WHERE status = 'pending' ORDER BY created_at")).rows.map((row) => row.id);
}

export async function listOpenRefunds() {
  const { rows } = await query(
    `SELECT r.*, p.method, p.provider_id, o.order_number, o.customer_name, o.customer_email
     FROM refunds r JOIN payments p ON p.id = r.payment_id JOIN orders o ON o.id = p.order_id
     WHERE r.status <> 'done' ORDER BY r.created_at`
  );
  return rows;
}
