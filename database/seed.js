'use strict';
// Loads realistic demo data through the public API (so every business rule and the activity log are exercised).
// Usage: API=http://localhost:3000 ADMIN_USER=admin ADMIN_PASSWORD=... node database/seed.js
const fs = require('fs');
const path = require('path');
const API = process.env.API || 'http://localhost:3000';
let cookie = '';
async function call(method, p, body) {
  const r = await fetch(API + '/api' + p, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${p}: ${j.error || r.status}`);
  return j;
}
const img = name => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'seed-images', name + '.png')).toString('base64');
const up = async name => (await call('POST', '/upload', { data: img(name) })).url;

(async () => {
  await call('POST', '/auth/login', { username: process.env.ADMIN_USER || 'admin', password: process.env.ADMIN_PASSWORD });
  if ((await call('GET', '/products')).length) { console.log('Products already exist, skipping seed.'); return; }
  const cats = Object.fromEntries((await call('GET', '/categories')).map(c => [c.slug, c.id]));
  await call('PUT', '/settings', { phone: '01000000000', whatsapp: '201000000000', address: 'القاهرة، مصر', hours: 'يومياً 10 ص - 11 م', facebook: 'https://facebook.com', footer_text: 'أجهزة أصلية · ضمان حقيقي · صيانة متخصصة' });
  await call('POST', '/branches', { name: 'الفرع الرئيسي', address: 'شارع التحرير، القاهرة', phone: '01000000000', hours: '10 ص - 11 م' });
  const I = { ib: await up('iphone-black'), it: await up('iphone-titanium'), iblue: await up('iphone-blue'), sg: await up('samsung-gray'), sv: await up('samsung-violet'), xg: await up('xiaomi-green'), xb: await up('xiaomi-black'), ch: await up('charger'), cs: await up('case'), bd: await up('buds'), gl: await up('glass') };
  await call('POST', '/banners', { kind: 'hero', title: 'iPhone 17 Pro Max وصل', subtitle: 'أحدث أجهزة آبل بضمان رسمي وأفضل سعر', button_text: 'تسوق الآن', link: '/products?category=iphone', image: I.it });
  await call('POST', '/banners', { kind: 'hero', title: 'عالم سامسونج', subtitle: 'Galaxy S24 Ultra بخصم خاص لفترة محدودة', button_text: 'اكتشف العروض', link: '/products?category=samsung', image: I.sg, sort: 1 });
  await call('POST', '/banners', { kind: 'offer', title: 'خصم على الإكسسوارات', subtitle: 'اشترِ جهازاً واحصل على خصم على الجراب والشاحن', link: '/products?category=accessories' });
  await call('POST', '/banners', { kind: 'promo', title: 'صيانة بضمان', subtitle: 'تابع حالة جهازك أونلاين', link: '/repair' });

  const P = async p => (await call('POST', '/products', { warranty_months: 12, min_stock: 2, condition: 'new', ...p })).id;
  const ip17 = await P({ name: 'iPhone 17 Pro Max 256GB', ram: '12GB', brand: 'Apple', category_id: cats.iphone, price: 78000, old_price: 82000, cost: 70000, track_imei: true, featured: true, is_new: true, image: I.it, colors: 'Natural Titanium,Black,Blue', storages: '256GB,512GB,1TB', description: 'أحدث هاتف من آبل بشريحة A19 Pro وكاميرا احترافية.', specs: [{ k: 'الشاشة', v: '6.9 بوصة Super Retina XDR' }, { k: 'المعالج', v: 'A19 Pro' }, { k: 'الكاميرا', v: '48MP ثلاثية' }, { k: 'البطارية', v: 'حتى 33 ساعة' }], barcode: 'ZS-IP17PM' });
  const ip16 = await P({ name: 'iPhone 16 128GB', ram: '8GB', brand: 'Apple', category_id: cats.iphone, price: 48000, old_price: 52000, cost: 43000, track_imei: true, featured: true, image: I.ib, colors: 'Black,Blue', storages: '128GB,256GB', specs: [{ k: 'الشاشة', v: '6.1 بوصة OLED' }, { k: 'المعالج', v: 'A18' }] });
  const ip15 = await P({ name: 'iPhone 15 Pro 256GB (مستعمل بحالة ممتازة)', ram: '8GB', brand: 'Apple', category_id: cats.iphone, price: 41000, cost: 36000, track_imei: true, condition: 'used', warranty_months: 3, image: I.iblue, colors: 'Blue Titanium', storages: '256GB', is_new: true });
  const s24 = await P({ name: 'Samsung Galaxy S24 Ultra 512GB', ram: '12GB', brand: 'Samsung', category_id: cats.samsung, price: 62000, old_price: 68000, cost: 55000, track_imei: true, featured: true, image: I.sg, colors: 'Titanium Gray,Violet', storages: '256GB,512GB', specs: [{ k: 'الشاشة', v: '6.8 بوصة Dynamic AMOLED' }, { k: 'الكاميرا', v: '200MP' }, { k: 'القلم', v: 'S Pen' }] });
  const s24fe = await P({ name: 'Samsung Galaxy S24 FE 256GB', ram: '8GB', brand: 'Samsung', category_id: cats.samsung, price: 28500, cost: 25000, track_imei: true, image: I.sv, colors: 'Violet,Gray', storages: '256GB', is_new: true });
  const xr = await P({ name: 'Xiaomi Redmi Note 14 Pro 256GB', ram: '8GB', brand: 'Xiaomi', category_id: cats.xiaomi, price: 14500, old_price: 15900, cost: 12500, track_imei: true, featured: true, image: I.xg, colors: 'Green,Black', storages: '256GB', specs: [{ k: 'الشاشة', v: '6.67 بوصة AMOLED 120Hz' }, { k: 'الكاميرا', v: '200MP' }] });
  const x14 = await P({ name: 'Xiaomi 14T 512GB', ram: '12GB', brand: 'Xiaomi', category_id: cats.xiaomi, price: 24000, cost: 21000, track_imei: true, image: I.xb, colors: 'Black', storages: '512GB' });
  const ch = await P({ name: 'شاحن سريع 25W Type-C', brand: 'Anker', category_id: cats.accessories, price: 450, old_price: 550, cost: 280, stock: 40, min_stock: 8, warranty_months: 6, image: I.ch, barcode: '6900000000011', featured: true });
  const cs = await P({ name: 'جراب سيليكون iPhone 16', brand: 'Z.STORE', category_id: cats.accessories, price: 250, cost: 90, stock: 60, min_stock: 10, warranty_months: 0, image: I.cs, is_new: true });
  const bd = await P({ name: 'سماعة بلوتوث لاسلكية Pro', brand: 'Soundcore', category_id: cats.accessories, price: 1400, old_price: 1750, cost: 950, stock: 15, min_stock: 4, warranty_months: 12, image: I.bd, featured: true });
  const gl = await P({ name: 'شاشة حماية زجاج 9H', brand: 'Z.STORE', category_id: cats.accessories, price: 120, cost: 30, stock: 100, min_stock: 20, warranty_months: 0, image: I.gl });
  const lcd = await P({ name: 'شاشة iPhone 11 (قطعة غيار)', brand: 'OEM', category_id: cats.parts, price: 1800, cost: 1100, stock: 6, min_stock: 2, warranty_months: 3 });
  const sup1 = (await call('POST', '/suppliers', { name: 'شركة النور للاستيراد', phone: '01011112222' })).id;
  const sup2 = (await call('POST', '/suppliers', { name: 'مؤسسة الأمل للإكسسوارات', phone: '01233334444' })).id;
  let n = 350000000000100;
  const imeis = k => Array.from({ length: k }, () => String(n++));
  await call('POST', '/purchases', { supplier_id: sup1, paid: 500000, items: [{ product_id: ip17, qty: 4, cost: 70000, imeis: imeis(4) }, { product_id: ip16, qty: 5, cost: 43000, imeis: imeis(5) }, { product_id: ip15, qty: 2, cost: 36000, imeis: imeis(2) }, { product_id: s24, qty: 4, cost: 55000, imeis: imeis(4) }, { product_id: s24fe, qty: 3, cost: 25000, imeis: imeis(3) }, { product_id: xr, qty: 6, cost: 12500, imeis: imeis(6) }, { product_id: x14, qty: 2, cost: 21000, imeis: imeis(2) }] });
  const c1 = (await call('POST', '/customers', { name: 'أحمد علي', phone: '01055556666', address: 'المنوفية' })).id;
  const c2 = (await call('POST', '/customers', { name: 'سارة محمود', phone: '01122223333' })).id;
  const dev = async pid => (await call('GET', `/devices?product_id=${pid}&status=in_stock`))[0].imei;
  await call('POST', '/sales', { customer_id: c1, paid: 40000, method: 'فودافون كاش', items: [{ product_id: ip16, qty: 1, imei: await dev(ip16) }, { product_id: cs, qty: 1 }, { product_id: gl, qty: 2 }] });
  await call('POST', '/sales', { items: [{ product_id: ch, qty: 2 }, { product_id: bd, qty: 1 }], method: 'cash', discount: 50 });
  await call('POST', '/sales', { customer_id: c2, items: [{ product_id: xr, qty: 1, imei: await dev(xr) }], method: 'إنستا باي' });
  const rep = await call('POST', '/repairs', { customer_name: 'محمد حسن', phone: '01277778888', device: 'iPhone 11', issue: 'كسر في الشاشة', price: 2200, technician: 'الفني كريم' });
  await call('POST', `/repairs/${rep.id}/parts`, { product_id: lcd, qty: 1 });
  await call('PUT', `/repairs/${rep.id}`, { status: 'repairing' });
  const today = new Date().toLocaleDateString('sv-SE');
  for (const [category, amount, note] of [['إيجار', 2500, 'إيجار المحل'], ['كهرباء ومياه', 400, ''], ['رواتب', 1500, 'راتب كاشير']]) await call('POST', '/expenses', { category, amount, note, date: today });
  await call('POST', '/users', { username: 'cashier', name: 'كاشير تجريبي', password: require('crypto').randomBytes(12).toString('base64url') + 'aA1', role: 'cashier' });
  await call('POST', '/users', { username: 'manager', name: 'مدير المحل', password: require('crypto').randomBytes(12).toString('base64url') + 'aA1', role: 'manager' });
  await call('POST', '/users', { username: 'tech', name: 'فني الصيانة', password: require('crypto').randomBytes(12).toString('base64url') + 'aA1', role: 'technician' });
  await call('POST', '/backups', {});
  console.log('Demo data loaded. Demo users (manager, cashier, tech) were created with random passwords; reset them from the Users page.');
})().catch(e => { console.error('Seed failed:', e.message); process.exit(1); });

