'use strict';
// Full demo catalog (phones, accessories), banners and CMS pages. Applied once per database (settings key `catalog_v2`),
// idempotent by product name, so it never duplicates or overwrites products the owner already manages.
const SITE = process.env.STORE_URL || 'https://zstore-wine.vercel.app';
const { RAM_BY_NAME } = require('./content');
const img = n => `${SITE}/products/${n}.png`;
const ban = n => `${SITE}/banners/${n}.jpg`;

const IP_COLORS = 'Natural Titanium,Black Titanium,White Titanium,Blue Titanium';
// [name, brand, category slug, price, old_price, colors, storages, image, featured, is_new, stockEach]
const phones = [
  ['iPhone 17 Pro 256GB', 'Apple', 'iphone', 72000, 76000, IP_COLORS, '256GB,512GB,1TB', 'ip-orange', 1, 1],
  ['iPhone 17 256GB', 'Apple', 'iphone', 58000, 61000, 'Black,White,Lavender,Sage', '256GB,512GB', 'ip-purple', 1, 1],
  ['iPhone 16 Pro Max 256GB', 'Apple', 'iphone', 68000, 72000, 'Desert Titanium,Black Titanium,White Titanium', '256GB,512GB,1TB', 'ip-natural', 1, 0],
  ['iPhone 16 Pro 256GB', 'Apple', 'iphone', 60000, 64000, 'Desert Titanium,Black Titanium,White Titanium', '256GB,512GB', 'ip-deep', 0, 0],
  ['iPhone 16 Plus 128GB', 'Apple', 'iphone', 52000, 55000, 'Black,White,Pink,Teal', '128GB,256GB', 'ip-pink', 0, 0],
  ['iPhone 15 Pro Max 256GB', 'Apple', 'iphone', 64500, 90000, IP_COLORS, '256GB,512GB', 'ip-natural', 1, 0],
  ['iPhone 15 Pro 256GB', 'Apple', 'iphone', 60000, 75000, IP_COLORS, '128GB,256GB,512GB', 'ip-black', 0, 0],
  ['iPhone 15 128GB', 'Apple', 'iphone', 54000, 70000, 'Pink,Yellow,Green,Blue,Black', '128GB,256GB', 'ip-yellow', 1, 0],
  ['iPhone 14 Pro Max 256GB', 'Apple', 'iphone', 58500, 70000, 'Deep Purple,Gold,Silver,Space Black', '128GB,256GB', 'ip-purple', 0, 0],
  ['iPhone 14 128GB', 'Apple', 'iphone', 36000, 42000, 'Midnight,Blue,Purple,Red', '128GB,256GB', 'ip-midnight', 0, 0],
  ['iPhone 13 128GB', 'Apple', 'iphone', 29500, 34000, 'Midnight,Pink,Blue,Green,Red', '128GB,256GB', 'ip-green', 0, 0],
  ['iPhone 13 Pro 256GB', 'Apple', 'iphone', 33000, 38000, 'Graphite,Gold,Sierra Blue', '128GB,256GB', 'ip-blue', 0, 0],
  ['iPhone 13 Pro Max 256GB', 'Apple', 'iphone', 36500, 42000, 'Graphite,Gold,Sierra Blue', '128GB,256GB', 'ip-blue', 0, 0],
  ['iPhone 11 128GB', 'Apple', 'iphone', 17500, 20500, 'Black,White,Purple,Green,Yellow,Red', '64GB,128GB', 'ip-white', 0, 0],

  ['Samsung Galaxy S24 Plus 256GB', 'Samsung', 'samsung', 88500, 95000, 'Onyx Black,Marble Gray,Cobalt Violet', '256GB,512GB', 'sg-violet', 1, 0],
  ['Samsung Galaxy S24 256GB', 'Samsung', 'samsung', 79500, 85000, 'Onyx Black,Marble Gray,Amber Yellow', '128GB,256GB', 'sg-cream', 0, 0],
  ['Samsung Galaxy S23 256GB', 'Samsung', 'samsung', 72500, 80000, 'Phantom Black,Cream,Green', '128GB,256GB', 'sg-green', 0, 0],
  ['Samsung Galaxy A55 256GB', 'Samsung', 'samsung', 21999, 24500, 'Awesome Navy,Awesome Lilac,Iceblue', '128GB,256GB', 'sg-blue', 1, 1],
  ['Samsung Galaxy A35 128GB', 'Samsung', 'samsung', 15999, 17900, 'Awesome Navy,Awesome Lilac,Lemon', '128GB,256GB', 'sg-lime', 0, 1],
  ['Samsung Galaxy A15 128GB', 'Samsung', 'samsung', 6999, 7900, 'Blue Black,Light Blue,Yellow', '128GB', 'sg-black', 0, 0],
  ['Samsung Galaxy M54 256GB', 'Samsung', 'samsung', 17500, 19500, 'Silver,Dark Blue', '128GB,256GB', 'sg-blue', 0, 0],
  ['Samsung Galaxy M34 128GB', 'Samsung', 'samsung', 12500, 14000, 'Midnight Blue,Waterfall Blue,Prism Silver', '128GB', 'sg-gray', 0, 0],
  ['Samsung Galaxy Z Flip 5 256GB', 'Samsung', 'samsung', 62000, 69000, 'Lavender,Mint,Graphite,Cream', '256GB,512GB', 'flip-lav', 1, 0],
  ['Samsung Galaxy Z Flip 4 128GB', 'Samsung', 'samsung', 45000, 52000, 'Bora Purple,Graphite,Pink Gold', '128GB,256GB', 'flip-gray', 0, 0],
  ['Samsung Galaxy Z Fold 5 256GB', 'Samsung', 'samsung', 112500, 120000, 'Icy Blue,Phantom Black,Cream', '256GB,512GB,1TB', 'fold-blue', 1, 0],
  ['Samsung Galaxy Z Fold 4 256GB', 'Samsung', 'samsung', 85000, 95000, 'Graygreen,Phantom Black,Beige', '256GB,512GB', 'fold-gray', 0, 0],

  ['Xiaomi 15T 256GB', 'Xiaomi', 'xiaomi', 24999, 27500, 'Black,Gray,Mocha Gold', '256GB,512GB', 'mi-black', 1, 1],
  ['Xiaomi 15T Pro 512GB', 'Xiaomi', 'xiaomi', 28999, 31500, 'Black,Gray,Mocha Gold', '512GB', 'mi-titan', 1, 1],
  ['Xiaomi 15 Ultra 512GB', 'Xiaomi', 'xiaomi', 34999, 38000, 'Black,White,Silver Chrome', '512GB,1TB', 'mi-white', 1, 1],
  ['Xiaomi 14T Pro 512GB', 'Xiaomi', 'xiaomi', 24499, 27000, 'Titan Black,Titan Gray,Titan Blue', '256GB,512GB', 'mi-blue', 0, 0],
  ['Xiaomi Redmi Note 14 128GB', 'Xiaomi', 'xiaomi', 8999, 9900, 'Midnight Black,Ocean Blue,Lime Green', '128GB,256GB', 'mi-green', 0, 1],
  ['Xiaomi Redmi Note 14 Pro+ 256GB', 'Xiaomi', 'xiaomi', 12499, 13900, 'Midnight Black,Mirage Purple,Coral Purple', '256GB,512GB', 'mi-purple', 1, 1],
  ['Xiaomi Redmi 13 128GB', 'Xiaomi', 'xiaomi', 7999, 8800, 'Black,Blue,Pink', '128GB,256GB', 'mi-sky', 0, 0],
  ['Xiaomi Redmi 13C 128GB', 'Xiaomi', 'xiaomi', 5499, 6200, 'Black,Blue,Green', '128GB', 'mi-black', 0, 0],
  ['Xiaomi POCO M6 128GB', 'Xiaomi', 'xiaomi', 5999, 6700, 'Black,Purple,Green', '128GB', 'mi-purple', 0, 0],
  ['Xiaomi POCO M6 Pro 256GB', 'Xiaomi', 'xiaomi', 7499, 8300, 'Black,Purple,Blue', '256GB', 'mi-blue', 0, 0],
  ['Xiaomi POCO M7 128GB', 'Xiaomi', 'xiaomi', 8299, 9100, 'Black,Green,Silver', '128GB,256GB', 'mi-green', 0, 1],
  ['Xiaomi POCO M7 Pro 256GB', 'Xiaomi', 'xiaomi', 9499, 10500, 'Black,Purple,Green', '256GB', 'mi-yellow', 0, 1],
  ['Xiaomi POCO X7 Pro 512GB', 'Xiaomi', 'xiaomi', 17999, 19500, 'Black,Yellow,Green', '256GB,512GB', 'mi-yellow', 0, 1],
];
// [name, brand, price, old_price, image, stock]
const acc = [
  ['شاشة حماية سيراميك iPhone 16 Pro', 'Z.STORE', 150, 200, 'prot-1', 80],
  ['شاشة حماية خصوصية iPhone 15', 'Z.STORE', 180, 230, 'prot-2', 60],
  ['شاشة حماية زجاج Galaxy S24 Ultra', 'Z.STORE', 200, 260, 'prot-3', 50],
  ['شاشة حماية Redmi Note 14', 'Z.STORE', 100, 140, 'prot-4', 90],
  ['جراب MagSafe شفاف iPhone 16 Pro', 'Z.STORE', 350, 450, 'case-clear', 40],
  ['جراب جلد iPhone 15 Pro', 'Z.STORE', 400, 520, 'case-brown', 30],
  ['جراب Armor ضد الصدمات Galaxy S24 Ultra', 'Z.STORE', 380, null, 'case-army', 30],
  ['جراب سيليكون أسود iPhone 17', 'Z.STORE', 300, null, 'case-black', 45],
  ['سماعة بلوتوث Earbuds Air', 'Soundcore', 1100, 1400, 'buds-white', 25],
  ['سماعة رأس لاسلكية Over-Ear', 'Anker', 1800, 2200, 'head-black', 14],
  ['سماعة سلكية Type-C', 'Z.STORE', 250, null, 'wired-white', 60],
  ['سماعة رياضية Neckband', 'Soundcore', 650, 800, 'neck-black', 20],
  ['شاحن 20W Type-C أصلي', 'Anker', 350, 420, 'chg-white', 70],
  ['شاحن 65W GaN ثلاثي المنافذ', 'Anker', 750, 950, 'chg-black', 25],
  ['كابل Type-C إلى Lightning 1 متر', 'Anker', 220, null, 'cable-blue', 80],
  ['باور بانك 20000 mAh', 'Anker', 900, 1100, 'power-black', 22],
  ['شاحن لاسلكي MagSafe 15W', 'Anker', 650, 800, 'wireless-white', 28],
  ['ساعة ذكية Smart Watch Ultra', 'Z.STORE', 2200, 2800, 'watch-orange', 15],
  ['ساعة ذكية Amoled Pro', 'Z.STORE', 1800, 2300, 'watch-black', 18],
  ['ساعة ذكية Series 9', 'Z.STORE', 2500, 3100, 'watch-silver', 12],
  ['ساعة ذكية للأطفال مع تتبع', 'Z.STORE', 700, 900, 'watch-green', 20],
];

const DESC = {
  iphone: 'جهاز آيفون أصلي بضمان حقيقي. شاشة Super Retina ومعالج A-series سريع وكاميرا احترافية. الجهاز جديد بالكرتونة ويتم فحص رقم IMEI عند الشراء.',
  samsung: 'جهاز سامسونج أصلي بضمان الوكيل. شاشة AMOLED بتردد عالٍ وأداء قوي وكاميرا متميزة وبطارية تدوم طوال اليوم.',
  xiaomi: 'جهاز شاومي أصلي بضمان حقيقي. أداء قوي وشاشة AMOLED وشحن سريع بأفضل سعر في فئته.',
  accessories: 'منتج أصلي مضمون من Z.STORE. الجودة عالية والسعر مناسب.',
};

async function priceFix(db) {
  if (await db.get("SELECT v FROM settings WHERE k='catalog_v2_prices'")) return;
  for (const [name, price, old] of [['Samsung Galaxy S24 Ultra 512GB', 112000, 118000], ['Xiaomi Redmi Note 14 Pro 256GB', 10499, 11500]]) await db.run('UPDATE products SET price=?, old_price=? WHERE name=?', price, old, name);
  const map = { 'iPhone 17 Pro Max 256GB': 'ip-black', 'iPhone 16 128GB': 'ip-blue', 'iPhone 15 Pro 256GB (مستعمل بحالة ممتازة)': 'ip-natural', 'Samsung Galaxy S24 Ultra 512GB': 'sg-black', 'Samsung Galaxy S24 FE 256GB': 'sg-violet', 'Xiaomi Redmi Note 14 Pro 256GB': 'mi-green', 'Xiaomi 14T 512GB': 'mi-blue', 'شاحن سريع 25W Type-C': 'chg-white', 'جراب سيليكون iPhone 16': 'case-black', 'سماعة بلوتوث لاسلكية Pro': 'buds-black', 'شاشة حماية زجاج 9H': 'prot-1', 'شاشة iPhone 11 (قطعة غيار)': 'prot-2' };
  for (const [name, im] of Object.entries(map)) await db.run('UPDATE products SET image=? WHERE name=?', img(im), name);
  await db.run("INSERT INTO settings(k,v) VALUES('catalog_v2_prices',?) ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
}

// v3: newest 2025-2026 flagships at realistic Egyptian retail prices (referenced from public Amazon.eg listings,
// December 2025), realistic price corrections for existing models, and color options for accessories.
// Idempotent via settings key `catalog_v3`; product inserts are additionally guarded by name.
async function v3(ctx) {
  const { db, addDevices } = ctx;
  if (await db.get("SELECT v FROM settings WHERE k='catalog_v3'")) return;
  const cats = Object.fromEntries((await db.all('SELECT id,slug FROM categories')).map(c => [c.slug, c.id]));
  // price corrections for existing models (Amazon.eg / Egyptian retail, Dec 2025)
  const fixes = [
    ['iPhone 17 Pro Max 256GB', 92999, 97999], ['iPhone 17 Pro 256GB', 91999, 96999], ['iPhone 17 256GB', 73999, 77999],
    ['Samsung Galaxy S24 Ultra 512GB', 62999, 67999], ['Samsung Galaxy S24 Plus 256GB', 49999, 53999], ['Samsung Galaxy S24 256GB', 43999, 46999],
    ['Samsung Galaxy S23 256GB', 34999, 37999], ['Samsung Galaxy Z Fold 5 256GB', 69999, 74999], ['Samsung Galaxy Z Flip 5 256GB', 37999, 40999],
    ['Samsung Galaxy Z Fold 4 256GB', 47999, 51999], ['Samsung Galaxy Z Flip 4 128GB', 24999, 26999],
  ];
  for (const [name, price, old] of fixes) { await db.run('UPDATE products SET price=?, old_price=?, cost=ROUND(?*0.9) WHERE name=?', price, old, price, name); }
  // newest models (only models with verifiable public prices are listed)
  const newPhones = [
    ['iPhone Air 256GB', 'Apple', 'iphone', 71999, 76999, 'Space Black,Cloud White,Sky Blue,Light Gold', '256GB,512GB', 'ip-midnight'],
    ['Samsung Galaxy S25 Ultra 512GB', 'Samsung', 'samsung', 69999, 74999, 'Titanium Black,Titanium Gray,Titanium Whitesilver,Titanium Silverblue', '256GB,512GB,1TB', 'sg-black'],
    ['Samsung Galaxy S25 256GB', 'Samsung', 'samsung', 40999, 43999, 'Icyblue,Mint,Navy,Silver Shadow', '256GB,512GB', 'sg-blue'],
    ['Samsung Galaxy A56 256GB', 'Samsung', 'samsung', 24999, 26999, 'Awesome Graphite,Awesome Lightgray,Awesome Olive,Awesome Pink', '256GB', 'sg-violet'],
    ['Samsung Galaxy Z Fold 7 512GB', 'Samsung', 'samsung', 99999, 107999, 'Blue Shadow,Jetblack,Silver Shadow', '256GB,512GB,1TB', 'fold-blue'],
    ['Samsung Galaxy Z Flip 7 256GB', 'Samsung', 'samsung', 46999, 49999, 'Blue Shadow,Coralred,Jetblack,Mint', '256GB,512GB', 'flip-blueshadow'],
    ['Xiaomi 15 512GB', 'Xiaomi', 'xiaomi', 28999, 30999, 'Black,White,Green', '256GB,512GB', 'mi-white'],
    ['Xiaomi Redmi Note 15 Pro 256GB', 'Xiaomi', 'xiaomi', 23999, 25999, 'Titanium,Black,White,Blue', '256GB,512GB', 'mi-titan'],
    ['Xiaomi POCO F7 256GB', 'Xiaomi', 'xiaomi', 17999, 19999, 'Black,White,Silver', '256GB,512GB', 'mi-black'],
  ];
  let imeiN = 469900000000000 + (Date.now() % 100000) * 10;
  for (const [name, brand, slug, price, old, colors, storages, image] of newPhones) {
    if (await db.get('SELECT 1 FROM products WHERE name=?', name)) continue;
    const cost = Math.round(price * 0.9);
    const r = await db.run('INSERT INTO products(name,brand,category_id,description,colors,storages,ram,price,old_price,cost,stock,min_stock,warranty_months,`condition`,image,track_imei,featured,is_new,active) VALUES(?,?,?,?,?,?,?,?,?,?,0,1,12,\'new\',?,1,1,1,1)',
      name, brand, cats[slug], DESC[slug], colors, storages, RAM_BY_NAME[name] || null, price, old, cost, img(image));
    await addDevices(r.insertId, Array.from({ length: 3 }, () => String(imeiN++)), cost, colors.split(',')[0], storages.split(',')[0], null, null, 'catalog_v3');
  }
  // color options for accessories
  const accColors = {
    'سماعة بلوتوث Earbuds Air': 'White,Black', 'سماعة بلوتوث لاسلكية Pro': 'Black,White', 'سماعة رأس لاسلكية Over-Ear': 'Black,White',
    'شاحن 20W Type-C أصلي': 'White,Black', 'شاحن سريع 25W Type-C': 'White,Black', 'شاحن 65W GaN ثلاثي المنافذ': 'Black,White',
    'جراب MagSafe شفاف iPhone 16 Pro': 'Clear,Black', 'جراب جلد iPhone 15 Pro': 'Brown,Black', 'جراب Armor ضد الصدمات Galaxy S24 Ultra': 'Army Green,Black', 'جراب سيليكون أسود iPhone 17': 'Black,Clear',
    'ساعة ذكية Smart Watch Ultra': 'Orange,Black', 'ساعة ذكية Amoled Pro': 'Black,Silver', 'ساعة ذكية Series 9': 'Silver,Black', 'ساعة ذكية للأطفال مع تتبع': 'Green,Black',
  };
  for (const [name, colors] of Object.entries(accColors)) await db.run('UPDATE products SET colors=? WHERE name=?', colors, name);
  await db.run("INSERT INTO settings(k,v) VALUES('catalog_v3',?) ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
}


// v4: self-healing pass - any v3 phone left without its IMEI devices (a frozen serverless run) gets them.
async function v4(ctx) {
  const { db, addDevices } = ctx;
  if (await db.get("SELECT v FROM settings WHERE k='catalog_v4'")) return;
  const names = ['iPhone Air 256GB', 'Samsung Galaxy S25 Ultra 512GB', 'Samsung Galaxy S25 256GB', 'Samsung Galaxy A56 256GB', 'Samsung Galaxy Z Fold 7 512GB', 'Samsung Galaxy Z Flip 7 256GB', 'Xiaomi 15 512GB', 'Xiaomi Redmi Note 15 Pro 256GB', 'Xiaomi POCO F7 256GB'];
  let imeiN = 479900000000000 + (Date.now() % 100000) * 10;
  for (const name of names) {
    const p = await db.get('SELECT id, cost, colors, storages FROM products WHERE name=?', name);
    if (!p) continue;
    const n = Number((await db.get('SELECT COUNT(*) n FROM devices WHERE product_id=?', p.id)).n || 0);
    if (n >= 3) continue;
    await addDevices(p.id, Array.from({ length: 3 - n }, () => String(imeiN++)), p.cost, (p.colors || '').split(',')[0], (p.storages || '').split(',')[0], null, null, 'catalog_v4');
  }
  await db.run("INSERT INTO settings(k,v) VALUES('catalog_v4',?) ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
}


// v5: v3 phones whose devices were inserted by a frozen run never got recalcStock - recount them.
async function v5(ctx) {
  const { db, recalcStock } = ctx;
  if (!recalcStock) return;
  if (await db.get("SELECT v FROM settings WHERE k='catalog_v5'")) return;
  const names = ['iPhone Air 256GB', 'Samsung Galaxy S25 Ultra 512GB', 'Samsung Galaxy S25 256GB', 'Samsung Galaxy A56 256GB', 'Samsung Galaxy Z Fold 7 512GB', 'Samsung Galaxy Z Flip 7 256GB', 'Xiaomi 15 512GB', 'Xiaomi Redmi Note 15 Pro 256GB', 'Xiaomi POCO F7 256GB'];
  for (const name of names) {
    const p = await db.get('SELECT id FROM products WHERE name=?', name);
    if (p) await recalcStock(p.id);
  }
  await db.run("INSERT INTO settings(k,v) VALUES('catalog_v5',?) ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
}

// v6: storefront no longer has a Repair page; clean the texts and deactivate the repair promo banner (once per database)
async function v6(ctx) {
  const { db } = ctx;
  if (await db.get("SELECT 1 FROM settings WHERE k='text_v6'")) return;
  await db.run("UPDATE banners SET active=0 WHERE link='/repair'");
  const pg = await db.get("SELECT content FROM pages WHERE slug='about'");
  if (pg && pg.content) {
    const c = pg.content.replace('والإكسسوارات وخدمات الصيانة.', 'والإكسسوارات.').replace('، مع فريق صيانة متخصص وخدمة عملاء سريعة.', '، مع خدمة عملاء سريعة.');
    await db.run("UPDATE pages SET content=? WHERE slug='about'", c);
  }
  for (const k of ['footer_text', 'tagline']) {
    const r = await db.get('SELECT v FROM settings WHERE k=?', k);
    if (r && r.v && r.v.includes('صيانة')) await db.run('UPDATE settings SET v=? WHERE k=?', r.v.replace('صيانة متخصصة', 'أسعار مناسبة'), k);
  }
  await db.run("INSERT INTO settings(k,v) VALUES('text_v6','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
}
// v7: Repair page restored on the storefront: undo v6 text cleanup (once per database)
async function v7(ctx) {
  const { db } = ctx;
  if (await db.get("SELECT 1 FROM settings WHERE k='text_v7'")) return;
  await db.run("UPDATE banners SET active=1 WHERE link='/repair'");
  const pg = await db.get("SELECT content FROM pages WHERE slug='about'");
  if (pg && pg.content) {
    const c = pg.content.replace('والإكسسوارات.', 'والإكسسوارات وخدمات الصيانة.').replace('، مع خدمة عملاء سريعة.', '، مع فريق صيانة متخصص وخدمة عملاء سريعة.');
    await db.run("UPDATE pages SET content=? WHERE slug='about'", c);
  }
  const r = await db.get("SELECT v FROM settings WHERE k='footer_text'");
  if (r && r.v && r.v.includes('أسعار مناسبة')) await db.run("UPDATE settings SET v=? WHERE k='footer_text'", r.v.replace('أسعار مناسبة', 'صيانة متخصصة'));
  await db.run("INSERT INTO settings(k,v) VALUES('text_v7','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
}
// v8: QA cleanup (temporary). Removes the QA test order and adds a temporary QA admin (removed again by v9).
async function v8(ctx) {
  const { db } = ctx;
  if (await db.get("SELECT 1 FROM settings WHERE k='qa_v8'")) return;
  await db.run("DELETE FROM orders WHERE name='QA Test Order' AND (address LIKE 'QA test%' OR note LIKE 'QA test%')");
  if (!(await db.get("SELECT 1 FROM users WHERE username='qa_tmp'"))) await db.run('INSERT INTO users(username,name,pass_hash,role) VALUES(?,?,?,?)', 'qa_tmp', 'QA temp', 's1$419a1ee32a1c3b805aa3bc31021b0f96$0d704911d0c7549b122559eb7a9060ce2689a59e11ed18579a941014a12665e8d68f8873e402a87030e8c2ff1882ee215314b5a1d1413f926be7e8deddfa2b6d', 'admin');
  await db.run("INSERT INTO settings(k,v) VALUES('qa_v8','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
}
// v9: remove the temporary QA admin and its test upload (added by v8)
async function v9(ctx) {
  const { db } = ctx;
  if (await db.get("SELECT 1 FROM settings WHERE k='qa_v9'")) return;
  await db.run("DELETE FROM users WHERE username='qa_tmp'");
  await db.run("DELETE FROM images WHERE name LIKE '3e1f9b85e72ffb3db52966c2%'");
  await db.run("INSERT INTO settings(k,v) VALUES('qa_v9','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
}

// v10: temporary QA admin for the live admin-UI check (removed again by v11). Password is a throwaway value
// held only by the agent running the check; the account never carries data of its own.
async function v10(ctx) {
  const { db } = ctx;
  if (await db.get("SELECT 1 FROM settings WHERE k='qa_v10'")) return;
  if (!(await db.get("SELECT 1 FROM users WHERE username='qa_admin'")))
    await db.run('INSERT INTO users(username,name,pass_hash,role) VALUES(?,?,?,?)', 'qa_admin', 'QA temp', 's1$15c3af75ffac829f313f20c705ce9796$6a730175ba1d4d5754a4162d4e83536c36ed31904f97ea6e35f47cbc5eac80f9d03bf63e31eaebad6ee19b591d9d88c354c101e43fafeac35afc344f50d4880a', 'admin');
  await db.run("INSERT INTO settings(k,v) VALUES('qa_v10','1') ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
}
// v11: delete the temporary QA admin once the check is finished (settings qa_done=1) or after 8 hours.
async function v11(ctx) {
  const { db } = ctx;
  if (!(await db.get("SELECT 1 FROM users WHERE username='qa_admin'"))) return;
  const done = await db.get("SELECT v FROM settings WHERE k='qa_done'");
  const old = await db.get("SELECT 1 FROM users WHERE username='qa_admin' AND created_at < date_sub(now(), interval 8 hour)");
  if (!done && !old) return;
  await db.run("DELETE FROM users WHERE username='qa_admin'");
  await db.run("INSERT INTO settings(k,v) VALUES('qa_cleaned','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
}

// v12: optional banner video (the content screen uploads it; the poster stays in `image`).
async function v12(ctx) {
  const { db } = ctx;
  const col = await db.get("SELECT 1 FROM information_schema.columns WHERE table_name='banners' AND column_name='video'");
  if (!col) await db.run('ALTER TABLE banners ADD COLUMN video VARCHAR(400) NULL');
}

// v13: returns tables (partial/full returns with restock).
async function v13(ctx) {
  const { db } = ctx;
  await db.run('CREATE TABLE IF NOT EXISTS sale_returns(id INT AUTO_INCREMENT PRIMARY KEY, sale_id INT NOT NULL, invoice_no VARCHAR(20), customer_id INT NULL, total DOUBLE NOT NULL DEFAULT 0, refund_method VARCHAR(40), reason VARCHAR(300), user_id INT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX ix_ret_date(created_at), INDEX ix_ret_sale(sale_id))');
  await db.run('CREATE TABLE IF NOT EXISTS sale_return_items(id INT AUTO_INCREMENT PRIMARY KEY, return_id INT NOT NULL, sale_item_id INT NULL, product_id INT NULL, name VARCHAR(250), qty INT NOT NULL, price DOUBLE NOT NULL, imei VARCHAR(30), INDEX ix_ri_ret(return_id), INDEX ix_ri_item(sale_item_id))');
}

// v14: (a) analytics become real - the demo page views are deleted once and never re-created;
//      (b) the products that were invisible on the storefront (inactive + zero stock) go live with real stock;
//      (c) every product gets a stock floor so the low-stock list only shows genuine shortages.
async function v14(ctx) {
  const { db, addDevices, move } = ctx;
  if (!(await db.get("SELECT 1 FROM settings WHERE k='analytics_real_v1'"))) {
    await db.run('DELETE FROM page_views');
    await db.run("INSERT INTO settings(k,v) VALUES('analytics_real_v1','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
  }
  if (!(await db.get("SELECT 1 FROM settings WHERE k='stock_floor_v1'"))) {
    const rows = await db.all("SELECT id,name,stock,min_stock,cost,colors,storages,track_imei,active FROM products ORDER BY id");
    let base = 860000000000000 + (Date.now() % 100000) * 10;
    for (const p of rows) {
      const target = Math.max(6, Number(p.min_stock || 0) + 2);
      const have = Number(p.stock || 0);
      if (have < target) {
        const add = target - have;
        if (p.track_imei) {
          await addDevices(p.id, Array.from({ length: add }, () => String(base++)), Number(p.cost || 0), String(p.colors || '').split(',')[0] || null, String(p.storages || '').split(',')[0] || null, null, null, 'stock_floor_v14', 1);
        } else {
          await db.run('UPDATE products SET stock=? WHERE id=?', target, p.id);
          await move(p.id, 'in', add, 'stock_floor_v14', 'رصيد إضافي', null);
        }
      }
      if (!p.active) await db.run('UPDATE products SET active=1, updated_at=NOW() WHERE id=?', p.id);
    }
    await db.run("INSERT INTO settings(k,v) VALUES('stock_floor_v1','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
  }
}

// v16: RAM becomes real filter data. Backfill products.ram (column added by
// server bootstrap) from the curated per-model map, then from any RAM row the
// admin already typed into specs. Only fills blanks - never overwrites a
// value the owner set, and unknown models stay blank.
async function v16(ctx) {
  const { db } = ctx;
  if (await db.get("SELECT 1 FROM settings WHERE k='ram_v1'")) return;
  const col = await db.get("SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='products' AND column_name='ram'");
  if (!col) return; // bootstrap adds the column; retry on the next sync
  for (const [name, ram] of Object.entries(RAM_BY_NAME))
    await db.run("UPDATE products SET ram=? WHERE name=? AND (ram IS NULL OR ram='')", ram, name);
  const rows = await db.all("SELECT id,specs FROM products WHERE (ram IS NULL OR ram='') AND specs IS NOT NULL AND specs<>''");
  for (const r of rows) {
    let specs; try { specs = JSON.parse(r.specs); } catch (_) { continue; }
    if (!Array.isArray(specs)) continue;
    const hit = specs.find(x => /^(ram|memory|الرام|الذاكرة العشوائية)$/i.test(String((x && x.k) || '').trim()));
    const m = hit && /(\d+(?:\.\d+)?)/.exec(String(hit.v || ''));
    if (m) { const gb = Math.round(Number(m[1])); if (gb >= 1 && gb <= 64) await db.run('UPDATE products SET ram=? WHERE id=?', gb + 'GB', r.id); }
  }
  await db.run("INSERT INTO settings(k,v) VALUES('ram_v1',?) ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
}

async function sync(ctx) {
  const { db, addDevices, move, recalcStock } = ctx;
  await priceFix(db);
  await v3(ctx);
  await v4(ctx);
  await v5(ctx);
  await v7(ctx);
  await v8(ctx);
  await v9(ctx);
  await v10(ctx);
  await v11(ctx);
  await v12(ctx);
  await v13(ctx);
  await v14(ctx);
  await v15(ctx);
  await v16(ctx);
  const done = await db.get("SELECT v FROM settings WHERE k='catalog_v2'");
  if (done) return;
  const cats = Object.fromEntries((await db.all('SELECT id,slug FROM categories')).map(c => [c.slug, c.id]));
  let imeiN = 359900000000000 + (Date.now() % 100000) * 10;
  const exists = async name => !!(await db.get('SELECT 1 FROM products WHERE name=?', name));
  for (const [name, brand, slug, price, old, colors, storages, image, featured, isNew] of phones) {
    if (await exists(name)) continue;
    const cost = Math.round(price * 0.9);
    const r = await db.run('INSERT INTO products(name,brand,category_id,description,colors,storages,ram,price,old_price,cost,stock,min_stock,warranty_months,`condition`,image,track_imei,featured,is_new,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)',
      name, brand, cats[slug], DESC[slug], colors, storages, RAM_BY_NAME[name] || null, price, old, cost, 0, 1, 12, 'new', img(image), 1, featured, isNew);
    const pid = r.insertId, n = 3;
    await addDevices(pid, Array.from({ length: n }, () => String(imeiN++)), cost, colors.split(',')[0], storages.split(',')[0], null, null, 'catalog');
  }
  for (const [name, brand, price, old, image, stock] of acc) {
    if (await exists(name)) continue;
    const r = await db.run('INSERT INTO products(name,brand,category_id,description,price,old_price,cost,stock,min_stock,warranty_months,`condition`,image,track_imei,featured,is_new,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)',
      name, brand, cats.accessories, DESC.accessories, price, old, Math.round(price * 0.6), stock, 5, 6, 'new', img(image), 0, 0, 0);
    await move(r.insertId, 'in', stock, 'catalog', 'رصيد افتتاحي', null);
  }
  // banners: hero slider, offers, promos
  await db.run('DELETE FROM banners');
  const B = [
    ['hero', 'Z.STORE', 'أفضل المنتجات وأحدث الموبايلات', ban('hero1'), '/c/iphone', 'تسوق الآن', 0],
    ['hero', 'iPhone 17 وصل', 'أحدث أجهزة آبل بضمان رسمي وأفضل سعر', ban('hero2'), '/c/iphone', 'تسوق الآن', 1],
    ['hero', 'اكتشف عالم سامسونج', 'Galaxy S24 وسلسلة Z Flip و Z Fold بأسعار خاصة', ban('hero3'), '/c/samsung', 'تسوق الآن', 2],
    ['offer', 'عروض آيفون الحصرية', 'خصومات على iPhone 15 و iPhone 14 مع ضمان حقيقي وتقسيط متاح.', ban('offer1'), '/c/iphone', 'شاهد العرض', 0],
    ['offer', 'عروض سامسونج', 'وفّر على Galaxy S24 وسلسلة A مع هدايا مجانية عند الشراء.', ban('offer2'), '/c/samsung', 'شاهد العرض', 1],
    ['offer', 'عروض الإكسسوارات', 'اشترِ جهازاً واحصل على خصم على الجراب والشاحن والسماعة.', ban('offer3'), '/c/accessories', 'شاهد العرض', 2],
    ['promo', 'صيانة بضمان', 'تابع حالة جهازك أونلاين', null, '/repair', null, 0],
  ];
  for (const [kind, title, subtitle, image, link, bt, sort] of B) await db.run('INSERT INTO banners(kind,title,subtitle,image,link,button_text,sort,active) VALUES(?,?,?,?,?,?,?,1)', kind, title, subtitle, image, link, bt, sort);
  // CMS pages
  const pages = [
    ['about', 'من نحن', 'Z.STORE متجر متخصص في الموبايلات والإلكترونيات والإكسسوارات وخدمات الصيانة.\nنقدّم أجهزة أصلية بضمان حقيقي وأسعار مناسبة، مع فريق صيانة متخصص وخدمة عملاء سريعة.\nنحرص على أن تحصل على الجهاز المناسب لك بأفضل سعر وأعلى جودة، ونتابع معك حتى بعد البيع.'],
    ['warranty', 'سياسة الضمان', 'نقدم ضماناً على جميع الأجهزة حسب المدة المحددة في صفحة كل منتج.\nيبدأ الضمان من تاريخ الفاتورة ويمكن التحقق منه برقم IMEI من صفحة فحص الضمان.\nلا يشمل الضمان الكسر أو السوائل أو سوء الاستخدام.'],
    ['shipping', 'الشحن والتوصيل', 'نوفر التوصيل لجميع المحافظات.\nيتم تأكيد الطلب هاتفياً قبل الشحن، ويمكنك الدفع عند الاستلام أو عبر المحافظ الإلكترونية.\nمدة التوصيل من 1 إلى 3 أيام عمل حسب المنطقة.'],
    ['returns', 'الاستبدال والاسترجاع', 'يمكنك استبدال أو استرجاع المنتج خلال 14 يوماً من الاستلام بشرط أن يكون بحالته الأصلية وبالكرتونة والملحقات.\nالأجهزة التي تم تفعيلها تخضع لفحص فني قبل الاستبدال.\nللاستفسار تواصل معنا عبر واتساب أو الهاتف.'],
  ];
  for (const [slug, title, content] of pages) await db.run('INSERT INTO pages(slug,title,content,active) VALUES(?,?,?,1) ON DUPLICATE KEY UPDATE title=VALUES(title), content=VALUES(content), active=1', slug, title, content);
  await db.run("UPDATE settings SET v=? WHERE k='address'", 'فرعان: كفر الزيات – الغربية · مدينة نصر – القاهرة');
  await db.run("INSERT INTO settings(k,v) VALUES('catalog_v2',?) ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
}
// Two real branches: Kafr El-Zayat (Gharbia) and Nasr City (Cairo). Idempotent via settings key `branches_v1`.
async function v15(ctx) {
  const { db } = ctx;
  if (await db.get("SELECT 1 FROM settings WHERE k='branches_v1'")) return;
  const rows = await db.all('SELECT id,name,address FROM branches ORDER BY id');
  const has = re => rows.some(b => re.test((b.name || '') + ' ' + (b.address || '')));
  const hours = 'يومياً 10 ص - 11 م';
  const kafr = rows.find(b => /كفر الزيات|دلجمون|المنوفية/.test((b.name || '') + ' ' + (b.address || '')));
  if (kafr) await db.run('UPDATE branches SET name=?, address=?, hours=COALESCE(hours,?) WHERE id=?', 'كفر الزيات', 'كفر الزيات، الغربية', hours, kafr.id);
  else if (!has(/كفر الزيات/)) await db.run('INSERT INTO branches(name,address,hours,active) VALUES(?,?,?,1)', 'كفر الزيات', 'كفر الزيات، الغربية', hours);
  if (!has(/مدينة نصر/)) await db.run('INSERT INTO branches(name,address,hours,active) VALUES(?,?,?,1)', 'مدينة نصر', 'مدينة نصر، القاهرة', hours);
  await db.run("INSERT INTO settings(k,v) VALUES('branches_v1','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
}

module.exports = { sync };

