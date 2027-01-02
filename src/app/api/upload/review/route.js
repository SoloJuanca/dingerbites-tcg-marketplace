import { NextResponse } from 'next/server';
import { uploadImage, validateImageFile } from '../../../../lib/blobStorage';
import { HOUR_MS, consumeRateLimits } from '../../../../lib/persistentRateLimit';
import { getClientIp } from '../../../../lib/security';

// POST /api/upload/review - Public upload for review images (no auth)
export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!file) {
      return NextResponse.json(
        { error: 'No se envió ninguna imagen' },
        { status: 400 }
      );
    }

    const validation = validateImageFile(file, 3, ['image/jpeg', 'image/png', 'image/webp']);
    if (!validation.isValid) {
      return NextResponse.json(
        { error: validation.errors?.[0] || 'Archivo no válido' },
        { status: 400 }
      );
    }

    const budget = await consumeRateLimits([
      { key: `review-upload:ip:${getClientIp(request)}`, limit: 20, windowMs: HOUR_MS }
    ]);
    if (!budget.allowed) {
      return NextResponse.json({ error: 'Demasiadas imágenes. Intenta más tarde.' }, { status: 429 });
    }

    const result = await uploadImage(file, 'reviews', { requireImage: true });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || 'Error al subir la imagen' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      url: result.url,
      message: 'Imagen subida correctamente'
    });
  } catch (error) {
    console.error('Error uploading review image:', error);
    return NextResponse.json(
      { error: 'Error al subir la imagen' },
      { status: 500 }
    );
  }
}
