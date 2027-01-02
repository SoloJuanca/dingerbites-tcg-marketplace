import { NextResponse, after } from 'next/server';
import { authenticateUser } from '../../../lib/auth';
import { CheckoutError, normalizeContact, startCheckout } from '../../../lib/checkout';
import { OpenpayError, isOpenpayConfigured } from '../../../lib/openpay';
import { expirePayments } from '../../../lib/payments';
import { HOUR_MS, consumeRateLimits } from '../../../lib/persistentRateLimit';
import { getClientIp, jsonError } from '../../../lib/security';

export const maxDuration = 60;

// POST /api/checkout - Saves the order and returns where to pay
export async function POST(request) {
  try {
    if (!isOpenpayConfigured()) return jsonError('Los pagos todavía no están habilitados', 503);
    // Each order keeps cards aside, so nobody may open many without paying.
    const { allowed } = await consumeRateLimits([{ key: `checkout:${getClientIp(request)}`, limit: 15, windowMs: HOUR_MS }]);
    if (!allowed) return jsonError('Demasiados intentos. Espera un poco.', 429);

    const user = await authenticateUser(request);
    const body = (await request.json().catch(() => null)) || {};
    const contact = normalizeContact(body);
    // Cards kept for orders that nobody paid go back on sale without waiting for the daily task.
    after(() => expirePayments(5).catch((error) => console.error('Error expiring payments:', error)));
    return NextResponse.json(await startCheckout({
      items: body.items,
      contact,
      method: body.method,
      expectedTotal: body.expected_total,
      user,
      baseUrl: (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, '')
    }));
  } catch (error) {
    if (error instanceof CheckoutError) return jsonError(error.message, error.status);
    console.error('Error starting a checkout:', error);
    return error instanceof OpenpayError
      ? jsonError('Openpay no pudo abrir el pago. No se te cobró nada; intenta de nuevo.', 502)
      : jsonError('No se pudo iniciar el pago. No se te cobró nada.', 500);
  }
}
