import { NextResponse } from 'next/server';
import { authenticateVendor } from '../../../../lib/auth';
import {
  getVendorByUserId, updateVendor, updateApplication, canVendorPublish
} from '../../../../lib/db/vendors';
import { createConnectAccount, createAccountLink, refreshConnectAccountStatus } from '../../../../lib/stripeConnect';
import { isStripeConfigured } from '../../../../lib/stripeServer';
import { jsonError } from '../../../../lib/security';
import {
  EDITABLE_STATUSES, ValidationError, getRequirements, normalizeApplication, normalizeShipFrom
} from '../../../../lib/vendorApplication';

const toResponse = (vendor, user) => ({
  vendor,
  requirements: vendor.is_platform ? [] : getRequirements(vendor, user),
  canEdit: EDITABLE_STATUSES.includes(vendor.status),
  canPublish: canVendorPublish(vendor)
});

export async function GET(request) {
  const user = await authenticateVendor(request);
  if (!user) return jsonError('No autorizado', 401);

  let vendor = await getVendorByUserId(user.id);
  if (!vendor) return jsonError('Vendedor no encontrado', 404);

  if (vendor.stripe_account_id) {
    try {
      vendor = await updateVendor(vendor.id, await refreshConnectAccountStatus(vendor.stripe_account_id));
    } catch (error) {
      // The last known status is still good enough to show the panel.
      console.error('Could not refresh the Stripe account:', error.message);
    }
  }
  return NextResponse.json(toResponse(vendor, user));
}

// PATCH /api/vendor/profile - The address can change at any time; the rest, only before the review.
export async function PATCH(request) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    let vendor = await getVendorByUserId(user.id);
    if (!vendor) return jsonError('Vendedor no encontrado', 404);

    const body = (await request.json().catch(() => null)) || {};
    const changes = normalizeApplication(body);
    const shipFrom = body.ship_from === undefined ? undefined : normalizeShipFrom(body.ship_from);

    if (Object.keys(changes).length > 0) {
      vendor = await updateApplication(vendor.id, changes);
      if (!vendor) return jsonError('Tu solicitud ya se envió. Escríbenos para cambiar estos datos.', 409);
    }
    if (shipFrom) vendor = await updateVendor(vendor.id, { ship_from: shipFrom });
    return NextResponse.json(toResponse(vendor, user));
  } catch (error) {
    if (error instanceof ValidationError) return jsonError(error.message, 400);
    console.error('Error saving the seller profile:', error);
    return jsonError('No se pudo guardar', 500);
  }
}

// POST /api/vendor/profile - Opens the Stripe verification
export async function POST(request) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    if (!isStripeConfigured()) return jsonError('Stripe todavía no está configurado', 503);

    let vendor = await getVendorByUserId(user.id);
    if (!vendor || vendor.is_platform) return jsonError('Vendedor no encontrado', 404);
    if (!user.is_verified) return jsonError('Confirma tu correo antes de continuar con Stripe', 403);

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
  } catch (error) {
    console.error('Error opening the Stripe verification:', error);
    return jsonError('No se pudo abrir Stripe. Intenta de nuevo.', 502);
  }
}
