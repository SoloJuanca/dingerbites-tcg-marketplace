import { NextResponse } from 'next/server';
import { comparePassword, generateToken } from '../../../../lib/auth';
import { getUserByEmail, updateUser } from '../../../../lib/db/users';
import { logSecurityEvent } from '../../../../lib/auditLog';
import { reserveLoginAttempt } from '../../../../lib/loginProtection';
import { checkRateLimit } from '../../../../lib/rateLimit';
import { getRequestMeta, jsonError, normalizeEmail } from '../../../../lib/security';

// Hash of a random password: without an account the answer takes the same time.
const DUMMY_PASSWORD_HASH = '$2a$12$2WvCyiWUVuljzrTynEDtcu.m5FA0.iw/sEeQI9SSNfuyP.UjvFBhG';

const TOO_MANY_ATTEMPTS = 'Demasiados intentos. Espera un momento o recupera tu contraseña.';
const BLOCKED_ATTEMPTS = {
  BOT_CHECK_REQUIRED: ['Por seguridad, completa la comprobación y vuelve a iniciar sesión.', 403],
  BOT_CHECK_FAILED: ['No pudimos comprobar que eres una persona. Intenta de nuevo.', 403],
  RATE_LIMITED: [TOO_MANY_ATTEMPTS, 429]
};

export async function POST(request) {
  try {
    const { ip, userAgent, requestId } = getRequestMeta(request);
    const body = await request.json().catch(() => null);
    const { password, turnstileToken } = body || {};
    const email = typeof body?.email === 'string' ? normalizeEmail(body.email) : '';

    // Cheap brake in memory before using Turnstile or the database.
    const burst = checkRateLimit({ routeKey: 'auth:login', ip, email: email || null, limit: 8 });
    if (!burst.allowed) return jsonError(TOO_MANY_ATTEMPTS, 429, 'RATE_LIMITED');
    if (!email || typeof password !== 'string' || !password) {
      return jsonError('Email y contraseña requeridos', 400);
    }

    const logAttempt = (result, user, reason) =>
      logSecurityEvent({
        event_type: 'AUTH_LOGIN',
        result,
        actor_user_id: user?.id,
        actor_email: email,
        ip,
        user_agent: userAgent,
        request_id: requestId,
        details: reason ? { reason } : null
      });

    const attempt = await reserveLoginAttempt({ email, ip, turnstileToken });
    if (!attempt.allowed) {
      await logAttempt('rejected', null, attempt.reason);
      const [message, status] = BLOCKED_ATTEMPTS[attempt.reason];
      return jsonError(message, status, attempt.reason);
    }

    const user = await getUserByEmail(email);
    const valid = await comparePassword(password, user?.password_hash || DUMMY_PASSWORD_HASH);
    if (!valid || !user?.is_active) {
      await logAttempt('rejected', user, !user ? 'USER_NOT_FOUND' : valid ? 'ACCOUNT_INACTIVE' : 'INVALID_PASSWORD');
      return jsonError('Credenciales inválidas', 401);
    }

    await attempt.onSuccess();
    await updateUser(user.id, { last_login_at: new Date().toISOString() });
    const { password_hash, ...safeUser } = user;
    const token = generateToken(safeUser);
    await logAttempt('success', user);

    return NextResponse.json({ user: safeUser, token, message: 'Login exitoso' });
  } catch (error) {
    console.error('Login error:', error);
    return jsonError('Error al iniciar sesión', 500);
  }
}
