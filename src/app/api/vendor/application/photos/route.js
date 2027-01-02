import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { authenticateVendor } from '../../../../../lib/auth';
import { deleteImage, uploadImage, validateImageFile } from '../../../../../lib/blobStorage';
import { addInventoryPhoto, getVendorByUserId, removeInventoryPhoto } from '../../../../../lib/db/vendors';
import { HOUR_MS, consumeRateLimits } from '../../../../../lib/persistentRateLimit';
import { jsonError } from '../../../../../lib/security';
import { EDITABLE_STATUSES, MAX_PHOTOS } from '../../../../../lib/vendorApplication';

const FULL = `Puedes subir hasta ${MAX_PHOTOS} fotos antes de enviar tu solicitud`;

// POST /api/vendor/application/photos - form-data with "file"
export async function POST(request) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    const vendor = await getVendorByUserId(user.id);
    if (!vendor) return jsonError('Vendedor no encontrado', 404);
    if (!EDITABLE_STATUSES.includes(vendor.status) || vendor.inventory_photos.length >= MAX_PHOTOS) {
      return jsonError(FULL, 409);
    }

    const file = (await request.formData()).get('file');
    if (!file || typeof file === 'string') return jsonError('No se envió ninguna imagen', 400);
    const { isValid, errors } = validateImageFile(file, 4);
    if (!isValid) return jsonError(errors[0], 400);

    const budget = await consumeRateLimits([{ key: `vendor-photos:${vendor.id}`, limit: 30, windowMs: HOUR_MS }]);
    if (!budget.allowed) return jsonError('Demasiadas fotos en poco tiempo. Intenta más tarde.', 429);

    const named = new File([file], `${randomUUID()}.jpg`, { type: file.type });
    const result = await uploadImage(named, `vendor-applications/${vendor.id}`, { requireImage: true });
    if (!result.success) {
      return result.invalid ? jsonError(result.error, 400) : jsonError('No se pudo subir la foto', 500);
    }

    const updated = await addInventoryPhoto(vendor.id, result.url, MAX_PHOTOS);
    if (!updated) {
      await deleteImage(result.url);
      return jsonError(FULL, 409);
    }
    return NextResponse.json({ inventory_photos: updated.inventory_photos }, { status: 201 });
  } catch (error) {
    console.error('Error uploading an inventory photo:', error);
    return jsonError('No se pudo subir la foto', 500);
  }
}

// DELETE /api/vendor/application/photos?url=...
export async function DELETE(request) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    const vendor = await getVendorByUserId(user.id);
    const url = new URL(request.url).searchParams.get('url');
    // Only a photo of this application matches, so nobody can delete other files.
    const updated = vendor && url && (await removeInventoryPhoto(vendor.id, url));
    if (!updated) return jsonError('Foto no encontrada', 404);
    await deleteImage(url);
    return NextResponse.json({ inventory_photos: updated.inventory_photos });
  } catch (error) {
    console.error('Error deleting an inventory photo:', error);
    return jsonError('No se pudo borrar la foto', 500);
  }
}
