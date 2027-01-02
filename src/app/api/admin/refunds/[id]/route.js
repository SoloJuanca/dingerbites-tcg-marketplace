import { NextResponse } from 'next/server';
import { logSecurityEvent } from '../../../../../lib/auditLog';
import { authenticateAdmin } from '../../../../../lib/auth';
import { setRefundStatus } from '../../../../../lib/db/payments';
import { sendRefund } from '../../../../../lib/payments';
import { jsonError } from '../../../../../lib/security';

// PATCH /api/admin/refunds/[id] - { action: 'done' | 'retry' }
export async function PATCH(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401);
    const { action } = (await request.json().catch(() => null)) || {};
    if (!['done', 'retry'].includes(action)) return jsonError('Acción inválida', 400);
    const { id } = await params;
    const refund = action === 'done'
      ? await setRefundStatus(id, 'done', null, ['manual', 'failed', 'unconfirmed'])
      : await sendRefund(id, { retry: true });
    await logSecurityEvent({
      event_type: 'REFUND_RESOLVED', result: refund?.status || 'rejected', actor_user_id: admin.id, actor_email: admin.email,
      details: { refund_id: id, action }
    });
    if (!refund) return jsonError('Este reembolso no se puede mover ahora. Espera 2 minutos y actualiza.', 409);
    return NextResponse.json({ status: refund.status });
  } catch (error) {
    console.error('Error resolving a refund:', error);
    return jsonError('No se pudo guardar', 500);
  }
}
