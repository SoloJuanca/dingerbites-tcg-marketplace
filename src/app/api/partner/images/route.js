import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { uploadImage, validateImageFile } from '../../../../lib/blobStorage';
import { withPartner } from '../../../../lib/partners/withPartner';
import { DAY_MS, consumeRateLimits } from '../../../../lib/persistentRateLimit';
import { jsonError } from '../../../../lib/security';

// POST /api/partner/images - form-data with "file"; the address is saved later with the profile or the post
export const POST = withPartner(async (request, { partner }) => {
  const file = (await request.formData()).get('file');
  if (!file || typeof file === 'string') return jsonError('No se envió ninguna imagen', 400);
  const { isValid, errors } = validateImageFile(file, 4);
  if (!isValid) return jsonError(errors[0], 400);

  const budget = await consumeRateLimits([{ key: `partner-images:${partner.id}`, limit: 100, windowMs: DAY_MS }]);
  if (!budget.allowed) return jsonError('Subiste muchas imágenes hoy. Intenta mañana.', 429);

  const named = new File([file], `${randomUUID()}.jpg`, { type: file.type });
  const result = await uploadImage(named, `partners/${partner.id}`, { requireImage: true });
  if (!result.success) return result.invalid ? jsonError(result.error, 400) : jsonError('No se pudo subir la imagen', 500);
  return NextResponse.json({ url: result.url }, { status: 201 });
}, 'No se pudo subir la imagen');
