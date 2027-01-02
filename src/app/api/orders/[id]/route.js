import { NextResponse } from 'next/server';
import { authenticateUser, isAdmin } from '../../../../lib/auth';
import { getOrderById, getOrderDetails, isOrderBuyer } from '../../../../lib/db/orders';

// GET /api/orders/[id]?clave= - For the buyer, whoever has the private link, and the admins
export async function GET(request, { params }) {
  try {
    const user = await authenticateUser(request);
    const { id } = await params;
    const order = await getOrderById(id);
    // Same answer when it belongs to someone else, so ids cannot be probed.
    if (!isOrderBuyer(order, user, new URL(request.url).searchParams.get('clave')) && !(order && isAdmin(user))) {
      return NextResponse.json({ error: 'Pedido no encontrado' }, { status: 404 });
    }
    return NextResponse.json(await getOrderDetails(id, order));
  } catch (error) {
    console.error('Error fetching order:', error);
    return NextResponse.json({ error: 'No se pudo cargar el pedido' }, { status: 500 });
  }
}
