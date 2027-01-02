// What happens to the money of the buyer: charge, confirmation and refund.
import {
  claimRefund, closeUnpaid, createRefund, getPayment, getStoreLines, listExpiredPayments, listPendingRefundIds,
  markChargeback, markPaid, saveCharge, setRefundStatus
} from './db/payments';
import { query } from './db/index';
import { openDispute } from './db/orders';
import * as openpay from './openpay';
import { alertAdmins, notifyPaid, notifyRefund, notifySpei } from './orderEmails';
import { callEcommerceSync } from './sync/syncClient';

const callStore = (orderId, action, line) => callEcommerceSync(
  action,
  { tcg_product_id: line.tcg_product_id, quantity: line.quantity },
  `${orderId}-${action}-${line.offer_id}`
).catch((error) => ({ status: 0, data: { error: error.message } }));

/** Tells the Dingerbites store about its own cards. A failure there is left for a person. */
async function syncStore(orderId, action, lines = null) {
  for (const line of lines || (await getStoreLines(orderId))) {
    const result = await callStore(orderId, action, line);
    if (!result.skipped && result.status !== 200) {
      await alertAdmins('La tienda no actualizó su inventario', `Carta ${line.tcg_product_id}, acción ${action}.`, '/admin/sync');
    }
  }
}

/** The same card may have just been sold in the store. In that case nothing is kept there. */
async function reserveInStore(orderId) {
  const reserved = [];
  for (const line of await getStoreLines(orderId)) {
    const result = await callStore(orderId, 'reserve', line);
    if (result.status === 409) {
      await syncStore(orderId, 'release', reserved);
      throw Object.assign(new Error('Sold out in the store'), { code: 'INSUFFICIENT_STOCK' });
    }
    if (result.status === 200) reserved.push(line);
  }
}

/** Asks Openpay for the charge of a saved order. If it cannot be created, the stock is given back. */
export async function startPayment({ payment, order, returnUrl }) {
  let isReserved = false;
  try {
    await reserveInStore(order.id);
    isReserved = true;
    const charge = await openpay.createCharge({
      paymentId: payment.id,
      method: payment.method,
      amount: payment.amount,
      description: `Pedido ${order.order_number}`,
      customer: { name: order.customer_name, email: order.customer_email, phone: order.shipping_address?.phone },
      returnUrl,
      expiresAt: payment.expires_at
    });
    const details = charge.payment_method || {};
    if (!charge.id || (payment.method === 'card' ? !details.url : !details.clabe)) {
      throw new Error('Openpay did not return how to pay');
    }
    const saved = await saveCharge(payment.id, {
      providerId: charge.id,
      redirectUrl: details.url,
      spei: payment.method === 'spei' ? {
        clabe: details.clabe,
        reference: details.name,
        agreement: details.agreement,
        bank: details.bank,
        receipt_url: openpay.speiReceiptUrl(charge.id)
      } : null
    });
    if (payment.method === 'spei') await notifySpei(order, saved);
    return saved;
  } catch (error) {
    await closeUnpaid(payment.id, 'failed', error.message);
    if (isReserved) await syncStore(order.id, 'release');
    throw error;
  }
}

async function closeAndRelease(payment, status, error) {
  if (await closeUnpaid(payment.id, status, error)) await syncStore(payment.order_id, 'release');
}

/** Applies to an order what Openpay says about its charge. Safe to repeat. */
async function applyCharge(payment, charge) {
  const isExpired = new Date(payment.expires_at) < new Date();
  if (!charge) {
    if (isExpired) await closeAndRelease(payment, 'expired');
    return;
  }
  // The notice only says which charge to look at: the charge itself must be the one of this order.
  if (charge.order_id !== payment.id) throw new Error(`Charge ${charge.id} does not belong to payment ${payment.id}`);

  if (charge.status === 'completed') {
    if (payment.status === 'paid') return;
    if (Number(charge.amount) !== payment.amount || (charge.currency && charge.currency !== 'MXN')) {
      await alertAdmins('Llegó un pago por otro monto', `Cargo ${charge.id}: se esperaban $${payment.amount} y llegaron $${charge.amount}.`, '/admin/payouts');
      return;
    }
    if (!payment.provider_id) await saveCharge(payment.id, { providerId: charge.id });
    const result = await markPaid(payment.id);
    if (!result) return;
    if (!result.hasStock) {
      const { rows } = await query('SELECT id FROM order_slices WHERE order_id = $1', [payment.order_id]);
      for (const { id } of rows) await refundSlice({ sliceId: id, reason: 'El pago llegó tarde y las cartas ya se vendieron.' });
      return;
    }
    if (result.wasLate) await syncStore(payment.order_id, 'reserve');
    await syncStore(payment.order_id, 'commit');
    await notifyPaid(payment.order_id);
  } else if (payment.status === 'pending' && ['failed', 'cancelled', 'expired'].includes(charge.status)) {
    await closeAndRelease(payment, charge.status === 'failed' ? 'failed' : 'expired', charge.error_message);
  } else if (payment.status === 'pending' && isExpired) {
    await closeAndRelease(payment, 'expired');
  }
}

/** Reads the charge from Openpay and applies it. Returns the payment as it ended. */
export async function syncPayment(paymentId) {
  const payment = await getPayment(paymentId);
  if (!payment) return null;
  const charge = payment.provider_id
    ? await openpay.getCharge(payment.provider_id)
    : await openpay.findCharge(payment.id);
  await applyCharge(payment, charge);
  return getPayment(paymentId);
}

/** Gives back the stock of orders nobody paid, after checking with Openpay that it is so. */
export async function expirePayments(limit) {
  let count = 0;
  for (const payment of await listExpiredPayments(limit)) {
    try {
      await syncPayment(payment.id);
      count += 1;
    } catch (error) {
      console.error(`Could not check the payment ${payment.id}:`, error.message);
    }
  }
  return count;
}

export async function handleChargeback(paymentId) {
  const payment = await markChargeback(paymentId);
  if (!payment) return;
  const { rows } = await query('SELECT id FROM order_slices WHERE order_id = $1', [payment.order_id]);
  for (const { id } of rows) {
    await openDispute({ sliceId: id, orderId: payment.order_id, openedBy: 'admin', reason: 'other', description: 'Contracargo del banco' });
  }
  await alertAdmins('Un comprador desconoció un cargo', `Cargo ${payment.provider_id} por $${payment.amount}. Revisa el pedido y responde en Openpay.`, `/admin/orders/${payment.order_id}`);
}

/** Cancels a paid package and sends its money back. Returns null if it cannot be cancelled. */
export async function refundSlice(options) {
  const refund = await createRefund(options);
  if (!refund) return null;
  await notifyRefund(refund);
  return (await sendRefund(refund.id)) || refund;
}

/** Cards are refunded by Openpay. A SPEI payment has no way back: a person sends that transfer. */
export async function sendRefund(id, options) {
  const refund = await claimRefund(id, options);
  if (!refund) return null;
  if (refund.method === 'spei') {
    await alertAdmins('Hay un reembolso por transferir', `$${refund.amount}. El comprador pagó por SPEI.`, '/admin/payouts');
    return setRefundStatus(id, 'manual');
  }
  try {
    await openpay.refundCharge(refund.provider_id, { amount: refund.amount, description: refund.reason.slice(0, 200) });
    return setRefundStatus(id, 'done');
  } catch (error) {
    await alertAdmins('No se confirmó un reembolso', `$${refund.amount}. ${error.message}`, '/admin/payouts');
    return setRefundStatus(id, error.isRejected ? 'failed' : 'unconfirmed', error.message);
  }
}

export async function sendPendingRefunds() {
  for (const id of await listPendingRefundIds()) await sendRefund(id);
}
