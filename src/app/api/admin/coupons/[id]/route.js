import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { getCouponById, updateCoupon } from '../../../../../lib/db/coupons';
import { CouponValidationError } from '../../../../../lib/coupons';
import { jsonError } from '../../../../../lib/security';

export async function GET(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401, 'UNAUTHORIZED');
    const { id } = await params;
    const coupon = await getCouponById(id);
    if (!coupon) return jsonError('Cupón no encontrado', 404, 'COUPON_NOT_FOUND');
    return NextResponse.json({ success: true, coupon });
  } catch (error) {
    console.error('Error fetching coupon:', error);
    return jsonError('No se pudo cargar el cupón', 500, 'COUPON_GET_FAILED');
  }
}

export async function PATCH(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401, 'UNAUTHORIZED');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return jsonError('Datos inválidos', 400, 'INVALID_BODY');

    const { id } = await params;
    const coupon = await updateCoupon(id, body, admin.id);
    if (!coupon) return jsonError('Cupón no encontrado', 404, 'COUPON_NOT_FOUND');
    return NextResponse.json({ success: true, coupon });
  } catch (error) {
    if (error instanceof CouponValidationError) return jsonError(error.message, 400, 'COUPON_INVALID');
    console.error('Error updating coupon:', error);
    return jsonError('No se pudo actualizar el cupón', 500, 'COUPON_UPDATE_FAILED');
  }
}
