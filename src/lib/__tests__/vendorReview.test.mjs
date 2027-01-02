import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { query, withTransaction, getPool } from '../db/index.js';
import * as users from '../db/users.js';
import * as vendors from '../db/vendors.js';
import * as cart from '../db/cart.js';
import { createOffer, publishOffer, reserveAllocations } from '../db/offers.js';
import { getCardWithOffers, upsertCard } from '../db/cards.js';
import { getAvailableStock } from '../db/savedCards.js';
import { searchCards } from '../search/catalogSearch.js';
import { clearRateLimits, consumeRateLimits, refundRateLimits } from '../persistentRateLimit.js';
import { reserveLoginAttempt } from '../loginProtection.js';
import { renderEmail } from '../accountEmails.js';
import {
  ValidationError, getRequirements, normalizeApplication, normalizeLimits, normalizeShipFrom
} from '../vendorApplication.js';

const SHIP_FROM = {
  name: 'Ana', street: 'Juárez', number: '1', city: 'Monterrey', state: 'NL', postal_code: '64000', phone: '81 1234 5678'
};
const COMPLETE = {
  display_name: 'Cartas Ana', contact_phone: '+52 81 1234 5678', about: 'Vendo cartas sueltas de Pokémon y Magic.',
  fiscal_name: 'Ana Ruiz', rfc: 'rupa900101ab1', links: ['https://instagram.com/cartas-ana']
};
let admin, buyer, seller, vendor, card, second;

const newUser = (email, role) =>
  users.createUser({ email, password_hash: 'x', first_name: 'Ana', last_name: 'Ruíz', role });
const review = (action, extra = {}) => vendors.reviewVendor(vendor.id, { action, adminUserId: admin.id, ...extra });
const offerOf = (cardId, price = 100) => ({
  card_id: cardId, condition: 'NM', language: 'EN', finish: 'normal', price, stock_quantity: 2
});

before(async () => {
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
  admin = await newUser('admin@example.com', 'admin');
  buyer = await newUser('buyer@example.com');
  seller = await newUser('seller@example.com');
  card = await upsertCard({ tcg_product_id: 1, name: 'Charizard' });
  second = await upsertCard({ tcg_product_id: 2, name: 'Pikachu' });
});

after(() => getPool().end());

test('an account becomes a seller once, without being approved', async () => {
  await withTransaction((client) => vendors.becomeVendor(seller, client));
  await withTransaction((client) => vendors.becomeVendor(seller, client));
  await withTransaction((client) => vendors.becomeVendor(admin, client));
  seller = await users.getUserById(seller.id);
  vendor = await vendors.getVendorByUserId(seller.id);
  assert.equal(seller.role, 'vendor');
  assert.equal((await users.getUserById(admin.id)).role, 'admin');
  assert.match(vendor.slug, /^ana-ruiz-/);
  assert.equal(vendor.status, 'pending_kyc');
  assert.equal(vendors.canVendorPublish(vendor), false);
});

test('application fields are validated', () => {
  const clean = normalizeApplication({ ...COMPLETE, status: 'active', charges_enabled: true });
  assert.equal(clean.rfc, 'RUPA900101AB1');
  assert.equal(clean.contact_phone, '8112345678');
  assert.equal('status' in clean || 'charges_enabled' in clean, false);
  const bad = [
    { rfc: 'XAXX010101000' }, { rfc: 'RUPA901301AB1' }, { rfc: null }, { contact_phone: '123' }, { about: 'corto' },
    { links: ['javascript:alert(1)'] }, { links: 'x' }, { links: Array(6).fill('https://a.mx') }, { display_name: 7 }
  ];
  for (const input of bad) assert.throws(() => normalizeApplication(input), ValidationError, JSON.stringify(input));
  assert.equal(normalizeShipFrom({ ...SHIP_FROM, extra: 1 }).extra, undefined);
  assert.throws(() => normalizeShipFrom({ ...SHIP_FROM, postal_code: '6400' }), ValidationError);
  assert.throws(() => normalizeShipFrom(null), ValidationError);
  assert.deepEqual(normalizeLimits({ max_active_offers: '', max_offer_price: '99.5' }), {
    max_active_offers: null, max_offer_price: 99.5
  });
  for (const value of [0, -1, 'x', 1.5]) assert.throws(() => normalizeLimits({ max_active_offers: value }), ValidationError);
});

test('the application needs every requirement', async () => {
  vendor = await vendors.updateApplication(vendor.id, normalizeApplication(COMPLETE));
  vendor = await vendors.updateVendor(vendor.id, { ship_from: normalizeShipFrom(SHIP_FROM) });
  const missing = (user) => getRequirements(vendor, user).filter((item) => !item.done).map((item) => item.key);
  assert.deepEqual(missing(seller), ['email', 'stripe']);

  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  await users.setEmailVerificationToken(seller.id, { tokenHash: 'old', expiresAt });
  await users.setEmailVerificationToken(seller.id, { tokenHash: 'new', expiresAt });
  assert.equal(await users.verifyEmailByTokenHash('old'), null);
  assert.equal((await users.verifyEmailByTokenHash('new')).id, seller.id);
  seller = await users.getUserById(seller.id);

  vendor = await vendors.updateVendor(vendor.id, { details_submitted: true, charges_enabled: true });
  assert.deepEqual(missing(seller), []);
});

test('an expired verification link does nothing', async () => {
  await users.setEmailVerificationToken(buyer.id, { tokenHash: 'late', expiresAt: new Date(Date.now() - 1000).toISOString() });
  assert.equal(await users.verifyEmailByTokenHash('late'), null);
  assert.equal((await users.getUserById(buyer.id)).is_verified, false);
});

test('only a submitted application can be approved, and it is locked meanwhile', async () => {
  assert.equal(await review('approve'), null);
  assert.equal((await publishOffer(vendor.id, offerOf(card.id))).error, 'NOT_ALLOWED');

  const results = await Promise.all([vendors.submitApplication(vendor.id, seller.id), vendors.submitApplication(vendor.id, seller.id)]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await vendors.updateApplication(vendor.id, { rfc: 'OTRO' }), null);
  assert.equal(await vendors.addInventoryPhoto(vendor.id, 'https://x', 6), null);
  assert.equal((await publishOffer(vendor.id, offerOf(card.id))).error, 'NOT_ALLOWED');

  assert.equal((await review('reject', { note: 'Falta un enlace' })).review_note, 'Falta un enlace');
  assert.equal((await vendors.addInventoryPhoto(vendor.id, 'https://a', 1)).inventory_photos.length, 1);
  assert.equal(await vendors.addInventoryPhoto(vendor.id, 'https://b', 1), null);
  assert.equal(await vendors.removeInventoryPhoto(vendor.id, 'https://b'), null);

  await vendors.submitApplication(vendor.id, seller.id);
  const approved = await review('approve', { limits: { max_active_offers: 1, max_offer_price: 500 } });
  assert.equal(approved.status, 'active');
  assert.equal(approved.review_note, null);
  assert.equal(vendors.canVendorPublish(approved), true);
});

test('new sellers publish within their limits', async () => {
  assert.equal((await publishOffer(vendor.id, offerOf(card.id, 501))).error, 'PRICE_LIMIT');
  const results = await Promise.all([publishOffer(vendor.id, offerOf(card.id)), publishOffer(vendor.id, offerOf(second.id))]);
  assert.deepEqual(results.map((r) => r.error).filter(Boolean), ['OFFER_LIMIT']);
  const published = results.find((r) => r.offer).offer;
  assert.equal((await publishOffer(vendor.id, offerOf(published.card_id, 120))).offer.price, 120);

  await review('limits', { limits: { max_active_offers: null, max_offer_price: null } });
  assert.ok((await publishOffer(vendor.id, offerOf(card.id, 9000))).offer);
  assert.ok((await publishOffer(vendor.id, offerOf(second.id, 9000))).offer);
});

test('suspending a seller takes their offers off sale everywhere', async () => {
  const { offers: [offer] } = await getCardWithOffers(card.id);
  await cart.addCartItem(buyer.id, offer.id, 1);
  const visible = async () => ({
    page: (await getCardWithOffers(card.id)).offers.length,
    catalog: (await searchCards({})).products.length,
    stock: await getAvailableStock(card.id),
    cart: (await cart.getCart(buyer.id)).items[0].stock_quantity
  });
  assert.deepEqual(await visible(), { page: 1, catalog: 2, stock: 2, cart: 2 });

  assert.equal((await review('suspend', { note: 'Quejas' })).status, 'suspended');
  assert.deepEqual(await visible(), { page: 0, catalog: 0, stock: 0, cart: 0 });
  assert.equal(await cart.addCartItem(buyer.id, offer.id, 1), null);
  await assert.rejects(
    reserveAllocations('00000000-0000-0000-0000-000000000001', [{ offer, quantity: 1 }], new Date(Date.now() + 1000)),
    { code: 'INSUFFICIENT_STOCK' }
  );

  await review('reinstate');
  assert.deepEqual(await visible(), { page: 1, catalog: 2, stock: 2, cart: 2 });
  await vendors.updateVendor(vendor.id, { charges_enabled: false });
  assert.equal((await visible()).page, 0);

  const history = (await vendors.listVendorReviews(vendor.id)).map((item) => item.action);
  assert.deepEqual(history, ['reinstate', 'suspend', 'limits', 'approve', 'submit', 'reject', 'submit']);
});

test('the store itself sells without review and cannot be suspended', async () => {
  const store = await vendors.createVendor({ userId: buyer.id, displayName: 'Dingerbites', slug: 'dingerbites' });
  await query('UPDATE vendors SET is_platform = true WHERE id = $1', [store.id]);
  await createOffer({ ...offerOf(card.id), vendor_id: store.id });
  assert.equal((await getCardWithOffers(card.id)).offers.length, 1);
  assert.equal(await vendors.reviewVendor(store.id, { action: 'suspend', note: 'x', adminUserId: admin.id }), null);
  assert.equal((await vendors.listVendors()).vendors.some((item) => item.id === store.id), false);
  assert.equal((await vendors.listVendors({ status: 'active' })).pagination.total, 1);
});

test('shared limits: exact under load, all or nothing, and they expire', async () => {
  const rule = (key, limit, windowMs = 60_000) => ({ key, limit, windowMs });
  const results = await Promise.all(Array.from({ length: 8 }, () => consumeRateLimits([rule('a', 5), rule('b', 100)])));
  assert.equal(results.filter((r) => r.allowed).length, 5);
  assert.equal((await consumeRateLimits([rule('b', 6)])).allowed, true); // the 3 refused ones did not spend "b"
  assert.equal((await consumeRateLimits([rule('b', 6)])).allowed, false);
  await refundRateLimits([rule('a', 5)]);
  assert.equal((await consumeRateLimits([rule('a', 5)])).allowed, true);
  await clearRateLimits([rule('a', 5)]);
  assert.equal((await consumeRateLimits([rule('a', 1)])).allowed, true);
  await consumeRateLimits([rule('c', 1, -1)]);
  assert.equal((await consumeRateLimits([rule('c', 1)])).allowed, true);
});

test('login: failures are limited per mailbox and a success clears them', async () => {
  delete process.env.TURNSTILE_SECRET_KEY;
  const attempt = (email) => reserveLoginAttempt({ email, ip: '10.0.0.1' });
  let allowed = 0;
  while ((await attempt('v.ictim+1@gmail.com')).allowed && allowed < 50) allowed += 1;
  assert.equal(allowed, 23); // 3 free + 20 more
  assert.equal((await attempt('victim@gmail.com')).reason, 'RATE_LIMITED');
  const other = await attempt('other@example.com');
  assert.equal(other.allowed, true);
  await other.onSuccess();
  assert.equal((await attempt('other@example.com')).allowed, true);

  process.env.TURNSTILE_SECRET_KEY = 's';
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'k';
  for (let i = 0; i < 4; i += 1) await attempt('third@example.com');
  assert.equal((await attempt('third@example.com')).reason, 'BOT_CHECK_REQUIRED');
  delete process.env.TURNSTILE_SECRET_KEY;
  delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
});

test('emails escape what people write', () => {
  const html = renderEmail({ title: '<b>x</b>', paragraphs: ['<a href="x">'], button: { label: 'Ir', url: 'https://a.mx/?a=1&b="' } });
  assert.equal(/<b>|<a href="x">/.test(html), false);
});
