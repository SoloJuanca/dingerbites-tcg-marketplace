import { NextResponse } from 'next/server';
import { authenticateUser, isAdmin } from '../../../../lib/auth';
import { getOrderDetails } from '../../../../lib/db/orders';

// GET /api/orders/[id] - For the buyer and the admins
export async function GET(request, { params }) {
  try {
    const user = await authenticateUser(request);
    if (!user) return NextResponse.json({ error: 'Inicia sesión para continuar' }, { status: 401 });

    const { id } = await params;
    const details = await getOrderDetails(id);
    // Same answer when it belongs to someone else, so ids cannot be probed.
    if (!details || (details.order.user_id !== user.id && !isAdmin(user))) {
      return NextResponse.json({ error: 'Pedido no encontrado' }, { status: 404 });
    }
    return NextResponse.json(details);
  } catch (error) {
    console.error('Error fetching order:', error);
    return NextResponse.json({ error: 'No se pudo cargar el pedido' }, { status: 500 });
  }
}
