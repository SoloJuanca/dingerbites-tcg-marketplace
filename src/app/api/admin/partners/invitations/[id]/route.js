import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../../lib/auth';
import { cancelInvitation } from '../../../../../../lib/db/partners';
import { jsonError } from '../../../../../../lib/security';

// DELETE /api/admin/partners/invitations/:id
export async function DELETE(request, { params }) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    return (await cancelInvitation((await params).id))
      ? NextResponse.json({ success: true })
      : jsonError('La invitación ya fue aceptada o cancelada', 404);
  } catch (error) {
    console.error('Error cancelling an invitation:', error);
    return jsonError('No se pudo cancelar la invitación', 500);
  }
}
