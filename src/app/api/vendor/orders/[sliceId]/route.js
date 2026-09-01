import { NextResponse } from 'next/server';
import { authenticateVendor } from '../../../../../lib/auth';
import { getVendorByUserId } from '../../../../../lib/db/vendors';
import { getOrderById, updateSlice } from '../../../../../lib/db/orders';
import { query } from '../../../../../lib/db/index';
import { capturePaymentIntent } from '../../../../../lib/stripeConnect';
import { createShipmentLabel, defaultTcgPackage } from '../../../../../lib/envia';

export async function POST(request, { params }) {
  const user = await authenticateVendor(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const vendor = await getVendorByUserId(user.id);
  if (!vendor) return NextResponse.json({ error: 'Vendedor no encontrado' }, { status: 404 });

  const { sliceId } = await params;
  const body = await request.json();
  const action = body.action;

  const { rows } = await query(
    'SELECT * FROM order_slices WHERE id = $1 AND vendor_id = $2',
    [sliceId, vendor.id]
  );
  const slice = rows[0];
  if (!slice) return NextResponse.json({ error: 'Pedido no encontrado' }, { status: 404 });

  const order = await getOrderById(slice.order_id);

  if (action === 'ship') {
    if (!vendor.ship_from) {
      return NextResponse.json({ error: 'Configura dirección de origen' }, { status: 400 });
    }

    const label = await createShipmentLabel({
      origin: vendor.ship_from,
      destination: order.shipping_address,
      packages: defaultTcgPackage({ sealed: false }),
      carrier: body.carrier || 'estafeta',
      service: body.service || 'economico'
    });

    await query(
      `INSERT INTO shipments (slice_id, order_id, vendor_id, origin, destination, envia_shipment_id, tracking_number, label_url, shipping_cost, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'label_created')`,
      [
        slice.id,
        order.id,
        vendor.id,
        JSON.stringify(vendor.ship_from),
        JSON.stringify(order.shipping_address),
        label.shipmentId || null,
        label.trackingNumber || null,
        label.labelUrl || null,
        label.cost || slice.shipping_amount
      ]
    );

    const stripeOpts = vendor.is_platform ? null : vendor.stripe_account_id;
    if (slice.payment_intent_id) {
      await capturePaymentIntent(slice.payment_intent_id, stripeOpts);
    }

    const updated = await updateSlice(slice.id, {
      status: 'captured',
      shipped_at: new Date().toISOString(),
      captured_at: new Date().toISOString()
    });

    return NextResponse.json({ slice: updated, label });
  }

  if (action === 'deliver') {
    const deliveredAt = new Date();
    const payoutEligibleAt = new Date(deliveredAt.getTime() + 48 * 60 * 60 * 1000);
    const updated = await updateSlice(slice.id, {
      delivered_at: deliveredAt.toISOString(),
      payout_eligible_at: payoutEligibleAt.toISOString()
    });
    await query(
      `UPDATE shipments SET status = 'delivered', updated_at = NOW() WHERE slice_id = $1`,
      [slice.id]
    );
    return NextResponse.json({ slice: updated });
  }

  return NextResponse.json({ error: 'Acción inválida' }, { status: 400 });
}
