import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { createCoupon, listCoupons } from '../../../../lib/db/coupons';
import { CouponValidationError } from '../../../../lib/coupons';
import { jsonError } from '../../../../lib/security';

// GET /api/admin/coupons?q&active&scope_type
export async function GET(request) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401, 'UNAUTHORIZED');
    const coupons = await listCoupons(Object.fromEntries(new URL(request.url).searchParams));
    return NextResponse.json({ success: true, coupons });
  } catch (error) {
    console.error('Error listing coupons:', error);
    return jsonError('No se pudieron cargar los cupones', 500, 'COUPONS_LIST_FAILED');
  }
}

export async function POST(request) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401, 'UNAUTHORIZED');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return jsonError('Datos inválidos', 400, 'INVALID_BODY');

    const coupon = await createCoupon({ ...body, source: 'ADMIN' }, admin.id);
    return NextResponse.json({ success: true, coupon }, { status: 201 });
  } catch (error) {
    if (error instanceof CouponValidationError) return jsonError(error.message, 400, 'COUPON_INVALID');
    console.error('Error creating coupon:', error);
    return jsonError('No se pudo crear el cupón', 500, 'COUPON_CREATE_FAILED');
  }
}
