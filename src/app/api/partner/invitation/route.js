import { NextResponse } from 'next/server';
import { authenticateUser, hashPassword } from '../../../../lib/auth';
import { isValidPersonName } from '../../../../lib/botProtection';
import { acceptInvitation, getInvitationByToken } from '../../../../lib/db/partners';
import { HOUR_MS, consumeRateLimits } from '../../../../lib/persistentRateLimit';
import { getRequestMeta, jsonError } from '../../../../lib/security';
import { ValidationError } from '../../../../lib/vendorApplication';

const INVALID = 'La invitación no es válida, ya se usó o venció. Pide una nueva.';

async function isAllowed(request) {
  const { ip } = getRequestMeta(request);
  return (await consumeRateLimits([{ key: `partner-invitation:ip:${ip}`, limit: 60, windowMs: HOUR_MS }])).allowed;
}

// GET /api/partner/invitation?token=
export async function GET(request) {
  try {
    if (!(await isAllowed(request))) return jsonError('Demasiados intentos. Intenta más tarde.', 429);
    const token = new URL(request.url).searchParams.get('token');
    const invitation = token && (await getInvitationByToken(token));
    return invitation ? NextResponse.json({ invitation }) : jsonError(INVALID, 404);
  } catch (error) {
    console.error('Error reading an invitation:', error);
    return jsonError('No se pudo abrir la invitación', 500);
  }
}

// POST /api/partner/invitation - { token } when signed in, or also the data of a new account
export async function POST(request) {
  try {
    if (!(await isAllowed(request))) return jsonError('Demasiados intentos. Intenta más tarde.', 429);
    const body = await request.json().catch(() => null);
    const invitation = typeof body?.token === 'string' ? await getInvitationByToken(body.token) : null;
    if (!invitation) return jsonError(INVALID, 404);

    const user = await authenticateUser(request);
    if (!user && invitation.has_account) return jsonError('Inicia sesión para aceptar la invitación', 401);

    let newAccount = null;
    if (!user) {
      const { firstName, lastName, password, termsAccepted } = body;
      if (!isValidPersonName(firstName) || !isValidPersonName(lastName)) {
        return jsonError('Escribe tu nombre y apellido sin enlaces ni símbolos', 400);
      }
      if (typeof password !== 'string' || password.length < 8) {
        return jsonError('La contraseña debe tener al menos 8 caracteres', 400);
      }
      if (termsAccepted !== true) return jsonError('Debes aceptar los términos', 400);
      newAccount = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        password_hash: await hashPassword(password),
        terms_accepted_at: new Date().toISOString()
      };
    }

    const partner = await acceptInvitation(body.token, { user, newAccount });
    return partner ? NextResponse.json({ slug: partner.slug }, { status: 201 }) : jsonError(INVALID, 404);
  } catch (error) {
    if (error instanceof ValidationError) return jsonError(error.message, 403);
    // The account or the partner was created a moment ago, from another tab.
    if (error.code === '23505') return jsonError('Esa cuenta ya existe. Inicia sesión y abre de nuevo el enlace.', 409);
    console.error('Error accepting an invitation:', error);
    return jsonError('No se pudo aceptar la invitación', 500);
  }
}
