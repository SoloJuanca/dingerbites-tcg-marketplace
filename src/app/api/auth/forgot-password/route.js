import { NextResponse } from 'next/server';
import { randomBytes, createHash } from 'crypto';
import { getUserByEmail, setPasswordResetToken } from '../../../../lib/db/users';
import { sendPasswordResetEmail } from '../../../../lib/emailService';
import { getRequestMeta, normalizeEmail } from '../../../../lib/security';
import { checkRateLimit } from '../../../../lib/rateLimit';
import { canonicalEmail, isHoneypotFilled, isHumanRequest } from '../../../../lib/botProtection';
import { DAY_MS, HOUR_MS, consumeRateLimits } from '../../../../lib/persistentRateLimit';
import { logSecurityEvent } from '../../../../lib/auditLog';

const RESET_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

const GENERIC_RESPONSE = {
  message:
    'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña.'
};

// POST /api/auth/forgot-password - Solicitar enlace de recuperación
export async function POST(request) {
  const requestMeta = getRequestMeta(request);

  try {
    const body = await request.json();
    const normalizedEmail = normalizeEmail(body?.email);

    const rateLimitResult = checkRateLimit({
      routeKey: 'auth:forgot-password',
      ip: requestMeta.ip,
      email: normalizedEmail || null,
      limit: 5,
      windowMs: 60 * 1000
    });
    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas solicitudes. Intenta de nuevo más tarde.' },
        { status: 429 }
      );
    }

    if (!normalizedEmail) {
      return NextResponse.json(
        { error: 'El correo es requerido' },
        { status: 400 }
      );
    }

    if (isHoneypotFilled(body)) return NextResponse.json(GENERIC_RESPONSE);

    if (!(await isHumanRequest(body.turnstileToken, requestMeta.ip, 'password-reset'))) {
      return NextResponse.json(
        { error: 'No pudimos comprobar que eres una persona. Intenta de nuevo.', code: 'BOT_CHECK_FAILED' },
        { status: 403 }
      );
    }

    // Se cuentan igual exista o no la cuenta, para no revelar qué correos están registrados.
    const requestLimit = await consumeRateLimits([
      { key: `password-reset:ip:${requestMeta.ip}`, limit: 10, windowMs: HOUR_MS },
      { key: `password-reset:to:${canonicalEmail(normalizedEmail)}`, limit: 3, windowMs: HOUR_MS }
    ]);
    if (!requestLimit.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas solicitudes. Intenta de nuevo más tarde.' },
        { status: 429 }
      );
    }

    const user = await getUserByEmail(normalizedEmail);

    // Tope total de envíos: cuida la cuota diaria de correos, que también usan los pedidos.
    const canSend = user?.is_active && (await consumeRateLimits([
      { key: 'password-reset:hour', limit: 20, windowMs: HOUR_MS },
      { key: 'password-reset:day', limit: 60, windowMs: DAY_MS }
    ])).allowed;

    if (canSend) {
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();

      await setPasswordResetToken(user.id, { tokenHash, expiresAt });

      const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
      const resetUrl = `${baseUrl}/auth/reset-password?token=${rawToken}`;

      const emailResult = await sendPasswordResetEmail({
        email: user.email,
        name: user.first_name,
        resetUrl
      });

      await logSecurityEvent({
        event_type: 'AUTH_PASSWORD_RESET_REQUEST',
        result: emailResult?.success ? 'success' : 'error',
        actor_user_id: user.id,
        actor_email: normalizedEmail,
        ip: requestMeta.ip,
        user_agent: requestMeta.userAgent,
        request_id: requestMeta.requestId,
        details: emailResult?.success ? {} : { reason: 'EMAIL_SEND_FAILED' }
      });
    } else {
      await logSecurityEvent({
        event_type: 'AUTH_PASSWORD_RESET_REQUEST',
        result: 'rejected',
        actor_email: normalizedEmail,
        ip: requestMeta.ip,
        user_agent: requestMeta.userAgent,
        request_id: requestMeta.requestId,
        details: {
          reason: !user ? 'USER_NOT_FOUND' : user.is_active ? 'EMAIL_BUDGET_EXHAUSTED' : 'ACCOUNT_INACTIVE'
        }
      });
    }

    // Respuesta genérica para evitar enumeración de usuarios
    return NextResponse.json(GENERIC_RESPONSE);
  } catch (error) {
    console.error('Error requesting password reset:', error);
    // También respuesta genérica ante error interno
    return NextResponse.json(GENERIC_RESPONSE);
  }
}
