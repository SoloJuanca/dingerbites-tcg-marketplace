import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { CheckoutError, normalizeContact, prepareCheckout, toQuote } from '../../../../lib/checkout';
import { HOUR_MS, consumeRateLimits } from '../../../../lib/persistentRateLimit';
import { getClientIp, jsonError } from '../../../../lib/security';

// POST /api/checkout/quote - Total with shipping, before choosing how to pay
export async function POST(request) {
  try {
    const { allowed } = await consumeRateLimits([{ key: `quote:${getClientIp(request)}`, limit: 60, windowMs: HOUR_MS }]);
    if (!allowed) return jsonError('Demasiados intentos. Espera un poco.', 429);
    const user = await authenticateUser(request);
    const body = (await request.json().catch(() => null)) || {};
    const contact = normalizeContact(body);
    return NextResponse.json(toQuote(await prepareCheckout({ items: body.items, address: contact.address, user })));
  } catch (error) {
    if (error instanceof CheckoutError) return jsonError(error.message, error.status);
    console.error('Error quoting a checkout:', error);
    return jsonError('No se pudo calcular tu total. Intenta de nuevo.', 500);
  }
}
