import { NextResponse } from 'next/server';
import { getStripe, isStripeConfigured } from '../../../../lib/stripeServer';
import { getOrderByPaymentIntent } from '../../../../lib/db/orders';

export const runtime = 'nodejs';

const IN_PROGRESS_MESSAGES = {
  processing: 'Tu pago está en proceso. Espera la confirmación o revisa tu correo.',
  requires_action: 'Completa el paso pendiente del pago.'
};

/**
 * GET /api/checkout/payment-status?payment_intent=pi_...
 * The order already exists: /api/checkout/payment-intent saves it before asking for the card.
 */
export async function GET(request) {
  try {
    const paymentIntentId = request.nextUrl.searchParams.get('payment_intent');
    if (!paymentIntentId?.startsWith('pi_')) {
      return NextResponse.json({ error: 'payment_intent inválido' }, { status: 400 });
    }
    if (!isStripeConfigured()) {
      return NextResponse.json({ error: 'Stripe no está configurado' }, { status: 503 });
    }

    const paymentIntent = await getStripe().paymentIntents.retrieve(paymentIntentId);
    const { status } = paymentIntent;
    const base = { payment_intent_status: status, order_ready: false };

    // Cards are only authorized at checkout (requires_capture) and charged when the seller ships.
    if (status === 'succeeded' || status === 'requires_capture') {
      const order = await getOrderByPaymentIntent(paymentIntentId);
      if (!order) {
        return NextResponse.json({
          ...base, paid: true, keep_polling: true, message: 'Pago recibido. Buscando tu pedido…'
        });
      }
      return NextResponse.json({
        ...base,
        paid: true,
        order_ready: true,
        order: {
          order_number: order.order_number,
          total_amount: order.total_amount,
          customer_email: order.customer_email,
          customer_phone: order.customer_phone,
          customer_name: order.customer_name,
          payment_method: 'stripe',
          delivery_type: 'delivery'
        }
      });
    }

    if (IN_PROGRESS_MESSAGES[status]) {
      return NextResponse.json({
        ...base, paid: true, keep_polling: true, message: IN_PROGRESS_MESSAGES[status]
      });
    }

    const message = status === 'canceled'
      ? 'El pago fue cancelado.'
      : paymentIntent.last_payment_error?.message ||
        'El pago no pudo completarse. Prueba otro método o tarjeta.';
    return NextResponse.json({ ...base, paid: false, keep_polling: false, fatal: true, message });
  } catch (error) {
    console.error('payment-status error:', error);
    return NextResponse.json({ error: 'No se pudo verificar el pago' }, { status: 500 });
  }
}
