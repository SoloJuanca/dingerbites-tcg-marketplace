import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { listVendors } from '../../../../lib/db/vendors';
import { listAllOrders } from '../../../../lib/db/orders';
import { listRecentSyncEvents } from '../../../../lib/db/syncEvents';

export async function GET(request) {
  const user = await authenticateAdmin(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') || 'overview';

  if (type === 'vendors') {
    const vendors = await listVendors({});
    return NextResponse.json({ vendors });
  }
  if (type === 'orders') {
    const orders = await listAllOrders({});
    return NextResponse.json({ orders });
  }
  if (type === 'sync') {
    const events = await listRecentSyncEvents({});
    return NextResponse.json({ events });
  }

  const [vendors, orders, events] = await Promise.all([
    listVendors({ limit: 10 }),
    listAllOrders({ limit: 10 }),
    listRecentSyncEvents({ limit: 10 })
  ]);

  return NextResponse.json({ vendors, orders, syncEvents: events });
}
