import { NextResponse } from 'next/server';
import { getStripe } from '../../../../lib/stripeServer';
import { query } from '../../../../lib/db/index';
import { isCronRequest } from '../../../../lib/cronAuth';
import { createVendorPayout } from '../../../../lib/stripeConnect';

export async function POST(request) {
  const stripe = getStripe();
  const rawBody = await request.text();
  const sig = request.headers.get('stripe-signature');
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, secret);
  } catch (err) {
    return NextResponse.json({ error: `Webhook Error: ${err.message}` }, { status: 400 });
  }

  if (event.type === 'payment_intent.succeeded') {
    const pi = event.data.object;
    if (pi.metadata?.app !== 'marketplace') {
      return NextResponse.json({ received: true, skipped: true });
    }
    await query(
      `UPDATE order_slices SET status = 'authorized', updated_at = NOW()
       WHERE payment_intent_id = $1 AND status = 'pending'`,
      [pi.id]
    );
  }

  if (event.type === 'account.updated') {
    const account = event.data.object;
    await query(
      `UPDATE vendors SET
         charges_enabled = $2,
         payouts_enabled = $3,
         details_submitted = $4,
         updated_at = NOW()
       WHERE stripe_account_id = $1`,
      [account.id, account.charges_enabled, account.payouts_enabled, account.details_submitted]
    );
  }

  return NextResponse.json({ received: true });
}

/** Cron endpoint: release payouts for eligible slices */
export async function GET(request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { rows } = await query(
    `SELECT os.*, v.stripe_account_id
     FROM order_slices os
     JOIN vendors v ON v.id = os.vendor_id
     WHERE os.status = 'captured'
       AND os.is_platform = false
       AND v.status = 'active'
       AND os.delivered_at IS NOT NULL
       AND os.payout_eligible_at <= NOW()
       AND os.payout_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.slice_id = os.id AND d.status = 'open')`
  );

  const results = [];
  for (const slice of rows) {
    const net = Number(slice.total) - Number(slice.application_fee) - Number(slice.stripe_fee_estimate);
    const payout = await createVendorPayout({
      amount: Math.max(0, net),
      stripeAccountId: slice.stripe_account_id,
      metadata: { slice_id: slice.id, order_id: slice.order_id }
    });
    await query(
      `UPDATE order_slices SET payout_id = $2, updated_at = NOW() WHERE id = $1`,
      [slice.id, payout.id]
    );
    results.push({ slice_id: slice.id, payout_id: payout.id });
  }

  return NextResponse.json({ released: results.length, results });
}
