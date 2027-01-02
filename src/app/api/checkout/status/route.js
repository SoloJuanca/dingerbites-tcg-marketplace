import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { getOrderById, isOrderBuyer } from '../../../../lib/db/orders';
import { getPaymentByOrder } from '../../../../lib/db/payments';
import { syncPayment } from '../../../../lib/payments';
import { jsonError } from '../../../../lib/security';

export const dynamic = 'force-dynamic';

// GET /api/checkout/status?pedido=&clave= - Asks Openpay, so it works even if its notice is late
export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const order = await getOrderById(params.get('pedido'));
    if (!isOrderBuyer(order, await authenticateUser(request), params.get('clave'))) return jsonError('Pedido no encontrado', 404);

    let payment = await getPaymentByOrder(order.id);
    if (!payment) return jsonError('Pedido no encontrado', 404);
    if (payment.status === 'pending') {
      try {
        payment = await syncPayment(payment.id);
      } catch (error) {
        console.error('Could not check a payment:', error.message);
      }
    }
    return NextResponse.json({
      status: payment.status,
      method: payment.method,
      spei: payment.status === 'pending' ? payment.spei : null,
      expires_at: payment.expires_at,
      order: { order_number: order.order_number, customer_name: order.customer_name, total_amount: order.total, shipping_amount: order.shipping_total }
    });
  } catch (error) {
    console.error('Error reading a payment:', error);
    return jsonError('No se pudo verificar el pago', 500);
  }
}
