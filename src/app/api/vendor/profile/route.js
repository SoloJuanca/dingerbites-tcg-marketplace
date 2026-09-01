import { NextResponse } from 'next/server';
import { authenticateVendor } from '../../../../lib/auth';
import { getVendorByUserId, updateVendor, canVendorPublish } from '../../../../lib/db/vendors';
import {
  createConnectAccount,
  createAccountLink,
  refreshConnectAccountStatus
} from '../../../../lib/stripeConnect';

export async function GET(request) {
  const user = await authenticateVendor(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const vendor = await getVendorByUserId(user.id);
  if (!vendor) return NextResponse.json({ error: 'Vendedor no encontrado' }, { status: 404 });

  if (vendor.stripe_account_id) {
    const status = await refreshConnectAccountStatus(vendor.stripe_account_id);
    await updateVendor(vendor.id, status);
    vendor.charges_enabled = status.charges_enabled;
    vendor.payouts_enabled = status.payouts_enabled;
    vendor.details_submitted = status.details_submitted;
  }

  return NextResponse.json({
    vendor,
    canPublish: canVendorPublish(vendor)
  });
}

export async function PATCH(request) {
  const user = await authenticateVendor(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const vendor = await getVendorByUserId(user.id);
  if (!vendor || vendor.is_platform) {
    return NextResponse.json({ error: 'Vendedor no encontrado' }, { status: 404 });
  }

  const body = await request.json();
  const updated = await updateVendor(vendor.id, {
    display_name: body.display_name,
    rfc: body.rfc,
    fiscal_name: body.fiscal_name,
    fiscal_address: body.fiscal_address,
    ship_from: body.ship_from
  });

  if (updated.charges_enabled && updated.details_submitted && updated.ship_from) {
    await updateVendor(updated.id, { status: 'active' });
    updated.status = 'active';
  }

  return NextResponse.json({ vendor: updated, canPublish: canVendorPublish(updated) });
}

export async function POST(request) {
  const user = await authenticateVendor(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  let vendor = await getVendorByUserId(user.id);
  if (!vendor) return NextResponse.json({ error: 'Vendedor no encontrado' }, { status: 404 });

  if (!vendor.stripe_account_id) {
    const account = await createConnectAccount({ email: user.email, vendorId: vendor.id });
    vendor = await updateVendor(vendor.id, { stripe_account_id: account.id });
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3001';
  const link = await createAccountLink({
    accountId: vendor.stripe_account_id,
    refreshUrl: `${baseUrl}/vendor/onboarding?refresh=1`,
    returnUrl: `${baseUrl}/vendor/onboarding?success=1`
  });

  return NextResponse.json({ url: link.url });
}
