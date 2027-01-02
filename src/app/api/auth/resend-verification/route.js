import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { issueVerificationEmail } from '../../../../lib/emailVerification';
import { jsonError } from '../../../../lib/security';

// POST /api/auth/resend-verification - Sends a new link to the signed-in account, never to another one.
export async function POST(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return jsonError('Inicia sesión para confirmar tu correo', 401);
    if (user.is_verified) return NextResponse.json({ message: 'Tu correo ya está confirmado' });

    const result = await issueVerificationEmail(user);
    if (result === 'limited') return jsonError('Ya enviamos varios enlaces. Intenta de nuevo más tarde.', 429);
    if (result === 'failed') return jsonError('No pudimos enviar el correo. Intenta de nuevo más tarde.', 502);
    return NextResponse.json({ message: `Enviamos un enlace a ${user.email}. Vence en 24 horas.` });
  } catch (error) {
    console.error('Error resending verification email:', error);
    return jsonError('No pudimos enviar el correo', 500);
  }
}
