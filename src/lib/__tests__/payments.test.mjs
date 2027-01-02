import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { query, getPool } from '../db/index.js';
import * as users from '../db/users.js';
import { createVendor } from '../db/vendors.js';
import { upsertCard } from '../db/cards.js';
import { createOffer } from '../db/offers.js';
import { confirmDelivery, getOrderById, isOrderBuyer, listVendorSlices, openDispute, releaseDispute, shipSlice } from '../db/orders.js';
import { getPaymentByOrder } from '../db/payments.js';
import * as payoutsDb from '../db/payouts.js';
import { updateSettings } from '../db/settings.js';
import { normalizeContact, prepareCheckout, startCheckout, toQuote } from '../checkout.js';
import { calculateDeductions, isPayoutDay, isSameName, isValidClabe, normalizeBankAccount, normalizeSettings } from '../money.js';
import { handleChargeback, refundSlice, sendRefund, syncPayment } from '../payments.js';
import { resolvePayout, runPayouts } from '../payouts.js';
import { POST as webhook } from '../../app/api/webhooks/openpay/route.js';

const CLABE = '032180000118359719';
const ADDRESS = { street: 'Juárez', number: '1', city: 'Monterrey', state: 'NL', postal_code: '64000', phone: '8112345678' };
const contact = normalizeContact({ customer_name: 'Ana Ruiz', customer_email: 'Buyer@Example.com', shipping_address: ADDRESS });
let buyer, seller, vendor, offer, other;

/** Openpay in memory. `next` makes the following write fail the way the real one can. */
const bank = { charges: new Map(), payouts: new Map(), refunds: [], next: null, sequence: 0 };
const realFetch = globalThis.fetch;

function answer(status, body) {
  return new Response(JSON.stringify(body), { status });
}

async function fakeOpenpay(url, options = {}) {
  const { pathname, searchParams, hostname } = new URL(url);
  assert.equal(hostname, 'sandbox-api.openpay.mx');
  assert.equal(options.headers.Authorization, `Basic ${Buffer.from('sk_test:').toString('base64')}`);
  const [, , merchant, kind, id, action] = pathname.split('/');
  assert.equal(merchant, 'm1');
  const store = bank[kind];
  if (options.method === 'GET') {
    if (!id) return answer(200, [...store.values()].filter((item) => item.order_id === searchParams.get('order_id')));
    return store.has(id) ? answer(200, store.get(id)) : answer(404, { error_code: 1005, description: 'Not found' });
  }
  const failure = bank.next;
  bank.next = null;
  if (failure?.before) return failure.before();
  const body = JSON.parse(options.body);
  if (action === 'refund') {
    bank.refunds.push({ id, ...body });
  } else {
    if ([...store.values()].some((item) => item.order_id === body.order_id && item.status !== 'failed')) {
      return answer(409, { error_code: 1006, description: 'Repeated order_id' });
    }
    bank.sequence += 1;
    const item = { ...body, id: `tr${bank.sequence}`, status: body.confirm === false ? 'charge_pending' : 'in_progress' };
    if (kind === 'charges') {
      item.payment_method = body.method === 'card'
        ? { type: 'redirect', url: `https://pay.example/${item.id}` }
        : { type: 'bank_transfer', clabe: '646180109400000000', name: '123', agreement: '0001', bank: 'STP' };
    }
    store.set(item.id, item);
    if (failure?.after) return failure.after();
    return answer(200, item);
  }
  return answer(200, {});
}

const networkError = () => { throw new TypeError('socket closed'); };

before(async () => {
  Object.assign(process.env, {
    OPENPAY_MERCHANT_ID: 'm1', OPENPAY_PRIVATE_KEY: 'sk_test', OPENPAY_WEBHOOK_USER: 'u', OPENPAY_WEBHOOK_PASSWORD: 'p', PAYOUT_PROVIDER: 'openpay'
  });
  delete process.env.OPENPAY_PRODUCTION;
  delete process.env.BREVO_API_KEY;
  delete process.env.ENVIA_API_KEY;
  delete process.env.ECOMMERCE_SYNC_URL;
  globalThis.fetch = fakeOpenpay;
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
  const newUser = (email, role) => users.createUser({ email, password_hash: 'x', first_name: 'Ana', last_name: 'Ruiz', role });
  buyer = await newUser('buyer@example.com');
  other = await newUser('other@example.com');
  seller = await newUser('seller@example.com', 'vendor');
  vendor = await createVendor({ userId: seller.id, displayName: 'Cartas MX', slug: 'cartas-mx' });
  await query("UPDATE vendors SET status = 'active' WHERE id = $1", [vendor.id]);
  const card = await upsertCard({ tcg_product_id: 501, name: 'Charizard' });
  offer = await createOffer({ card_id: card.id, vendor_id: vendor.id, price: 250, stock_quantity: 100 });
  await payoutsDb.saveBankAccount(vendor.id, { clabe: CLABE, holder_name: 'Ana Ruiz' });
});

beforeEach(async () => {
  bank.next = null;
  bank.refunds = [];
  // Each test starts with no money and no open payouts.
  await query("TRUNCATE ledger_entries, refunds, disputes, shipments, payments, order_items, order_slices, orders, payouts, stock_reservations CASCADE");
  await query('UPDATE offers SET stock_quantity = 100, reserved_quantity = 0');
  await query('UPDATE vendor_bank_accounts SET clabe = $1, usable_at = NOW()', [CLABE]);
  await updateSettings({ payout_hold_days: 0 });
});

after(() => {
  globalThis.fetch = realFetch;
  return getPool().end();
});

const stock = async () => (await query('SELECT stock_quantity AS s, reserved_quantity AS r FROM offers WHERE id = $1', [offer.id])).rows[0];
const balance = async () => (await payoutsDb.getVendorBalance(vendor.id)).available;
const payouts = async () => (await payoutsDb.listPayouts());

async function checkout({ method = 'card', quantity = 1 } = {}) {
  const items = [{ offer_id: offer.id, quantity }];
  const { total } = await prepareCheckout({ items, address: contact.address });
  const result = await startCheckout({ items, contact, method, expectedTotal: total, user: buyer, baseUrl: 'https://shop.example' });
  const { rows: [order] } = await query('SELECT * FROM orders WHERE order_number = $1', [result.order_number]);
  const payment = await getPaymentByOrder(order.id);
  const [slice] = (await getOrderById(order.id)).slices;
  return { result, order, payment, slice, charge: bank.charges.get(payment.provider_id) };
}

async function paid(options) {
  const sale = await checkout(options);
  sale.charge.status = 'completed';
  await syncPayment(sale.payment.id);
  return sale;
}

async function delivered(options) {
  const sale = await paid(options);
  await shipSlice({ sliceId: sale.slice.id, vendor, carrier: 'Estafeta', trackingNumber: '12345' });
  await confirmDelivery({ sliceId: sale.slice.id, orderId: sale.order.id, by: 'buyer' });
  return sale;
}

const notice = (type, orderId, auth = 'u:p') => webhook(new Request('https://shop.example/api/webhooks/openpay', {
  method: 'POST',
  headers: { authorization: `Basic ${Buffer.from(auth).toString('base64')}` },
  body: JSON.stringify({ type, transaction: { order_id: orderId, status: 'completed' } })
}));

test('money rules', () => {
  assert.equal(isValidClabe(CLABE), true);
  assert.equal(isValidClabe('032180000118359718'), false);
  assert.throws(() => normalizeBankAccount({ clabe: '123', holder_name: 'Ana' }));
  assert.deepEqual(calculateDeductions(250.05, { feePercent: 10, isrPercent: 1, ivaPercent: 8 }), {
    application_fee: 25.01, isr_withheld: 2.5, iva_withheld: 20
  });
  assert.equal(isSameName('José  Pérez', 'JOSE PEREZ'), true);
  // 04:00 UTC on the 2nd is still the 1st in Mexico City.
  assert.equal(isPayoutDay([1], new Date('2027-02-02T04:00:00Z')), true);
  assert.equal(isPayoutDay([1], new Date('2027-02-02T07:00:00Z')), false);
  assert.deepEqual(normalizeSettings({ payout_days: '16, 1' }), { payout_days: [1, 16] });
  for (const bad of [{ payout_days: '31' }, { payout_days: '' }, { platform_fee_percent: '' }, { platform_fee_percent: 101 }, { payout_hold_days: 1.5 }]) {
    assert.throws(() => normalizeSettings(bad), JSON.stringify(bad));
  }
});

test('the total comes from the database, and the buyer never sees the fees', async () => {
  const items = [{ offer_id: offer.id, quantity: 2, unit_price: 1 }];
  const prepared = await prepareCheckout({ items, address: contact.address });
  assert.deepEqual([prepared.subtotal, prepared.shipping_total, prepared.total], [500, 89, 589]);
  assert.equal(prepared.slices[0].application_fee, 50);
  assert.doesNotMatch(JSON.stringify(toQuote(prepared)), /fee|withheld/);
  await assert.rejects(startCheckout({ items, contact, method: 'card', expectedTotal: 1, user: buyer, baseUrl: 'x' }), /total cambió/);
  await assert.rejects(prepareCheckout({ items, address: contact.address, user: seller }), /tus propias cartas/);
  await assert.rejects(prepareCheckout({ items: [{ offer_id: offer.id, quantity: 101 }], address: contact.address }), /suficientes/);
  assert.equal(bank.charges.size, 0);
});

test('a card payment: stock is kept, then sold once even with repeated notices', async () => {
  const { result, order, payment, charge } = await checkout({ quantity: 2 });
  assert.match(result.redirect_url, /^https:\/\/pay\.example/);
  assert.match(charge.redirect_url, new RegExp(`^https://shop.example/checkout/success\\?pedido=${order.id}&clave=`));
  assert.equal(charge.amount, 589);
  assert.deepEqual(await stock(), { s: 100, r: 2 });
  assert.equal((await listVendorSlices(vendor.id)).length, 0);

  // A notice that lies about the state changes nothing: the charge is read from Openpay.
  assert.equal((await notice('charge.succeeded', payment.id)).status, 200);
  assert.equal((await getPaymentByOrder(order.id)).status, 'pending');
  charge.status = 'completed';
  assert.equal((await notice('charge.succeeded', payment.id, 'u:wrong')).status, 401);
  assert.equal((await getPaymentByOrder(order.id)).status, 'pending');
  await Promise.all([notice('charge.succeeded', payment.id), notice('charge.succeeded', payment.id), syncPayment(payment.id)]);

  assert.deepEqual(await stock(), { s: 98, r: 0 });
  assert.equal((await getOrderById(order.id)).status, 'paid');
  assert.equal((await listVendorSlices(vendor.id))[0].shipping_address.city, 'Monterrey');
});

test('an unpaid order gives its stock back; a payment for another amount is not accepted', async () => {
  const unpaid = await checkout();
  await query("UPDATE payments SET expires_at = NOW() - INTERVAL '1 minute'");
  await syncPayment(unpaid.payment.id);
  assert.deepEqual(await stock(), { s: 100, r: 0 });
  assert.equal((await getOrderById(unpaid.order.id)).status, 'cancelled');

  const wrong = await checkout();
  Object.assign(wrong.charge, { status: 'completed', amount: 1 });
  await syncPayment(wrong.payment.id);
  assert.equal((await getPaymentByOrder(wrong.order.id)).status, 'pending');
});

test('if Openpay cannot open the payment, nothing stays reserved', async () => {
  for (const before of [networkError, () => answer(500, {}), () => answer(400, { error_code: 1001 })]) {
    bank.next = { before };
    await assert.rejects(checkout());
  }
  assert.deepEqual(await stock(), { s: 100, r: 0 });
});

test('a late SPEI payment is honored if there is stock, and returned if there is not', async () => {
  const expire = async () => {
    const sale = await checkout({ method: 'spei' });
    await query("UPDATE payments SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1", [sale.payment.id]);
    await syncPayment(sale.payment.id);
    sale.charge.status = 'completed';
    return sale;
  };
  const late = await expire();
  assert.equal(late.payment.spei.clabe, '646180109400000000');
  await syncPayment(late.payment.id);
  assert.equal((await getOrderById(late.order.id)).status, 'paid');
  assert.deepEqual(await stock(), { s: 99, r: 0 });

  const noStock = await expire();
  await query('UPDATE offers SET stock_quantity = 0');
  await syncPayment(noStock.payment.id);
  assert.equal((await getOrderById(noStock.order.id)).status, 'refunded');
  // SPEI has no automatic refund: a person has to transfer it.
  assert.equal((await query('SELECT status FROM refunds')).rows[0].status, 'manual');
});

test('only the buyer, or the private link, opens an order', async () => {
  const { order } = await checkout();
  assert.equal(isOrderBuyer(order, buyer, null), true);
  assert.equal(isOrderBuyer(order, other, null), false);
  assert.equal(isOrderBuyer(order, null, order.access_key), true);
  assert.equal(isOrderBuyer(order, null, 'x'.repeat(order.access_key.length)), false);
  assert.equal(isOrderBuyer({ ...order, user_id: null }, null, undefined), false);
});

test('a delivered sale is credited once, without the fee, and paid by SPEI once', async () => {
  const { order, slice } = await paid();
  assert.equal(await confirmDelivery({ sliceId: slice.id, orderId: order.id, by: 'buyer' }), null);
  await shipSlice({ sliceId: slice.id, vendor, carrier: 'Estafeta', trackingNumber: '12345' });
  await runPayouts({ force: true });
  assert.equal(await balance(), 0);
  await confirmDelivery({ sliceId: slice.id, orderId: order.id, by: 'buyer' });
  assert.equal((await getOrderById(order.id)).status, 'completed');

  await Promise.all([runPayouts({ force: true }), runPayouts({ force: true }), runPayouts({ force: true })]);
  const list = await payouts();
  assert.equal(list.length, 1);
  // 250 of the card + 89 of shipping paid by the seller - 10%.
  assert.deepEqual([list[0].amount, list[0].status, await balance()], [314, 'sent', 0]);
  const transfer = bank.payouts.get(list[0].provider_id);
  assert.deepEqual([transfer.bank_account, transfer.amount], [{ clabe: CLABE, holder_name: 'Ana Ruiz' }, 314]);

  transfer.status = 'completed';
  await notice('payout.succeeded', list[0].id);
  await notice('payout.succeeded', list[0].id);
  assert.equal((await payouts())[0].status, 'paid');

  // The bank can return a transfer days later.
  transfer.status = 'failed';
  await notice('payout.failed', list[0].id);
  await notice('payout.failed', list[0].id);
  assert.deepEqual([(await payouts())[0].status, await balance()], ['failed', 314]);
});

test('payouts wait for the payment day, the minimum and a usable account', async () => {
  await delivered();
  await updateSettings({ payout_days: [1, 16] });
  await runPayouts({ now: new Date('2027-02-10T18:00:00Z') });
  assert.equal((await payouts()).length, 0);
  assert.equal(await balance(), 314);

  await updateSettings({ payout_min_amount: 1000 });
  await runPayouts({ force: true });
  await updateSettings({ payout_min_amount: 100 });
  await payoutsDb.saveBankAccount(vendor.id, { clabe: '012298026516924616', holder_name: 'Otra' });
  await runPayouts({ force: true });
  await query("UPDATE vendor_bank_accounts SET usable_at = NOW(); UPDATE vendors SET status = 'suspended'");
  await runPayouts({ force: true });
  await query("UPDATE vendors SET status = 'active'");
  assert.equal((await payouts()).length, 0);

  await runPayouts({ now: new Date('2027-02-16T18:00:00Z') });
  assert.equal((await payouts()).length, 1);
});

test('a payout without a clear answer is never sent twice', async () => {
  await delivered();
  const sent = bank.payouts.size;
  // Openpay made the transfer, but the answer was lost.
  bank.next = { after: networkError };
  await runPayouts({ force: true });
  assert.equal((await payouts())[0].status, 'sending');
  await runPayouts({ force: true });
  assert.equal(bank.payouts.size, sent + 1);
  assert.equal((await payouts())[0].status, 'sent');
});

test('a payout that Openpay never got waits for an admin', async () => {
  await delivered();
  const sent = bank.payouts.size;
  bank.next = { before: () => answer(503, {}) };
  await runPayouts({ force: true });
  await runPayouts({ force: true });
  const [payout] = await payouts();
  assert.equal(payout.status, 'sending');
  assert.equal(bank.payouts.size, sent);
  assert.match(await resolvePayout(payout.id, 'cancel'), /Espera 2 minutos/);
  await query("UPDATE payouts SET updated_at = NOW() - INTERVAL '1 hour'");
  assert.equal(await resolvePayout(payout.id, 'retry'), null);
  assert.equal((await payouts())[0].status, 'sent');
  assert.equal(bank.payouts.size, sent + 1);
  assert.match(await resolvePayout(payout.id, 'cancel'), /cambió de estado/);
});

test('a rejected payout returns to the balance; without funds it is tried again', async () => {
  await delivered();
  bank.next = { before: () => answer(412, { error_code: 4001, description: 'Sin fondos' }) };
  await runPayouts({ force: true });
  assert.deepEqual([(await payouts())[0].status, await balance()], ['pending', 0]);
  bank.next = { before: () => answer(422, { error_code: 1003, description: 'CLABE' }) };
  await runPayouts({ now: new Date('2027-02-10T18:00:00Z') });
  assert.deepEqual([(await payouts())[0].status, await balance()], ['failed', 314]);
});

test('manual payouts are listed and never sent', async () => {
  process.env.PAYOUT_PROVIDER = 'manual';
  try {
    await delivered();
    const sent = bank.payouts.size;
    await runPayouts({ force: true });
    const [payout] = await payouts();
    assert.deepEqual([payout.provider, payout.status, bank.payouts.size], ['manual', 'pending', sent]);
    assert.equal(await resolvePayout(payout.id, 'paid'), null);
    assert.equal((await payouts())[0].status, 'paid');
  } finally {
    process.env.PAYOUT_PROVIDER = 'openpay';
  }
});

test('a claim stops the money until an admin decides', async () => {
  const { order, slice } = await delivered();
  const claim = () => openDispute({ sliceId: slice.id, orderId: order.id, openedBy: 'buyer', reason: 'damaged' });
  const dispute = await claim();
  assert.equal(await claim(), null);
  await runPayouts({ force: true });
  assert.equal(await balance(), 0);
  await releaseDispute(dispute.id, 'Todo bien');
  await runPayouts({ now: new Date('2027-02-10T18:00:00Z') });
  assert.equal(await balance(), 314);
  assert.equal(await claim(), null);
});

test('a refund is sent once, and takes back what was credited', async () => {
  const { order, slice, charge } = await delivered();
  await runPayouts({ now: new Date('2027-02-10T18:00:00Z') });
  const refund = () => refundSlice({ sliceId: slice.id, reason: 'Falsa' });
  const results = await Promise.all([refund(), refund()]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.deepEqual(bank.refunds, [{ id: charge.id, amount: 339, description: 'Falsa' }]);
  assert.equal(await balance(), 0);
  assert.equal((await getOrderById(order.id)).status, 'refunded');
});

test('a seller cancels only before sending; a refund without answer is not repeated', async () => {
  const { slice } = await paid();
  const cancel = (vendorId) => refundSlice({ sliceId: slice.id, vendorId, onlyUnshipped: true, reason: 'No la tengo' });
  assert.equal(await cancel(other.id), null);
  bank.next = { before: networkError };
  const refund = await cancel(vendor.id);
  assert.equal(refund.status, 'unconfirmed');
  assert.equal(await sendRefund(refund.id), null);
  assert.equal(await sendRefund(refund.id, { retry: true }), null);
  await query("UPDATE refunds SET updated_at = NOW() - INTERVAL '1 hour'");
  assert.equal((await sendRefund(refund.id, { retry: true })).status, 'done');
  const sent = await delivered();
  assert.equal(await refundSlice({ sliceId: sent.slice.id, vendorId: vendor.id, onlyUnshipped: true, reason: 'x' }), null);
});

test('a chargeback stops the seller payment and is not refunded again', async () => {
  const { payment, slice } = await delivered();
  await notice('chargeback.created', payment.id);
  await runPayouts({ force: true });
  assert.equal(await balance(), 0);
  await handleChargeback(payment.id);
  assert.equal((await refundSlice({ sliceId: slice.id, reason: 'Contracargo' })).status, 'manual');
  assert.equal(bank.refunds.length, 0);
});

test('a package nobody confirms counts as delivered after the days set', async () => {
  const { slice } = await paid();
  await shipSlice({ sliceId: slice.id, vendor, carrier: 'DHL', trackingNumber: '12345', label: { cost: 100 } });
  await query("UPDATE order_slices SET shipped_at = NOW() - INTERVAL '14 days'");
  await runPayouts({ now: new Date('2027-02-10T18:00:00Z') });
  assert.equal(await balance(), 0);
  await query("UPDATE order_slices SET shipped_at = NOW() - INTERVAL '16 days'");
  await runPayouts({ now: new Date('2027-02-10T18:00:00Z') });
  // The label was paid by Dingerbites, so the shipping is not credited.
  assert.equal(await balance(), 225);
});
