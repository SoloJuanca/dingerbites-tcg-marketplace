import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { setContentHidden } from '../../../../../lib/db/partners';
import { jsonError } from '../../../../../lib/security';

// PATCH /api/admin/partners/content - { type: 'post' | 'deck', id, hidden }
export async function PATCH(request) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const body = await request.json().catch(() => null);
    if (typeof body?.hidden !== 'boolean') return jsonError('Acción inválida', 400);
    return (await setContentHidden(body.type, body.id, body.hidden))
      ? NextResponse.json({ success: true })
      : jsonError('La publicación ya no existe', 404);
  } catch (error) {
    console.error('Error hiding partner content:', error);
    return jsonError('No se pudo guardar el cambio', 500);
  }
}
