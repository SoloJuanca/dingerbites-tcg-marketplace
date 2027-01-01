import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { listStockAlerts, addStockAlert, removeStockAlert } from '../../../../lib/db/savedCards';

// `productId` is the id of the card.

const unauthorized = () => NextResponse.json({ error: 'Inicia sesión para continuar' }, { status: 401 });

export async function GET(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return unauthorized();
    const items = await listStockAlerts(user.id);
    return NextResponse.json({ items, total: items.length });
  } catch (error) {
    console.error('Error fetching stock alerts:', error);
    return NextResponse.json({ error: 'No se pudieron cargar tus recordatorios' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return unauthorized();

    const { productId } = await request.json().catch(() => ({}));
    const alert = await addStockAlert(user.id, productId);
    if (!alert) return NextResponse.json({ error: 'Carta no encontrada' }, { status: 404 });
    return NextResponse.json({ success: true, reminderId: alert.id }, { status: 201 });
  } catch (error) {
    console.error('Error creating stock alert:', error);
    return NextResponse.json({ error: 'No se pudo crear el recordatorio' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return unauthorized();

    const productId = new URL(request.url).searchParams.get('productId');
    if (!(await removeStockAlert(user.id, productId))) {
      return NextResponse.json({ error: 'Recordatorio no encontrado' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error removing stock alert:', error);
    return NextResponse.json({ error: 'No se pudo quitar el recordatorio' }, { status: 500 });
  }
}
