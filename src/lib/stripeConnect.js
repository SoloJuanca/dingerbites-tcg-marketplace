import { getStripe } from './stripeServer';

export const PLATFORM_FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT || 10);

export function calculateApplicationFee(subtotalProduct) {
  return Math.round(Number(subtotalProduct) * (PLATFORM_FEE_PERCENT / 100) * 100) / 100;
}

export function estimateStripeFee(amount) {
  const pct = 0.036;
  const fixed = 3;
  return Math.round((Number(amount) * pct + fixed) * 100) / 100;
}

export async function createConnectAccount({ email, vendorId }) {
  const stripe = getStripe();
  const account = await stripe.accounts.create({
    type: 'express',
    country: 'MX',
    email,
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true }
    },
    metadata: { vendor_id: vendorId, app: 'marketplace' },
    settings: {
      payouts: { schedule: { interval: 'manual' } }
    }
  });
  return account;
}

export async function createAccountLink({ accountId, refreshUrl, returnUrl }) {
  const stripe = getStripe();
  return stripe.accountLinks.create({
    account: accountId,
    refresh_url: refreshUrl,
    return_url: returnUrl,
    type: 'account_onboarding'
  });
}

export async function refreshConnectAccountStatus(accountId) {
  const stripe = getStripe();
  const account = await stripe.accounts.retrieve(accountId);
  return {
    charges_enabled: account.charges_enabled,
    payouts_enabled: account.payouts_enabled,
    details_submitted: account.details_submitted
  };
}

export async function createPlatformPaymentIntent({ amount, currency = 'mxn', metadata = {} }) {
  const stripe = getStripe();
  return stripe.paymentIntents.create({
    amount: Math.round(amount * 100),
    currency,
    capture_method: 'manual',
    metadata: { ...metadata, app: 'marketplace', slice_type: 'platform' }
  });
}

export async function createVendorDirectCharge({
  amount,
  applicationFeeAmount,
  stripeAccountId,
  currency = 'mxn',
  metadata = {}
}) {
  const stripe = getStripe();
  return stripe.paymentIntents.create(
    {
      amount: Math.round(amount * 100),
      currency,
      capture_method: 'manual',
      application_fee_amount: Math.round(applicationFeeAmount * 100),
      metadata: { ...metadata, app: 'marketplace', slice_type: 'vendor' }
    },
    { stripeAccount: stripeAccountId }
  );
}

export async function capturePaymentIntent(paymentIntentId, stripeAccountId = null) {
  const stripe = getStripe();
  const opts = stripeAccountId ? { stripeAccount: stripeAccountId } : undefined;
  return stripe.paymentIntents.capture(paymentIntentId, opts);
}

export async function cancelPaymentIntent(paymentIntentId, stripeAccountId = null) {
  const stripe = getStripe();
  const opts = stripeAccountId ? { stripeAccount: stripeAccountId } : undefined;
  return stripe.paymentIntents.cancel(paymentIntentId, opts);
}

export async function refundCharge({ chargeId, amount, stripeAccountId = null, refundApplicationFee = true }) {
  const stripe = getStripe();
  const params = {
    charge: chargeId,
    refund_application_fee: refundApplicationFee
  };
  if (amount) params.amount = Math.round(amount * 100);
  const opts = stripeAccountId ? { stripeAccount: stripeAccountId } : undefined;
  return stripe.refunds.create(params, opts);
}

export async function createVendorPayout({ amount, stripeAccountId, metadata = {} }) {
  const stripe = getStripe();
  return stripe.payouts.create(
    {
      amount: Math.round(amount * 100),
      currency: 'mxn',
      metadata
    },
    { stripeAccount: stripeAccountId }
  );
}
