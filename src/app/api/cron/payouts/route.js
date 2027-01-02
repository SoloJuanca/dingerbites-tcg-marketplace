import { NextResponse } from 'next/server';
import { isCronRequest } from '../../../../lib/cronAuth';
import { isOpenpayConfigured } from '../../../../lib/openpay';
import { expirePayments, sendPendingRefunds } from '../../../../lib/payments';
import { runPayouts } from '../../../../lib/payouts';

export const maxDuration = 300;

// Called once a day by Vercel (vercel.json)
export async function GET(request) {
  if (!isCronRequest(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const expired = isOpenpayConfigured() ? await expirePayments(100) : 0;
    if (isOpenpayConfigured()) await sendPendingRefunds();
    return NextResponse.json({ expired, ...(await runPayouts()) });
  } catch (error) {
    console.error('Payouts failed:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
