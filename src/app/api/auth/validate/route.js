import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { getVendorByUserId } from '../../../../lib/db/vendors';

export async function GET(request) {
  const user = await authenticateUser(request);
  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  let vendor = null;
  if (user.role === 'vendor' || user.role === 'admin' || user.role === 'superadmin') {
    vendor = await getVendorByUserId(user.id);
  }

  return NextResponse.json({ user, vendor });
}
