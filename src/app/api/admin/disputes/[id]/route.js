import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { getDisputeById, releaseDispute } from '../../../../../lib/db/orders';
import { refundSlice } from '../../../../../lib/payments';
import { jsonError } from '../../../../../lib/security';

// PATCH /api/admin/disputes/[id] - { action: 'refund' | 'release', notes }
export async function PATCH(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401);
    const body = (await request.json().catch(() => null)) || {};
    const notes = String(body.notes || '').trim().slice(0, 300);
    if (!notes) return jsonError('Escribe el motivo de tu decisión', 400);
    const dispute = await getDisputeById((await params).id);
    if (dispute?.status !== 'open') return jsonError('Este reclamo ya se resolvió', 409);

    if (body.action === 'refund') {
      const refund = await refundSlice({ sliceId: dispute.slice_id, reason: notes, actorUserId: admin.id });
      return refund ? NextResponse.json({ status: refund.status }) : jsonError('Este reclamo ya se resolvió', 409);
    }
    if (body.action === 'release') {
      const released = await releaseDispute(dispute.id, notes);
      return released ? NextResponse.json({ ok: true }) : jsonError('Este reclamo ya se resolvió', 409);
    }
    return jsonError('Acción inválida', 400);
  } catch (error) {
    console.error('Error resolving a dispute:', error);
    return jsonError('No se pudo guardar la decisión', 500);
  }
}
