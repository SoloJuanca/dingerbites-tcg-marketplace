import { NextResponse, after } from 'next/server';
import { authenticateUser } from '../../../lib/auth';
import { getOrderById, isOrderBuyer, openDispute } from '../../../lib/db/orders';
import { notifyDispute } from '../../../lib/orderEmails';
import { jsonError } from '../../../lib/security';

const REASONS = ['not_shipped', 'damaged', 'not_received', 'other'];

// POST /api/disputes - { order_id, slice_id, reason, description, key }. Only the buyer.
export async function POST(request) {
  try {
    const user = await authenticateUser(request);
    const body = (await request.json().catch(() => null)) || {};
    const order = await getOrderById(body.order_id);
    if (!isOrderBuyer(order, user, body.key)) return jsonError('Pedido no encontrado', 404);
    const description = String(body.description || '').trim().slice(0, 1000);
    if (!REASONS.includes(body.reason)) return jsonError('Elige qué pasó', 400);
    if (!description) return jsonError('Cuéntanos qué pasó', 400);

    const dispute = await openDispute({
      sliceId: body.slice_id, orderId: order.id, openedBy: 'buyer', userId: user?.id, reason: body.reason, description
    });
    if (!dispute) return jsonError('Este paquete ya no admite reclamos desde aquí. Escríbenos.', 409);
    after(() => notifyDispute(dispute));
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error('Error opening a dispute:', error);
    return jsonError('No se pudo enviar tu reclamo', 500);
  }
}
