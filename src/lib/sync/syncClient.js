import crypto from 'crypto';
import { requireSecret } from '../secrets';

export function verifySyncSignature(request, rawBody) {
  const secret = requireSecret('INTERNAL_SYNC_SECRET');
  const signature = request.headers.get('x-sync-signature');
  const timestamp = request.headers.get('x-sync-timestamp');
  const idempotencyKey = request.headers.get('x-idempotency-key');

  if (!signature || !timestamp || !idempotencyKey) {
    return { valid: false, error: 'Missing sync headers' };
  }

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
    return { valid: false, error: 'Timestamp expired' };
  }

  const payload = `${timestamp}.${idempotencyKey}.${rawBody}`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  const received = Buffer.from(signature);
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, Buffer.from(expected))) {
    return { valid: false, error: 'Invalid signature' };
  }

  return { valid: true, idempotencyKey };
}

export function signSyncPayload({ idempotencyKey, body }) {
  const timestamp = String(Date.now());
  const rawBody = typeof body === 'string' ? body : JSON.stringify(body);
  const signature = crypto
    .createHmac('sha256', requireSecret('INTERNAL_SYNC_SECRET'))
    .update(`${timestamp}.${idempotencyKey}.${rawBody}`)
    .digest('hex');

  return {
    headers: {
      'Content-Type': 'application/json',
      'x-sync-timestamp': timestamp,
      'x-sync-signature': signature,
      'x-idempotency-key': idempotencyKey
    },
    body: rawBody
  };
}

export async function callEcommerceSync(action, payload, idempotencyKey) {
  const url = process.env.ECOMMERCE_SYNC_URL;
  if (!url || !process.env.INTERNAL_SYNC_SECRET) {
    return { skipped: true, reason: 'sync_not_configured' };
  }

  const signed = signSyncPayload({
    idempotencyKey,
    body: { action, ...payload }
  });

  const res = await fetch(url, {
    method: 'POST',
    headers: signed.headers,
    body: signed.body
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
