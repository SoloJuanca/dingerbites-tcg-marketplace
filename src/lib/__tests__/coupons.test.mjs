import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCoupon, evaluateCoupon, CouponValidationError } from '../coupons.js';

const items = [
  { card_id: 'a', tcg_category_id: 3, tcg_group_id: 10, unit_price: 100, quantity: 2 },
  { card_id: 'b', tcg_category_id: 1, tcg_group_id: 20, unit_price: 50, quantity: 1 }
];
const unused = { total: 0, byCustomer: 0 };
const coupon = (data) => normalizeCoupon({ code: 'x', discount_value: 10, ...data });
const evaluate = (data, context = {}) =>
  evaluateCoupon(coupon(data), { items, redemptions: unused, ...context });

test('a percentage applies to the whole cart', () => {
  const result = evaluate({});
  assert.equal(result.valid, true);
  assert.equal(result.discount_amount, 25);
});

test('the discount never exceeds the subtotal or its own maximum', () => {
  assert.equal(evaluate({ discount_type: 'fixed', discount_value: 1000 }).discount_amount, 250);
  assert.equal(evaluate({ discount_value: 50, max_discount_amount: 30 }).discount_amount, 30);
});

test('scope limits which cards count', () => {
  assert.equal(evaluate({ scope_type: 'game', scope_ids: ['3'] }).discount_amount, 20);
  assert.equal(evaluate({ scope_type: 'set', scope_ids: [20] }).discount_amount, 5);
  assert.equal(evaluate({ scope_type: 'card', scope_ids: ['z'] }).reason_code, 'NO_ELIGIBLE_ITEMS');
});

test('dates, minimum and redemption limits are enforced', () => {
  const now = Date.now();
  assert.equal(evaluate({ valid_from: now + 60000 }).reason_code, 'NOT_STARTED');
  assert.equal(evaluate({ expires_at: now - 60000 }).reason_code, 'EXPIRED');
  assert.equal(evaluate({ min_order_amount: 251 }).reason_code, 'MIN_ORDER_NOT_MET');
  assert.equal(
    evaluate({}, { redemptions: { total: 1, byCustomer: 0 } }).reason_code,
    'TOTAL_REDEMPTIONS_EXCEEDED'
  );
  assert.equal(
    evaluate({ max_redemptions_total: 5 }, { redemptions: { total: 1, byCustomer: 1 } }).reason_code,
    'CUSTOMER_REDEMPTIONS_EXCEEDED'
  );
});

test('a personal coupon only works for its owner', () => {
  const mine = { target_type: 'user', target_user_id: 'u1' };
  assert.equal(evaluate(mine, { userId: 'u1' }).valid, true);
  assert.equal(evaluate(mine, { userId: 'u2' }).reason_code, 'NOT_ALLOWED_FOR_CUSTOMER');
  assert.equal(evaluate(mine, {}).valid, false);
});

test('invalid coupons are rejected when saved', () => {
  for (const data of [
    { code: '' }, { discount_value: 0 }, { discount_value: 101 }, { scope_type: 'set' },
    { scope_type: 'brand' }, { target_type: 'user' }, { expires_at: 'mañana' }, { max_redemptions_total: 0 }
  ]) {
    assert.throws(() => coupon(data), CouponValidationError, JSON.stringify(data));
  }
});
