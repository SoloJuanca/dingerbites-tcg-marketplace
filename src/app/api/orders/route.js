import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../lib/auth';
import { listOrders } from '../../../lib/db/orders';

// GET /api/orders - Orders of the signed-in user. They are created in /api/checkout/payment-intent.
export async function GET(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return NextResponse.json({ error: 'Inicia sesión para continuar' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const result = await listOrders({
      userId: user.id,
      status: searchParams.get('status'),
      page: searchParams.get('page'),
      limit: searchParams.get('limit')
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error fetching orders:', error);
    return NextResponse.json({ error: 'No se pudieron cargar tus pedidos' }, { status: 500 });
  }
}
