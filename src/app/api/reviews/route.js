import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../lib/auth';
import { listCardReviews, createCardReview } from '../../../lib/db/reviews';

// GET /api/reviews?productId=<card id>
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const result = await listCardReviews({
      cardId: searchParams.get('productId'),
      rating: searchParams.get('rating'),
      page: searchParams.get('page'),
      limit: searchParams.get('limit')
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error fetching reviews:', error);
    return NextResponse.json({ error: 'No se pudieron cargar las reseñas' }, { status: 500 });
  }
}

// POST /api/reviews - The author is always the signed-in user
export async function POST(request) {
  try {
    const user = await authenticateUser(request);
    if (!user) return NextResponse.json({ error: 'Inicia sesión para reseñar' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ error: 'La calificación debe ser entre 1 y 5' }, { status: 400 });
    }

    const review = await createCardReview({
      cardId: body.productId,
      userId: user.id,
      rating,
      title: body.title,
      comment: body.comment
    });
    if (review === 'not_found') {
      return NextResponse.json({ error: 'Carta no encontrada' }, { status: 404 });
    }
    if (review === 'exists') {
      return NextResponse.json({ error: 'Ya reseñaste esta carta' }, { status: 409 });
    }
    return NextResponse.json({ success: true, review }, { status: 201 });
  } catch (error) {
    console.error('Error creating review:', error);
    return NextResponse.json({ error: 'No se pudo guardar la reseña' }, { status: 500 });
  }
}
