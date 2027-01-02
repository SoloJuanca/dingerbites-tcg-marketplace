import { NextResponse } from 'next/server';
import { logSecurityEvent } from '../../../../../lib/auditLog';
import { authenticateAdmin } from '../../../../../lib/auth';
import { resolvePayout } from '../../../../../lib/payouts';
import { jsonError } from '../../../../../lib/security';

// PATCH /api/admin/payouts/[id] - { action: 'paid' | 'cancel' | 'retry' }
export async function PATCH(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401);
    const { action } = (await request.json().catch(() => null)) || {};
    if (!['paid', 'cancel', 'retry'].includes(action)) return jsonError('Acción inválida', 400);
    const { id } = await params;
    const problem = await resolvePayout(id, action);
    await logSecurityEvent({
      event_type: 'PAYOUT_RESOLVED', result: problem ? 'rejected' : 'accepted', actor_user_id: admin.id, actor_email: admin.email,
      details: { payout_id: id, action }
    });
    return problem ? jsonError(problem, 409) : NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error resolving a payout:', error);
    return jsonError('No se pudo guardar', 500);
  }
}
