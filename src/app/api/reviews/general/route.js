import { NextResponse } from 'next/server';
import { withTransaction } from '../../../../lib/db/index';
import {
  listGeneralReviews,
  createGeneralReview,
  getReviewLinkByToken,
  consumeOrderReviewToken
} from '../../../../lib/db/reviews';
import { createFirstReviewCoupon } from '../../../../lib/db/coupons';
import { hashPassword, generateToken } from '../../../../lib/auth';
import { createUser, getUserByEmail } from '../../../../lib/db/users';

// GET /api/reviews/general - List general (in-person) reviews
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page')) || 1;
    const limit = parseInt(searchParams.get('limit')) || 20;

    const result = await listGeneralReviews({ page, limit });
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error fetching general reviews:', error);
    return NextResponse.json(
      { error: 'Failed to fetch reviews' },
      { status: 500 }
    );
  }
}

// POST /api/reviews/general - Create general review
// Supports: token (order, one-time) OR linkToken (admin link, reusable)
// Optional: registerAndClaim { email, password, firstName, lastName } - creates account + 5% coupon (if user doesn't already have FIRST_REVIEW)
export async function POST(request) {
  try {
    const body = await request.json();
    const {
      token,
      linkToken,
      author_name,
      rating,
      comment,
      image_url,
      location,
      registerAndClaim
    } = body;

    if ((!token || !token.trim()) && (!linkToken || !linkToken.trim())) {
      return NextResponse.json(
        { error: 'Enlace no válido. Usa el enlace que te compartió la tienda.' },
        { status: 400 }
      );
    }

    if (!author_name?.trim() || !rating || !comment?.trim()) {
      return NextResponse.json(
        { error: 'Nombre, calificación y comentario son requeridos' },
        { status: 400 }
      );
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: 'La calificación debe ser entre 1 y 5' },
        { status: 400 }
      );
    }

    let reviewLinkId = null;
    let newUser = null;

    // Admin review link (reusable)
    if (linkToken && linkToken.trim()) {
      const link = await getReviewLinkByToken(linkToken.trim());
      if (!link) {
        return NextResponse.json(
          { error: 'Este enlace no es válido.' },
          { status: 400 }
        );
      }
      reviewLinkId = link.id;
    }

    // Register and claim 5% coupon (only when using linkToken)
    if (registerAndClaim && typeof registerAndClaim === 'object' && linkToken) {
      const { email, password, firstName, lastName } = registerAndClaim;
      if (!email || !password || !firstName || !lastName) {
        return NextResponse.json(
          { error: 'Email, contraseña, nombre y apellido son requeridos para crear cuenta.' },
          { status: 400 }
        );
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return NextResponse.json(
          { error: 'Formato de email inválido.' },
          { status: 400 }
        );
      }
      if (password.length < 8) {
        return NextResponse.json(
          { error: 'La contraseña debe tener al menos 8 caracteres.' },
          { status: 400 }
        );
      }
      const existingUser = await getUserByEmail(email);
      if (existingUser) {
        return NextResponse.json(
          { error: 'Ya existe una cuenta con este email. Inicia sesión.' },
          { status: 409 }
        );
      }
      newUser = {
        email,
        password_hash: await hashPassword(password),
        first_name: firstName,
        last_name: lastName
      };
    }

    // Account, coupon, one-time link and review are saved together or not at all.
    const { review, user } = await withTransaction(async (client) => {
      const orderId = token?.trim() ? await consumeOrderReviewToken(client, token.trim()) : null;
      if (token?.trim() && !orderId) return {};

      const createdUser = newUser ? await createUser(newUser, client) : null;
      if (createdUser) await createFirstReviewCoupon(client, createdUser.id);

      const createdReview = await createGeneralReview(client, {
        author_name,
        rating,
        comment,
        image_url,
        location,
        order_id: orderId,
        review_link_id: reviewLinkId,
        user_id: createdUser?.id
      });
      return { review: createdReview, user: createdUser };
    });

    if (!review) {
      return NextResponse.json(
        { error: 'Este enlace no es válido o ya fue utilizado.' },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        review,
        ...(user ? { user, token: generateToken(user), couponAssigned: true } : {}),
        message: user
          ? '¡Gracias! Tu reseña se ha publicado. Tu cupón del 5% está en tu perfil.'
          : '¡Gracias! Tu reseña se ha publicado.'
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating general review:', error);
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Ya existe una cuenta con este email. Inicia sesión.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'No se pudo guardar la reseña' }, { status: 500 });
  }
}
