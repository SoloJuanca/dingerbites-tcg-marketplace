import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { refundSlice } from '../../../../../lib/payments';
import { jsonError } from '../../../../../lib/security';

// POST /api/admin/packages/[id] - { reason }. Cancels a paid package and refunds the buyer.
export async function POST(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401);
    const body = (await request.json().catch(() => null)) || {};
    const reason = String(body.reason || '').trim().slice(0, 300);
    if (!reason) return jsonError('Escribe el motivo: lo verán el comprador y el vendedor', 400);
    const refund = await refundSlice({ sliceId: (await params).id, reason, actorUserId: admin.id });
    return refund ? NextResponse.json({ status: refund.status }) : jsonError('Este paquete no se puede reembolsar', 409);
  } catch (error) {
    console.error('Error refunding a package:', error);
    return jsonError('No se pudo reembolsar', 500);
  }
}
