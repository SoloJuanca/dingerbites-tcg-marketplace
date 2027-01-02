import { NextResponse, after } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { describeDecision, sendVendorDecisionEmail } from '../../../../../lib/accountEmails';
import { createNotification } from '../../../../../lib/db/notifications';
import { getBankAccount } from '../../../../../lib/db/payouts';
import { getUserById } from '../../../../../lib/db/users';
import { getVendorById, listVendorReviews, reviewVendor } from '../../../../../lib/db/vendors';
import { isSameName } from '../../../../../lib/money';
import { jsonError } from '../../../../../lib/security';
import { REVIEW_ACTIONS, ValidationError, getRequirements, normalizeLimits } from '../../../../../lib/vendorApplication';

async function getDetail(id) {
  const vendor = await getVendorById(id);
  if (!vendor || vendor.is_platform) return null;
  const [user, reviews, bankAccount] = await Promise.all([
    getUserById(vendor.user_id), listVendorReviews(vendor.id), getBankAccount(vendor.id)
  ]);
  return {
    vendor,
    user,
    reviews,
    bankAccount: bankAccount && {
      clabe: bankAccount.clabe,
      holder_name: bankAccount.holder_name,
      matches_fiscal_name: isSameName(bankAccount.holder_name, vendor.fiscal_name)
    },
    requirements: getRequirements(vendor, user, bankAccount)
  };
}

export async function GET(request, { params }) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const detail = await getDetail((await params).id);
    return detail ? NextResponse.json(detail) : jsonError('Vendedor no encontrado', 404);
  } catch (error) {
    console.error('Error loading a seller:', error);
    return jsonError('No se pudo cargar el vendedor', 500);
  }
}

// PATCH /api/admin/vendors/[id] - { action, note, max_active_offers, max_offer_price }
export async function PATCH(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401);
    const { id } = await params;
    const body = (await request.json().catch(() => null)) || {};
    const { action } = body;
    const rule = Object.hasOwn(REVIEW_ACTIONS, action) ? REVIEW_ACTIONS[action] : null;
    if (!rule) return jsonError('Acción inválida', 400);

    const note = String(body.note || '').trim().slice(0, 1000);
    if (rule.needsNote && !note) return jsonError('Escribe el motivo: se le enviará al vendedor', 400);

    const before = await getDetail(id);
    if (!before) return jsonError('Vendedor no encontrado', 404);
    if (before.vendor.user_id === admin.id) return jsonError('No puedes revisar tu propia tienda', 403);
    if (action === 'approve' && before.requirements.some((item) => !item.done)) {
      return jsonError('La solicitud está incompleta', 409);
    }

    const limits = ['approve', 'limits'].includes(action) ? normalizeLimits(body) : {};
    const vendor = await reviewVendor(id, { action, note, limits, adminUserId: admin.id });
    if (!vendor) return jsonError('El vendedor cambió de estado. Actualiza la página.', 409);

    if (action !== 'limits') {
      after(async () => {
        try {
          await createNotification({
            userId: vendor.user_id,
            type: 'vendor_review',
            ...describeDecision(action, note),
            link: '/vendor/onboarding'
          });
          await sendVendorDecisionEmail({ email: before.user.email, action, note });
        } catch (error) {
          console.error('Error notifying a seller decision:', error);
        }
      });
    }
    return NextResponse.json(await getDetail(id));
  } catch (error) {
    if (error instanceof ValidationError) return jsonError(error.message, 400);
    console.error('Error reviewing a seller:', error);
    return jsonError('No se pudo guardar la decisión', 500);
  }
}
