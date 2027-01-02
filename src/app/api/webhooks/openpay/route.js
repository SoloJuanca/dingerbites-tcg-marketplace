import { NextResponse } from 'next/server';
import { getPayment } from '../../../../lib/db/payments';
import { getPayoutById } from '../../../../lib/db/payouts';
import { isOpenpayWebhook } from '../../../../lib/openpay';
import { handleChargeback, syncPayment } from '../../../../lib/payments';
import { checkPayout } from '../../../../lib/payouts';

export const maxDuration = 60;

// POST /api/webhooks/openpay - The notice only says what changed. The state is read from Openpay.
export async function POST(request) {
  if (!isOpenpayWebhook(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const event = await request.json().catch(() => null);
  if (!event?.type) return NextResponse.json({ error: 'Invalid notice' }, { status: 400 });

  if (event.type === 'verification') {
    // The code has to be typed in the panel of Openpay to turn the webhook on.
    console.log('Openpay webhook verification code:', event.verification_code);
    return NextResponse.json({ received: true });
  }

  try {
    const ourId = event.transaction?.order_id;
    if (event.type.startsWith('charge.')) {
      await syncPayment(ourId);
    } else if (['chargeback.created', 'chargeback.accepted'].includes(event.type)) {
      if (await getPayment(ourId)) await handleChargeback(ourId);
      else console.error('Chargeback of an unknown order:', event.transaction?.id);
    } else if (event.type.startsWith('payout.')) {
      const payout = await getPayoutById(ourId);
      if (payout) await checkPayout(payout);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    // Not a 200, so Openpay sends it again.
    console.error(`Error handling the Openpay notice ${event.type}:`, error);
    return NextResponse.json({ error: 'Try again' }, { status: 500 });
  }
}
