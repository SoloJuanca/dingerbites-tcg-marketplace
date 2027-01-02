import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { listDisputes } from '../../../../lib/db/orders';
import { jsonError } from '../../../../lib/security';

export async function GET(request) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    return NextResponse.json({ disputes: await listDisputes() });
  } catch (error) {
    console.error('Error listing disputes:', error);
    return jsonError('No se pudieron cargar los reclamos', 500);
  }
}
