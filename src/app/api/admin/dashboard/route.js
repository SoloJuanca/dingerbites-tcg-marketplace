import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { getDashboard } from '../../../../lib/db/dashboard';
import { listRecentSyncEvents } from '../../../../lib/db/syncEvents';

export async function GET(request) {
  const user = await authenticateAdmin(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') || 'overview';

  if (type === 'sync') {
    const events = await listRecentSyncEvents({});
    return NextResponse.json({ events });
  }

  return NextResponse.json({ data: await getDashboard() });
}
