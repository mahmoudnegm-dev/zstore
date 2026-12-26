'use strict';
const test = require('node:test');
const assert = require('node:assert');
const a = require('../server/analytics');

test('bots filtered, real browsers counted', () => {
  assert.equal(a.isBot('Googlebot/2.1'), true);
  assert.equal(a.isBot('facebookexternalhit/1.1'), true);
  assert.equal(a.isBot(''), true);
  assert.equal(a.isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/605'), false);
  assert.equal(a.deviceOf('Mozilla/5.0 (iPhone) Mobile'), 'mobile');
  assert.equal(a.deviceOf('Mozilla/5.0 (iPad)'), 'tablet');
  assert.equal(a.deviceOf('Mozilla/5.0 (Windows NT 10.0)'), 'desktop');
});
test('session hashed, never raw', () => {
  const h = a.hashSession('abc123session');
  assert.ok(h && h.length === 32 && !h.includes('abc123'));
  assert.equal(h, a.hashSession('abc123session'));
  assert.notEqual(h, a.hashSession('other'));
});
test('cleanEvent validates', () => {
  assert.equal(a.cleanEvent({ event: 'order' }), null); // server-only
  assert.equal(a.cleanEvent({ event: 'hack' }), null);
  assert.equal(a.cleanEvent({ event: 'page_view', path: 'https://evil' }), null);
  const ev = a.cleanEvent({ event: 'add_to_cart', path: '/product/5', product_id: '5', brand: 'Apple', value: 100 });
  assert.deepEqual([ev.event, ev.product_id, ev.brand, ev.value], ['add_to_cart', 5, 'Apple', 100]);
});
test('funnel math', () => {
  const f = a.funnel({ product_view: 200, add_to_cart: 50, checkout_start: 25, order: 10, search: 30, page_view: 500 }, 100);
  assert.equal(f.view_to_cart_pct, 25);
  assert.equal(f.cart_to_checkout_pct, 50);
  assert.equal(f.checkout_to_order_pct, 40);
  assert.equal(f.visitor_conversion_pct, 10);
  assert.equal(a.funnel({}, 0).visitor_conversion_pct, 0);
});
test('record dedupes refresh within window', async () => {
  const rows = [];
  const db = {
    get: async (sql, event, session, path, pid, term, win) =>
      rows.find(r => r.event === event && r.session === session && r.path === path) ? { 1: 1 } : null,
    run: async (sql, event, path, pid, brand, model, term, session) => { rows.push({ event, path, session }); },
  };
  const ua = 'Mozilla/5.0 (iPhone) Mobile Safari';
  const ev = { event: 'page_view', path: '/', product_id: null, brand: null, model: null, term: null, value: null };
  assert.equal((await a.record(db, ev, 'sess1', ua)).recorded, true);
  assert.equal((await a.record(db, ev, 'sess1', ua)).recorded, false); // refresh dedupe
  assert.equal((await a.record(db, { ...ev, path: '/products' }, 'sess1', ua)).recorded, true);
  assert.equal((await a.record(db, ev, 'sess2', 'Googlebot')).recorded, false);
  assert.equal(rows.length, 2);
});
