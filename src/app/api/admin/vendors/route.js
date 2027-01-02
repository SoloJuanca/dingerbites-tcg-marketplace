import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { listVendors } from '../../../../lib/db/vendors';
import { jsonError } from '../../../../lib/security';

// GET /api/admin/vendors?status=&page=
export async function GET(request) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const { searchParams } = new URL(request.url);
    return NextResponse.json(
      await listVendors({ status: searchParams.get('status'), page: searchParams.get('page') })
    );
  } catch (error) {
    console.error('Error listing sellers:', error);
    return jsonError('No se pudieron cargar los vendedores', 500);
  }
}
