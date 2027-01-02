import { NextResponse, after } from 'next/server';
import { authenticateVendor } from '../../../../../lib/auth';
import { listVendorSlices, shipSlice } from '../../../../../lib/db/orders';
import { getVendorByUserId } from '../../../../../lib/db/vendors';
import { createShipmentLabel, defaultTcgPackage, isEnviaConfigured } from '../../../../../lib/envia';
import { notifyShipped } from '../../../../../lib/orderEmails';
import { refundSlice } from '../../../../../lib/payments';
import { jsonError } from '../../../../../lib/security';

const clean = (value) => String(value || '').trim().slice(0, 60);

// POST /api/vendor/orders/[sliceId] - { action: 'ship' | 'label' | 'cancel', carrier, tracking_number }
export async function POST(request, { params }) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    const vendor = await getVendorByUserId(user.id);
    if (!vendor) return jsonError('Vendedor no encontrado', 404);

    const { sliceId } = await params;
    const body = (await request.json().catch(() => null)) || {};
    const slice = (await listVendorSlices(vendor.id, { limit: 500 })).find((item) => item.id === sliceId);
    if (!slice || slice.status !== 'captured' || slice.shipped_at) return jsonError('Este pedido no está por enviar', 409);

    if (body.action === 'cancel') {
      const refund = await refundSlice({
        sliceId, vendorId: vendor.id, actorUserId: user.id, onlyUnshipped: true, reason: 'El vendedor no puede enviar este pedido.'
      });
      return refund ? NextResponse.json({ ok: true }) : jsonError('Este pedido no está por enviar', 409);
    }

    let carrier = clean(body.carrier);
    let trackingNumber = clean(body.tracking_number);
    let label = null;
    if (body.action === 'label') {
      if (!isEnviaConfigured()) return jsonError('Las guías de envia.com todavía no están habilitadas', 503);
      if (!vendor.ship_from) return jsonError('Agrega tu dirección de origen', 400);
      carrier = carrier || 'estafeta';
      const response = await createShipmentLabel({
        origin: vendor.ship_from, destination: slice.shipping_address, packages: defaultTcgPackage(), carrier, service: 'economico'
      });
      const data = response.data?.[0] || response;
      if (!data.trackingNumber) return jsonError('envia.com no devolvió la guía. Usa tu propia guía.', 502);
      trackingNumber = String(data.trackingNumber);
      label = { shipmentId: data.shipmentId, labelUrl: data.label || data.labelUrl, cost: data.totalPrice ?? data.cost };
    } else if (body.action !== 'ship') {
      return jsonError('Acción inválida', 400);
    }
    if (!carrier || trackingNumber.length < 5) return jsonError('Escribe la paquetería y el número de guía', 400);

    const shipped = await shipSlice({ sliceId, vendor, carrier, trackingNumber, label });
    if (!shipped) return jsonError('Este pedido no está por enviar', 409);
    after(() => notifyShipped(sliceId, { carrier, trackingNumber }));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error updating the order of a seller:', error);
    return jsonError('No se pudo guardar', 500);
  }
}
