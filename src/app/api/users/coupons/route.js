import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { listCouponsForUser } from '../../../../lib/db/coupons';

// GET /api/users/coupons - Get authenticated user's coupons
export async function GET(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    const coupons = await listCouponsForUser(user.id, user.email);
    return NextResponse.json({ coupons });
  } catch (error) {
    console.error('Error fetching user coupons:', error);
    return NextResponse.json({ error: 'Error al obtener cupones' }, { status: 500 });
  }
}
