import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { setPartnerActive } from '../../../../../lib/db/partners';
import { jsonError } from '../../../../../lib/security';

// PATCH /api/admin/partners/:id - { is_active }
export async function PATCH(request, { params }) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const body = await request.json().catch(() => null);
    if (typeof body?.is_active !== 'boolean') return jsonError('Acción inválida', 400);
    return (await setPartnerActive((await params).id, body.is_active))
      ? NextResponse.json({ success: true })
      : jsonError('Partner no encontrado', 404);
  } catch (error) {
    console.error('Error updating a partner:', error);
    return jsonError('No se pudo guardar el cambio', 500);
  }
}
