import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../lib/auth';
import { createDispute } from '../../../lib/db/orders';
import { query } from '../../../lib/db/index';
import { cancelPaymentIntent } from '../../../lib/stripeConnect';
import { getVendorById } from '../../../lib/db/vendors';

export async function POST(request) {
  const user = await authenticateUser(request);
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  const { slice_id, reason, description } = await request.json();
  const { rows } = await query('SELECT * FROM order_slices WHERE id = $1', [slice_id]);
  const slice = rows[0];
  if (!slice) return NextResponse.json({ error: 'Slice no encontrado' }, { status: 404 });

  const dispute = await createDispute({
    slice_id,
    order_id: slice.order_id,
    opened_by: 'buyer',
    opened_by_user_id: user.id,
    reason,
    description
  });

  if (slice.status === 'authorized' && slice.payment_intent_id) {
    const vendor = await getVendorById(slice.vendor_id);
    await cancelPaymentIntent(slice.payment_intent_id, vendor.is_platform ? null : vendor.stripe_account_id);
  }

  return NextResponse.json({ dispute }, { status: 201 });
}
