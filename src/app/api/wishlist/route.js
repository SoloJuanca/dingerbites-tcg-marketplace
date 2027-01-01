import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../lib/auth';
import { listWishlist, addToWishlist, removeFromWishlist } from '../../../lib/db/savedCards';

// `productId` is the id of the card.

const unauthorized = () => NextResponse.json({ error: 'Inicia sesión para continuar' }, { status: 401 });

export async function GET(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return unauthorized();
    const items = await listWishlist(user.id);
    return NextResponse.json({ items, total: items.length });
  } catch (error) {
    console.error('Error fetching wishlist:', error);
    return NextResponse.json({ error: 'No se pudo cargar tu lista de deseos' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return unauthorized();

    const { productId } = await request.json().catch(() => ({}));
    const result = await addToWishlist(user.id, productId);
    if (result === 'not_found') {
      return NextResponse.json({ error: 'Carta no encontrada' }, { status: 404 });
    }
    if (result === 'exists') {
      return NextResponse.json({ error: 'La carta ya está en tu lista' }, { status: 409 });
    }
    return NextResponse.json({ success: true, wishlistItemId: result.id }, { status: 201 });
  } catch (error) {
    console.error('Error adding to wishlist:', error);
    return NextResponse.json({ error: 'No se pudo agregar a tu lista' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return unauthorized();

    const productId = new URL(request.url).searchParams.get('productId');
    if (!(await removeFromWishlist(user.id, productId))) {
      return NextResponse.json({ error: 'La carta no está en tu lista' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error removing from wishlist:', error);
    return NextResponse.json({ error: 'No se pudo quitar de tu lista' }, { status: 500 });
  }
}
