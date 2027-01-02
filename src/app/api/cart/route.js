import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../lib/auth';
import {
  getCart,
  addCartItem,
  addCartItems,
  mergeCart,
  updateCartItem,
  removeCartItem,
  clearCart
} from '../../../lib/db/cart';

// The cart always belongs to the signed-in user. Guests keep theirs in the browser.

function fail(message, status, extras = {}) {
  return NextResponse.json({ error: message, ...extras }, { status });
}

function withUser(handler) {
  return async (request) => {
    try {
      const user = await authenticateUser(request);
      if (!user) return fail('Inicia sesión para guardar tu carrito', 401);
      return await handler(request, user);
    } catch (error) {
      console.error('Cart error:', error);
      return fail('No se pudo actualizar el carrito', 500);
    }
  };
}

function toResponse(result) {
  if (!result) return fail('La oferta ya no está disponible', 404);
  if (result.error === 'INVALID_QUANTITY') return fail('Cantidad inválida', 400);
  if (result.error === 'INSUFFICIENT_STOCK') {
    return fail('Stock insuficiente para la cantidad solicitada', 400, {
      availableStock: result.availableStock
    });
  }
  return NextResponse.json({ success: true, cartItemId: result.id, quantity: result.quantity });
}

// GET /api/cart
export const GET = withUser(async (_request, user) => NextResponse.json(await getCart(user.id)));

// POST /api/cart - { offerId, quantity } adds units; { items: [{ offerId, quantity }] } merges a guest cart;
// { add: [{ offerId, quantity }] } adds many offers, each up to its stock
export const POST = withUser(async (request, user) => {
  const body = await request.json().catch(() => ({}));
  if (Array.isArray(body.items)) {
    await mergeCart(user.id, body.items);
    return NextResponse.json(await getCart(user.id));
  }
  if (Array.isArray(body.add)) {
    const added = await addCartItems(user.id, body.add);
    return NextResponse.json({ ...(await getCart(user.id)), added });
  }
  return toResponse(await addCartItem(user.id, body.offerId, body.quantity ?? 1));
});

// PUT /api/cart - { cartItemId, quantity }
export const PUT = withUser(async (request, user) => {
  const { cartItemId, quantity } = await request.json().catch(() => ({}));
  return toResponse(await updateCartItem(user.id, cartItemId, quantity));
});

// DELETE /api/cart?cartItemId=... removes one line; without it, empties the cart
export const DELETE = withUser(async (request, user) => {
  const cartItemId = new URL(request.url).searchParams.get('cartItemId');
  if (!cartItemId) {
    await clearCart(user.id);
  } else if (!(await removeCartItem(user.id, cartItemId))) {
    return fail('El artículo no está en tu carrito', 404);
  }
  return NextResponse.json({ success: true });
});
