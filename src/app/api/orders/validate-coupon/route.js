import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { validateCoupon } from '../../../../lib/db/coupons';
import { getRequestMeta, jsonError, normalizeEmail } from '../../../../lib/security';
import { checkRateLimit } from '../../../../lib/rateLimit';
import { logSecurityEvent } from '../../../../lib/auditLog';

// POST /api/orders/validate-coupon - { code, customer_email, items: [{ offer_id, quantity }] }
export async function POST(request) {
  try {
    const meta = getRequestMeta(request);
    const user = await authenticateUser(request);
    const body = await request.json().catch(() => ({}));
    const code = String(body.code || '').trim();
    // A signed-in customer always uses their own email, whatever the form says.
    const email = normalizeEmail(user?.email || body.customer_email);

    const rateLimit = checkRateLimit({
      routeKey: 'orders:validate-coupon',
      ip: meta.ip,
      userId: user?.id || null,
      email: email || null,
      limit: 12,
      windowMs: 60 * 1000
    });
    if (!rateLimit.allowed) {
      return jsonError('Demasiados intentos. Intenta más tarde.', 429, 'RATE_LIMITED', {
        retry_after_ms: rateLimit.retryAfterMs
      });
    }
    if (!code) return jsonError('Código de cupón requerido', 400, 'COUPON_CODE_REQUIRED');
    if (!email) return jsonError('Se requiere correo para validar cupón', 400, 'CUSTOMER_EMAIL_REQUIRED');

    const coupon = await validateCoupon({
      code,
      userId: user?.id || null,
      customerEmail: email,
      lines: Array.isArray(body.items) ? body.items : []
    });

    await logSecurityEvent({
      event_type: 'COUPON_VALIDATE',
      result: coupon ? 'accepted' : 'rejected',
      actor_user_id: user?.id || null,
      actor_email: email,
      ip: meta.ip,
      user_agent: meta.userAgent,
      request_id: meta.requestId,
      details: { code: code.toUpperCase(), discount_amount: coupon?.discount_amount }
    });

    if (!coupon) return jsonError('Cupón no válido, expirado o ya utilizado', 400, 'COUPON_REJECTED');
    return NextResponse.json({
      valid: true,
      coupon: {
        id: coupon.id,
        code: coupon.code,
        type: coupon.discount_type,
        value: coupon.discount_value,
        discount_amount: coupon.discount_amount,
        eligible_subtotal: coupon.eligible_subtotal
      }
    });
  } catch (error) {
    console.error('Error validating coupon:', error);
    return jsonError('Error al validar cupón', 500);
  }
}
