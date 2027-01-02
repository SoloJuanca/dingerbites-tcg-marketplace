import { query, withTransaction, isUuid } from './index';
import { refreshOrderStatus } from './orders';

const CHANGE_WAIT_DAYS = 3;

export async function getBankAccount(vendorId) {
  return (await query('SELECT * FROM vendor_bank_accounts WHERE vendor_id = $1', [vendorId])).rows[0] || null;
}

/** The first account can be used right away. A changed one waits, in case somebody else did it. */
export async function saveBankAccount(vendorId, { clabe, holder_name: holderName }) {
  const { rows } = await query(
    `INSERT INTO vendor_bank_accounts AS b (vendor_id, clabe, holder_name) VALUES ($1, $2, $3)
     ON CONFLICT (vendor_id) DO UPDATE SET clabe = $2, holder_name = $3, updated_at = NOW(),
       usable_at = CASE WHEN b.clabe = $2 THEN b.usable_at ELSE NOW() + INTERVAL '${CHANGE_WAIT_DAYS} days' END
     RETURNING *`,
    [vendorId, clabe, holderName]
  );
  return rows[0];
}

/** Packages sent long ago without a claim count as delivered. */
export async function autoConfirmDeliveries() {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE order_slices s SET delivered_at = NOW(), delivered_by = 'auto', updated_at = NOW(),
         payout_eligible_at = NOW() + p.payout_hold_days * INTERVAL '1 day'
       FROM platform_settings p
       WHERE p.id = 'default' AND s.status = 'captured' AND s.delivered_at IS NULL
         AND s.shipped_at < NOW() - p.auto_confirm_days * INTERVAL '1 day' RETURNING s.order_id`
    );
    for (const orderId of new Set(rows.map((row) => row.order_id))) await refreshOrderStatus(client, orderId);
    return rows.length;
  });
}

/**
 * Adds to each seller's balance the sales that were delivered and had no claim. The shipping is
 * theirs only if they paid for it. The store of Dingerbites is not owed anything.
 */
export async function creditDeliveredSales() {
  return withTransaction(async (client) => {
    const { rows: slices } = await client.query(
      `UPDATE order_slices s SET credited_at = NOW(), updated_at = NOW()
       WHERE s.status = 'captured' AND NOT s.is_platform AND s.credited_at IS NULL
         AND s.delivered_at IS NOT NULL AND s.payout_eligible_at <= NOW()
         AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = s.order_id AND p.status = 'paid' AND p.chargeback_at IS NULL)
       RETURNING s.*`
    );
    for (const slice of slices) {
      const entries = [
        ['sale', slice.subtotal],
        ['shipping', slice.shipping_paid_by === 'vendor' ? slice.shipping_amount : 0],
        ['commission', -slice.application_fee],
        ['isr', -slice.isr_withheld],
        ['iva', -slice.iva_withheld]
      ].filter(([, amount]) => amount !== 0);
      for (const [type, amount] of entries) {
        await client.query(
          'INSERT INTO ledger_entries (vendor_id, slice_id, type, amount) VALUES ($1, $2, $3, $4)',
          [slice.vendor_id, slice.id, type, amount]
        );
      }
    }
    return slices.length;
  });
}

const BALANCE = '(SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE vendor_id = v.id)';

/** Takes the whole balance of each seller into one payout. Running it twice creates nothing new. */
export async function createPayouts(provider) {
  const { rows: candidates } = await query(
    `SELECT v.id FROM vendors v
     JOIN vendor_bank_accounts b ON b.vendor_id = v.id AND b.usable_at <= NOW()
     JOIN platform_settings s ON s.id = 'default'
     WHERE v.status = 'active' AND NOT v.is_platform AND ${BALANCE} >= s.payout_min_amount
     ORDER BY v.id`
  );
  const created = [];
  for (const { id } of candidates) {
    const payout = await withTransaction(async (client) => {
      // Locks the seller, and reads the balance after getting the lock.
      const { rowCount } = await client.query("SELECT 1 FROM vendors WHERE id = $1 AND status = 'active' FOR UPDATE", [id]);
      if (rowCount === 0) return null;
      const { rows: [row] } = await client.query(
        `INSERT INTO payouts (vendor_id, amount, provider, clabe, holder_name)
         SELECT v.id, ${BALANCE}, $2, b.clabe, b.holder_name
         FROM vendors v JOIN vendor_bank_accounts b ON b.vendor_id = v.id AND b.usable_at <= NOW()
         JOIN platform_settings s ON s.id = 'default'
         WHERE v.id = $1 AND ${BALANCE} >= s.payout_min_amount
           AND NOT EXISTS (SELECT 1 FROM payouts p WHERE p.vendor_id = v.id AND p.status IN ('pending', 'sending', 'sent'))
         RETURNING *`,
        [id, provider]
      );
      if (!row) return null;
      await client.query(
        "INSERT INTO ledger_entries (vendor_id, payout_id, type, amount) VALUES ($1, $2, 'payout', $3)",
        [id, row.id, -row.amount]
      );
      return row;
    });
    if (payout) created.push(payout);
  }
  return created;
}

export async function getPayoutById(id) {
  if (!isUuid(id)) return null;
  return (await query('SELECT * FROM payouts WHERE id = $1', [id])).rows[0] || null;
}

/** Only one process can take a payout to send it. A suspended seller is not paid. */
export async function claimPayout(id) {
  const { rows } = await query(
    `UPDATE payouts p SET status = 'sending', error = NULL, updated_at = NOW()
     WHERE p.id = $1 AND p.status = 'pending' AND p.provider = 'openpay'
       AND EXISTS (SELECT 1 FROM vendors v WHERE v.id = p.vendor_id AND v.status = 'active') RETURNING *`,
    [id]
  );
  return rows[0] || null;
}

/** Moves a payout only from the given statuses. Returns null if it was in another one. */
export async function setPayoutStatus(id, status, { from, providerId = null, error = null }) {
  const { rows } = await query(
    `UPDATE payouts SET status = $2, provider_id = COALESCE($3, provider_id), error = $4, updated_at = NOW(),
       paid_at = CASE WHEN $2 = 'paid' THEN NOW() ELSE paid_at END
     WHERE id = $1 AND status = ANY($5) RETURNING *`,
    [id, status, providerId, error && String(error).slice(0, 300), from]
  );
  return rows[0] || null;
}

/** The money did not reach the seller: it goes back to their balance, once. */
export async function failPayout(id, error, from = ['pending', 'sending', 'sent', 'paid']) {
  return withTransaction(async (client) => {
    const { rows: [payout] } = await client.query(
      `UPDATE payouts SET status = 'failed', error = $2, paid_at = NULL, updated_at = NOW()
       WHERE id = $1 AND status = ANY($3) RETURNING *`,
      [id, String(error || 'Sin detalle').slice(0, 300), from]
    );
    if (!payout) return null;
    await client.query(
      "INSERT INTO ledger_entries (vendor_id, payout_id, type, amount) VALUES ($1, $2, 'payout_return', $3)",
      [payout.vendor_id, payout.id, payout.amount]
    );
    return payout;
  });
}

export async function listPayoutsByStatus(statuses) {
  return (await query('SELECT * FROM payouts WHERE status = ANY($1) ORDER BY created_at', [statuses])).rows;
}

export async function listPayouts({ vendorId = null, limit = 100 } = {}) {
  const { rows } = await query(
    `SELECT p.*, v.display_name AS vendor_name FROM payouts p JOIN vendors v ON v.id = p.vendor_id
     WHERE $1::uuid IS NULL OR p.vendor_id = $1
     ORDER BY (p.status IN ('pending', 'sending')) DESC, p.created_at DESC LIMIT $2`,
    [vendorId, limit]
  );
  return rows;
}

/** `available` can already be paid; `upcoming` is sold but not delivered, or still in its wait. */
export async function getVendorBalance(vendorId) {
  const { rows } = await query(
    `SELECT ${BALANCE} AS available,
       (SELECT COALESCE(SUM(subtotal - application_fee - isr_withheld - iva_withheld
                 + CASE WHEN shipping_paid_by = 'vendor' THEN shipping_amount ELSE 0 END), 0)
        FROM order_slices WHERE vendor_id = v.id AND status IN ('captured', 'disputed') AND credited_at IS NULL) AS upcoming
     FROM vendors v WHERE v.id = $1`,
    [vendorId]
  );
  return rows[0];
}

export async function listLedger(vendorId, limit = 100) {
  const { rows } = await query(
    `SELECT l.id, l.type, l.amount, l.created_at, o.order_number FROM ledger_entries l
     LEFT JOIN order_slices s ON s.id = l.slice_id LEFT JOIN orders o ON o.id = s.order_id
     WHERE l.vendor_id = $1 ORDER BY l.created_at DESC, l.id LIMIT $2`,
    [vendorId, limit]
  );
  return rows;
}

/** Sellers with money, and what stops their payment if something does. */
export async function listBalances() {
  const { rows } = await query(
    `SELECT v.id, v.display_name, v.status, ${BALANCE} AS available, b.vendor_id IS NOT NULL AS has_bank_account,
            b.usable_at > NOW() AS is_bank_account_waiting
     FROM vendors v LEFT JOIN vendor_bank_accounts b ON b.vendor_id = v.id
     WHERE NOT v.is_platform AND ${BALANCE} <> 0 ORDER BY available DESC`
  );
  return rows;
}
