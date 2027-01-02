import { NextResponse } from 'next/server';
import { authenticateVendor } from '../../../../lib/auth';
import { listVendorSlices } from '../../../../lib/db/orders';
import { getVendorByUserId } from '../../../../lib/db/vendors';
import { isEnviaConfigured } from '../../../../lib/envia';
import { jsonError } from '../../../../lib/security';

export async function GET(request) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    const vendor = await getVendorByUserId(user.id);
    if (!vendor) return jsonError('Vendedor no encontrado', 404);
    return NextResponse.json({ orders: await listVendorSlices(vendor.id), canBuyLabel: isEnviaConfigured() });
  } catch (error) {
    console.error('Error listing the orders of a seller:', error);
    return jsonError('No se pudieron cargar los pedidos', 500);
  }
}
