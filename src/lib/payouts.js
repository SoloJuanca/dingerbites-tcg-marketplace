// Pays sellers by SPEI. The rule behind every step: if it is not clear whether the money left,
// it is never sent again without checking with Openpay first.
import {
  autoConfirmDeliveries, claimPayout, createPayouts, creditDeliveredSales, failPayout, getPayoutById,
  listPayoutsByStatus, setPayoutStatus
} from './db/payouts';
import { getSettings } from './db/settings';
import { isPayoutDay } from './money';
import * as openpay from './openpay';
import { alertAdmins, notifyPayoutFailed, notifyPayoutPaid } from './orderEmails';

// Not enough money in Openpay, or fees due: it was not sent, and can be tried again tomorrow.
const TRY_LATER_CODES = [4001, 4002];

/** 'openpay' sends by itself. With anything else, payouts are listed for a person to send. */
export const getPayoutProvider = () =>
  process.env.PAYOUT_PROVIDER?.trim() === 'openpay' && openpay.isOpenpayConfigured() ? 'openpay' : 'manual';

/** Applies what Openpay says about a payout. Safe to repeat. */
export async function applyPayout(payout, transaction) {
  if (transaction.order_id !== payout.id) {
    throw new Error(`Transaction ${transaction.id} does not belong to payout ${payout.id}`);
  }
  if (transaction.status === 'completed') {
    const paid = await setPayoutStatus(payout.id, 'paid', { from: ['sending', 'sent'], providerId: transaction.id });
    if (paid) await notifyPayoutPaid(paid);
  } else if (['failed', 'cancelled'].includes(transaction.status)) {
    const failed = await failPayout(payout.id, transaction.error_message);
    if (failed) await notifyPayoutFailed(failed);
  } else {
    await setPayoutStatus(payout.id, 'sent', { from: ['sending'], providerId: transaction.id });
  }
}

export async function sendPayout(id) {
  const payout = await claimPayout(id);
  if (!payout) return;
  let transaction;
  try {
    transaction = await openpay.createPayout({
      payoutId: payout.id,
      amount: payout.amount,
      clabe: payout.clabe,
      holderName: payout.holder_name,
      description: 'Ventas en Dingerbites TCG'
    });
  } catch (error) {
    if (TRY_LATER_CODES.includes(error.code)) {
      await setPayoutStatus(id, 'pending', { from: ['sending'], error: error.message });
      await alertAdmins('No hay saldo suficiente en Openpay', `Falta enviar $${payout.amount} a un vendedor. Se intentará otra vez mañana.`, '/admin/payouts');
    } else if (error.isRejected) {
      const failed = await failPayout(id, error.message, ['sending']);
      if (failed) await notifyPayoutFailed(failed);
    } else {
      // Stays in 'sending': checkPayout finds out what happened.
      await setPayoutStatus(id, 'sending', { from: ['sending'], error: error.message });
    }
    return;
  }
  await applyPayout(payout, transaction);
}

/** Asks Openpay about a payout that has no final answer. Returns false if Openpay does not know it. */
export async function checkPayout(payout) {
  const transaction = payout.provider_id
    ? await openpay.getPayout(payout.provider_id)
    : await openpay.findPayout(payout.id);
  if (!transaction) return false;
  await applyPayout(payout, transaction);
  return true;
}

async function checkOpenPayouts() {
  for (const payout of await listPayoutsByStatus(['sending', 'sent'])) {
    if (payout.provider !== 'openpay') continue;
    try {
      if (!(await checkPayout(payout))) {
        await alertAdmins('Hay un pago sin confirmar', `$${payout.amount}. Openpay no lo encuentra. Revísalo antes de reintentar.`, '/admin/payouts');
      }
    } catch (error) {
      console.error(`Could not check the payout ${payout.id}:`, error.message);
    }
  }
}

/** Credits delivered sales and, on payment days, pays. Runs every day; `force` pays on any day. */
export async function runPayouts({ force = false, now = new Date() } = {}) {
  const settings = await getSettings();
  const delivered = await autoConfirmDeliveries();
  const credited = await creditDeliveredSales();
  await checkOpenPayouts();

  const provider = getPayoutProvider();
  const created = force || isPayoutDay(settings.payout_days, now) ? await createPayouts(provider) : [];
  if (created.length > 0 && provider === 'manual') {
    await alertAdmins('Hay pagos por enviar a vendedores', `${created.length} pagos esperan tu transferencia.`, '/admin/payouts');
  }
  if (provider === 'openpay') {
    for (const payout of await listPayoutsByStatus(['pending'])) await sendPayout(payout.id);
  }
  return { delivered, credited, created: created.length, provider };
}

const PAYOUT_ERRORS = {
  WAIT: 'Este pago se está enviando. Espera 2 minutos.',
  CHECK: 'No se pudo consultar Openpay. Intenta otra vez antes de mover este pago.',
  FOUND: 'Openpay sí tiene este pago, así que se actualizó su estado.',
  STATUS: 'Este pago ya cambió de estado. Actualiza la página.'
};

/** What an admin decides about one payout: 'paid', 'cancel' or 'retry'. Returns an error text or null. */
export async function resolvePayout(id, action) {
  const payout = await getPayoutById(id);
  if (!payout) return PAYOUT_ERRORS.STATUS;

  if (payout.provider === 'openpay') {
    if (payout.status === 'sending') {
      if (Date.now() - new Date(payout.updated_at) < 120_000) return PAYOUT_ERRORS.WAIT;
      // Before sending again or returning the balance, make sure the money did not leave.
      try {
        if (await checkPayout(payout)) return PAYOUT_ERRORS.FOUND;
      } catch {
        return PAYOUT_ERRORS.CHECK;
      }
    } else if (payout.status !== 'pending') {
      return PAYOUT_ERRORS.STATUS;
    }
  }

  // Only from the status just checked: if it moved meanwhile, nothing is done.
  if (!['pending', 'sending'].includes(payout.status)) return PAYOUT_ERRORS.STATUS;
  const from = [payout.status];
  if (action === 'paid') {
    const paid = await setPayoutStatus(id, 'paid', { from });
    if (!paid) return PAYOUT_ERRORS.STATUS;
    await notifyPayoutPaid(paid);
  } else if (action === 'cancel') {
    if (!(await failPayout(id, 'Cancelado por un administrador', from))) return PAYOUT_ERRORS.STATUS;
  } else {
    if (payout.provider !== 'openpay') return PAYOUT_ERRORS.STATUS;
    await setPayoutStatus(id, 'pending', { from: ['sending'] });
    await sendPayout(id);
  }
  return null;
}
