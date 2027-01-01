import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { listOrders } from '../../../../lib/db/orders';

// GET /api/admin/orders?page&limit&status&search&dateFrom&dateTo
export async function GET(request) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const { userId: _ignored, ...filters } = Object.fromEntries(new URL(request.url).searchParams);
    return NextResponse.json(await listOrders(filters));
  } catch (error) {
    console.error('Error fetching orders:', error);
    return NextResponse.json({ error: 'No se pudieron cargar los pedidos' }, { status: 500 });
  }
}
