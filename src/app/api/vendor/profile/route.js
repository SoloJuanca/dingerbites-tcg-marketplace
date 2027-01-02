import { NextResponse } from 'next/server';
import { authenticateVendor } from '../../../../lib/auth';
import {
  getVendorByUserId, updateVendor, updateApplication, canVendorPublish
} from '../../../../lib/db/vendors';
import { getBankAccount } from '../../../../lib/db/payouts';
import { jsonError } from '../../../../lib/security';
import {
  EDITABLE_STATUSES, ValidationError, getRequirements, normalizeApplication, normalizeShipFrom
} from '../../../../lib/vendorApplication';

const toResponse = async (vendor, user) => ({
  vendor,
  requirements: vendor.is_platform ? [] : getRequirements(vendor, user, await getBankAccount(vendor.id)),
  canEdit: EDITABLE_STATUSES.includes(vendor.status),
  canPublish: canVendorPublish(vendor)
});

export async function GET(request) {
  const user = await authenticateVendor(request);
  if (!user) return jsonError('No autorizado', 401);

  const vendor = await getVendorByUserId(user.id);
  if (!vendor) return jsonError('Vendedor no encontrado', 404);
  return NextResponse.json(await toResponse(vendor, user));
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
    return NextResponse.json(await toResponse(vendor, user));
  } catch (error) {
    if (error instanceof ValidationError) return jsonError(error.message, 400);
    console.error('Error saving the seller profile:', error);
    return jsonError('No se pudo guardar', 500);
  }
}
