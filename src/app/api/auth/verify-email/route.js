import { NextResponse } from 'next/server';
import { verifyEmailByTokenHash } from '../../../../lib/db/users';
import { hashVerificationToken } from '../../../../lib/emailVerification';
import { checkRateLimit } from '../../../../lib/rateLimit';
import { getRequestMeta, jsonError } from '../../../../lib/security';

// POST /api/auth/verify-email - { token }
// There is no GET on purpose: mail scanners open links and would confirm accounts by themselves.
export async function POST(request) {
  try {
    const { ip } = getRequestMeta(request);
    if (!checkRateLimit({ routeKey: 'auth:verify-email', ip, limit: 20 }).allowed) {
      return jsonError('Demasiados intentos. Intenta de nuevo más tarde.', 429, 'RATE_LIMITED');
    }
    const body = await request.json().catch(() => null);
    const token = String(body?.token || '').trim();
    const user = token && (await verifyEmailByTokenHash(hashVerificationToken(token)));
    if (!user) return jsonError('El enlace no es válido o ya venció', 400, 'INVALID_TOKEN');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error verifying email:', error);
    return jsonError('No se pudo confirmar el correo', 500);
  }
}
