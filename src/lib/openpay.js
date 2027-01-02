// Openpay client: charges to buyers, refunds, and SPEI payouts to sellers. Server only.
import { createHash, timingSafeEqual } from 'crypto';

const TIMEOUT_MS = 20_000;

const env = (name) => process.env[name]?.trim() || '';

export const isOpenpayConfigured = () => Boolean(env('OPENPAY_MERCHANT_ID') && env('OPENPAY_PRIVATE_KEY'));

const isProduction = () => env('OPENPAY_PRODUCTION') === 'true';

/**
 * `isRejected` is true only when Openpay clearly said no. Otherwise (timeout, server error,
 * repeated order_id) the operation may have gone through, so it must not be sent again blindly.
 */
export class OpenpayError extends Error {
  constructor(message, { httpStatus = 0, code = null } = {}) {
    super(message);
    this.httpStatus = httpStatus;
    this.code = code;
    this.isRejected = httpStatus >= 400 && httpStatus < 500 && ![408, 409, 429].includes(httpStatus);
  }
}

async function call(method, path, body) {
  if (!isOpenpayConfigured()) throw new OpenpayError('Openpay is not configured', { httpStatus: 401 });
  const host = isProduction() ? 'https://api.openpay.mx' : 'https://sandbox-api.openpay.mx';
  let response;
  let data;
  try {
    response = await fetch(`${host}/v1/${env('OPENPAY_MERCHANT_ID')}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${env('OPENPAY_PRIVATE_KEY')}:`).toString('base64')}`,
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    data = await response.json();
  } catch (error) {
    if (!response || response.ok) throw new OpenpayError(`No clear answer from Openpay: ${error.message}`);
    data = {};
  }
  if (!response.ok) {
    throw new OpenpayError(data.description || `Openpay answered ${response.status}`, {
      httpStatus: response.status, code: data.error_code ?? null
    });
  }
  return data;
}

const splitName = (name) => {
  const [first, ...rest] = String(name).trim().split(/\s+/);
  return { name: first, last_name: rest.join(' ') || first };
};

/** Openpay reads dates without a time zone, in Mexico City time. */
const toLocalDate = (date) =>
  new Date(date).toLocaleString('sv-SE', { timeZone: 'America/Mexico_City' }).replace(' ', 'T');

/** Card: the buyer types the card in a page of Openpay (3D Secure), so card data never gets here. */
export function createCharge({ paymentId, method, amount, description, customer, returnUrl, expiresAt }) {
  return call('POST', '/charges', {
    method: method === 'card' ? 'card' : 'bank_account',
    amount,
    currency: 'MXN',
    description,
    order_id: paymentId,
    customer: { ...splitName(customer.name), email: customer.email, phone_number: customer.phone },
    ...(method === 'card'
      ? { confirm: false, send_email: false, use_3d_secure: true, redirect_url: returnUrl }
      : { due_date: toLocalDate(expiresAt) })
  });
}

const get = (kind, id) => call('GET', `/${kind}/${encodeURIComponent(id)}`);

/** Looks for a transaction by our own id, for when its answer was lost. Failed ones may repeat the id. */
async function find(kind, orderId) {
  const list = await call('GET', `/${kind}?order_id=${encodeURIComponent(orderId)}&limit=10`);
  const matches = (Array.isArray(list) ? list : []).filter((item) => item.order_id === orderId);
  return matches.find((item) => item.status !== 'failed') || matches[0] || null;
}

export const getCharge = (id) => get('charges', id);
export const findCharge = (orderId) => find('charges', orderId);
export const getPayout = (id) => get('payouts', id);
export const findPayout = (orderId) => find('payouts', orderId);

export const refundCharge = (id, { amount, description }) =>
  call('POST', `/charges/${encodeURIComponent(id)}/refund`, { amount, description });

export const createPayout = ({ payoutId, amount, clabe, holderName, description }) =>
  call('POST', '/payouts', {
    method: 'bank_account',
    bank_account: { clabe, holder_name: holderName },
    amount,
    description,
    order_id: payoutId
  });

/** PDF with the steps to pay, from each bank. */
export const speiReceiptUrl = (chargeId) =>
  `${isProduction() ? 'https://dashboard.openpay.mx' : 'https://sandbox-dashboard.openpay.mx'}/spei-pdf/${env('OPENPAY_MERCHANT_ID')}/${chargeId}`;

const digest = (value) => createHash('sha256').update(value).digest();

/** Openpay signs in to our webhook with the user and password set in its panel. */
export function isOpenpayWebhook(request) {
  const user = env('OPENPAY_WEBHOOK_USER');
  const password = env('OPENPAY_WEBHOOK_PASSWORD');
  if (!user || !password) return false;
  const expected = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
  return timingSafeEqual(digest(request.headers.get('authorization') || ''), digest(expected));
}
