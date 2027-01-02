import { NextResponse } from 'next/server';
import { authenticateUser, isAdmin } from '../../../../../lib/auth';
import { confirmDelivery, getOrderById, isOrderBuyer } from '../../../../../lib/db/orders';
import { jsonError } from '../../../../../lib/security';

// POST /api/orders/[id]/received - { slice_id, key }. Never the seller: it releases their payment.
export async function POST(request, { params }) {
  try {
    const user = await authenticateUser(request);
    const body = (await request.json().catch(() => null)) || {};
    const order = await getOrderById((await params).id);
    const isBuyer = isOrderBuyer(order, user, body.key);
    if (!isBuyer && !(order && isAdmin(user))) return jsonError('Pedido no encontrado', 404);
    const slice = await confirmDelivery({ sliceId: body.slice_id, orderId: order.id, by: isBuyer ? 'buyer' : 'admin' });
    return slice ? NextResponse.json({ ok: true }) : jsonError('Este paquete no está en camino', 409);
  } catch (error) {
    console.error('Error confirming a delivery:', error);
    return jsonError('No se pudo confirmar la entrega', 500);
  }
}
