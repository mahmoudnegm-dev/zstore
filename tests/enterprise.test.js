'use strict';
/* Pure-logic tests for server/enterprise.js - no DB, no server.
 * Run: node --test tests/enterprise.test.js
 * (tests/api.test.js is the end-to-end suite and needs a running API + MySQL.) */
const { test } = require('node:test');
const assert = require('node:assert');
const { offerActive, offerDiscount, validateCouponRules, calcTotals, normalizeSections, toCsv,
  parseTickerItems, tickerSettings, bestOffer, checkoutQuote, loyaltyPoints,
  loyaltySettings, loyaltyRedemption, loyaltyOrderDelta, cartLines,
  orderBenefitsCounted, usageCountedEffective, loyaltyDesiredNet, loyaltyTransitionDelta, likeEscape, clampLimit, aggregateQty,
  ramOf, validRam, syncRamSpecs, productMatchesFilters, facetsFromProducts,
  normalizeSearchText, searchTermGroups, buildSearchClause } = require('../server/enterprise');

const NOW = new Date('2026-12-26T12:00:00');
const PRODUCTS = [
  { id: 1, name: 'iPhone', brand: 'Apple', category_id: 10, price: 1000 },
  { id: 2, name: 'Galaxy', brand: 'Samsung', category_id: 10, price: 500 },
  { id: 3, name: 'Case', brand: 'Z', category_id: 20, price: 100 },
];
const offer = over => ({ type: 'percent', discount_type: 'percent', discount_value: 10, active: 1, ...over });

test('offerActive: window, inactive flag and usage limit', () => {
  assert.equal(offerActive(offer({}), NOW), true);
  assert.equal(offerActive(offer({ active: 0 }), NOW), false);
  assert.equal(offerActive(offer({ starts_at: '2026-12-27 00:00:00' }), NOW), false, 'not started');
  assert.equal(offerActive(offer({ ends_at: '2026-12-25 23:59:59' }), NOW), false, 'expired');
  assert.equal(offerActive(offer({ starts_at: '2026-12-26', ends_at: '2026-12-26' }), NOW), true, 'date-only end = through that day');
  assert.equal(offerActive(offer({ usage_limit: 5, used_count: 5 }), NOW), false, 'usage exhausted');
  assert.equal(offerActive(offer({ usage_limit: 5, used_count: 4 }), NOW), true);
  assert.equal(offerActive(offer({ usage_limit: null, used_count: 999 }), NOW), true, 'null limit = unlimited');
  assert.equal(offerActive(null, NOW), false);
});

test('offerDiscount: percent / fixed, capped at the eligible base', () => {
  const cart = [{ id: 1, qty: 2 }, { id: 3, qty: 1 }]; // 2100
  assert.equal(offerDiscount(offer({ discount_value: 10 }), cart, PRODUCTS, NOW), 210);
  assert.equal(offerDiscount(offer({ type: 'fixed', discount_type: 'fixed', discount_value: 300 }), cart, PRODUCTS, NOW), 300);
  assert.equal(offerDiscount(offer({ type: 'fixed', discount_type: 'fixed', discount_value: 99999 }), cart, PRODUCTS, NOW), 2100, 'never exceeds base');
  assert.equal(offerDiscount(offer({ discount_value: 150 }), cart, PRODUCTS, NOW), 2100, 'percent clamped to 100');
  assert.equal(offerDiscount(offer({ ends_at: '2026-01-01' }), cart, PRODUCTS, NOW), 0, 'expired offer gives nothing');
  // product_id alias + client-sent price is ignored (server price wins)
  assert.equal(offerDiscount(offer({ discount_value: 10 }), [{ product_id: 1, qty: 1, price: 1 }], PRODUCTS, NOW), 100);
});

test('offerDiscount: scope by product_ids / brand / category and min_subtotal', () => {
  const cart = [{ id: 1, qty: 1 }, { id: 2, qty: 1 }, { id: 3, qty: 1 }]; // 1600
  assert.equal(offerDiscount(offer({ product_ids: [3], discount_value: 50 }), cart, PRODUCTS, NOW), 50);
  assert.equal(offerDiscount(offer({ product_ids: '[1,2]', discount_value: 10 }), cart, PRODUCTS, NOW), 150, 'JSON string product_ids');
  assert.equal(offerDiscount(offer({ type: 'brand', brand: 'apple', discount_value: 10 }), cart, PRODUCTS, NOW), 100, 'brand case-insensitive');
  assert.equal(offerDiscount(offer({ type: 'category', category_id: 10, discount_value: 10 }), cart, PRODUCTS, NOW), 150);
  assert.equal(offerDiscount(offer({ brand: 'Nokia', discount_value: 10 }), cart, PRODUCTS, NOW), 0, 'nothing in scope');
  assert.equal(offerDiscount(offer({ min_subtotal: 2000, discount_value: 10 }), cart, PRODUCTS, NOW), 0, 'below min subtotal');
  assert.equal(offerDiscount(offer({ min_subtotal: 1600, discount_value: 10 }), cart, PRODUCTS, NOW), 160);
});

test('offerDiscount: bogo discounts the cheapest unit of each pair', () => {
  const bogo = over => offer({ type: 'bogo', discount_type: 'bogo', ...over });
  // units 1000,500,100,100 -> 2 pairs -> cheapest 2 free = 200
  assert.equal(offerDiscount(bogo({ discount_value: 100 }), [{ id: 1, qty: 1 }, { id: 2, qty: 1 }, { id: 3, qty: 2 }], PRODUCTS, NOW), 200);
  assert.equal(offerDiscount(bogo({ discount_value: 0 }), [{ id: 3, qty: 2 }], PRODUCTS, NOW), 100, 'value 0 defaults to free');
  assert.equal(offerDiscount(bogo({ discount_value: 50 }), [{ id: 3, qty: 3 }], PRODUCTS, NOW), 50, '50% off 1 of 3 (one pair)');
  assert.equal(offerDiscount(bogo({ discount_value: 100 }), [{ id: 3, qty: 1 }], PRODUCTS, NOW), 0, 'single unit, no pair');
});

test('offerDiscount: bundle needs two distinct eligible products', () => {
  const bundle = over => offer({ type: 'bundle', discount_type: 'percent', discount_value: 20, ...over });
  assert.equal(offerDiscount(bundle({}), [{ id: 1, qty: 1 }, { id: 3, qty: 1 }], PRODUCTS, NOW), 220);
  assert.equal(offerDiscount(bundle({}), [{ id: 3, qty: 5 }], PRODUCTS, NOW), 0, 'same product x5 is not a bundle');
  assert.equal(offerDiscount(bundle({ discount_type: 'fixed', discount_value: 150 }), [{ id: 1, qty: 1 }, { id: 2, qty: 1 }], PRODUCTS, NOW), 150);
});

const coupon = over => ({ code: 'SAVE10', type: 'percent', value: 10, active: 1, ...over });

test('validateCouponRules: percent with max_discount cap, fixed capped at subtotal', () => {
  assert.deepEqual(
    (({ ok, discount, subtotal, total }) => ({ ok, discount, subtotal, total }))(validateCouponRules(coupon({}), { now: NOW, subtotal: 1000 })),
    { ok: true, discount: 100, subtotal: 1000, total: 900 });
  assert.equal(validateCouponRules(coupon({ value: 50, max_discount: 200 }), { now: NOW, subtotal: 1000 }).discount, 200, 'percent cap');
  assert.equal(validateCouponRules(coupon({ type: 'fixed', value: 5000 }), { now: NOW, subtotal: 1000 }).discount, 1000, 'fixed cap');
  assert.equal(validateCouponRules(coupon({ value: 10 }), { now: NOW, subtotal: 999 }).discount, 99.9, '2-decimal rounding');
});

test('validateCouponRules: expired / not started / inactive / unknown', () => {
  assert.equal(validateCouponRules(coupon({ ends_at: '2026-12-25' }), { now: NOW, subtotal: 1000 }).ok, false);
  assert.equal(validateCouponRules(coupon({ starts_at: '2026-12-27' }), { now: NOW, subtotal: 1000 }).ok, false);
  assert.equal(validateCouponRules(coupon({ active: 0 }), { now: NOW, subtotal: 1000 }).ok, false);
  assert.equal(validateCouponRules(null, { now: NOW, subtotal: 1000 }).ok, false);
  assert.equal(validateCouponRules(coupon({ ends_at: '2026-12-26' }), { now: NOW, subtotal: 1000 }).ok, true, 'valid through end date');
});

test('validateCouponRules: usage limit, per-phone limit, min subtotal', () => {
  assert.equal(validateCouponRules(coupon({ usage_limit: 3 }), { now: NOW, subtotal: 1000, used_count: 3 }).ok, false);
  assert.equal(validateCouponRules(coupon({ usage_limit: 3 }), { now: NOW, subtotal: 1000, used_count: 2 }).ok, true);
  assert.equal(validateCouponRules(coupon({ per_phone_limit: 1 }), { now: NOW, subtotal: 1000, phone_used: 1 }).ok, false);
  assert.equal(validateCouponRules(coupon({ per_phone_limit: 1 }), { now: NOW, subtotal: 1000, phone_used: 0 }).ok, true);
  assert.equal(validateCouponRules(coupon({ min_subtotal: 1500 }), { now: NOW, subtotal: 1000 }).ok, false);
  assert.equal(validateCouponRules(coupon({ min_subtotal: 1000 }), { now: NOW, subtotal: 1000 }).ok, true);
});

test('calcTotals: delivery fee, free-over threshold after discount, pickup', () => {
  assert.deepEqual(calcTotals({ subtotal: 1000, discount: 100, delivery_fee: 50 }),
    { subtotal: 1000, discount: 100, delivery_fee: 50, total: 950 });
  assert.equal(calcTotals({ subtotal: 1000, delivery_fee: 50, free_delivery_over: 1000 }).delivery_fee, 0);
  assert.equal(calcTotals({ subtotal: 1000, discount: 100, delivery_fee: 50, free_delivery_over: 1000 }).delivery_fee, 50,
    'threshold checked after discount (900 < 1000)');
  assert.equal(calcTotals({ subtotal: 1000, delivery: false, delivery_fee: 50 }).delivery_fee, 0, 'pickup pays no fee');
  assert.equal(calcTotals({ subtotal: 100, discount: 500, delivery_fee: 0 }).total, 0, 'discount capped at subtotal');
  assert.equal(calcTotals({ subtotal: 100, delivery_fee: 50, free_delivery_over: 0 }).delivery_fee, 50, '0 threshold disables free delivery');
  assert.deepEqual(calcTotals([{ id: 1, qty: 2 }], PRODUCTS, { delivery_fee: 30 }),
    { subtotal: 2000, discount: 0, delivery_fee: 30, total: 2030 });
});

test('normalizeSections: order/enabled/title bulk shape, duplicates rejected', () => {
  const s = normalizeSections([{ key: 'deals', title: 'خصومات', enabled: true, sort: 5 }, { section_key: 'hero', title: 'Hero', enabled: 0, sort: 1 }]);
  assert.deepEqual(s.map(x => [x.key, x.enabled, x.sort]), [['hero', 0, 0], ['deals', 1, 1]]);
  assert.equal(normalizeSections([{ key: 'hero' }, { key: 'hero' }]), null);
  assert.equal(normalizeSections([{ key: 'Bad Key!' }]), null);
  assert.equal(normalizeSections('nope'), null);
  assert.deepEqual(normalizeSections({ sections: [{ key: 'hero', order: 2 }] }).map(x => x.key), ['hero']);
});

test('toCsv: quoting and formula-injection guard', () => {
  const csv = toCsv(['name', 'note'], [['a,"b"', '=SUM(A1)'], ['x', null]]);
  assert.ok(csv.startsWith('\ufeffname,note\r\n'));
  assert.ok(csv.includes('"a,""b""",\'=SUM(A1)'));
});

/* ---------------- phase 2: ticker / checkout quote / loyalty / filters ---------------- */

test('tickerSettings: unset keys get enabled + default lines + speed 30', () => {
  const d = tickerSettings({});
  assert.equal(d.ticker_enabled, '1');
  assert.equal(d.ticker_speed, '30');
  assert.ok(d.ticker_items.length > 0);
  assert.equal(d.ticker.enabled, true);
  assert.ok(d.ticker.items.length >= 3);
  assert.equal(tickerSettings({ ticker_enabled: null, ticker_items: null, ticker_speed: null }).ticker.enabled, true);
});

test('tickerSettings: disabled hides it, empty items fall back to seeded defaults; speed clamped', () => {
  assert.equal(tickerSettings({ ticker_enabled: '0', ticker_items: 'عرض' }).ticker.enabled, false);
  assert.equal(tickerSettings({ ticker_enabled: '0', ticker_items: '' }).ticker.enabled, false, 'hide via ticker_enabled=0');
  assert.ok(tickerSettings({ ticker_enabled: '1', ticker_items: '' }).ticker.items.length >= 3, 'empty items = seeded defaults');
  assert.equal(tickerSettings({ ticker_items: '   \n | ' }).ticker.items.length, 0, 'separator-only items parse to none');
  assert.equal(tickerSettings({ ticker_speed: '2' }).ticker_speed, '5');
  assert.equal(tickerSettings({ ticker_speed: '999' }).ticker_speed, '120');
  assert.equal(tickerSettings({ ticker_speed: 'abc' }).ticker_speed, '30');
  assert.equal(tickerSettings({ ticker_speed: 45 }).ticker.speed, 45);
});

test('parseTickerItems: newline and | separators, ::link internal only', () => {
  assert.deepEqual(parseTickerItems('عرض أول::/offers\nعرض تاني|عرض تالت::/products?offers=1'), [
    { text: 'عرض أول', link: '/offers' },
    { text: 'عرض تاني', link: null },
    { text: 'عرض تالت', link: '/products?offers=1' },
  ]);
  assert.equal(parseTickerItems('خطر::javascript:alert(1)')[0].link, null);
  assert.equal(parseTickerItems('خارجي::https://example.com')[0].link, null);
  assert.equal(parseTickerItems('بروتوكول:://evil.example')[0].link, null);
  assert.deepEqual(parseTickerItems(''), []);
  assert.equal(parseTickerItems(Array(30).fill('عرض').join('\n')).length, 20, 'capped at 20');
});

test('bestOffer: largest discount wins, priority then id break ties, inactive ignored', () => {
  const cart = [{ id: 1, qty: 1 }]; // 1000
  const offers = [
    offer({ id: 1, discount_value: 10, priority: 99 }),
    offer({ id: 2, discount_value: 20, priority: 0 }),
    offer({ id: 3, discount_value: 50, active: 0 }),
  ];
  assert.equal(bestOffer(offers, cart, PRODUCTS, NOW).offer.id, 2);
  const tied = [offer({ id: 1, discount_value: 10, priority: 1 }), offer({ id: 2, discount_value: 10, priority: 5 })];
  assert.equal(bestOffer(tied, cart, PRODUCTS, NOW).offer.id, 2, 'priority breaks tie');
  const tied2 = [offer({ id: 1, discount_value: 10, priority: 5 }), offer({ id: 2, discount_value: 10, priority: 5 })];
  assert.equal(bestOffer(tied2, cart, PRODUCTS, NOW).offer.id, 2, 'id breaks tie');
  assert.equal(bestOffer([], cart, PRODUCTS, NOW), null);
  assert.equal(bestOffer([offer({ brand: 'Nokia' })], cart, PRODUCTS, NOW), null);
});

test('checkoutQuote: offer auto-applies, coupon stacks on post-offer amount', () => {
  const cart = [{ id: 1, qty: 1 }, { id: 3, qty: 1 }]; // 1100
  const q = checkoutQuote(cart, PRODUCTS, {
    now: NOW,
    offers: [offer({ id: 7, title: 'خصم 10%', discount_value: 10 })],
    coupon: coupon({ value: 10 }),
    delivery_fee: 50, free_delivery_over: 0,
  });
  assert.equal(q.subtotal, 1100);
  assert.equal(q.offer_discount, 110);
  assert.equal(q.offer.id, 7);
  assert.equal(q.coupon_discount, 99, '10% of 990 (post-offer), not of 1100');
  assert.equal(q.discount, 209);
  assert.equal(q.total, 1100 - 209 + 50);
  assert.equal(q.coupon_error, null);
});

test('checkoutQuote: coupon min_subtotal judged post-offer; invalid coupon reported, offer still applies', () => {
  const cart = [{ id: 1, qty: 1 }]; // 1000
  const q = checkoutQuote(cart, PRODUCTS, {
    now: NOW,
    offers: [offer({ id: 1, discount_value: 50 })],
    coupon: coupon({ value: 10, min_subtotal: 600 }),
  });
  assert.equal(q.offer_discount, 500);
  assert.equal(q.coupon_discount, 0);
  assert.ok(q.coupon_error, 'post-offer 500 < min 600');
  assert.equal(q.total, 500);
  const q2 = checkoutQuote(cart, PRODUCTS, { now: NOW, offers: [], coupon: coupon({ ends_at: '2026-01-01' }) });
  assert.equal(q2.offer, null);
  assert.ok(q2.coupon_error);
  assert.equal(q2.total, 1000);
});

test('checkoutQuote: no offers/coupon, pickup, free delivery after discounts, client price ignored', () => {
  const q = checkoutQuote([{ id: 1, qty: 1, price: 1 }], PRODUCTS, { now: NOW, offers: [], delivery: false, delivery_fee: 80 });
  assert.deepEqual([q.subtotal, q.discount, q.delivery_fee, q.total], [1000, 0, 0, 1000]);
  const q2 = checkoutQuote([{ id: 1, qty: 1 }], PRODUCTS, {
    now: NOW, offers: [offer({ id: 1, discount_value: 10 })], delivery_fee: 50, free_delivery_over: 900,
  });
  assert.equal(q2.delivery_fee, 0, '900 after discount reaches free-delivery threshold');
  assert.equal(q2.total, 900);
});

test('loyaltyPoints: 1 per full 100 EGP, never negative', () => {
  assert.equal(loyaltyPoints(0), 0);
  assert.equal(loyaltyPoints(99.99), 0);
  assert.equal(loyaltyPoints(100), 1);
  assert.equal(loyaltyPoints(12345), 123);
  assert.equal(loyaltyPoints(-500), 0);
  assert.equal(loyaltyPoints('x'), 0);
});

const FILTER_PRODUCTS = [
  { id: 1, colors: 'Black,White', storages: '128GB,256GB', specs: JSON.stringify([{ k: 'RAM', v: '8GB' }, { k: 'Storage', v: '256GB' }]) },
  { id: 2, colors: 'Desert Titanium, Black', storages: '512GB,1TB', specs: [{ k: 'الرام', v: '12 جيجا' }] },
  { id: 3, colors: '', storages: '', specs: null },
];

test('productMatchesFilters: storage/colour exact token, case-insensitive; RAM from specs', () => {
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[0], { storage: '256gb' }), true);
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[0], { storage: '25' }), false, 'no substring match');
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[1], { color: 'black' }), true, 'space after comma tolerated');
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[1], { color: 'Desert' }), false);
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[0], { ram: '8' }), true);
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[0], { ram: '8GB' }), true);
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[1], { ram: '12GB' }), true);
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[2], { ram: '8GB' }), false, 'no RAM data = no match');
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[0], { storage: '128GB', color: 'White', ram: '8GB' }), true);
  assert.equal(productMatchesFilters(FILTER_PRODUCTS[0], {}), true);
  assert.equal(ramOf({ specs: JSON.stringify([{ k: 'الذاكرة الداخلية', v: '256GB' }]) }), null, 'internal storage is not RAM');
});

test('facetsFromProducts: deduped, size-sorted storages/rams, colours sorted', () => {
  const f = facetsFromProducts([...FILTER_PRODUCTS, { colors: 'black,Blue', storages: '64GB,256GB', specs: null }]);
  assert.deepEqual(f.storages, ['64GB', '128GB', '256GB', '512GB', '1TB']);
  assert.deepEqual(f.rams, ['8GB', '12GB']);
  assert.ok(f.colors.includes('Black') && f.colors.includes('Blue') && f.colors.includes('Desert Titanium'));
  assert.equal(f.colors.filter(c => c.toLowerCase() === 'black').length, 1);
  assert.deepEqual(facetsFromProducts([]), { storages: [], colors: [], rams: [] });
});

/* ---------------- phase 3: loyalty redemption / variant pricing / RAM ---------------- */

test('loyaltySettings: defaults enabled 1 EGP/point max 20%, values clamped', () => {
  assert.deepEqual(loyaltySettings({}).loyalty, { enabled: true, point_value: 1, max_percent: 20, points_per_100_egp: 1 });
  assert.equal(loyaltySettings({ loyalty_redeem_enabled: '0' }).loyalty.enabled, false);
  assert.equal(loyaltySettings({ loyalty_point_value: '2.5', loyalty_max_redeem_percent: '150' }).loyalty.point_value, 2.5);
  assert.equal(loyaltySettings({ loyalty_max_redeem_percent: '150' }).loyalty.max_percent, 100);
  assert.equal(loyaltySettings({ loyalty_point_value: 'abc' }).loyalty.point_value, 1, 'garbage falls back to 1');
  assert.equal(loyaltySettings({ loyalty_point_value: '-5' }).loyalty.point_value, 1);
});

test('loyaltyRedemption: clamped by balance, max-% and base; hard errors only for disabled/insufficient', () => {
  const base = { balance: 300, base: 1000, point_value: 1, max_percent: 20, enabled: true };
  assert.deepEqual(
    (({ points, discount, max_points, error }) => ({ points, discount, max_points, error }))(loyaltyRedemption({ ...base, requested: 150 })),
    { points: 150, discount: 150, max_points: 200, error: null });
  const capped = loyaltyRedemption({ ...base, requested: 250 });
  assert.equal(capped.points, 200, '20% of 1000 caps at 200 points');
  assert.equal(capped.capped, true);
  assert.equal(capped.error, null, 'over the % cap is clamped, not an error');
  const insufficient = loyaltyRedemption({ ...base, requested: 301 });
  assert.ok(insufficient.error, 'requesting more than the balance is rejected at order time');
  assert.equal(loyaltyRedemption({ ...base, requested: 10, enabled: false }).error !== null, true);
  assert.equal(loyaltyRedemption({ ...base, requested: 10, enabled: false }).points, 0);
  assert.equal(loyaltyRedemption({ requested: 100, balance: 100, base: 90, point_value: 1, max_percent: 100, enabled: true }).points, 90,
    'never more than the merchandise base');
  assert.equal(loyaltyRedemption({ requested: 40, balance: 100, base: 1000, point_value: 2.5, max_percent: 20, enabled: true }).discount, 100,
    'point value multiplies');
  assert.equal(loyaltyRedemption({ requested: -5, balance: 100, base: 1000 }).points, 0);
  assert.equal(loyaltyRedemption({ requested: 10.9, balance: 100, base: 1000 }).points, 10, 'whole points only');
});

test('checkoutQuote: loyalty redeems after offer+coupon, delivery threshold judged before loyalty', () => {
  const cart = [{ id: 1, qty: 1 }]; // 1000
  const q = checkoutQuote(cart, PRODUCTS, {
    now: NOW,
    offers: [offer({ id: 1, discount_value: 10 })], // -100
    coupon: coupon({ value: 10 }), // -90 (10% of 900)
    delivery_fee: 50, free_delivery_over: 810,
    loyalty_points: 500, loyalty_balance: 500,
    loyalty_settings: { loyalty_point_value: '1', loyalty_max_redeem_percent: '20' },
  });
  assert.equal(q.offer_discount, 100);
  assert.equal(q.coupon_discount, 90);
  assert.equal(q.loyalty_points, 162, '20% of 810 post-promo base');
  assert.equal(q.loyalty_discount, 162);
  assert.equal(q.discount, 100 + 90 + 162);
  assert.equal(q.delivery_fee, 0, 'free delivery judged on 810 before loyalty tender');
  assert.equal(q.total, 810 - 162);
  assert.equal(q.loyalty_error, null);
});

test('checkoutQuote: guest cannot redeem; insufficient balance and disabled redemption error', () => {
  const cart = [{ id: 1, qty: 1 }];
  const guest = checkoutQuote(cart, PRODUCTS, { now: NOW, loyalty_points: 10, loyalty_balance: null });
  assert.equal(guest.loyalty_points, 0);
  assert.ok(/سجّل الدخول/.test(guest.loyalty_error));
  assert.equal(guest.total, 1000);
  const poor = checkoutQuote(cart, PRODUCTS, { now: NOW, loyalty_points: 10, loyalty_balance: 3 });
  assert.ok(poor.loyalty_error);
  const off = checkoutQuote(cart, PRODUCTS, {
    now: NOW, loyalty_points: 10, loyalty_balance: 100,
    loyalty_settings: { loyalty_redeem_enabled: '0' },
  });
  assert.equal(off.loyalty_discount, 0);
  assert.ok(off.loyalty_error);
  const none = checkoutQuote(cart, PRODUCTS, { now: NOW, loyalty_balance: 100 });
  assert.deepEqual([none.loyalty_points, none.loyalty_discount, none.loyalty_error], [0, 0, null]);
  assert.equal(none.loyalty_max_points, 100, 'max preview still reported for the UI');
});

test('loyaltyOrderDelta: cancel restores redeemed + reverses earned; restore re-applies; cycles stable', () => {
  // earned 10, redeemed 30 -> original net -20
  let rows = [
    { points: -30, reason: 'redeem order ORD-1' },
    { points: 10, reason: 'order ORD-1' },
  ];
  assert.equal(loyaltyOrderDelta(rows, true), 20, 'cancel gives back 30, takes back 10');
  rows = [...rows, { points: 20, reason: 'order_cancelled ORD-1' }];
  assert.equal(loyaltyOrderDelta(rows, true), 0, 'already cancelled: nothing more');
  assert.equal(loyaltyOrderDelta(rows, false), -20, 'un-cancel re-debits the redemption net of earn');
  rows = [...rows, { points: -20, reason: 'order_restored ORD-1' }];
  assert.equal(loyaltyOrderDelta(rows, false), 0);
  assert.equal(loyaltyOrderDelta(rows, true), 20, 'second cancel works again');
  // legacy earn-only order
  assert.equal(loyaltyOrderDelta([{ points: 5, reason: 'order ORD-2' }], true), -5);
  assert.equal(loyaltyOrderDelta([], true), 0);
  assert.equal(loyaltyOrderDelta([], false), 0);
});

const VARIANTS = [
  { id: 11, product_id: 1, color: 'Black', storage: '256GB', sku: 'IP-B-256', price: 1200, stock: 3, active: 1 },
  { id: 12, product_id: 1, color: 'Black', storage: '128GB', sku: 'IP-B-128', price: null, stock: 5, active: 1 },
  { id: 13, product_id: 2, color: 'Gray', storage: '512GB', price: 700, stock: 2, active: 1 },
  { id: 14, product_id: 1, color: 'Red', storage: '256GB', price: 1300, stock: 2, active: 0 },
];

test('cartLines: variant price from DB, null variant price falls back to product price', () => {
  const lines = cartLines(
    [{ id: 1, qty: 2, variant_id: 11, price: 1 }, { id: 1, qty: 1, variant_id: 12 }, { id: 3, qty: 1 }],
    PRODUCTS, VARIANTS);
  assert.equal(lines[0].price, 1200, 'client-sent price ignored, variant price wins');
  assert.equal(lines[0].variant.sku, 'IP-B-256');
  assert.equal(lines[1].price, 1000, 'null variant price = product price');
  assert.equal(lines[2].price, 100);
  assert.equal(lines[2].variant_id, null);
});

test('cartLines: variant of another product / inactive / unknown is invalid, never base-priced', () => {
  const lines = cartLines(
    [{ id: 1, qty: 1, variant_id: 13 }, { id: 1, qty: 1, variant_id: 14 }, { id: 1, qty: 1, variant_id: 999 }],
    PRODUCTS, VARIANTS);
  assert.ok(lines.every(l => l.invalid && l.price === 0));
  const q = checkoutQuote([{ id: 1, qty: 1, variant_id: 13 }], PRODUCTS, { now: NOW, variants: VARIANTS });
  assert.equal(q.invalid_lines, 1);
  assert.equal(q.subtotal, 0);
});

test('checkoutQuote: variant pricing flows into subtotal, offers and loyalty base', () => {
  const q = checkoutQuote([{ id: 1, qty: 1, variant_id: 11 }], PRODUCTS, {
    now: NOW, variants: VARIANTS,
    offers: [offer({ id: 1, discount_value: 10 })],
    loyalty_points: 1000, loyalty_balance: 1000,
  });
  assert.equal(q.subtotal, 1200);
  assert.equal(q.offer_discount, 120);
  assert.equal(q.loyalty_points, 216, '20% of 1080');
  assert.equal(q.total, 1080 - 216);
});

test('RAM: column wins over specs, validRam normalises/rejects, syncRamSpecs keeps other rows', () => {
  assert.equal(ramOf({ ram: '12GB', specs: [{ k: 'RAM', v: '8GB' }] }), '12GB');
  assert.equal(ramOf({ ram: null, specs: [{ k: 'الرام', v: '8 جيجا' }] }), '8GB', 'legacy specs fallback');
  assert.equal(validRam('8'), '8GB');
  assert.equal(validRam(' 12 GB '), '12GB');
  assert.equal(validRam(''), null);
  assert.equal(validRam('abc'), null);
  assert.equal(validRam('999GB'), null, 'implausible RAM rejected');
  assert.equal(validRam('0GB'), null);
  const specs = syncRamSpecs([{ k: 'Display', v: '6.1"' }, { k: 'الرام', v: '4GB' }], '8GB');
  assert.deepEqual(specs, [{ k: 'Display', v: '6.1"' }, { k: 'RAM', v: '8GB' }]);
  assert.deepEqual(syncRamSpecs(specs, null), [{ k: 'Display', v: '6.1"' }], 'clearing RAM drops the spec row');
  assert.equal(productMatchesFilters({ colors: '', storages: '', ram: '8GB', specs: null }, { ram: '8' }), true);
  assert.deepEqual(facetsFromProducts([{ colors: '', storages: '', ram: '12GB' }, { colors: '', storages: '', ram: '8GB' }]).rams,
    ['8GB', '12GB'], 'facets read the ram column');
});

/* ---------------- security phase: order benefits state machine ---------------- */

test('orderBenefitsCounted: only confirmed/completed count usage + earn', () => {
  assert.equal(orderBenefitsCounted('pending'), false);
  assert.equal(orderBenefitsCounted('cancelled'), false);
  assert.equal(orderBenefitsCounted('confirmed'), true);
  assert.equal(orderBenefitsCounted('completed'), true);
  assert.equal(orderBenefitsCounted(undefined), false);
  assert.equal(usageCountedEffective({ status: 'pending', usage_counted: 0 }), false);
  assert.equal(usageCountedEffective({ status: 'pending', usage_counted: 1 }), true, 'legacy pending counted at creation');
  assert.equal(usageCountedEffective({ status: 'confirmed', usage_counted: 1 }), true);
  assert.equal(usageCountedEffective({ status: 'confirmed', usage_counted: 0 }), true, 'restored pre-fix backup: already counted, never twice');
  assert.equal(usageCountedEffective({ status: 'cancelled', usage_counted: 0 }), false);
});

test('loyaltyDesiredNet / loyaltyTransitionDelta: pending holds redemption only, confirm earns, cancel zeroes', () => {
  // redeemed 30 (hold at creation), earned 10 (only on confirmation)
  assert.equal(loyaltyDesiredNet('pending', 30, 10), -30);
  assert.equal(loyaltyDesiredNet('confirmed', 30, 10), -20);
  assert.equal(loyaltyDesiredNet('completed', 30, 10), -20);
  assert.equal(loyaltyDesiredNet('cancelled', 30, 10), 0);
  assert.equal(loyaltyDesiredNet('pending', 0, 10), 0, 'guest pending order earns nothing');
  // walk the full cycle, applying each delta to the ledger
  let rows = [{ points: -30, reason: 'redeem order ORD-9' }]; // creation hold
  const step = status => {
    const d = loyaltyTransitionDelta(rows, status, 30, 10);
    if (d) rows = [...rows, { points: d, reason: 'transition ' + status }];
    return d;
  };
  assert.equal(step('pending'), 0, 'staying pending changes nothing');
  assert.equal(step('confirmed'), 10, 'confirmation credits the earn');
  assert.equal(step('confirmed'), 0, 're-confirming is a no-op');
  assert.equal(step('completed'), 0);
  assert.equal(step('cancelled'), 20, 'cancel restores hold and reverses earn');
  assert.equal(step('cancelled'), 0);
  assert.equal(step('pending'), -30, 'un-cancel re-takes the redemption hold only');
  assert.equal(step('confirmed'), 10, 'earn credited again on re-confirm');
  assert.equal(rows.reduce((a, r) => a + r.points, 0), -20);
});

test('loyaltyTransitionDelta: legacy order credited at creation reconciles without double-earn', () => {
  // old model: earn +10 and redeem -30 both at creation, still pending
  const legacy = [{ points: -30 }, { points: 10 }];
  assert.equal(loyaltyTransitionDelta(legacy, 'confirmed', 30, 10), 0, 'confirming must not earn twice');
  assert.equal(loyaltyTransitionDelta(legacy, 'cancelled', 30, 10), 20, 'cancelling reverses both');
  assert.equal(loyaltyTransitionDelta(legacy, 'pending', 30, 10), -10, 'reconciliation removes the pre-credit');
  // legacy earn-only guest order
  assert.equal(loyaltyTransitionDelta([{ points: 5 }], 'pending', 0, 5), -5);
  assert.equal(loyaltyTransitionDelta([{ points: 5 }], 'confirmed', 0, 5), 0);
  assert.equal(loyaltyTransitionDelta([], 'confirmed', 0, 5), 5);
  assert.equal(loyaltyTransitionDelta([], 'cancelled', 0, 5), 0);
});

test('likeEscape / clampLimit / aggregateQty: search and stock-demand hardening', () => {
  assert.equal(likeEscape('100%_x\\y'), '100\\%\\_x\\\\y');
  assert.equal(likeEscape('plain'), 'plain');
  assert.equal(likeEscape(null), '');
  assert.equal(clampLimit(-5, 24, 60), 1, 'negative limit clamps, never reaches SQL');
  assert.equal(clampLimit(0, 24, 60), 1);
  assert.equal(clampLimit(999, 24, 60), 60);
  assert.equal(clampLimit('abc', 24, 60), 24, 'garbage falls back to default');
  assert.equal(clampLimit(undefined, 500, 2000), 500);
  assert.equal(clampLimit('30', 24, 60), 30);
  const agg = aggregateQty(
    [{ product_id: 1, qty: 2 }, { product_id: 1, qty: 3 }, { product_id: 2, qty: 1 }, { qty: 5 }],
    it => it.product_id || null);
  assert.equal(agg.get(1), 5, 'duplicate lines sum');
  assert.equal(agg.get(2), 1);
  assert.equal(agg.size, 2);
});

test('Arabic search: brand synonyms, normalisation, generic terms, prefix suggest', () => {
  assert.equal(normalizeSearchText('آيفون'), 'ايفون');
  assert.equal(normalizeSearchText('شاشة حماية'), 'شاشه حمايه');
  assert.equal(normalizeSearchText('على'), 'علي');
  assert.equal(normalizeSearchText('ايفون ١٥'), 'ايفون 15');
  const g = q => searchTermGroups(q).groups;
  assert.ok(g('ايفون')[0].includes('iphone') && g('ايفون')[0].includes('apple'));
  assert.deepEqual(g('آيفون'), g('ايفون'), 'hamza form expands identically');
  assert.ok(g('سامسونج')[0].includes('samsung'));
  assert.ok(g('شاومي')[0].includes('xiaomi'));
  assert.ok(g('اوبو')[0].includes('oppo'));
  assert.ok(g('ريلمي')[0].includes('realme'));
  assert.ok(g('هواوي')[0].includes('huawei'));
  assert.ok(g('هونر')[0].includes('honor'));
  assert.ok(g('فيفو')[0].includes('vivo'));
  assert.ok(g('نوكيا')[0].includes('nokia'));
  assert.equal(g('ايفون 15').length, 2, 'brand + model tokens AND together');
  assert.equal(g('موبايل سامسونج').length, 1, 'generic موبايل dropped next to a brand');
  assert.equal(searchTermGroups('موبايل').genericOnly, true);
  assert.equal(searchTermGroups('هاتف').genericOnly, true);
  assert.ok(g('ايفو')[0].includes('iphone'), 'half-typed prefix expands for suggest');
  const clause = buildSearchClause('ايفون', { name: 'p.name', brand: 'p.brand', category: 'c.name', slug: 'c.slug' });
  assert.ok(clause.params.includes('%iphone%') && clause.params.includes('%apple%'));
  assert.equal((clause.sql.match(/\?/g) || []).length, clause.params.length, 'placeholders match params');
  const generic = buildSearchClause('موبايل', { name: 'p.name', slug: 'c.slug' });
  assert.match(generic.sql, /NOT IN \('accessories','parts'\)/);
  assert.equal(buildSearchClause('   ', { name: 'p.name' }), null);
  assert.equal(buildSearchClause('%', { name: 'p.name' }), null, 'wildcard-only query matches nothing, never everything');
});

test('cartLines/checkoutQuote: zero-price (price-on-request) lines are invalid', () => {
  const prods = [...PRODUCTS, { id: 9, name: 'Unpriced', brand: 'Nokia', category_id: 10, price: 0 }];
  const lines = cartLines([{ id: 9, qty: 1 }, { id: 1, qty: 1 }], prods, VARIANTS);
  assert.equal(lines[0].invalid, true);
  assert.equal(lines[0].unpriced, true);
  assert.equal(lines[1].invalid, undefined);
  const q = checkoutQuote([{ id: 9, qty: 1 }], prods, { now: NOW, offers: [] });
  assert.equal(q.unpriced_lines, 1);
  assert.equal(q.invalid_lines, 1);
  assert.equal(q.subtotal, 0);
  // variant priced 0 explicitly is unpriced too; null variant price inherits
  const v0 = cartLines([{ id: 1, qty: 1, variant_id: 21 }], prods,
    [{ id: 21, product_id: 1, color: 'X', storage: '64GB', price: 0, stock: 1, active: 1 }]);
  assert.equal(v0[0].unpriced, true);
});

const { modelOf, modelsFromProducts } = require('../server/enterprise');
test('modelOf groups variants under their model', () => {
  const cases = [
    ['iPhone 17 Pro Max 256GB', 'iPhone 17'], ['iPhone 16 Plus 128GB', 'iPhone 16'],
    ['iPhone 13 128GB', 'iPhone 13'], ['iPhone Air 256GB', 'iPhone Air'],
    ['Samsung Galaxy S25 Ultra 512GB', 'Galaxy S25'], ['Samsung Galaxy A56 256GB', 'Galaxy A56'],
    ['Samsung Galaxy Z Fold 7 512GB', 'Galaxy Z Fold 7'], ['Samsung Galaxy Z Flip 5 256GB', 'Galaxy Z Flip 5'],
    ['Xiaomi Redmi Note 14 Pro+ 256GB', 'Redmi Note 14'], ['Xiaomi POCO X7 Pro 512GB', 'POCO X7'],
    ['Xiaomi 15T Pro 512GB', 'Xiaomi 15T'], ['Xiaomi Redmi 13C 128GB', 'Redmi 13C'],
    ['OPPO Reno16F 256GB', 'OPPO Reno 16'], ['OPPO A6 Pro 256GB', 'OPPO A6'],
    ['Realme C85 Pro 256GB', 'Realme C85'], ['Realme 16 Pro+ 256GB', 'Realme 16'],
    ['HONOR X9e Pro', 'HONOR X9e'], ['HONOR Magic8 Pro', 'HONOR Magic 8'],
    ['vivo V70 FE 256GB', 'vivo V70'], ['Infinix Note 60 Pro 256GB', 'Infinix Note 60'],
    ['TECNO Camon 40 Pro 5G', 'TECNO Camon 40'], ['HUAWEI Pura 80 Ultra', 'Huawei Pura 80'],
    ['OnePlus Nord 5 256GB', 'OnePlus Nord 5'], ['OnePlus 13R 256GB', 'OnePlus 13R'],
    ['Motorola Edge 60 Fusion 256GB', 'Motorola Edge 60'], ['Nothing Phone (3a) Pro 256GB', 'Nothing Phone (3a)'],
  ];
  for (const [name, label] of cases) assert.equal(modelOf({ name }).label, label, name);
  assert.equal(modelOf({ name: 'جراب MagSafe شفاف iPhone 16 Pro', category_slug: 'accessories' }).label, 'جرابات');
  assert.equal(modelOf({ name: 'شاشة حماية زجاج Galaxy S24 Ultra', category_slug: 'accessories' }).label, 'شاشات حماية');
});
test('modelsFromProducts counts and orders newest first', () => {
  const rows = ['iPhone 13 128GB', 'iPhone 17 256GB', 'iPhone 17 Pro 256GB', 'iPhone 16 128GB'].map(name => ({ name }));
  const models = modelsFromProducts(rows);
  assert.deepEqual(models.map(m => [m.label, m.count]), [['iPhone 17', 2], ['iPhone 16', 1], ['iPhone 13', 1]]);
  assert.equal(models[0].key, 'iphone-17');
});
