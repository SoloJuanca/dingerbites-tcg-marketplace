import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { listOpenRefunds } from '../../../../lib/db/payments';
import { listBalances, listPayouts } from '../../../../lib/db/payouts';
import { getSettings, updateSettings } from '../../../../lib/db/settings';
import { normalizeSettings } from '../../../../lib/money';
import { isOpenpayConfigured } from '../../../../lib/openpay';
import { getPayoutProvider, runPayouts } from '../../../../lib/payouts';
import { jsonError } from '../../../../lib/security';
import { ValidationError } from '../../../../lib/vendorApplication';

export const maxDuration = 300;

const getState = async () => {
  const [settings, balances, payouts, refunds] = await Promise.all([getSettings(), listBalances(), listPayouts(), listOpenRefunds()]);
  return { settings, balances, payouts, refunds, provider: getPayoutProvider(), isOpenpayConfigured: isOpenpayConfigured() };
};

const handle = (task) => async (request) => {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const extra = await task(request);
    return NextResponse.json({ ...(await getState()), ...extra });
  } catch (error) {
    if (error instanceof ValidationError) return jsonError(error.message, 400);
    console.error('Error in the payouts panel:', error);
    return jsonError('Algo salió mal. Actualiza la página antes de reintentar.', 500);
  }
};

export const GET = handle(() => null);

// POST - Pays now, without waiting for the payment day
export const POST = handle(async () => ({ run: await runPayouts({ force: true }) }));

export const PATCH = handle(async (request) => {
  await updateSettings(normalizeSettings((await request.json().catch(() => null)) || {}));
});
