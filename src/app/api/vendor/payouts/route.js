import { NextResponse, after } from 'next/server';
import { authenticateVendor, comparePassword } from '../../../../lib/auth';
import { getBankAccount, getVendorBalance, listLedger, listPayouts, saveBankAccount } from '../../../../lib/db/payouts';
import { getSettings } from '../../../../lib/db/settings';
import { getUserByEmail } from '../../../../lib/db/users';
import { getVendorByUserId } from '../../../../lib/db/vendors';
import { maskClabe, normalizeBankAccount } from '../../../../lib/money';
import { notifyBankChanged } from '../../../../lib/orderEmails';
import { HOUR_MS, consumeRateLimits } from '../../../../lib/persistentRateLimit';
import { jsonError } from '../../../../lib/security';
import { ValidationError } from '../../../../lib/vendorApplication';

const toPublicAccount = (account) => account && {
  clabe: maskClabe(account.clabe),
  holder_name: account.holder_name,
  usable_at: new Date(account.usable_at) > new Date() ? account.usable_at : null
};

export async function GET(request) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    const vendor = await getVendorByUserId(user.id);
    if (!vendor || vendor.is_platform) return jsonError('La tienda de Dingerbites no recibe pagos aquí', 404);
    const [balance, account, payouts, entries, settings] = await Promise.all([
      getVendorBalance(vendor.id), getBankAccount(vendor.id), listPayouts({ vendorId: vendor.id }), listLedger(vendor.id), getSettings()
    ]);
    return NextResponse.json({
      balance,
      account: toPublicAccount(account),
      payouts: payouts.map(({ id, amount, status, clabe, created_at, paid_at }) => ({ id, amount, status, clabe: maskClabe(clabe), created_at, paid_at })),
      entries,
      payout_days: settings.payout_days,
      payout_min_amount: settings.payout_min_amount,
      fee_percent: vendor.fee_percent_override ?? settings.platform_fee_percent
    });
  } catch (error) {
    console.error('Error loading the payouts of a seller:', error);
    return jsonError('No se pudieron cargar tus pagos', 500);
  }
}

// PUT /api/vendor/payouts - { clabe, holder_name, password }
export async function PUT(request) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    const vendor = await getVendorByUserId(user.id);
    if (!vendor || vendor.is_platform) return jsonError('Vendedor no encontrado', 404);

    const body = (await request.json().catch(() => null)) || {};
    const input = normalizeBankAccount(body);
    // An open session is not enough to change where the money goes.
    const { allowed } = await consumeRateLimits([{ key: `bank:${user.id}`, limit: 5, windowMs: HOUR_MS }]);
    if (!allowed) return jsonError('Demasiados intentos. Espera una hora.', 429);
    const { password_hash: hash } = await getUserByEmail(user.email);
    if (!(await comparePassword(String(body.password || ''), hash))) return jsonError('La contraseña no es correcta', 403);

    const before = await getBankAccount(vendor.id);
    const account = await saveBankAccount(vendor.id, input);
    if (before && before.clabe !== account.clabe) after(() => notifyBankChanged(vendor.id, account.clabe));
    return NextResponse.json({ account: toPublicAccount(account) });
  } catch (error) {
    if (error instanceof ValidationError) return jsonError(error.message, 400);
    console.error('Error saving a bank account:', error);
    return jsonError('No se pudo guardar la cuenta', 500);
  }
}
