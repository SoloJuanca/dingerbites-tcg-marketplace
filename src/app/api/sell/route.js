import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../lib/auth';
import { withTransaction } from '../../../lib/db/index';
import { becomeVendor } from '../../../lib/db/vendors';
import { jsonError } from '../../../lib/security';

// POST /api/sell - An existing account starts its seller application. It still has to be approved.
export async function POST(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return jsonError('Inicia sesión para vender', 401);
    await withTransaction((client) => becomeVendor(user, client));
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error('Error starting a seller application:', error);
    return jsonError('No se pudo iniciar tu solicitud', 500);
  }
}
