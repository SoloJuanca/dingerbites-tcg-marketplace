import { NextResponse, after } from 'next/server';
import { hashPassword, generateToken } from '../../../../lib/auth';
import { withTransaction } from '../../../../lib/db/index';
import { createUser, getUserByEmail, getUserById } from '../../../../lib/db/users';
import { becomeVendor } from '../../../../lib/db/vendors';
import { isHoneypotFilled, isHumanRequest, isValidPersonName } from '../../../../lib/botProtection';
import { issueVerificationEmail } from '../../../../lib/emailVerification';
import { HOUR_MS, consumeRateLimits } from '../../../../lib/persistentRateLimit';
import { requireSecret } from '../../../../lib/secrets';
import { getRequestMeta, jsonError, normalizeEmail } from '../../../../lib/security';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  try {
    requireSecret('JWT_SECRET'); // Before creating an account that could not get a session.
    const { ip } = getRequestMeta(request);
    const body = await request.json().catch(() => null);
    const { password, firstName, lastName, phone, termsAccepted, registerAsVendor } = body || {};
    const email = typeof body?.email === 'string' ? normalizeEmail(body.email) : '';

    if (!email || !password || !firstName || !lastName) return jsonError('Campos requeridos incompletos', 400);
    if (isHoneypotFilled(body)) return jsonError('No se pudo crear la cuenta', 400);
    if (termsAccepted !== true) return jsonError('Debes aceptar los términos', 400);
    if (email.length > 254 || !EMAIL_REGEX.test(email)) return jsonError('Escribe un correo válido', 400);
    if (typeof password !== 'string' || password.length < 8) {
      return jsonError('La contraseña debe tener al menos 8 caracteres', 400);
    }
    if (!isValidPersonName(firstName) || !isValidPersonName(lastName)) {
      return jsonError('Escribe tu nombre y apellido sin enlaces ni símbolos', 400);
    }
    if (!(await isHumanRequest(body.turnstileToken, ip, 'signup'))) {
      return jsonError('No pudimos comprobar que eres una persona. Intenta de nuevo.', 403, 'BOT_CHECK_FAILED');
    }
    const perIp = await consumeRateLimits([{ key: `register:ip:${ip}`, limit: 10, windowMs: HOUR_MS }]);
    if (!perIp.allowed) return jsonError('Demasiados intentos. Intenta de nuevo más tarde.', 429, 'RATE_LIMITED');

    if (await getUserByEmail(email)) return jsonError('Ya existe una cuenta con este email', 409);

    const passwordHash = await hashPassword(password);
    const created = await withTransaction(async (client) => {
      const user = await createUser(
        {
          email,
          password_hash: passwordHash,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone ? String(phone).slice(0, 30) : null,
          terms_accepted_at: new Date().toISOString()
        },
        client
      );
      if (registerAsVendor === true) await becomeVendor(user, client);
      return user;
    });

    const user = await getUserById(created.id);
    if (registerAsVendor === true) {
      after(() => issueVerificationEmail(user).catch((error) => console.error('Verification email failed:', error)));
    }
    return NextResponse.json({ user, token: generateToken(user), message: 'Registro exitoso' }, { status: 201 });
  } catch (error) {
    if (error.code === '23505') return jsonError('Ya existe una cuenta con este email', 409);
    console.error('Register error:', error);
    return jsonError('Error al registrar', 500);
  }
}
