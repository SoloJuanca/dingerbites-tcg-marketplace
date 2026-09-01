import { NextResponse } from 'next/server';
import { authenticateVendor } from '../../../../lib/auth';
import { getVendorByUserId } from '../../../../lib/db/vendors';
import { listOrdersByVendor } from '../../../../lib/db/orders';

export async function GET(request) {
  const user = await authenticateVendor(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const vendor = await getVendorByUserId(user.id);
  if (!vendor) return NextResponse.json({ error: 'Vendedor no encontrado' }, { status: 404 });

  const orders = await listOrdersByVendor(vendor.id);
  return NextResponse.json({ orders });
}
