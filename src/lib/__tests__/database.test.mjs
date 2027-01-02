import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { query, withTransaction, getPool } from '../db/index.js';
import * as users from '../db/users.js';
import * as cart from '../db/cart.js';
import * as addresses from '../db/addresses.js';
import * as saved from '../db/savedCards.js';
import * as notifications from '../db/notifications.js';
import * as coupons from '../db/coupons.js';
import * as reviews from '../db/reviews.js';
import * as questions from '../db/questions.js';
import * as banners from '../db/banners.js';
import * as orders from '../db/orders.js';
import { getDashboard } from '../db/dashboard.js';
import { upsertCard } from '../db/cards.js';
import { createOffer } from '../db/offers.js';
import { createVendor } from '../db/vendors.js';
import { searchCards, getSearchSuggestions } from '../search/catalogSearch.js';

const MISSING = '00000000-0000-0000-0000-000000000000';
let buyer, other, seller, vendor, card, offer, second;

const newUser = (email, role) =>
  users.createUser({ email, password_hash: 'x', first_name: 'Ana', last_name: 'Ruiz', role });

before(async () => {
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });

  buyer = await newUser('buyer@example.com');
  other = await newUser('other@example.com');
  seller = await newUser('seller@example.com', 'vendor');
  vendor = await createVendor({ userId: seller.id, displayName: 'Cartas MX', slug: 'cartas-mx' });
  await query(`UPDATE vendors SET status = 'active', charges_enabled = true WHERE id = $1`, [vendor.id]);
  card = await upsertCard({
    tcg_product_id: 501, tcg_category_id: 3, tcg_group_id: 10, tcg_category_name: 'Pokemon',
    tcg_group_name: 'Base Set', name: 'Charizard'
  });
  second = await upsertCard({
    tcg_product_id: 502, tcg_category_id: 1, tcg_group_id: 20, tcg_category_name: 'Magic',
    tcg_group_name: 'Alpha', name: 'Black Lotus'
  });
  offer = await createOffer({ card_id: card.id, vendor_id: vendor.id, price: 150.5, stock_quantity: 3 });
});

after(() => getPool().end());

test('amounts come back as numbers', () => {
  assert.strictEqual(offer.price, 150.5);
  assert.strictEqual(card.tcg_product_id, 501);
});

test('ids that are not UUIDs are "not found", not SQL errors', async () => {
  assert.equal(await users.getUserById('abc'), null);
  assert.equal(await orders.getOrderDetails('1'), null);
  assert.equal(await cart.addCartItem(buyer.id, 'abc'), null);
  assert.equal(await saved.addToWishlist(buyer.id, undefined), 'not_found');
});

test('cart: adds, respects the stock and rejects bad quantities', async () => {
  assert.equal((await cart.addCartItem(buyer.id, offer.id, 2)).quantity, 2);
  assert.deepEqual(await cart.addCartItem(buyer.id, offer.id, 2), {
    error: 'INSUFFICIENT_STOCK', availableStock: 3
  });
  for (const quantity of [0, -1, 1.5, 'x']) {
    assert.equal((await cart.addCartItem(buyer.id, offer.id, quantity)).error, 'INVALID_QUANTITY');
  }
  const { items, totalItems, totalPrice } = await cart.getCart(buyer.id);
  assert.equal(items[0].offer_id, offer.id);
  assert.equal(items[0].vendor_name, 'Cartas MX');
  assert.equal(totalItems, 2);
  assert.equal(totalPrice, 301);
});

test('cart: nobody can touch the lines of another user', async () => {
  const [line] = (await cart.getCart(buyer.id)).items;
  assert.equal(await cart.updateCartItem(other.id, line.id, 1), null);
  assert.equal(await cart.removeCartItem(other.id, line.id), false);
  assert.equal((await cart.getCart(buyer.id)).totalItems, 2);
});

test('cart: merging the browser cart twice does not add units twice', async () => {
  const lines = [{ offerId: offer.id, quantity: 9 }, { offerId: MISSING, quantity: 1 }, { offerId: 'x' }, null];
  await cart.mergeCart(buyer.id, lines);
  await cart.mergeCart(buyer.id, lines);
  assert.equal((await cart.getCart(buyer.id)).totalItems, 3);
});

test('cart: simultaneous adds never exceed the stock', async () => {
  await cart.clearCart(other.id);
  await Promise.all(Array.from({ length: 6 }, () => cart.addCartItem(other.id, offer.id, 1)));
  assert.equal((await cart.getCart(other.id)).totalItems, 3);
});

test('addresses: one default per type, only the owner edits', async () => {
  const data = {
    first_name: 'Ana', last_name: 'Ruiz', address_line_1: 'Calle 1', city: 'Monterrey',
    state: 'NL', postal_code: '64000', is_default: true
  };
  const first = await addresses.createAddress(buyer.id, data);
  const latest = await addresses.createAddress(buyer.id, data);
  const list = await addresses.listAddresses(buyer.id);
  assert.deepEqual(list.filter((a) => a.is_default).map((a) => a.id), [latest.id]);

  await addresses.updateAddress(buyer.id, first.id, { is_default: true, city: 'Saltillo' });
  const [current] = await addresses.listAddresses(buyer.id);
  assert.equal(current.id, first.id);
  assert.equal(current.city, 'Saltillo');
  assert.equal(await addresses.updateAddress(other.id, first.id, { city: 'X' }), null);
  assert.equal(await addresses.deleteAddress(other.id, first.id), false);
});

test('wishlist and stock alerts', async () => {
  assert.ok((await saved.addToWishlist(buyer.id, card.id)).id);
  assert.equal(await saved.addToWishlist(buyer.id, card.id), 'exists');
  const [item] = await saved.listWishlist(buyer.id);
  assert.equal(item.price, 150.5);
  assert.equal(item.stock_quantity, 3);

  await saved.addStockAlert(buyer.id, second.id);
  assert.equal(await saved.getAvailableStock(second.id), 0);
  assert.equal((await saved.listStockAlertSubscribers(second.id))[0].email, 'buyer@example.com');
  assert.equal(await saved.removeStockAlert(buyer.id, second.id), true);
  assert.equal((await saved.listStockAlerts(buyer.id)).length, 0);
});

test('notifications are read only by their owner', async () => {
  const note = await notifications.createNotification({ userId: buyer.id, title: 'Hola', message: 'Uno' });
  assert.equal(await notifications.markNotificationsAsRead(other.id, [note.id]), 0);
  assert.equal(await notifications.markNotificationsAsRead(buyer.id, ['bad-id']), 0);
  assert.equal((await notifications.listNotificationsForUser(buyer.id)).unreadCount, 1);
  assert.equal(await notifications.markNotificationsAsRead(buyer.id), 1);
});

test('password reset links work once and expire', async () => {
  const inOneHour = new Date(Date.now() + 3600e3);
  await users.setPasswordResetToken(other.id, { tokenHash: 'old', expiresAt: new Date(Date.now() - 1000) });
  assert.equal(await users.resetPasswordWithToken('old', 'new'), null);
  await users.setPasswordResetToken(other.id, { tokenHash: 'h1', expiresAt: inOneHour });
  assert.equal((await users.resetPasswordWithToken('h1', 'new')).id, other.id);
  assert.equal(await users.resetPasswordWithToken('h1', 'newer'), null);
  assert.equal((await users.getUserByEmail('other@example.com')).password_hash, 'new');
});

test('admin user list never exposes password hashes', async () => {
  const { users: list, stats } = await users.listUsersAdmin({ search: 'buyer', sortBy: 'email; DROP TABLE users' });
  assert.equal(list.length, 1);
  assert.equal(stats.total_users, 1);
  assert.ok(!('password_hash' in list[0]));
});

test('coupons price the cart from the database', async () => {
  await coupons.createCoupon({ code: 'promo', discount_value: 10, usage_mode: 'multi_use' }, seller.id);
  await assert.rejects(
    coupons.createCoupon({ code: 'PROMO', discount_value: 5 }, seller.id),
    /Ya existe un cupón/
  );
  const valid = await coupons.validateCoupon({
    code: ' promo ', userId: buyer.id, customerEmail: buyer.email,
    lines: [{ offer_id: offer.id, quantity: 2, unit_price: 99999 }]
  });
  assert.equal(valid.discount_amount, 30.1);
  const updated = await coupons.updateCoupon(valid.id, { active: false }, seller.id);
  assert.equal(updated.code, 'PROMO');
  assert.equal(await coupons.validateCoupon({
    code: 'PROMO', userId: null, customerEmail: 'a@b.c', lines: [{ offer_id: offer.id, quantity: 1 }]
  }), null);
});

async function placeOrder() {
  const { order, slices } = await orders.createOrder({
    user_id: buyer.id, status: 'authorized', subtotal: 150.5, shipping_total: 89, total: 239.5,
    customer_email: 'buyer@example.com', customer_name: 'Ana Ruiz',
    shipping_address: { street: 'Calle 1', city: 'Monterrey', state: 'NL', postal_code: '64000', phone: '81' },
    slices: [{
      vendor_id: vendor.id, subtotal: 150.5, shipping_amount: 89, total: 239.5, application_fee: 15,
      payment_intent_id: 'pi_1', status: 'authorized',
      items: [{
        offer_id: offer.id, card_id: card.id, card_name: 'Charizard', condition: 'NM', language: 'EN',
        finish: 'normal', quantity: 1, unit_price: 150.5, line_total: 150.5
      }]
    }]
  });
  return { order, slice: slices[0] };
}

test('orders: lists, details and dashboard', async () => {
  const { order, slice } = await placeOrder();
  assert.equal((await orders.listOrders({ userId: other.id })).orders.length, 0);
  assert.equal((await orders.listOrders({ userId: buyer.id })).orders[0].item_count, 1);
  assert.equal((await orders.listOrders({ search: 'ana r', dateFrom: '2020-01-01', dateTo: 'x' })).pagination.total, 1);
  assert.equal((await orders.listOrders({ dateTo: '2020-01-01' })).pagination.total, 0);

  const details = await orders.getOrderDetails(order.id);
  assert.equal(details.order.shipping_address_formatted, 'Calle 1, Monterrey, NL, 64000');
  assert.equal(details.items[0].variant_name, 'NM · normal · EN · Cartas MX');
  // The buyer must not see the fees or the link that allows one review.
  assert.doesNotMatch(JSON.stringify(details), /application_fee|review_token|payment_intent/);
  assert.ok(!('review_token' in (await orders.listOrdersByVendor(vendor.id))[0]));
  assert.equal((await orders.getOrderByPaymentIntent('pi_1')).id, order.id);

  assert.equal((await getDashboard()).stats.revenue_today, 0);
  await orders.updateSlice(slice.id, { status: 'captured', captured_at: new Date() });
  const dashboard = await getDashboard();
  assert.equal(dashboard.stats.revenue_today, 239.5);
  assert.equal(dashboard.topProducts[0].total_sold, 1);
  assert.equal(dashboard.salesByLocation[0].city, 'Monterrey');
});

test('reviews: one per user and card, verified by a paid order, no emails', async () => {
  await reviews.createCardReview({ cardId: card.id, userId: buyer.id, rating: 5 });
  assert.equal(await reviews.createCardReview({ cardId: card.id, userId: buyer.id, rating: 1 }), 'exists');
  await reviews.createCardReview({ cardId: card.id, userId: other.id, rating: 3 });
  const { reviews: list } = await reviews.listCardReviews({ cardId: card.id });
  assert.deepEqual(list.map((r) => [r.rating, r.verified]).sort(), [[3, false], [5, true]]);
  assert.doesNotMatch(JSON.stringify(list), /@example\.com/);
});

test('an order review link is used once, and is kept if saving fails', async () => {
  const { order } = await placeOrder();
  const { rows } = await query('SELECT review_token FROM orders WHERE id = $1', [order.id]);
  const token = rows[0].review_token;
  const write = (rating) => withTransaction(async (client) => {
    const orderId = await reviews.consumeOrderReviewToken(client, token);
    return orderId && reviews.createGeneralReview(client, {
      author_name: 'Ana', rating, comment: 'Bien', order_id: orderId
    });
  });
  await assert.rejects(write(9));
  assert.ok(await reviews.getOrderByReviewToken(token));
  assert.equal((await write(5)).rating, 5);
  assert.equal(await write(5), null);

  const [published] = (await reviews.listGeneralReviews()).reviews;
  assert.ok(!('order_id' in published));
});

test('questions are public only when answered', async () => {
  const asked = await questions.createQuestion({ cardId: card.id, userId: buyer.id, question: '¿Está en español?' });
  assert.equal((await questions.listAnsweredQuestions(card.id)).length, 0);
  assert.equal((await questions.listQuestionsAdmin({ status: 'pending' })).questions[0].user_email, 'buyer@example.com');
  const answered = await questions.answerQuestion(asked.id, { answer: 'No', adminUserId: seller.id });
  assert.equal(answered.product_slug, card.slug);
  assert.deepEqual(
    Object.keys((await questions.listAnsweredQuestions(card.id))[0]).sort(),
    ['answer', 'answered_at', 'created_at', 'id', 'question', 'status']
  );
});

test('banners outside their dates are hidden', async () => {
  const banner = await banners.createBanner({ image_url: 'https://x/a.webp', ends_at: '2020-01-01' });
  assert.equal((await banners.listBanners({ onlyVisible: true })).length, 0);
  await banners.updateBanner(banner.id, { ends_at: '' });
  assert.equal((await banners.listBanners({ onlyVisible: true })).length, 1);
  assert.equal(await banners.deleteBanner(banner.id), true);
});

test('catalog search: text, typos, several filters and stock', async () => {
  const names = async (filters) => (await searchCards(filters)).products.map((p) => p.name).sort();
  assert.deepEqual(await names({ q: 'charizrd' }), ['Charizard']);
  assert.deepEqual(await names({ inStockOnly: 'true' }), ['Charizard']);
  assert.deepEqual(await names({ tcgCategoryId: '1,3', inStockOnly: 'false' }), ['Black Lotus', 'Charizard']);
  assert.deepEqual(await names({ condition: 'LP,NM' }), ['Charizard']);
  assert.deepEqual(await names({ condition: 'LP' }), []);
  assert.deepEqual(await names({ page: 'abc', limit: '-5', tcgGroupId: 'x' }), ['Charizard']);
  assert.equal((await getSearchSuggestions('lotus'))[0].label, 'Black Lotus');
});
