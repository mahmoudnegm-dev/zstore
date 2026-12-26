'use strict';
// End-to-end API test. Requires a running API: API=http://localhost:3100 ADMIN_PASSWORD=... node --test tests/
const { test } = require('node:test');
const assert = require('node:assert');
const API = process.env.API || 'http://localhost:3000';
const PW = process.env.ADMIN_PASSWORD || 'Test12345';
const jars = {};
async function call(who, method, path, body, raw) {
  const r = await fetch(API + path, { method, headers: { ...(body && !raw ? { 'Content-Type': 'application/json' } : {}), ...(jars[who] ? { cookie: jars[who] } : {}) }, body: body ? (raw ? body : JSON.stringify(body)) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) jars[who] = sc.split(';')[0];
  let j = null; try { j = await r.json(); } catch (_) {}
  return { status: r.status, body: j };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const S = {};

test('auth: rejects bad login, accepts good, protects routes', async () => {
  assert.equal((await call('x', 'POST', '/api/auth/login', { username: 'admin', password: 'wrong' })).status, 401);
  assert.equal((await call('anon', 'GET', '/api/products')).status, 401);
  const me = await ok('admin', 'POST', '/api/auth/login', { username: 'admin', password: PW });
  assert.equal(me.role, 'admin');
});
test('users & roles: cashier cannot see cost, users, backups, logs', async () => {
  await ok('admin', 'POST', '/api/users', { username: 'cash1', name: 'Cashier', password: 'cashier123', role: 'cashier' }).catch(() => {});
  await ok('admin', 'POST', '/api/users', { username: 'tech1', name: 'Tech', password: 'technician1', role: 'technician' }).catch(() => {});
  await ok('cash', 'POST', '/api/auth/login', { username: 'cash1', password: 'cashier123' });
  for (const p of ['/api/users', '/api/backups', '/api/logs', '/api/reports/summary', '/api/expenses']) assert.equal((await call('cash', 'GET', p)).status, 403, p);
  assert.equal((await call('cash', 'POST', '/api/products', { name: 'x', price: 1 })).status, 403);
  await ok('tech', 'POST', '/api/auth/login', { username: 'tech1', password: 'technician1' });
  assert.equal((await call('tech', 'POST', '/api/sales', { items: [] })).status, 403);
});
test('catalog: category, tracked + untracked product, image upload', async () => {
  const cats = await ok('admin', 'GET', '/api/categories'); S.cat = cats[0].id;
  S.ip = (await ok('admin', 'POST', '/api/products', { name: 'iPhone 15 Pro 256GB', brand: 'Apple', category_id: S.cat, price: 60000, old_price: 65000, cost: 52000, warranty_months: 12, track_imei: true, featured: true, is_new: true, colors: 'Black,Natural', storages: '256GB', specs: [{ k: 'Screen', v: '6.1"' }] })).id;
  S.case = (await ok('admin', 'POST', '/api/products', { name: 'Case', brand: 'Z', category_id: S.cat, price: 300, cost: 100, stock: 10, min_stock: 3 })).id;
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const up = await ok('admin', 'POST', '/api/upload', { data: png });
  const img = await fetch(API + up.url); assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await call('admin', 'POST', '/api/upload', { data: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' })).status, 400);
  await ok('admin', 'PUT', `/api/products/${S.ip}`, { image: up.url });
});
test('inventory: IMEI devices, duplicates rejected, stock adjust', async () => {
  await ok('admin', 'POST', '/api/devices', { product_id: S.ip, imeis: ['350000000000001', '350000000000002', '350000000000003'], cost: 52000 });
  assert.equal((await call('admin', 'POST', '/api/devices', { product_id: S.ip, imeis: ['350000000000001'] })).status, 400);
  const p = await ok('admin', 'GET', `/api/products/${S.ip}`); assert.equal(Number(p.stock), 3);
  await ok('admin', 'POST', '/api/inventory/adjust', { product_id: S.case, qty: -8, note: 'count' });
  const low = await ok('admin', 'GET', '/api/inventory'); assert.ok(low.find(x => x.id === S.case && x.low));
  assert.equal((await call('admin', 'POST', '/api/inventory/adjust', { product_id: S.case, qty: -100 })).status, 400);
});
test('sales: invoice, stock, IMEI sold, credit sale, payment, void', async () => {
  const c = await ok('admin', 'POST', '/api/customers', { name: 'Ali', phone: '01000000000' }); S.cust = c.id;
  const s1 = await ok('cash', 'POST', '/api/sales', { items: [{ product_id: S.ip, qty: 1, imei: '350000000000001' }, { product_id: S.case, qty: 2 }], discount: 600, paid: 60000, customer_id: S.cust, method: 'cash' });
  assert.equal(s1.total, 60000); assert.match(s1.invoice_no, /^INV-/);
  assert.equal((await call('cash', 'POST', '/api/sales', { items: [{ product_id: S.ip, qty: 1, imei: '350000000000001' }] })).status, 400, 'sold imei reused');
  assert.equal((await call('cash', 'POST', '/api/sales', { items: [{ product_id: S.case, qty: 50 }] })).status, 400, 'oversell');
  assert.equal((await call('cash', 'POST', '/api/sales', { items: [{ product_id: S.case, qty: 1 }], paid: 0 })).status, 400, 'credit without customer');
  const s2 = await ok('cash', 'POST', '/api/sales', { items: [{ product_id: S.ip, qty: 1, imei: '350000000000002' }], customer_id: S.cust, paid: 10000 }); S.s2 = s2.id;
  const cl = await ok('admin', 'GET', '/api/customers'); assert.equal(cl.find(x => x.id === S.cust).balance, 50000);
  const pay = await ok('cash', 'POST', `/api/customers/${S.cust}/payment`, { amount: 20000 }); assert.equal(pay.applied, 20000);
  const inv = await ok('cash', 'GET', `/api/sales/${s2.id}`); assert.equal(inv.cogs, undefined, 'cashier must not see cost');
  assert.equal((await call('cash', 'POST', `/api/sales/${s2.id}/void`, {})).status, 403);
  await ok('admin', 'POST', `/api/sales/${s2.id}/void`, { reason: 'test' });
  const p = await ok('admin', 'GET', `/api/products/${S.ip}`); assert.equal(Number(p.stock), 2, 'void restores stock');
  assert.equal((await call('admin', 'POST', `/api/sales/${s2.id}/void`, {})).status, 400);
});
test('purchases & suppliers', async () => {
  const sup = await ok('admin', 'POST', '/api/suppliers', { name: 'Supplier A' });
  assert.equal((await call('admin', 'POST', '/api/purchases', { supplier_id: sup.id, items: [{ product_id: S.ip, qty: 2, cost: 51000, imeis: ['350000000000009'] }] })).status, 400, 'imei count mismatch');
  const pu = await ok('admin', 'POST', '/api/purchases', { supplier_id: sup.id, paid: 1000, items: [{ product_id: S.ip, qty: 2, cost: 51000, imeis: ['350000000000010', '350000000000011'] }, { product_id: S.case, qty: 10, cost: 90 }] });
  assert.equal(pu.total, 102900);
  const s = await ok('admin', 'GET', '/api/suppliers'); assert.equal(s.find(x => x.id === sup.id).balance, 101900);
  await ok('admin', 'POST', `/api/suppliers/${sup.id}/payment`, { amount: 1900 });
  const p = await ok('admin', 'GET', `/api/products/${S.case}`); assert.equal(Number(p.stock), 10); assert.equal(p.cost, 90);
});
test('repairs: lifecycle, parts deduct stock, public tracking', async () => {
  const r = await ok('tech', 'POST', '/api/repairs', { customer_name: 'Omar', phone: '01111111111', device: 'iPhone 11', issue: 'screen', price: 1500 });
  await ok('tech', 'POST', `/api/repairs/${r.id}/parts`, { name: 'Screen', qty: 1, cost: 700 });
  await ok('tech', 'PUT', `/api/repairs/${r.id}`, { status: 'delivered', paid: 1500 });
  const full = await ok('tech', 'GET', `/api/repairs/${r.id}`); assert.equal(full.parts_cost, 700); assert.ok(full.delivered_at);
  const t = await ok('anon2', 'POST', '/api/public/repairs/track', { code: r.code, phone: '01111111111' }); assert.equal(t.status, 'delivered');
  assert.equal((await call('anon2', 'POST', '/api/public/repairs/track', { code: r.code, phone: '0100' })).status, 404);
});
test('repairs: SVC number, optional validated IMEI, site intake, search by both, dashboard', async () => {
  assert.equal((await call('tech', 'POST', '/api/repairs', { customer_name: 'X', phone: '0100', device: 'D', imei: '123' })).status, 400);
  const a = await ok('tech', 'POST', '/api/repairs', { customer_name: 'Hany', phone: '01444444444', device: 'Redmi 12', issue: 'battery' });
  assert.match(a.code, /^SVC-\d{6}$/);
  const b = await ok('tech', 'POST', '/api/repairs', { customer_name: 'Hany', phone: '01444444444', device: 'Redmi 12', imei: '356938035643809' });
  const byImei = await ok('tech', 'GET', '/api/repairs?q=356938035643809'); assert.equal(byImei.length, 1); assert.equal(byImei[0].code, b.code);
  assert.equal((await ok('tech', 'GET', '/api/repairs?q=' + a.code)).length, 1);
  const s = await ok('anon2', 'POST', '/api/public/repairs/request', { name: 'Mona', phone: '01333333333', device: 'Honor X8', issue: 'no power' });
  assert.match(s.code, /^SVC-\d{6}$/);
  assert.equal((await call('anon2', 'POST', '/api/public/repairs/request', { name: 'M', phone: '01333333333', device: 'H', imei: '12ab' })).status, 400);
  assert.equal((await ok('anon2', 'POST', '/api/public/repairs/track', { code: s.code.toLowerCase(), phone: '01333333333' })).status, 'received');
  assert.equal((await ok('anon2', 'POST', '/api/public/repairs/track', { code: '356938035643809', phone: '01444444444' })).device, 'Redmi 12');
  const cl = await ok('admin', 'GET', '/api/customers'); assert.ok(cl.find(c => c.phone === '01333333333'));
  const d = await ok('admin', 'GET', '/api/dashboard'); assert.ok(d.repair_open.find(r => r.code === s.code)); assert.ok(d.repair_board.find(r => r.status === 'received').n >= 2);
});
test('expenses & reports', async () => {
  await ok('admin', 'POST', '/api/expenses', { category: 'Rent', amount: 5000, date: new Date().toLocaleDateString('sv-SE') });
  const s = await ok('admin', 'GET', '/api/reports/summary'); assert.ok(s.sales_revenue >= 60000); assert.ok(s.expenses >= 5000);
  assert.equal(Math.round(s.net_profit), Math.round(s.sales_profit + s.repairs_profit - s.expenses));
  assert.ok((await ok('admin', 'GET', '/api/reports/top-products')).length > 0);
  const d = await ok('admin', 'GET', '/api/dashboard'); assert.ok(d.week.length >= 1);
  assert.equal((await ok('admin', 'GET', '/api/reports/debts')).suppliers.length, 1);
});
test('public storefront: catalog, filters, product page, order flow, no cost leak', async () => {
  const list = await ok('anon3', 'GET', '/api/public/products?q=iPhone&sort=price_asc'); assert.ok(list.items.length >= 1);
  for (const q of ['ايفون', 'آيفون', 'ايفون 15', 'موبايل ايفون']) {
    const r = await ok('anon3', 'GET', '/api/public/products?q=' + encodeURIComponent(q));
    assert.ok(r.items.some(x => x.id === S.ip), 'Arabic search finds iPhone: ' + q);
  }
  const sugg = await ok('anon3', 'GET', '/api/public/search/suggest?q=' + encodeURIComponent('ايفون'));
  assert.ok(sugg.products.some(x => x.id === S.ip), 'suggest ايفون -> iPhone');
  assert.ok(sugg.brands.includes('Apple'), 'suggest ايفون -> Apple brand');
  assert.equal(JSON.stringify(list).includes('"cost"'), false);
  const pd = await ok('anon3', 'GET', `/api/public/products/${S.ip}`); assert.deepEqual(pd.colors, ['Black', 'Natural']);
  const home = await ok('anon3', 'GET', '/api/public/home'); assert.ok(home.featured.length >= 1);
  // customer accounts: an order needs an account, and is linked to it
  const g = await ok('anon7', 'POST', '/api/public/orders', { name: 'Guest', phone: '01222222222', address: 'Cairo', payment_method: 'كاش', items: [{ product_id: S.case, qty: 1 }] });
  assert.equal((await ok('cash', 'GET', '/api/orders')).find(x => x.code === g.code).account_id, null, 'guest order is not linked to an account');
  assert.equal((await call('anon3', 'POST', '/api/public/account/register', { name: 'Sara', phone: '01222222222', password: 'short' })).status, 400);
  const acc = await ok('anon3', 'POST', '/api/public/account/register', { name: 'Sara', phone: '+20 122 222 2222', password: 'sara-pass-1', address: 'Cairo' });
  assert.equal(acc.account.phone, '01222222222');
  const cs = (await ok('admin', 'GET', '/api/customers')).filter(x => x.phone === '01222222222');
  assert.equal(cs.length, 1, 'registering creates exactly one admin customer'); assert.equal(cs[0].name, 'Sara'); assert.equal(cs[0].address, 'Cairo');
  assert.equal((await call('anon5', 'POST', '/api/public/account/register', { name: 'Dup', phone: '01222222222', password: 'another-pass' })).status, 409);
  assert.equal((await call('anon5', 'POST', '/api/public/account/login', { phone: '01222222222', password: 'wrong-pass' })).status, 401);
  assert.equal((await call('anon3', 'POST', '/api/public/orders', { name: 'A', phone: 'bad', address: 'x', items: [{ product_id: S.case, qty: 1 }] })).status, 400);
  assert.equal((await call('anon3', 'POST', '/api/public/orders', { name: 'Sara', phone: '01222222222', delivery: 'pickup', items: [{ product_id: S.case, qty: 1 }] })).status, 400, 'pickup needs a branch');
  assert.equal((await call('anon3', 'POST', '/api/public/orders', { name: 'Sara', phone: '01222222222', address: 'Cairo', items: [{ product_id: S.case, qty: 1 }] })).status, 400, 'payment_method required');
  assert.equal((await call('anon3', 'POST', '/api/public/orders', { name: 'Sara', phone: '01222222222', address: 'Cairo', payment_method: 'عملة وهمية', items: [{ product_id: S.case, qty: 1 }] })).status, 400, 'unknown payment method rejected');
  const free = (await ok('admin', 'POST', '/api/products', { name: 'Unpriced Phone', brand: 'Nokia', category_id: S.cat, price: 0, old_price: 5000, stock: 5 })).id;
  assert.equal((await call('anon3', 'POST', '/api/public/orders', { name: 'Sara', phone: '01222222222', address: 'Cairo', payment_method: 'كاش', items: [{ product_id: free, qty: 1 }] })).status, 400, 'zero-price (price-on-request) product cannot be ordered');
  const deals = await ok('anon3', 'GET', '/api/public/products?offers=1&limit=60');
  assert.ok(!deals.items.some(x => x.id === free), 'zero-price product is not a deal');
  const o = await ok('anon3', 'POST', '/api/public/orders', { name: 'Sara', phone: '01222222222', address: 'Cairo', payment_method: 'كاش', items: [{ product_id: S.case, qty: 2 }, { product_id: 999999, qty: 1 }].slice(0, 1) });
  assert.equal(o.total, 600);
  const me = await ok('anon3', 'GET', '/api/public/account/me'); assert.equal(me.account.name, 'Sara'); assert.ok(me.orders.find(x => x.code === o.code));
  assert.equal(JSON.stringify(me).includes('pass_hash'), false);
  assert.equal((await ok('anon9', 'GET', '/api/public/account/me')).account, null, 'guest sees no account');
  await ok('anon5', 'POST', '/api/public/account/login', { phone: '01222222222', password: 'sara-pass-1' });
  assert.ok((await ok('anon5', 'GET', '/api/public/account/me')).orders.find(x => x.code === o.code), 'returning customer sees history');
  await ok('anon6', 'POST', '/api/public/account/register', { name: 'Omar', phone: '01333333333', password: 'omar-pass-1' });
  assert.equal((await ok('anon6', 'GET', '/api/public/account/me')).orders.length, 0, 'orders are per account');
  await ok('anon3', 'POST', '/api/public/account/logout', {}); jars.anon3 = ''; 
  assert.equal((await ok('anon3', 'GET', '/api/public/account/me')).account, null);
  const orders = await ok('cash', 'GET', '/api/orders'); const ao = orders.find(x => x.code === o.code); assert.ok(ao);
  assert.equal(ao.account_name, 'Sara'); assert.ok(ao.account_id);
  assert.equal((await ok('anon3', 'POST', '/api/public/warranty/check', { imei: '350000000000001' })).active, true);
});
test('content management: banners, pages, settings', async () => {
  const b = await ok('admin', 'POST', '/api/banners', { kind: 'hero', title: 'Sale', subtitle: 'x', link: '/products' });
  assert.ok((await ok('anon4', 'GET', '/api/public/home')).hero.find(x => x.id === b.id));
  await ok('admin', 'PUT', '/api/settings', { phone: '0100', whatsapp: '201000000000' });
  assert.equal((await ok('anon4', 'GET', '/api/public/settings')).whatsapp, '201000000000');
  assert.equal(JSON.stringify(await ok('anon4', 'GET', '/api/public/settings')).includes('session_secret'), false);
  assert.equal((await call('cash', 'PUT', '/api/settings', { phone: 'x' })).status, 403);
});
test('backup & restore round trip', async () => {
  const bk = await ok('admin', 'POST', '/api/backups', {});
  await ok('admin', 'POST', '/api/customers', { name: 'AfterBackup' });
  await ok('admin', 'POST', `/api/backups/${bk.name}/restore`, { confirm: true });
  const cl = await ok('admin', 'GET', '/api/customers'); assert.equal(cl.find(c => c.name === 'AfterBackup'), undefined);
  assert.ok(cl.find(c => c.name === 'Ali'));
  const dl = await fetch(`${API}/api/backups/${bk.name}/download`, { headers: { cookie: jars.admin } }); assert.equal(dl.status, 200);
  const up = await call('admin', 'POST', '/api/backups/upload', Buffer.from(await dl.arrayBuffer()), true).catch(() => null);
});
test('activity logs recorded; admin-only', async () => {
  const logs = await ok('admin', 'GET', '/api/logs?limit=500');
  for (const a of ['login', 'sale', 'void_sale', 'purchase', 'backup', 'restore', 'create']) assert.ok(logs.find(l => l.action === a), a);
  assert.ok(logs.find(l => l.action === 'login_failed'));
});


/* ---------------- security phase: H1/H2 + mediums ---------------- */
test('dashboard is permission-scoped for technician and cashier', async () => {
  const tech = await ok('tech', 'GET', '/api/dashboard');
  assert.equal(tech.today, undefined, 'technician must not see sales revenue');
  assert.equal(tech.pending_orders, undefined);
  assert.equal(tech.customer_debts, undefined);
  assert.equal(tech.supplier_dues, undefined);
  assert.equal(tech.recent_sales, undefined);
  assert.ok(tech.open_repairs !== undefined && tech.low_items, 'technician keeps repairs + low stock');
  const cash = await ok('cash', 'GET', '/api/dashboard');
  assert.ok(cash.today && cash.pending_orders !== undefined, 'cashier keeps sales + orders');
  assert.equal(cash.supplier_dues, undefined, 'cashier must not see supplier dues');
  assert.equal(cash.open_repairs, undefined, 'cashier must not see repair board');
  assert.ok(cash.customer_debts !== undefined);
});
test('H1: pending guest orders burn no coupon use and earn no loyalty; confirmation counts, cancel restores', async () => {
  const prod = (await ok('admin', 'POST', '/api/products', { name: 'SecPhone', brand: 'Z', category_id: S.cat, price: 1000, cost: 500, stock: 5 })).id;
  await ok('admin', 'POST', '/api/coupons', { code: 'SEC10', type: 'percent', value: 10, usage_limit: 1, per_phone_limit: 1, active: 1 });
  const couponUsed = async () => Number((await ok('admin', 'GET', '/api/coupons')).find(c => c.code === 'SEC10').used_count);
  const loyaltyBal = async phone => Number((await ok('admin', 'GET', '/api/loyalty?phone=' + phone)).balance);
  const o1 = await ok('anon11', 'POST', '/api/public/orders', { name: 'Fake One', phone: '01555555555', address: 'Cairo', coupon_code: 'SEC10', payment_method: 'كاش', items: [{ product_id: prod, qty: 1 }] });
  const o2 = await ok('anon12', 'POST', '/api/public/orders', { name: 'Fake Two', phone: '01666666666', address: 'Cairo', coupon_code: 'SEC10', payment_method: 'كاش', items: [{ product_id: prod, qty: 1 }] });
  assert.equal(o1.coupon_discount, 100); assert.equal(o1.total, 900);
  assert.equal(await couponUsed(), 0, 'pending orders must not burn the single coupon use');
  assert.equal(await loyaltyBal('01555555555'), 0, 'pending guest order must not pre-credit loyalty');
  await ok('admin', 'PUT', `/api/orders/${o1.id}`, { status: 'confirmed' });
  assert.equal(await couponUsed(), 1, 'confirmation counts the coupon use');
  assert.equal(await loyaltyBal('01555555555'), 9, 'confirmation credits earn (900/100)');
  assert.equal((await call('admin', 'PUT', `/api/orders/${o2.id}`, { status: 'confirmed' })).status, 400, 'second confirmation exceeds the usage limit');
  await ok('admin', 'PUT', `/api/orders/${o2.id}`, { status: 'cancelled' });
  await ok('admin', 'DELETE', `/api/orders/${o2.id}`);
  assert.equal(await couponUsed(), 1, 'deleting a cancelled order leaves counted usage untouched');
  await ok('admin', 'PUT', `/api/orders/${o1.id}`, { status: 'cancelled' });
  assert.equal(await couponUsed(), 0, 'cancelling a confirmed order restores the coupon use');
  assert.equal(await loyaltyBal('01555555555'), 0, 'cancelling reverses earned points');
  await ok('admin', 'PUT', `/api/orders/${o1.id}`, { status: 'confirmed' });
  assert.equal(await couponUsed(), 1, 're-confirming counts exactly once again');
  assert.equal(await loyaltyBal('01555555555'), 9);
});
test('H2: concurrent sales cannot oversell stock or sell one IMEI twice; duplicate lines aggregate', async () => {
  const one = (await ok('admin', 'POST', '/api/products', { name: 'LastOne', brand: 'Z', category_id: S.cat, price: 100, cost: 10, stock: 1 })).id;
  const race = await Promise.all([
    call('cash', 'POST', '/api/sales', { items: [{ product_id: one, qty: 1 }] }),
    call('cash', 'POST', '/api/sales', { items: [{ product_id: one, qty: 1 }] }),
  ]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 400], 'exactly one concurrent sale wins the last unit');
  assert.equal(Number((await ok('admin', 'GET', `/api/products/${one}`)).stock), 0);
  const tracked = (await ok('admin', 'POST', '/api/products', { name: 'TrackedOne', brand: 'Z', category_id: S.cat, price: 5000, cost: 4000, track_imei: true })).id;
  await ok('admin', 'POST', '/api/devices', { product_id: tracked, imeis: ['359999999999991'], cost: 4000 });
  const imeiRace = await Promise.all([
    call('cash', 'POST', '/api/sales', { items: [{ product_id: tracked, qty: 1, imei: '359999999999991' }] }),
    call('cash', 'POST', '/api/sales', { items: [{ product_id: tracked, qty: 1, imei: '359999999999991' }] }),
  ]);
  assert.deepEqual(imeiRace.map(r => r.status).sort(), [200, 400], 'same IMEI cannot be sold twice concurrently');
  const dup = (await ok('admin', 'POST', '/api/products', { name: 'DupLines', brand: 'Z', category_id: S.cat, price: 100, cost: 10, stock: 3 })).id;
  assert.equal((await call('cash', 'POST', '/api/sales', { items: [{ product_id: dup, qty: 2 }, { product_id: dup, qty: 2 }] })).status, 400, 'duplicate lines are aggregated against stock');
  assert.equal((await call('anon13', 'POST', '/api/public/orders', { name: 'Dup', phone: '01777777777', address: 'Cairo', items: [{ product_id: dup, qty: 2 }, { product_id: dup, qty: 2 }] })).status, 400, 'duplicate order lines are aggregated too');
});
test('H2: concurrent void / return restock exactly once', async () => {
  const prod = (await ok('admin', 'POST', '/api/products', { name: 'VoidRace', brand: 'Z', category_id: S.cat, price: 100, cost: 10, stock: 2 })).id;
  const sale = await ok('cash', 'POST', '/api/sales', { items: [{ product_id: prod, qty: 2 }] });
  const voids = await Promise.all([
    call('admin', 'POST', `/api/sales/${sale.id}/void`, {}),
    call('admin', 'POST', `/api/sales/${sale.id}/void`, {}),
  ]);
  assert.deepEqual(voids.map(r => r.status).sort(), [200, 400], 'exactly one concurrent void wins');
  assert.equal(Number((await ok('admin', 'GET', `/api/products/${prod}`)).stock), 2, 'void restocked once, not twice');
  const sale2 = await ok('cash', 'POST', '/api/sales', { items: [{ product_id: prod, qty: 2 }] });
  const detail = await ok('admin', 'GET', `/api/sales/${sale2.id}`);
  const itemId = detail.items[0].id;
  const rets = await Promise.all([
    call('admin', 'POST', '/api/returns', { sale_id: sale2.id, items: [{ sale_item_id: itemId, qty: 2 }] }),
    call('admin', 'POST', '/api/returns', { sale_id: sale2.id, items: [{ sale_item_id: itemId, qty: 2 }] }),
  ]);
  assert.deepEqual(rets.map(r => r.status).sort(), [200, 400], 'exactly one concurrent return wins');
  assert.equal(Number((await ok('admin', 'GET', `/api/products/${prod}`)).stock), 2, 'return restocked once, not twice');
});
test('mediums: LIKE wildcards escaped, negative limit clamped, password bound, chat token not exposed', async () => {
  const wild = await ok('admin', 'GET', '/api/products?q=' + encodeURIComponent('%'));
  assert.equal(wild.length, 0, '% must search literally, not match everything');
  assert.ok(Array.isArray(await ok('admin', 'GET', '/api/logs?limit=-5')), 'negative limit must not 500');
  const pub = await ok('anon14', 'GET', '/api/public/products?limit=-5');
  assert.ok(pub.items.length <= 1, 'negative public limit clamps to 1');
  assert.equal((await call('admin', 'POST', '/api/users', { username: 'longpw', name: 'Long', password: 'x'.repeat(200), role: 'cashier' })).status, 400, 'over-long password rejected before hashing');
  assert.equal((await call('x2', 'POST', '/api/auth/login', { username: 'admin', password: 'x'.repeat(5000) })).status, 401, 'huge login password fails cleanly');
  const started = await ok('anon15', 'POST', '/api/public/chat/start', { name: 'Chat User', phone: '01888888888' });
  assert.ok(started.token && started.chat.id);
  const poll = await fetch(API + '/api/public/chat?after=0', { headers: { 'X-Chat-Token': started.token } });
  assert.equal(poll.status, 200);
  assert.equal((await poll.json()).chat.id, started.chat.id, 'chat poll works with token header (no URL token)');
  const adminView = await ok('admin', 'GET', `/api/chats/${started.chat.id}`);
  assert.equal(adminView.chat.token, undefined, 'admin chat view must not leak the guest bearer token');
});

test('hardening: upload magic-byte sniffing rejects spoofed types', async () => {
  const htmlAsPng = 'data:image/png;base64,' + Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
  assert.equal((await call('admin', 'POST', '/api/upload', { data: htmlAsPng })).status, 400, 'html bytes declared as png');
  const jpegAsPng = 'data:image/png;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]).toString('base64');
  assert.equal((await call('admin', 'POST', '/api/upload', { data: jpegAsPng })).status, 400, 'jpeg bytes declared as png');
  const started = await ok('anon16', 'POST', '/api/public/chat/start', { name: 'Up', phone: '01911111111' });
  assert.equal((await call('anon16', 'POST', '/api/public/chat/upload', { token: started.token, data: htmlAsPng })).status, 400, 'chat upload sniffed too');
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7\nhello').toString('base64');
  const up = await ok('anon16', 'POST', '/api/public/chat/upload', { token: started.token, data: pdf });
  const served = await fetch(API + up.url);
  assert.equal(served.status, 200);
  assert.match(served.headers.get('content-disposition') || '', /attachment/, 'documents download, not render inline');
});

test('hardening: logout and password change revoke other sessions (token_version)', async () => {
  await ok('admin', 'POST', '/api/users', { username: 'rev1', name: 'Rev', password: 'revoke-pass-1', role: 'cashier' }).catch(() => {});
  await ok('revA', 'POST', '/api/auth/login', { username: 'rev1', password: 'revoke-pass-1' });
  await ok('revB', 'POST', '/api/auth/login', { username: 'rev1', password: 'revoke-pass-1' });
  assert.equal((await call('revB', 'GET', '/api/auth/me')).status, 200);
  await ok('revA', 'POST', '/api/auth/logout', {});
  assert.equal((await call('revB', 'GET', '/api/auth/me')).status, 401, 'logout revokes the other device token');
  await ok('revA', 'POST', '/api/auth/login', { username: 'rev1', password: 'revoke-pass-1' });
  await ok('revB', 'POST', '/api/auth/login', { username: 'rev1', password: 'revoke-pass-1' });
  await ok('revA', 'POST', '/api/auth/password', { current: 'revoke-pass-1', next: 'revoke-pass-2' });
  assert.equal((await call('revA', 'GET', '/api/auth/me')).status, 200, 'changer session re-issued');
  assert.equal((await call('revB', 'GET', '/api/auth/me')).status, 401, 'password change revokes other sessions');
  await ok('revA', 'POST', '/api/auth/password', { current: 'revoke-pass-2', next: 'revoke-pass-1' });
  // customer account: logout revokes the second login
  await ok('custA', 'POST', '/api/public/account/register', { name: 'Rev Cust', phone: '01922222222', password: 'cust-pass-1' });
  await ok('custB', 'POST', '/api/public/account/login', { phone: '01922222222', password: 'cust-pass-1' });
  assert.ok((await ok('custB', 'GET', '/api/public/account/me')).account);
  await ok('custA', 'POST', '/api/public/account/logout', {});
  assert.equal((await ok('custB', 'GET', '/api/public/account/me')).account, null, 'customer logout revokes other sessions');
});

test('hardening: cashier discount cap and branch scoping at POS', async () => {
  const prod = (await ok('admin', 'POST', '/api/products', { name: 'CapProd', brand: 'Z', category_id: S.cat, price: 1000, cost: 500, stock: 10 })).id;
  assert.equal((await call('cash', 'POST', '/api/sales', { items: [{ product_id: prod, qty: 1 }], discount: 200 })).status, 400, '20% cashier discount over 10% cap');
  assert.equal((await call('cash', 'POST', '/api/sales', { items: [{ product_id: prod, qty: 1, price: 800 }] })).status, 400, 'price override counts toward cap');
  const okSale = await ok('cash', 'POST', '/api/sales', { items: [{ product_id: prod, qty: 1 }], discount: 100 });
  assert.equal(okSale.total, 900, 'exactly 10% passes');
  const adminSale = await ok('admin', 'POST', '/api/sales', { items: [{ product_id: prod, qty: 1 }], discount: 500 });
  assert.equal(adminSale.total, 500, 'admin uncapped');
  const b1 = (await ok('admin', 'POST', '/api/branches', { name: 'Branch One' })).id;
  const b2 = (await ok('admin', 'POST', '/api/branches', { name: 'Branch Two' })).id;
  await ok('admin', 'POST', '/api/users', { username: 'cashb2', name: 'Branch Cashier', password: 'branch-pass-1', role: 'cashier', branch_id: b2 }).catch(() => {});
  await ok('cashb2', 'POST', '/api/auth/login', { username: 'cashb2', password: 'branch-pass-1' });
  const forced = await ok('cashb2', 'POST', '/api/sales', { items: [{ product_id: prod, qty: 1 }], branch_id: b1 });
  assert.equal(Number(forced.branch_id), Number(b2), 'assigned cashier forced into own branch');
});
