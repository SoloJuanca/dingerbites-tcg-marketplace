import { query } from './index';

export async function recordSyncEvent({ idempotencyKey, direction, action, tcgProductId, payload, status = 'processed' }) {
  const { rows } = await query(
    `INSERT INTO sync_events (idempotency_key, direction, action, tcg_product_id, payload, status, processed_at)
     VALUES ($1,$2,$3,$4,$5,$6,NOW())
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING *`,
    [
      idempotencyKey,
      direction,
      action,
      tcgProductId ? Number(tcgProductId) : null,
      JSON.stringify(payload),
      status
    ]
  );
  return rows[0] || null;
}

export async function getSyncEventByKey(idempotencyKey) {
  const { rows } = await query(
    'SELECT * FROM sync_events WHERE idempotency_key = $1',
    [idempotencyKey]
  );
  return rows[0] || null;
}

export async function listRecentSyncEvents({ limit = 50 } = {}) {
  const { rows } = await query(
    'SELECT * FROM sync_events ORDER BY created_at DESC LIMIT $1',
    [limit]
  );
  return rows;
}
