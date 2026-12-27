'use strict';
process.env.TZ = process.env.TZ || 'Africa/Cairo';
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
const { colorImages } = require('./color-images');
const { applyReal } = require('./real-photos');
const { content, LABEL_AR, RAM_BY_NAME } = require('./content');
const enterprise = require('./enterprise');
const analytics = require('./analytics');
const auth = require('./auth');
const guards = require('./guards');
const { requirePerm: P, requireAuth } = auth;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const ROOT = path.join(__dirname, '..');

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = m => new HttpError(400, m);
const h = fn => (req, res, next) => { try { const r = fn(req, res, next); if (r && r.catch) r.catch(next); } catch (e) { next(e); } };
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const int = (v, d = 0) => Math.trunc(num(v, d));
const str = (v, max = 500) => v == null ? null : String(v).trim().slice(0, max);
const id = v => { const n = int(v, 0); if (n <= 0) throw bad('معرّف غير صالح'); return n; };
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
// User search text must not act as LIKE wildcards (%/_): escape, pair with ESCAPE.
const likePat = (v, max = 60) => '%' + enterprise.likeEscape(String(v).slice(0, max)) + '%';
const LIKE_ESC = " ESCAPE '\\\\'";
const today = () => new Date().toLocaleDateString('sv-SE');
const nowStr = () => new Date().toLocaleString('sv-SE');

function norm(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v !== null && typeof v === 'object') return JSON.stringify(v);
  return v;
}
async function log(req, action, entity, entityId, detail) {
  try {
    await db.run('INSERT INTO activity_logs(user_id,username,action,entity,entity_id,detail,ip) VALUES(?,?,?,?,?,?,?)',
      req.user ? req.user.id : null, req.user ? req.user.username : null, action, entity || null, entityId == null ? null : String(entityId),
      detail ? String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1000) : null, req.ip || null);
  } catch (_) {}
}

// ---------- security + parsing ----------
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src https://www.google.com https://maps.google.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
});
app.use('/api/backups/upload', express.raw({ type: 'application/octet-stream', limit: '20mb' }));
app.use('/api/upload', express.json({ limit: '9mb' }));
app.use(express.json({ limit: '10mb' }));
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.is('application/json') && !req.is('application/octet-stream') && req.headers['content-length'] !== '0' && req.headers['content-length'] !== undefined)
    return res.status(415).json({ error: 'Content-Type غير مدعوم' });
  next();
});
app.use(['/api', '/uploads'], (req, res, next) => ensureBoot().then(() => next(), next));
app.use(auth.attach);
app.use('/api/dashboard', (req, res, next) => { autoBackup(); next(); });

// simple rate limiter for public writes
// Express 4 does not catch rejected promises: wrap every route handler so errors reach the error middleware.
function wrapRoutes(r) {
  for (const m of ['get', 'post', 'put', 'delete']) {
    const orig = r[m].bind(r);
    r[m] = (p, ...hs) => orig(p, ...hs.map(f => (typeof f === 'function' && f.length <= 3) ? (req, res, next) => { try { const x = f(req, res, next); if (x && x.catch) x.catch(next); } catch (e) { next(e); } } : f));
  }
}
wrapRoutes(app);
const hits = new Map();
let limitDbWarned = false;
/* Rate limiter. Default is the in-process window (fine for high-frequency
 * chat typing/react calls). Security-sensitive, low-frequency endpoints
 * pass { db: true }: the counter then lives in the rate_limits table, so
 * the limit is shared across serverless instances and survives cold
 * starts. If the DB counter errors, fall back to the in-process window
 * rather than failing the request. */
const limit = (n, ms, opts = {}) => (req, res, next) => {
  const k = req.path + '|' + req.ip, now = Date.now();
  const memory = () => {
    const a = (hits.get(k) || []).filter(t => now - t < ms);
    if (a.length >= n) return res.status(429).json({ error: 'محاولات كثيرة، حاول لاحقاً' });
    a.push(now); hits.set(k, a); next();
  };
  if (!opts.db) return memory();
  guards.rateHit(k, ms).then(count => {
    if (count > n) return res.status(429).json({ error: 'محاولات كثيرة، حاول لاحقاً' });
    next();
  }).catch(e => {
    if (!limitDbWarned) { limitDbWarned = true; console.error('rate limit DB fallback:', e.message); }
    memory();
  });
};
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some(t => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();

// ---------- auth ----------
app.post('/api/auth/login', limit(30, 15 * 60e3, { db: true }), h(async (req, res) => {
  const username = str(req.body.username, 60) || '', password = String(req.body.password || '');
  const key = (req.ip || '') + '|' + username.toLowerCase();
  if (await auth.tooMany(key)) throw new HttpError(429, 'تم إيقاف المحاولات مؤقتاً، حاول بعد 15 دقيقة');
  const u = await db.get('SELECT * FROM users WHERE username=?', username);
  // Unknown/inactive user: burn the same scrypt work (dummy hash) so login
  // timing does not reveal whether the username exists.
  const okPw = u && u.active ? auth.verify(password, u.pass_hash) : auth.verifyDummy(password);
  if (!okPw) { await auth.fail(key); await log({ ip: req.ip }, 'login_failed', 'user', null, username); throw new HttpError(401, 'بيانات الدخول غير صحيحة'); }
  await auth.ok(key);
  auth.issue(res, u, req.secure);
  await log({ user: u, ip: req.ip }, 'login', 'user', u.id);
  res.json(me(u));
}));
function me(u) { return { id: u.id, username: u.username, name: u.name, role: u.role, role_label: auth.ROLE_LABELS[u.role], branch_id: u.branch_id == null ? null : Number(u.branch_id), perms: auth.PERMS[u.role] || [] }; }
/* Logout revokes every session for the account (token_version bump), not
 * just this cookie: a copied token dies too. Other devices must log in
 * again - that is the point of a real logout. */
app.post('/api/auth/logout', h(async (req, res) => {
  await log(req, 'logout', 'user', req.user && req.user.id);
  if (req.user) await auth.revokeSessions('users', req.user.id);
  auth.clear(res); res.json({ ok: true });
}));
app.get('/api/auth/me', requireAuth, async (req, res) => res.json(me(req.user)));
app.post('/api/auth/password', requireAuth, h(async (req, res) => {
  const { current, next } = req.body;
  const u = await db.get('SELECT * FROM users WHERE id=?', req.user.id);
  if (!auth.verify(String(current || ''), u.pass_hash)) throw bad('كلمة المرور الحالية غير صحيحة');
  if (!auth.passwordOk(String(next || ''))) throw bad('كلمة المرور الجديدة من 8 إلى ' + auth.MAX_PASSWORD + ' حرفاً');
  await db.run('UPDATE users SET pass_hash=?, token_version=token_version+1 WHERE id=?', auth.hash(String(next)), u.id);
  // every other session is revoked; re-issue this one so the user stays in
  auth.issue(res, await db.get('SELECT id,token_version FROM users WHERE id=?', u.id), req.secure);
  await log(req, 'change_password', 'user', u.id); res.json({ ok: true });
}));

// ---------- users ----------
const ROLES = Object.keys(auth.PERMS);
app.get('/api/users', P('users'), async (req, res) => res.json(await db.all('SELECT id,username,name,role,active,branch_id,created_at FROM users ORDER BY id')));
app.post('/api/users', P('users'), h(async (req, res) => {
  const b = req.body, username = str(b.username, 40), name = str(b.name, 80);
  if (!/^[A-Za-z0-9_.-]{3,40}$/.test(username || '')) throw bad('اسم المستخدم 3-40 حرفاً إنجليزياً/أرقام');
  if (!name) throw bad('الاسم مطلوب');
  if (!auth.passwordOk(String(b.password || ''))) throw bad('كلمة المرور من 8 إلى ' + auth.MAX_PASSWORD + ' حرفاً');
  if (!ROLES.includes(b.role)) throw bad('دور غير صالح');
  if (await db.get('SELECT 1 FROM users WHERE username=?', username)) throw bad('اسم المستخدم مستخدم');
  const r = await db.run('INSERT INTO users(username,name,pass_hash,role,branch_id) VALUES(?,?,?,?,?)', username, name, auth.hash(String(b.password)), b.role, b.branch_id ? int(b.branch_id) : null);
  await log(req, 'create', 'user', r.insertId, { username, role: b.role }); res.json({ id: r.insertId });
}));
app.put('/api/users/:id', P('users'), h(async (req, res) => {
  const uid = id(req.params.id), b = req.body, u = await db.get('SELECT * FROM users WHERE id=?', uid);
  if (!u) throw new HttpError(404, 'غير موجود');
  const role = b.role || u.role, active = b.active === undefined ? u.active : (b.active ? 1 : 0);
  if (!ROLES.includes(role)) throw bad('دور غير صالح');
  if ((role !== 'admin' || !active) && u.role === 'admin' && (await db.get("SELECT COUNT(*) c FROM users WHERE role='admin' AND active=1 AND id<>?", uid)).c === 0) throw bad('لا يمكن إزالة آخر مدير نظام');
  if (uid === req.user.id && !active) throw bad('لا يمكنك إيقاف حسابك');
  if (b.password && !auth.passwordOk(String(b.password))) throw bad('كلمة المرور من 8 إلى ' + auth.MAX_PASSWORD + ' حرفاً');
  // password reset, role change or disable revokes the user's sessions
  const revoke = !!b.password || role !== u.role || active !== Number(u.active);
  await db.run(`UPDATE users SET name=?, role=?, active=?, branch_id=?${revoke ? ', token_version=token_version+1' : ''} WHERE id=?`, str(b.name, 80) || u.name, role, active, b.branch_id ? int(b.branch_id) : null, uid);
  if (b.password) await db.run('UPDATE users SET pass_hash=? WHERE id=?', auth.hash(String(b.password)), uid);
  if (revoke && uid === req.user.id && active) auth.issue(res, await db.get('SELECT id,token_version FROM users WHERE id=?', uid), req.secure);
  await log(req, 'update', 'user', uid, { role, active, password_reset: !!b.password }); res.json({ ok: true });
}));

// ---------- upload (images are stored in MySQL so the API stays stateless / serverless-friendly) ----------
app.post('/api/upload', requireAuth, async (req, res) => {
  if (!['products', 'content'].some(p => auth.can(req.user.role, p))) throw new HttpError(403, 'ليس لديك صلاحية');
  const m = /^data:(image\/(png|jpeg|webp|gif)|video\/(mp4|webm));base64,([A-Za-z0-9+/=]+)$/.exec(req.body.data || '');
  if (!m) throw bad('ملف غير صالح (صورة png/jpg/webp/gif أو فيديو mp4/webm)');
  const isVideo = !!m[3];
  const buf = Buffer.from(m[4], 'base64');
  if (buf.length > (isVideo ? 5 : 3) * 1024 * 1024) throw bad(isVideo ? 'الفيديو أكبر من 5MB، اضغطه أو ضع رابط فيديو مباشر' : 'الصورة أكبر من 3MB، قم بضغطها');
  // the declared MIME is client-controlled: the bytes must prove the type
  if (!guards.declaredMatches(buf, m[1])) throw bad('محتوى الملف لا يطابق نوعه المعلن');
  const ext = isVideo ? m[3] : (m[2] === 'jpeg' ? 'jpg' : m[2]);
  const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
  await db.run('INSERT INTO images(name,mime,data) VALUES(?,?,?)', name, isVideo ? 'video/' + m[3] : 'image/' + m[2], buf);
  await log(req, 'upload', 'image', name); res.json({ url: '/uploads/' + name });
});
app.get('/uploads/:name', async (req, res) => {
  const r = await db.get('SELECT mime,data FROM images WHERE name=?', String(req.params.name).slice(0, 60));
  if (!r) return res.status(404).end();
  res.setHeader('Content-Type', r.mime); res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  // documents/text download instead of rendering inline on our origin
  if (!/^(image|video)\//.test(r.mime)) res.setHeader('Content-Disposition', 'attachment');
  res.end(r.data);
});

// ---------- generic CRUD ----------
function crud(name, table, perm, cols, opts = {}) {
  const viewPerm = opts.viewPerm || perm;
  const order = opts.order || 'id DESC';
  app.get(`/api/${name}`, P(viewPerm, perm), h(async (req, res) => {
    let sql = `SELECT * FROM ${table}`; const p = [], w = [];
    if (req.query.q && opts.search) { w.push('(' + opts.search.map(c => `${c} LIKE ?${LIKE_ESC}`).join(' OR ') + ')'); opts.search.forEach(() => p.push(likePat(req.query.q))); }
    if (opts.filters) for (const f of opts.filters) if (req.query[f] !== undefined && req.query[f] !== '') { w.push(`${f}=?`); p.push(req.query[f]); }
    if (w.length) sql += ' WHERE ' + w.join(' AND ');
    sql += ` ORDER BY ${order} LIMIT ${enterprise.clampLimit(req.query.limit, 500, 2000)}`;
    let rows = await db.all(sql, ...p);
    if (opts.after) rows = await opts.after(rows, req);
    res.json(rows);
  }));
  app.post(`/api/${name}`, P(perm), h(async (req, res) => {
    const data = opts.prepare ? opts.prepare(req.body, null, req) : req.body;
    const use = cols.filter(c => data[c] !== undefined);
    if (opts.required) for (const c of opts.required) if (data[c] === undefined || data[c] === null || data[c] === '') throw bad(`الحقل مطلوب: ${(opts.labels || {})[c] || c}`);
    const r = await db.run(`INSERT INTO ${table}(${use.map(c => '`' + c + '`').join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map(c => norm(data[c])));
    await log(req, 'create', name, r.insertId, data.name || data.title || data.category || null); res.json({ id: r.insertId });
  }));
  app.put(`/api/${name}/:id`, P(perm), h(async (req, res) => {
    const i = id(req.params.id), cur = await db.get(`SELECT * FROM ${table} WHERE id=?`, i);
    if (!cur) throw new HttpError(404, 'غير موجود');
    const data = opts.prepare ? opts.prepare(req.body, cur, req) : req.body;
    const use = cols.filter(c => data[c] !== undefined);
    if (!use.length) return res.json({ ok: true });
    await db.run(`UPDATE ${table} SET ${use.map(c => '`' + c + '`=?').join(',')}${opts.touch ? ",updated_at=NOW()" : ''} WHERE id=?`, ...use.map(c => norm(data[c])), i);
    await log(req, 'update', name, i, opts.logDiff ? opts.logDiff(cur, data) : (cur.name || cur.title || null)); res.json({ ok: true });
  }));
  app.delete(`/api/${name}/:id`, P(perm), h(async (req, res) => {
    const i = id(req.params.id), cur = await db.get(`SELECT * FROM ${table} WHERE id=?`, i);
    if (!cur) throw new HttpError(404, 'غير موجود');
    try { await db.run(`DELETE FROM ${table} WHERE id=?`, i); }
    catch (e) { if (/FOREIGN KEY/i.test(e.message)) throw new HttpError(409, 'لا يمكن الحذف لوجود بيانات مرتبطة، استخدم الإيقاف بدلاً من الحذف'); throw e; }
    await log(req, 'delete', name, i, cur.name || cur.title || cur.category || null); res.json({ ok: true });
  }));
}

const slugify = s => String(s || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || ('c' + Date.now());
crud('categories', 'categories', 'products', ['name', 'slug', 'sort', 'active'], {
  order: 'sort, id', viewPerm: 'products_view', required: ['name'],
  prepare: (b, cur) => ({ name: str(b.name, 80), slug: b.slug ? slugify(b.slug) : (cur ? undefined : slugify(b.name)), sort: b.sort === undefined ? undefined : int(b.sort), active: b.active === undefined ? undefined : (b.active ? 1 : 0) }),
});
// حذف عميل (مع حسابه في الموقع لو مفيهوش طلبات). الحذف الجزئي ممنوع لو عليه فواتير.
app.delete('/api/customers/:id', P('customers'), h(async (req, res) => {
  const i = id(req.params.id), cur = await db.get('SELECT * FROM customers WHERE id=?', i);
  if (!cur) throw new HttpError(404, 'غير موجود');
  if (await db.get('SELECT 1 FROM sales WHERE customer_id=?', i) || await db.get('SELECT 1 FROM sale_returns WHERE customer_id=?', i)) throw new HttpError(409, 'لا يمكن الحذف لوجود فواتير مرتبطة بالعميل');
  const accs = await db.all('SELECT id FROM accounts WHERE customer_id=?', i);
  for (const a of accs) if (await db.get('SELECT 1 FROM orders WHERE account_id=?', a.id)) throw new HttpError(409, 'لا يمكن الحذف لوجود طلبات من الموقع على حساب العميل');
  await db.tx(async () => {
    await db.run('UPDATE repairs SET customer_id=NULL WHERE customer_id=?', i);
    for (const a of accs) await db.run('DELETE FROM accounts WHERE id=?', a.id);
    await db.run('DELETE FROM customers WHERE id=?', i);
  });
  await log(req, 'delete', 'customers', i, cur.name || null); res.json({ ok: true });
}));
crud('customers', 'customers', 'customers', ['name', 'phone', 'address', 'notes'], {
  search: ['name', 'phone'], required: ['name'], labels: { name: 'الاسم' },
  prepare: b => ({ name: str(b.name, 100), phone: str(b.phone, 30), address: str(b.address, 200), notes: str(b.notes, 500) }),
  after: async rows => { for (const r of rows) r.balance = (await db.get("SELECT COALESCE(SUM(total-paid),0) b FROM sales WHERE customer_id=? AND status='completed'", r.id)).b; return rows; },
});
crud('suppliers', 'suppliers', 'suppliers', ['name', 'phone', 'address', 'notes'], {
  search: ['name', 'phone'], required: ['name'], labels: { name: 'الاسم' },
  prepare: b => ({ name: str(b.name, 100), phone: str(b.phone, 30), address: str(b.address, 200), notes: str(b.notes, 500) }),
  after: async rows => { for (const r of rows) r.balance = (await db.get("SELECT COALESCE(SUM(total-paid),0) b FROM purchases WHERE supplier_id=? AND status='completed'", r.id)).b; return rows; },
});
crud('expenses', 'expenses', 'expenses', ['category', 'amount', 'note', 'date', 'user_id'], {
  order: 'date DESC, id DESC', search: ['category', 'note'], required: ['category', 'amount', 'date'], labels: { category: 'التصنيف', amount: 'المبلغ', date: 'التاريخ' },
  prepare: (b, cur, req) => { const a = b.amount === undefined ? undefined : num(b.amount); if (a !== undefined && a <= 0) throw bad('المبلغ يجب أن يكون أكبر من صفر'); if (b.date !== undefined && !isDate(b.date)) throw bad('تاريخ غير صالح'); return { category: str(b.category, 60), amount: a, note: str(b.note, 300), date: b.date, user_id: cur ? undefined : req.user.id }; },
});
const BANNER_KINDS = ['hero', 'offer', 'promo', 'home-video', 'offers-video', 'about-video'];
const mediaUrlOk = v => !v || (/^(\/uploads\/[A-Za-z0-9._-]+|https:\/\/[^\s"'<>]+\.(mp4|webm)(\?[^\s"'<>]*)?)$/i.test(v) && v.length <= 400);
crud('banners', 'banners', 'content', ['kind', 'title', 'subtitle', 'image', 'video', 'link', 'button_text', 'sort', 'active'], {
  order: 'kind, sort, id', viewPerm: 'content',
  prepare: b => {
    const video = b.video === undefined ? undefined : str(b.video, 400);
    if (video && !mediaUrlOk(video)) throw bad('رابط فيديو غير صالح (ارفع MP4/WebM أو ضع رابط https مباشر ينتهي بـ .mp4 أو .webm)');
    const link = b.link === undefined ? undefined : str(b.link, 300);
    if (link && !(/^(\/(?!\/)|https:\/\/)/.test(link) && !/[\s"'<>]/.test(link))) throw bad('رابط غير صالح');
    return { kind: b.kind === undefined ? undefined : (BANNER_KINDS.includes(b.kind) ? b.kind : 'hero'), title: str(b.title, 150), subtitle: str(b.subtitle, 300), image: str(b.image, 300), video, link, button_text: str(b.button_text, 40), sort: b.sort === undefined ? undefined : int(b.sort), active: b.active === undefined ? undefined : (b.active ? 1 : 0) };
  },
});
crud('pages', 'pages', 'content', ['slug', 'title', 'content', 'active'], {
  order: 'id', touch: true, required: ['title'],
  prepare: (b, cur) => ({ slug: b.slug ? slugify(b.slug) : (cur ? undefined : slugify(b.title)), title: str(b.title, 150), content: b.content === undefined ? undefined : String(b.content).slice(0, 50000), active: b.active === undefined ? undefined : (b.active ? 1 : 0) }),
});
crud('branches', 'branches', 'settings', ['name', 'address', 'phone', 'map_url', 'hours', 'active'], {
  order: 'id', required: ['name'], viewPerm: ['settings', 'sales', 'inventory', 'reports'],
  prepare: b => ({ name: str(b.name, 100), address: str(b.address, 250), phone: str(b.phone, 30), map_url: str(b.map_url, 500), hours: str(b.hours, 150), active: b.active === undefined ? undefined : (b.active ? 1 : 0) }),
});

// ---------- products ----------
function prodPrepare(b, cur) {
  const o = {};
  const t = (k, max) => { if (b[k] !== undefined) o[k] = str(b[k], max); };
  t('name', 200); t('brand', 60); t('description', 4000); t('colors', 300); t('storages', 300); t('barcode', 60); t('sku', 60); t('image', 300);
  t('description_en', 4000);
  if (b.tags !== undefined) o.tags = (Array.isArray(b.tags) ? b.tags : String(b.tags || '').split(',')).map(x => str(x, 40)).filter(Boolean).slice(0, 20).join(',');
  const n = (k, f = num) => { if (b[k] !== undefined && b[k] !== null && b[k] !== '') { const v = f(b[k]); if (v < 0) throw bad('القيم يجب ألا تكون سالبة'); o[k] = v; } else if (b[k] === '' || b[k] === null) o[k] = k === 'old_price' ? null : 0; };
  n('price'); n('old_price'); n('cost'); n('min_stock', int); n('warranty_months', int);
  if (!cur && b.stock !== undefined) o.stock = Math.max(0, int(b.stock));
  if (b.category_id !== undefined) o.category_id = b.category_id ? int(b.category_id) : null;
  if (b.condition !== undefined) o.condition = ['new', 'used', 'refurbished'].includes(b.condition) ? b.condition : 'new';
  for (const k of ['track_imei', 'featured', 'is_new', 'active']) if (b[k] !== undefined) o[k] = b[k] ? 1 : 0;
  let specsArr;
  if (b.specs !== undefined) specsArr = (Array.isArray(b.specs) ? b.specs : []).slice(0, 40).map(s => ({ k: str(s.k, 60), v: str(s.v, 200) })).filter(s => s.k);
  // RAM is a first-class column (store filter + facets). An explicit ram field
  // wins and is mirrored into the specs sheet; otherwise a RAM row typed into
  // specs is promoted to the column so the filter sees it.
  if (b.ram !== undefined) {
    if (b.ram === null || String(b.ram).trim() === '') o.ram = null;
    else { o.ram = enterprise.validRam(b.ram); if (!o.ram) throw bad('قيمة الرام غير صالحة (مثال: 8GB)'); }
    if (specsArr) specsArr = enterprise.syncRamSpecs(specsArr, o.ram);
  } else if (specsArr) {
    const derived = enterprise.ramOf({ specs: specsArr });
    if (derived) o.ram = derived;
  }
  if (specsArr) o.specs = JSON.stringify(specsArr);
  if (b.gallery !== undefined) o.gallery = JSON.stringify((Array.isArray(b.gallery) ? b.gallery : []).slice(0, 10).map(x => str(x, 300)));
  if (!cur && !o.name) throw bad('اسم المنتج مطلوب');
  if (!cur && o.stock) o._initialStock = o.stock;
  return o;
}
const PCOLS = ['name', 'brand', 'category_id', 'description', 'description_en', 'tags', 'specs', 'colors', 'storages', 'ram', 'price', 'old_price', 'cost', 'stock', 'min_stock', 'warranty_months', 'condition', 'barcode', 'sku', 'image', 'gallery', 'track_imei', 'featured', 'is_new', 'active'];
app.get('/api/products', P('products', 'products_view'), async (req, res) => {
  const w = [], p = [];
  if (req.query.q) { w.push(`(p.name LIKE ?${LIKE_ESC} OR p.brand LIKE ?${LIKE_ESC} OR p.barcode=? OR p.sku=? OR p.id IN (SELECT product_id FROM devices WHERE imei=?))`); const q = String(req.query.q).slice(0, 60); p.push(likePat(q), likePat(q), q, q, q); }
  if (req.query.category_id) { w.push('p.category_id=?'); p.push(int(req.query.category_id)); }
  if (req.query.low) w.push('p.stock<=p.min_stock');
  if (req.query.active !== undefined && req.query.active !== '') { w.push('p.active=?'); p.push(int(req.query.active)); }
  const rows = await db.all(`SELECT p.*, c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY p.id DESC LIMIT 1000`, ...p);
  const cost = auth.can(req.user.role, 'view_cost');
  res.json(rows.map(r => { if (!cost) delete r.cost; return r; }));
});
app.get('/api/products/:id', P('products', 'products_view'), h(async (req, res) => {
  const r = await db.get('SELECT * FROM products WHERE id=?', id(req.params.id)); if (!r) throw new HttpError(404, 'غير موجود');
  if (!auth.can(req.user.role, 'view_cost')) delete r.cost; res.json(r);
}));
app.post('/api/products', P('products'), h(async (req, res) => {
  const d = prodPrepare(req.body, null), init = d._initialStock || 0; delete d._initialStock;
  if (d.track_imei) d.stock = 0;
  const use = PCOLS.filter(c => d[c] !== undefined);
  const out = await db.tx(async () => {
    const r = await db.run(`INSERT INTO products(${use.map(c => '`' + c + '`').join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map(c => norm(d[c])));
    const pid = r.insertId;
    if (init && !d.track_imei) await db.run("INSERT INTO stock_moves(product_id,type,qty,ref,note,user_id) VALUES(?,?,?,?,?,?)", pid, 'in', init, 'opening', 'رصيد افتتاحي', req.user.id);
    return pid;
  });
  await log(req, 'create', 'products', out, d.name); res.json({ id: out });
}));
app.put('/api/products/:id', P('products'), h(async (req, res) => {
  const i = id(req.params.id), cur = await db.get('SELECT * FROM products WHERE id=?', i); if (!cur) throw new HttpError(404, 'غير موجود');
  const d = prodPrepare(req.body, cur); delete d._initialStock;
  if (cur.track_imei && d.track_imei === 0 && await db.get("SELECT 1 FROM devices WHERE product_id=? AND status='in_stock'", i)) throw bad('لا يمكن إلغاء تتبع IMEI لمنتج لديه أجهزة بالمخزون');
  let stockDelta = 0;
  if (!cur.track_imei && req.body.stock !== undefined && req.body.stock !== '' && Number(req.body.stock) !== cur.stock) { const want = Math.max(int(req.body.stock), 0); stockDelta = want - cur.stock; d.stock = want; }
  const use = PCOLS.filter(c => d[c] !== undefined);
  if (use.length) await db.run(`UPDATE products SET ${use.map(c => '`' + c + '`=?').join(',')},updated_at=NOW() WHERE id=?`, ...use.map(c => norm(d[c])), i);
  if (stockDelta) await move(i, stockDelta > 0 ? 'in' : 'adjust', stockDelta, 'manual', 'تعديل من بطاقة المنتج', req.user.id);
  // IMEI-tracked products: a stock number typed on the product card becomes real devices, so the
  // number the owner sees and the low-stock list always agree (auto IMEIs are flagged for replacement).
  if (cur.track_imei && req.body.stock !== undefined && req.body.stock !== '' && Number(req.body.stock) !== Number(cur.stock)) {
    const want = Math.max(int(req.body.stock), 0);
    const live = await db.all("SELECT id,imei FROM devices WHERE product_id=? AND status='in_stock' ORDER BY (auto=1) DESC, id DESC", i);
    const have = live.length;
    if (want > have) {
      const p = await db.get('SELECT cost,colors,storages FROM products WHERE id=?', i);
      const add = Array.from({ length: Math.min(want - have, 200) }, () => '9' + String(Date.now()).slice(-8) + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'));
      await addDevices(i, add, p ? p.cost : 0, p && p.colors ? String(p.colors).split(',')[0] : null, p && p.storages ? String(p.storages).split(',')[0] : null, null, req.user.id, 'manual', 1);
    } else if (want < have) {
      for (const dv of live.slice(0, have - want)) await db.run("UPDATE devices SET status='removed' WHERE id=?", dv.id);
      await move(i, 'adjust', -(have - want), 'manual', 'خصم أجهزة من بطاقة المنتج', req.user.id);
    }
    await recalcStock(i);
  }
  const diff = {}; for (const k of ['price', 'cost', 'old_price', 'active']) if (d[k] !== undefined && d[k] !== cur[k]) diff[k] = [cur[k], d[k]];
  await log(req, 'update', 'products', i, { name: cur.name, ...diff }); res.json({ ok: true });
}));
app.delete('/api/products/:id', P('products'), h(async (req, res) => {
  const i = id(req.params.id), cur = await db.get('SELECT * FROM products WHERE id=?', i); if (!cur) throw new HttpError(404, 'غير موجود');
  if (await db.get('SELECT 1 FROM sale_items WHERE product_id=? UNION SELECT 1 FROM purchase_items WHERE product_id=? UNION SELECT 1 FROM devices WHERE product_id=?', i, i, i))
    throw new HttpError(409, 'المنتج له حركات مسجلة ولا يمكن حذفه. قم بإيقافه بدلاً من ذلك.');
  await db.tx(async () => { for (const t of ['reviews', 'stock_alerts', 'product_variants', 'warehouse_stock', 'stock_moves']) await db.run(`DELETE FROM ${t} WHERE product_id=?`, i); await db.run('DELETE FROM products WHERE id=?', i); });
  await log(req, 'delete', 'products', i, cur.name); res.json({ ok: true });
}));

// ---------- inventory ----------
async function recalcStock(pid) {
  const p = await db.get('SELECT track_imei FROM products WHERE id=?', pid);
  if (p && p.track_imei) await db.run("UPDATE products SET stock=(SELECT COUNT(*) FROM devices WHERE product_id=? AND status='in_stock') WHERE id=?", pid, pid);
}
async function move(pid, type, qty, ref, note, uid) { await db.run('INSERT INTO stock_moves(product_id,type,qty,ref,note,user_id) VALUES(?,?,?,?,?,?)', pid, type, qty, ref || null, note || null, uid || null); }
app.get('/api/inventory', P('inventory', 'products_view', 'sales'), async (req, res) => {
  const cost = auth.can(req.user.role, 'view_cost');
  const rows = await db.all(`SELECT p.id,p.name,p.brand,p.stock,p.min_stock,p.price,p.cost,p.track_imei,p.barcode,p.active,c.name category_name,
      COALESCE((SELECT SUM(i.qty) FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE i.product_id=p.id AND s.status='completed'),0) sold,
      COALESCE((SELECT SUM(i.qty) FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE i.product_id=p.id AND s.status='completed' AND date(s.created_at)>=date_sub(curdate(), interval 30 day)),0) sold30
    FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY (p.stock<=p.min_stock) DESC, p.name LIMIT 2000`);
  res.json(rows.map(r => ({ ...r, low: r.stock <= r.min_stock ? 1 : 0, cost: cost ? r.cost : undefined })));
});
// set the stock level directly (absolute value) - writes the difference as a stock move
app.post('/api/inventory/set', P('inventory'), h(async (req, res) => {
  const pid = id(req.body.product_id), want = Math.max(int(req.body.stock), 0);
  const p = await db.get('SELECT * FROM products WHERE id=?', pid);
  if (!p) throw new HttpError(404, 'المنتج غير موجود');
  if (p.track_imei) throw bad('هذا المنتج يُدار بالـ IMEI، أضف أو احذف الأجهزة من تبويب الأجهزة');
  const delta0 = want - p.stock;
  if (!delta0) return res.json({ ok: true, stock: p.stock });
  // Re-read under a row lock so the recorded delta matches the real change
  // even if a sale lands between the check above and the write.
  const delta = await db.tx(async () => {
    const cur = await db.get('SELECT stock FROM products WHERE id=? FOR UPDATE', pid);
    const d = want - cur.stock;
    if (d) { await db.run('UPDATE products SET stock=? WHERE id=?', want, pid); await move(pid, d > 0 ? 'in' : 'adjust', d, 'manual', str(req.body.note, 200) || 'تعديل رصيد', req.user.id); }
    return d;
  });
  await log(req, 'stock_set', 'products', pid, { name: p.name, from: p.stock, to: want }); res.json({ ok: true, stock: want });
}));
app.post('/api/inventory/adjust', P('inventory'), h(async (req, res) => {
  const pid = id(req.body.product_id), delta = int(req.body.qty), p = await db.get('SELECT * FROM products WHERE id=?', pid);
  if (!p) throw new HttpError(404, 'المنتج غير موجود'); if (!delta) throw bad('الكمية صفر');
  if (p.track_imei) throw bad('هذا المنتج يُدار بالـ IMEI، أضف أو احذف الأجهزة من تبويب الأجهزة');
  if (p.stock + delta < 0) throw bad('الرصيد لا يكفي');
  await db.tx(async () => {
    const r = await db.run('UPDATE products SET stock=stock+? WHERE id=? AND stock+?>=0', delta, pid, delta);
    if (!r.affectedRows) throw bad('الرصيد لا يكفي');
    await move(pid, delta > 0 ? 'in' : 'adjust', delta, 'manual', str(req.body.note, 200) || 'تسوية يدوية', req.user.id);
  });
  await log(req, 'stock_adjust', 'products', pid, { name: p.name, delta, note: req.body.note }); res.json({ ok: true });
}));
app.get('/api/inventory/moves', P('inventory', 'reports'), async (req, res) => {
  const w = [], p = [];
  if (req.query.product_id) { w.push('m.product_id=?'); p.push(int(req.query.product_id)); }
  if (isDate(req.query.from)) { w.push('date(m.created_at)>=?'); p.push(req.query.from); }
  if (isDate(req.query.to)) { w.push('date(m.created_at)<=?'); p.push(req.query.to); }
  if (req.query.type) { w.push('m.type=?'); p.push(req.query.type); }
  res.json(await db.all(`SELECT m.*, p.name product_name, u.name user_name FROM stock_moves m JOIN products p ON p.id=m.product_id LEFT JOIN users u ON u.id=m.user_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY m.id DESC LIMIT 500`, ...p));
});
app.get('/api/devices', P('inventory', 'sales', 'products_view'), async (req, res) => {
  const w = [], p = [];
  if (req.query.product_id) { w.push('d.product_id=?'); p.push(int(req.query.product_id)); }
  if (req.query.status) { w.push('d.status=?'); p.push(req.query.status); }
  if (req.query.q) { w.push(`(d.imei LIKE ?${LIKE_ESC})`); p.push(likePat(req.query.q, 30)); }
  res.json(await db.all(`SELECT d.*, p.name product_name FROM devices d JOIN products p ON p.id=d.product_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY d.id DESC LIMIT 500`, ...p));
});
async function addDevices(pid, imeis, cost, color, storage, purchaseId, uid, ref, auto) {
  const list = [...new Set(imeis.map(x => String(x).trim()).filter(Boolean))];
  if (list.length !== imeis.filter(x => String(x).trim()).length) throw bad('يوجد IMEI مكرر في القائمة');
  for (const im of list) {
    if (!/^[A-Za-z0-9]{8,20}$/.test(im)) throw bad('IMEI/Serial غير صالح: ' + im);
    if (await db.get('SELECT 1 FROM devices WHERE imei=?', im)) throw bad('IMEI مسجل مسبقاً: ' + im);
    await db.run('INSERT INTO devices(product_id,imei,color,storage,cost,purchase_id,auto) VALUES(?,?,?,?,?,?,?)', pid, im, color || null, storage || null, cost, purchaseId || null, auto ? 1 : 0);
  }
  if (list.length) { await move(pid, 'in', list.length, ref, null, uid); await recalcStock(pid); }
  return list.length;
}
app.post('/api/devices', P('inventory'), h(async (req, res) => {
  const pid = id(req.body.product_id), p = await db.get('SELECT * FROM products WHERE id=?', pid);
  if (!p || !p.track_imei) throw bad('المنتج غير مفعّل لتتبع IMEI');
  const imeis = Array.isArray(req.body.imeis) ? req.body.imeis : String(req.body.imeis || '').split(/[\s,;]+/);
  const n = await db.tx(async () => await addDevices(pid, imeis, num(req.body.cost, p.cost), str(req.body.color, 40), str(req.body.storage, 40), null, req.user.id, 'manual'));
  await log(req, 'add_devices', 'devices', pid, { product: p.name, count: n }); res.json({ added: n });
}));
app.delete('/api/devices/:id', P('inventory'), h(async (req, res) => {
  const d = await db.get('SELECT * FROM devices WHERE id=?', id(req.params.id)); if (!d) throw new HttpError(404, 'غير موجود');
  if (d.status !== 'in_stock') throw bad('لا يمكن حذف جهاز تم بيعه');
  await db.tx(async () => {
    const r = await db.run("DELETE FROM devices WHERE id=? AND status='in_stock'", d.id);
    if (!r.affectedRows) throw bad('لا يمكن حذف جهاز تم بيعه');
    await move(d.product_id, 'adjust', -1, 'manual', 'حذف جهاز ' + d.imei, req.user.id); await recalcStock(d.product_id);
  });
  await log(req, 'delete', 'devices', d.id, d.imei); res.json({ ok: true });
}));

// ---------- sales ----------
async function createSale(b, user) {
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) throw bad('الفاتورة فارغة');
  if (items.length > 100) throw bad('عدد البنود كبير');
  return await db.tx(async () => {
    /* Race safety (audit H2): lock every product row first (sorted by id),
     * then every device row (sorted by IMEI), then the linked order - one
     * global lock order everywhere, so concurrent sales serialise instead
     * of overselling or selling the same IMEI twice, and cannot deadlock
     * against order confirmation (order -> offer/coupon/account). The
     * decrements below are additionally conditional (stock>=qty /
     * status='in_stock') with affectedRows checked, as a second line of
     * defence. Duplicate lines are aggregated before the stock check. */
    const productIds = [...new Set(items.map(it => int(it.product_id)).filter(x => x > 0))].sort((a, b2) => a - b2);
    const productRows = productIds.length
      ? await db.all(`SELECT * FROM products WHERE id IN (${productIds.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`, ...productIds)
      : [];
    const products = new Map(productRows.map(r => [Number(r.id), r]));
    const imeis = [...new Set(items.map(it => str(it.imei, 30)).filter(Boolean))].sort();
    const deviceRows = imeis.length
      ? await db.all(`SELECT * FROM devices WHERE imei IN (${imeis.map(() => '?').join(',')}) ORDER BY imei FOR UPDATE`, ...imeis)
      : [];
    const devices = new Map(deviceRows.map(r => [r.imei, r]));
    const lines = []; const seenImei = new Set(); const need = new Map();
    for (const it of items) {
      const p = products.get(int(it.product_id));
      if (!p) throw bad('منتج غير موجود'); if (!p.active) throw bad('المنتج موقوف: ' + p.name);
      const qty = int(it.qty, 1); if (qty <= 0) throw bad('كمية غير صالحة');
      const price = it.price === undefined || it.price === null || it.price === '' ? p.price : num(it.price, -1);
      if (price < 0) throw bad('سعر غير صالح');
      let cost = p.cost, imei = null;
      if (p.track_imei) {
        if (qty !== 1) throw bad('الأجهزة المتتبعة تُباع بند لكل جهاز: ' + p.name);
        imei = str(it.imei, 30); if (!imei) throw bad('أدخل IMEI للجهاز: ' + p.name);
        if (seenImei.has(imei)) throw bad('IMEI مكرر: ' + imei); seenImei.add(imei);
        const d = devices.get(imei);
        if (!d || Number(d.product_id) !== Number(p.id)) throw bad('IMEI غير مسجل لهذا المنتج: ' + imei);
        if (d.status !== 'in_stock') throw bad('الجهاز غير متاح بالمخزون: ' + imei);
        cost = d.cost || p.cost;
      } else {
        need.set(p.id, (need.get(p.id) || 0) + qty);
        if (p.stock < need.get(p.id)) throw bad(`الكمية غير كافية: ${p.name} (المتاح ${p.stock})`);
      }
      lines.push({ p, qty, price, cost, imei });
    }
    const subtotal = lines.reduce((s2, l) => s2 + l.price * l.qty, 0);
    const discount = Math.min(Math.max(num(b.discount), 0), subtotal);
    const total = subtotal - discount;
    /* Cashier discount cap: effective discount (invoice discount + any
     * below-list price override) may not exceed the configured percent of
     * the list subtotal (settings.pos_cashier_max_discount_percent,
     * default 10; 100 disables). Managers/admins are uncapped. Invoicing
     * a web order is exempt: its offer/coupon discount was already
     * validated by the checkout rules, and blocking it would strand
     * confirmed orders. */
    const listSubtotal = lines.reduce((s2, l) => s2 + Number(l.p.price) * l.qty, 0);
    if (user.role === 'cashier' && !b.order_id) {
      const capPercent = guards.parseDiscountCap(await db.setting('pos_cashier_max_discount_percent', undefined));
      if (guards.discountCapExceeded({ role: user.role, listSubtotal, total, capPercent }))
        throw bad(`خصم الكاشير لا يتجاوز ${capPercent}% من إجمالي الأسعار، يلزم مدير لإتمام البيع بهذا الخصم`);
    }
    let paid = b.paid === undefined || b.paid === null || b.paid === '' ? total : num(b.paid); paid = Math.min(Math.max(paid, 0), total);
    const customer_id = b.customer_id ? int(b.customer_id) : null;
    if (customer_id && !await db.get('SELECT 1 FROM customers WHERE id=?', customer_id)) throw bad('العميل غير موجود');
    if (paid < total && !customer_id) throw bad('البيع بالأجل يتطلب اختيار عميل');
    const cogs = lines.reduce((s2, l) => s2 + l.cost * l.qty, 0);
    // branch scoping: an assigned cashier always sells into their branch
    let branch_id = guards.resolveSaleBranch(user, b.branch_id ? int(b.branch_id) : null);
    if (branch_id && !await db.get('SELECT 1 FROM branches WHERE id=?', branch_id)) throw bad('الفرع غير موجود');
    if (!branch_id) branch_id = (await db.get("SELECT id FROM branches WHERE active=1 ORDER BY id LIMIT 1"))?.id || null;
    /* Linked web order: lock it and refuse to invoice a cancelled order or
     * to invoice the same order twice (a voided invoice may be re-issued). */
    let order = null;
    if (b.order_id) {
      order = await db.get('SELECT * FROM orders WHERE id=? FOR UPDATE', int(b.order_id));
      if (!order) throw bad('الطلب المرتبط غير موجود');
      if (order.status === 'cancelled') throw bad('الطلب ملغي، لا يمكن تحويله لفاتورة');
      if (await db.get("SELECT 1 FROM sales WHERE order_id=? AND status<>'void'", order.id))
        throw bad('الطلب مرتبط بفاتورة بالفعل');
    }
    const r = await db.run('INSERT INTO sales(customer_id,subtotal,discount,total,paid,cogs,method,note,order_id,branch_id,user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      customer_id, subtotal, discount, total, paid, cogs, str(b.method, 40) || 'cash', str(b.note, 300), order ? order.id : null, branch_id, user.id);
    const sid = r.insertId, inv = 'INV-' + String(sid).padStart(6, '0');
    await db.run('UPDATE sales SET invoice_no=? WHERE id=?', inv, sid);
    for (const l of lines) {
      await db.run('INSERT INTO sale_items(sale_id,product_id,name,qty,price,cost,imei,warranty_months) VALUES(?,?,?,?,?,?,?,?)', sid, l.p.id, l.p.name, l.qty, l.price, l.cost, l.imei, l.p.warranty_months || 0);
      await move(l.p.id, 'out', -l.qty, inv, l.imei ? 'IMEI ' + l.imei : null, user.id);
    }
    // One conditional decrement per aggregated product / per device.
    for (const [pid, qty] of [...need.entries()].sort((a, b2) => a[0] - b2[0])) {
      const dec = await db.run('UPDATE products SET stock=stock-? WHERE id=? AND stock>=?', qty, pid, qty);
      if (!dec.affectedRows) throw bad('الكمية غير كافية: ' + products.get(pid).name);
    }
    const imeiProducts = new Set();
    for (const l of lines) if (l.imei) {
      const upd = await db.run("UPDATE devices SET status='sold', sale_id=? WHERE imei=? AND status='in_stock'", sid, l.imei);
      if (!upd.affectedRows) throw bad('الجهاز غير متاح بالمخزون: ' + l.imei);
      imeiProducts.add(l.p.id);
    }
    for (const pid of imeiProducts) await recalcStock(pid);
    if (order) {
      await db.run("UPDATE orders SET status='completed' WHERE id=?", order.id);
      await db.run('INSERT INTO order_events(order_id,status,note,user_id) VALUES(?,?,?,?)', order.id, 'completed', 'فاتورة ' + inv, user.id);
      // Invoicing confirms the order economically: count offer/coupon usage
      // and credit loyalty earn now (no-op if already confirmed/counted).
      await applyOrderBenefits(order, 'completed');
    }
    return { id: sid, invoice_no: inv, total, paid, discount, list_subtotal: listSubtotal, branch_id };
  });
}
app.post('/api/sales', P('sales'), h(async (req, res) => {
  const r = await createSale(req.body, req.user);
  await log(req, 'sale', 'sales', r.id, { invoice: r.invoice_no, total: r.total, paid: r.paid, discount: r.discount, list_subtotal: r.list_subtotal, branch_id: r.branch_id }); res.json(r);
}));
app.get('/api/sales', P('sales', 'reports'), async (req, res) => {
  const w = [], p = [];
  if (isDate(req.query.from)) { w.push('date(s.created_at)>=?'); p.push(req.query.from); }
  if (isDate(req.query.to)) { w.push('date(s.created_at)<=?'); p.push(req.query.to); }
  if (req.query.customer_id) { w.push('s.customer_id=?'); p.push(int(req.query.customer_id)); }
  if (req.query.q) { w.push(`(s.invoice_no LIKE ?${LIKE_ESC} OR c.name LIKE ?${LIKE_ESC} OR c.phone LIKE ?${LIKE_ESC})`); const q = likePat(req.query.q, 40); p.push(q, q, q); }
  if (req.query.unpaid) w.push("s.total>s.paid AND s.status='completed'");
  const rows = await db.all(`SELECT s.*, c.name customer_name, u.name user_name FROM sales s LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN users u ON u.id=s.user_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY s.id DESC LIMIT 500`, ...p);
  const cost = auth.can(req.user.role, 'view_cost');
  res.json(rows.map(r => { if (!cost) delete r.cogs; return r; }));
});
app.get('/api/sales/:id', P('sales', 'reports'), h(async (req, res) => {
  const s = await db.get('SELECT s.*, c.name customer_name, c.phone customer_phone, u.name user_name, b.name branch_name, b.address branch_address, b.phone branch_phone FROM sales s LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN users u ON u.id=s.user_id LEFT JOIN branches b ON b.id=s.branch_id WHERE s.id=?', id(req.params.id));
  if (!s) throw new HttpError(404, 'غير موجود');
  const items = await db.all('SELECT * FROM sale_items WHERE sale_id=?', s.id);
  const rets = await db.all('SELECT id, invoice_no, total, reason, created_at FROM sale_returns WHERE sale_id=? ORDER BY id', s.id);
  const returnedQty = (await db.get('SELECT COALESCE(SUM(qty),0) q FROM sale_return_items WHERE return_id IN (SELECT id FROM sale_returns WHERE sale_id=?)', s.id)).q;
  if (!auth.can(req.user.role, 'view_cost')) { delete s.cogs; items.forEach(i => delete i.cost); }
  res.json({ ...s, items, returns: rets, returned_total: rets.reduce((a, r) => a + Number(r.total || 0), 0), returned_qty: Number(returnedQty || 0), shop: await publicSettings() });
}));
app.post('/api/sales/:id/void', P('sales_void'), h(async (req, res) => {
  const sid = id(req.params.id);
  const out = await db.tx(async () => {
    // Lock the invoice first: two concurrent voids serialise, the second
    // sees status='void' and is refused instead of restocking twice.
    const s = await db.get('SELECT * FROM sales WHERE id=? FOR UPDATE', sid);
    if (!s) throw new HttpError(404, 'غير موجود');
    if (s.status !== 'completed') throw bad('الفاتورة ملغاة مسبقاً');
    if (await db.get('SELECT 1 FROM sale_returns WHERE sale_id=?', sid))
      throw bad('الفاتورة عليها مرتجعات، أكمل الإرجاع من شاشة المرتجعات بدل إلغاء الفاتورة');
    const items = await db.all('SELECT * FROM sale_items WHERE sale_id=? ORDER BY product_id, id', sid);
    // Lock products (sorted) then devices (sorted) - same order as createSale.
    const pids = [...new Set(items.map(i => i.product_id).filter(Boolean))].sort((a, b) => a - b);
    if (pids.length) await db.all(`SELECT id FROM products WHERE id IN (${pids.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`, ...pids);
    const imeis = items.map(i => i.imei).filter(Boolean).sort();
    if (imeis.length) await db.all(`SELECT id FROM devices WHERE imei IN (${imeis.map(() => '?').join(',')}) ORDER BY imei FOR UPDATE`, ...imeis);
    const upd = await db.run("UPDATE sales SET status='void', note=CONCAT(COALESCE(note,''),?) WHERE id=? AND status='completed'",
      ' [ملغاة: ' + (str(req.body.reason, 120) || '-') + ']', sid);
    if (!upd.affectedRows) throw bad('الفاتورة ملغاة مسبقاً');
    const imeiProducts = new Set();
    for (const it of items) {
      if (!it.product_id) continue;
      if (it.imei) {
        // Only restock a device still sold on THIS invoice.
        const d = await db.run("UPDATE devices SET status='in_stock', sale_id=NULL WHERE imei=? AND status='sold' AND sale_id=?", it.imei, sid);
        if (d.affectedRows) imeiProducts.add(it.product_id);
      } else await db.run('UPDATE products SET stock=stock+? WHERE id=?', it.qty, it.product_id);
      await move(it.product_id, 'in', it.qty, s.invoice_no, 'إلغاء فاتورة', req.user.id);
    }
    for (const pid of imeiProducts) await recalcStock(pid);
    // A voided invoice un-completes its web order back to confirmed (ready
    // to re-invoice); benefits stay counted because confirmed still counts.
    if (s.order_id) {
      const o = await db.get('SELECT * FROM orders WHERE id=? FOR UPDATE', s.order_id);
      if (o && o.status === 'completed') {
        await db.run("UPDATE orders SET status='confirmed' WHERE id=?", o.id);
        await db.run('INSERT INTO order_events(order_id,status,note,user_id) VALUES(?,?,?,?)', o.id, 'confirmed', 'إلغاء فاتورة ' + s.invoice_no, req.user.id);
      }
    }
    return s;
  });
  await log(req, 'void_sale', 'sales', out.id, { invoice: out.invoice_no, reason: req.body.reason }); res.json({ ok: true });
}));
// ---------- returns (مرتجعات) : partial or full, restocks, keeps the original invoice intact ----------
async function returnedQty(saleItemId) {
  const r = await db.get('SELECT COALESCE(SUM(qty),0) q FROM sale_return_items WHERE sale_item_id=?', saleItemId);
  return Number(r.q || 0);
}
app.get('/api/returns', P('sales', 'reports'), h(async (req, res) => {
  const w = [], p = [];
  if (isDate(req.query.from)) { w.push('date(r.created_at)>=?'); p.push(req.query.from); }
  if (isDate(req.query.to)) { w.push('date(r.created_at)<=?'); p.push(req.query.to); }
  if (req.query.q) { w.push(`(r.invoice_no LIKE ?${LIKE_ESC} OR c.name LIKE ?${LIKE_ESC} OR c.phone LIKE ?${LIKE_ESC})`); const q = likePat(req.query.q, 40); p.push(q, q, q); }
  const rows = await db.all(`SELECT r.*, s.invoice_no sale_invoice, c.name customer_name, u.name user_name, (SELECT COUNT(*) FROM sale_return_items x WHERE x.return_id=r.id) line_count
    FROM sale_returns r LEFT JOIN sales s ON s.id=r.sale_id LEFT JOIN customers c ON c.id=r.customer_id LEFT JOIN users u ON u.id=r.user_id
    ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY r.id DESC LIMIT 300`, ...p);
  res.json(rows);
}));
app.get('/api/returns/:id', P('sales', 'reports'), h(async (req, res) => {
  const r = await db.get('SELECT r.*, c.name customer_name, c.phone customer_phone, u.name user_name FROM sale_returns r LEFT JOIN customers c ON c.id=r.customer_id LEFT JOIN users u ON u.id=r.user_id WHERE r.id=?', id(req.params.id));
  if (!r) throw new HttpError(404, 'غير موجود');
  res.json({ ...r, items: await db.all('SELECT * FROM sale_return_items WHERE return_id=?', r.id), shop: await publicSettings() });
}));
// what can still come back from one invoice
app.get('/api/sales/:id/returnable', P('sales'), h(async (req, res) => {
  const s = await db.get('SELECT s.*, c.name customer_name, c.phone customer_phone FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.id=?', id(req.params.id));
  if (!s) throw new HttpError(404, 'الفاتورة غير موجودة');
  const items = [];
  for (const it of await db.all('SELECT * FROM sale_items WHERE sale_id=?', s.id)) {
    const done = await returnedQty(it.id);
    if (it.qty - done > 0) items.push({ ...it, returned: done, remaining: it.qty - done });
  }
  const prev = await db.all('SELECT id, invoice_no, total, created_at, reason FROM sale_returns WHERE sale_id=? ORDER BY id DESC', s.id);
  res.json({ sale: s, items, previous: prev });
}));
app.post('/api/returns', P('sales_void'), h(async (req, res) => {
  const b = req.body || {};
  const want = Array.isArray(b.items) ? b.items : [];
  if (!want.length) throw bad('اختر بنداً واحداً على الأقل');
  /* Race safety: the whole check-and-restock runs in one transaction with
   * the invoice row locked, so two concurrent returns of the same line
   * serialise and the second sees the updated returned quantity instead
   * of double-returning / double-restocking. Duplicate lines for one
   * sale_item are aggregated first. */
  const out = await db.tx(async () => {
    const s = await db.get('SELECT * FROM sales WHERE id=? FOR UPDATE', int(b.sale_id));
    if (!s) throw bad('اختر فاتورة صحيحة');
    if (s.status === 'void') throw bad('الفاتورة ملغاة بالكامل، لا يمكن إرجاع بنود منها');
    const wantByItem = new Map();
    for (const w of want) {
      const k = int(w.sale_item_id);
      wantByItem.set(k, (wantByItem.get(k) || 0) + Math.max(int(w.qty, 0), 0));
    }
    const lines = [];
    for (const [itemId, qty] of [...wantByItem.entries()].sort((a, b2) => a[0] - b2[0])) {
      if (qty <= 0) continue;
      const it = await db.get('SELECT * FROM sale_items WHERE id=? AND sale_id=?', itemId, s.id);
      if (!it) throw bad('بند غير موجود في هذه الفاتورة');
      const remaining = it.qty - await returnedQty(it.id);
      if (qty > remaining) throw bad(`الكمية المطلوبة أكبر من المتاح في «${it.name}» (المتاح ${remaining})`);
      lines.push({ it, qty });
    }
    if (!lines.length) throw bad('الكميات المطلوبة مرتجعة بالفعل');
    // Lock products (sorted) then devices (sorted), same order as createSale.
    const pids = [...new Set(lines.map(l => l.it.product_id).filter(Boolean))].sort((a, b2) => a - b2);
    if (pids.length) await db.all(`SELECT id FROM products WHERE id IN (${pids.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`, ...pids);
    const imeis = lines.map(l => l.it.imei).filter(Boolean).sort();
    if (imeis.length) await db.all(`SELECT id FROM devices WHERE imei IN (${imeis.map(() => '?').join(',')}) ORDER BY imei FOR UPDATE`, ...imeis);
    const total = lines.reduce((a, l) => a + l.qty * l.it.price, 0);
    const r = await db.run('INSERT INTO sale_returns(sale_id,invoice_no,customer_id,total,refund_method,reason,user_id) VALUES(?,?,?,?,?,?,?)',
      s.id, s.invoice_no, s.customer_id, total, str(b.refund_method, 40) || 'cash', str(b.reason, 300), req.user.id);
    const rid = r.insertId, rno = 'RET-' + String(rid).padStart(6, '0');
    await db.run('UPDATE sale_returns SET invoice_no=? WHERE id=?', rno, rid);
    const imeiProducts = new Set();
    for (const l of lines) {
      await db.run('INSERT INTO sale_return_items(return_id,sale_item_id,product_id,name,qty,price,imei) VALUES(?,?,?,?,?,?,?)', rid, l.it.id, l.it.product_id, l.it.name, l.qty, l.it.price, l.it.imei);
      if (!l.it.product_id) continue;
      if (l.it.imei) {
        const d = await db.run("UPDATE devices SET status='in_stock', sale_id=NULL WHERE imei=? AND status='sold' AND sale_id=?", l.it.imei, s.id);
        if (d.affectedRows) imeiProducts.add(l.it.product_id);
      } else await db.run('UPDATE products SET stock=stock+? WHERE id=?', l.qty, l.it.product_id);
      await move(l.it.product_id, 'in', l.qty, rno, 'مرتجع ' + s.invoice_no, req.user.id);
    }
    for (const pid of imeiProducts) await recalcStock(pid);
    // full return closes the invoice
    let full = true;
    for (const it of await db.all('SELECT id, qty FROM sale_items WHERE sale_id=?', s.id)) if (await returnedQty(it.id) < it.qty) { full = false; break; }
    if (full) await db.run("UPDATE sales SET status='returned' WHERE id=? AND status='completed'", s.id);
    return { id: rid, return_no: rno, total, sale: s };
  });
  await log(req, 'return', 'sales', out.sale.id, { invoice: out.sale.invoice_no, return_no: out.return_no, total: out.total });
  res.json({ id: out.id, return_no: out.return_no, total: out.total });
}));

async function allocate(table, col, pid, amount) {
  let left = amount;
  for (const r of await db.all(`SELECT id,total,paid FROM ${table} WHERE ${col}=? AND status='completed' AND total>paid ORDER BY id`, pid)) {
    if (left <= 0) break; const pay = Math.min(left, r.total - r.paid);
    await db.run(`UPDATE ${table} SET paid=paid+? WHERE id=?`, pay, r.id); left -= pay;
  }
  return amount - left;
}
app.post('/api/customers/:id/payment', P('customers', 'sales'), h(async (req, res) => {
  const cid = id(req.params.id), amt = num(req.body.amount); if (amt <= 0) throw bad('المبلغ غير صالح');
  if (!await db.get('SELECT 1 FROM customers WHERE id=?', cid)) throw new HttpError(404, 'غير موجود');
  const applied = await db.tx(async () => { const a = await allocate('sales', 'customer_id', cid, amt); if (a <= 0) throw bad('لا توجد مديونية على العميل'); await db.run('INSERT INTO payments(party_type,party_id,amount,method,note,user_id) VALUES(?,?,?,?,?,?)', 'customer', cid, a, str(req.body.method, 40) || 'cash', str(req.body.note, 200), req.user.id); return a; });
  await log(req, 'customer_payment', 'customers', cid, { amount: applied }); res.json({ applied });
}));
app.get('/api/customers/:id/history', P('customers', 'sales'), h(async (req, res) => {
  const cid = id(req.params.id);
  res.json({ sales: await db.all('SELECT id,invoice_no,total,paid,status,created_at FROM sales WHERE customer_id=? ORDER BY id DESC LIMIT 200', cid), payments: await db.all("SELECT * FROM payments WHERE party_type='customer' AND party_id=? ORDER BY id DESC LIMIT 200", cid), repairs: await db.all('SELECT id,code,device,status,price,created_at FROM repairs WHERE customer_id=? ORDER BY id DESC', cid), orders: await db.all('SELECT o.id,o.code,o.total,o.status,o.created_at FROM orders o JOIN accounts a ON a.id=o.account_id WHERE a.customer_id=? ORDER BY o.id DESC LIMIT 200', cid) });
}));

// ---------- purchases ----------
app.post('/api/purchases', P('purchases'), h(async (req, res) => {
  const b = req.body, items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) throw bad('أضف بنوداً للفاتورة');
  const out = await db.tx(async () => {
    const sup = b.supplier_id ? int(b.supplier_id) : null;
    if (sup && !await db.get('SELECT 1 FROM suppliers WHERE id=?', sup)) throw bad('المورد غير موجود');
    const lines = []; for (const it of items) {
      const p = await db.get('SELECT * FROM products WHERE id=?', int(it.product_id)); if (!p) throw bad('منتج غير موجود');
      const qty = int(it.qty), cost = num(it.cost, -1); if (qty <= 0 || cost < 0) throw bad('كمية/تكلفة غير صالحة: ' + p.name);
      const imeis = p.track_imei ? (Array.isArray(it.imeis) ? it.imeis : String(it.imeis || '').split(/[\s,;]+/)).filter(x => String(x).trim()) : [];
      if (p.track_imei && imeis.length !== qty) throw bad(`عدد أرقام IMEI (${imeis.length}) لا يساوي الكمية (${qty}) للمنتج ${p.name}`);
      lines.push({ p, qty, cost, imeis, color: str(it.color, 40), storage: str(it.storage, 40) });
    }
    const total = lines.reduce((s, l) => s + l.qty * l.cost, 0);
    const paid = Math.min(Math.max(b.paid === undefined || b.paid === '' ? total : num(b.paid), 0), total);
    if (paid < total && !sup) throw bad('الشراء الآجل يتطلب مورداً');
    const r = await db.run('INSERT INTO purchases(supplier_id,total,paid,note,user_id) VALUES(?,?,?,?,?)', sup, total, paid, str(b.note, 300), req.user.id);
    const pid = r.insertId, ref = 'PUR-' + String(pid).padStart(5, '0'); await db.run('UPDATE purchases SET ref_no=? WHERE id=?', ref, pid);
    for (const l of lines) {
      await db.run('INSERT INTO purchase_items(purchase_id,product_id,qty,cost) VALUES(?,?,?,?)', pid, l.p.id, l.qty, l.cost);
      if (l.p.track_imei) await addDevices(l.p.id, l.imeis, l.cost, l.color, l.storage, pid, req.user.id, ref);
      else { await db.run('UPDATE products SET stock=stock+? WHERE id=?', l.qty, l.p.id); await move(l.p.id, 'in', l.qty, ref, 'شراء', req.user.id); }
      await db.run("UPDATE products SET cost=?, updated_at=NOW() WHERE id=?", l.cost, l.p.id);
    }
    return { id: pid, ref_no: ref, total, paid };
  });
  await log(req, 'purchase', 'purchases', out.id, { ref: out.ref_no, total: out.total }); res.json(out);
}));
app.get('/api/purchases', P('purchases', 'reports'), async (req, res) => res.json(await db.all("SELECT p.*, s.name supplier_name FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.id DESC LIMIT 300")));
app.get('/api/purchases/:id', P('purchases', 'reports'), h(async (req, res) => {
  const p = await db.get('SELECT p.*, s.name supplier_name FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?', id(req.params.id)); if (!p) throw new HttpError(404, 'غير موجود');
  res.json({ ...p, items: await db.all('SELECT i.*, pr.name product_name FROM purchase_items i JOIN products pr ON pr.id=i.product_id WHERE purchase_id=?', p.id) });
}));
app.post('/api/suppliers/:id/payment', P('suppliers', 'purchases'), h(async (req, res) => {
  const sid = id(req.params.id), amt = num(req.body.amount); if (amt <= 0) throw bad('المبلغ غير صالح');
  const applied = await db.tx(async () => { const a = await allocate('purchases', 'supplier_id', sid, amt); if (a <= 0) throw bad('لا توجد مستحقات للمورد'); await db.run('INSERT INTO payments(party_type,party_id,amount,method,note,user_id) VALUES(?,?,?,?,?,?)', 'supplier', sid, a, str(req.body.method, 40) || 'cash', str(req.body.note, 200), req.user.id); return a; });
  await log(req, 'supplier_payment', 'suppliers', sid, { amount: applied }); res.json({ applied });
}));

// ---------- repairs ----------
function cleanImei(v) { const d = String(v == null ? '' : v).replace(/[\s-]/g, ''); if (!d) return null; if (!/^\d{15}$/.test(d)) throw bad('IMEI يجب أن يكون 15 رقماً (أو اتركه فارغاً)'); return d; }
const svcCode = i => 'SVC-' + String(i).padStart(6, '0');
async function customerFor(name, phone, note) {
  const ph = String(phone || '').trim(); if (!ph) return null;
  const key = ph.replace(/[\s-]/g, '');
  const c = await db.get("SELECT id FROM customers WHERE REPLACE(REPLACE(phone,' ',''),'-','')=? ORDER BY id LIMIT 1", key); if (c) return c.id;
  const r = await db.run('INSERT INTO customers(name,phone,notes) VALUES(?,?,?)', str(name, 100) || ph, ph, note); return r.insertId;
}
const RSTATUS = ['received', 'diagnosing', 'waiting_parts', 'repairing', 'ready', 'delivered', 'cancelled'];
async function repairFull(rid_) { const r = await db.get('SELECT * FROM repairs WHERE id=?', rid_); if (r) r.parts = await db.all('SELECT * FROM repair_parts WHERE repair_id=?', rid_); return r; }
app.get('/api/repairs', P('repairs'), async (req, res) => {
  const w = [], p = [];
  if (req.query.status) { w.push('status=?'); p.push(req.query.status); }
  if (req.query.q) { w.push(`(code LIKE ?${LIKE_ESC} OR customer_name LIKE ?${LIKE_ESC} OR phone LIKE ?${LIKE_ESC} OR imei LIKE ?${LIKE_ESC} OR device LIKE ?${LIKE_ESC})`); const q = likePat(req.query.q, 40); p.push(q, q, q, q, q); }
  res.json(await db.all(`SELECT * FROM repairs ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT 500`, ...p));
});
app.get('/api/repairs/:id', P('repairs'), h(async (req, res) => { const r = await repairFull(id(req.params.id)); if (!r) throw new HttpError(404, 'غير موجود'); res.json(r); }));
app.post('/api/repairs', P('repairs'), h(async (req, res) => {
  const b = req.body; if (!str(b.customer_name) || !str(b.device)) throw bad('اسم العميل والجهاز مطلوبان');
  const imei = cleanImei(b.imei);
  const cust = b.customer_id ? int(b.customer_id) : await customerFor(b.customer_name, b.phone, 'تذكرة صيانة');
  const r = await db.run('INSERT INTO repairs(customer_id,customer_name,phone,device,imei,issue,price,technician,notes,user_id) VALUES(?,?,?,?,?,?,?,?,?,?)', cust, str(b.customer_name, 100), str(b.phone, 30), str(b.device, 100), imei, str(b.issue, 500), Math.max(num(b.price), 0), str(b.technician, 80), str(b.notes, 500), req.user.id);
  const i = r.insertId, code = svcCode(i);
  await db.run('UPDATE repairs SET code=? WHERE id=?', code, i);
  await log(req, 'create', 'repairs', i, { code, device: b.device }); res.json({ id: i, code });
}));
app.put('/api/repairs/:id', P('repairs'), h(async (req, res) => {
  const i = id(req.params.id), cur = await db.get('SELECT * FROM repairs WHERE id=?', i); if (!cur) throw new HttpError(404, 'غير موجود');
  const b = req.body, status = b.status || cur.status; if (!RSTATUS.includes(status)) throw bad('حالة غير صالحة');
  const price = b.price === undefined ? cur.price : Math.max(num(b.price), 0), paid = b.paid === undefined ? cur.paid : Math.max(num(b.paid), 0);
  if (paid > price) throw bad('المدفوع أكبر من سعر الصيانة');
  await db.run("UPDATE repairs SET customer_name=?,phone=?,device=?,imei=?,issue=?,status=?,price=?,paid=?,technician=?,notes=?,warranty_days=?,updated_at=NOW(),delivered_at=CASE WHEN ?='delivered' AND delivered_at IS NULL THEN NOW() WHEN ?<>'delivered' THEN NULL ELSE delivered_at END WHERE id=?",
    str(b.customer_name, 100) || cur.customer_name, b.phone === undefined ? cur.phone : str(b.phone, 30), str(b.device, 100) || cur.device, b.imei === undefined ? cur.imei : cleanImei(b.imei), b.issue === undefined ? cur.issue : str(b.issue, 500), status, price, paid, b.technician === undefined ? cur.technician : str(b.technician, 80), b.notes === undefined ? cur.notes : str(b.notes, 500), b.warranty_days === undefined ? cur.warranty_days : int(b.warranty_days), status, status, i);
  await log(req, 'update', 'repairs', i, { code: cur.code, status: status !== cur.status ? [cur.status, status] : undefined, price, paid }); res.json({ ok: true });
}));
app.post('/api/repairs/:id/parts', P('repairs'), h(async (req, res) => {
  const i = id(req.params.id), rp = await db.get('SELECT * FROM repairs WHERE id=?', i); if (!rp) throw new HttpError(404, 'غير موجود');
  const b = req.body, qty = Math.max(int(b.qty, 1), 1);
  await db.tx(async () => {
    let name = str(b.name, 100), cost = num(b.cost), pid = b.product_id ? int(b.product_id) : null;
    if (pid) {
      const p = await db.get('SELECT * FROM products WHERE id=?', pid); if (!p) throw bad('قطعة غير موجودة');
      if (p.track_imei) throw bad('لا يمكن استخدام جهاز متتبع كقطعة غيار');
      if (p.stock < qty) throw bad('رصيد القطعة غير كافٍ'); name = name || p.name; if (!b.cost) cost = p.cost;
      const dec = await db.run('UPDATE products SET stock=stock-? WHERE id=? AND stock>=?', qty, pid, qty);
      if (!dec.affectedRows) throw bad('رصيد القطعة غير كافٍ');
      await move(pid, 'out', -qty, rp.code, 'قطعة غيار صيانة', req.user.id);
    }
    if (!name) throw bad('اسم القطعة مطلوب');
    await db.run('INSERT INTO repair_parts(repair_id,product_id,name,qty,cost) VALUES(?,?,?,?,?)', i, pid, name, qty, Math.max(cost, 0));
    await db.run("UPDATE repairs SET parts_cost=(SELECT COALESCE(SUM(qty*cost),0) FROM repair_parts WHERE repair_id=?), updated_at=NOW() WHERE id=?", i, i);
  });
  await log(req, 'add_part', 'repairs', i, { name: b.name, qty }); res.json({ ok: true });
}));
app.delete('/api/repairs/:id', P('repairs'), h(async (req, res) => {
  const i = id(req.params.id), cur = await db.get('SELECT * FROM repairs WHERE id=?', i);
  if (!cur) throw new HttpError(404, 'غير موجود');
  if (await db.get('SELECT 1 FROM repair_parts WHERE repair_id=?', i)) throw new HttpError(409, 'لا يمكن حذف تذكرة عليها قطع غيار');
  await db.tx(async () => {
    await db.run('DELETE FROM repairs WHERE id=?', i);
    if (cur.code) await db.run("DELETE FROM messages WHERE kind='repair' AND body LIKE ?", '%' + cur.code + '%');
  });
  await log(req, 'delete', 'repairs', i, cur.code || null); res.json({ ok: true });
}));
app.delete('/api/repairs/:id/parts/:pid', P('repairs'), h(async (req, res) => {
  const i = id(req.params.id), part = await db.get('SELECT * FROM repair_parts WHERE id=? AND repair_id=?', id(req.params.pid), i); if (!part) throw new HttpError(404, 'غير موجود');
  await db.tx(async () => {
    if (part.product_id) { await db.run('UPDATE products SET stock=stock+? WHERE id=?', part.qty, part.product_id); await move(part.product_id, 'in', part.qty, 'repair', 'إرجاع قطعة غيار', req.user.id); }
    await db.run('DELETE FROM repair_parts WHERE id=?', part.id);
    await db.run('UPDATE repairs SET parts_cost=(SELECT COALESCE(SUM(qty*cost),0) FROM repair_parts WHERE repair_id=?) WHERE id=?', i, i);
  });
  await log(req, 'remove_part', 'repairs', i, part.name); res.json({ ok: true });
}));

// ---------- orders ----------
/* ---------- order benefits (offer/coupon usage + loyalty) ----------
 * Security model (audit H1): a pending order counts NOTHING. Offer/coupon
 * usage and loyalty earn are applied only when the shop confirms or
 * completes the order, and reversed when it leaves that state (cancel or
 * back to pending). The loyalty redemption debit is the one exception: it
 * is a hold taken at creation (signed-in customers only) so the same
 * points cannot be spent on two pending orders, and it is restored on
 * cancel. orders.usage_counted records whether usage is currently
 * counted; the loyalty ledger is reconciled to the desired net for the
 * target status (enterprise.loyaltyTransitionDelta), so any sequence of
 * status changes - including legacy orders credited at creation - stays
 * truthful. Usage limits are re-checked here under offer/coupon row
 * locks: if several pending orders race for the last coupon use, the
 * first one the shop confirms wins and confirming the rest is refused
 * with a clear message (the pending discount is provisional, as the
 * storefront already tells the customer).
 * Caller must hold the order row lock (SELECT ... FOR UPDATE) inside a
 * transaction. Lock order after the order: offer -> coupon -> account. */
async function applyOrderBenefits(order, targetStatus) {
  const desired = enterprise.orderBenefitsCounted(targetStatus);
  const counted = enterprise.usageCountedEffective(order);
  if (desired && !counted) {
    if (order.offer_id) {
      const offer = await db.get('SELECT * FROM offers WHERE id=? FOR UPDATE', order.offer_id);
      if (offer) {
        if (offer.usage_limit != null && Number(offer.usage_limit) > 0 && Number(offer.used_count) >= Number(offer.usage_limit))
          throw bad('استُنفد حد استخدام العرض «' + (order.offer_title || offer.title) + '» قبل تأكيد هذا الطلب، تواصل مع العميل قبل التأكيد');
        await db.run('UPDATE offers SET used_count=used_count+1 WHERE id=?', offer.id);
      }
    }
    if (order.coupon_code && Number(order.coupon_discount) > 0) {
      const coupon = await db.get('SELECT * FROM coupons WHERE code=? FOR UPDATE', String(order.coupon_code).toUpperCase());
      if (coupon) {
        const used = Number((await db.get('SELECT COUNT(*) c FROM coupon_redemptions WHERE coupon_id=?', coupon.id)).c || 0);
        if (coupon.usage_limit != null && Number(coupon.usage_limit) > 0 && used >= Number(coupon.usage_limit))
          throw bad('استُنفد حد استخدام كود الخصم ' + coupon.code + ' قبل تأكيد هذا الطلب، تواصل مع العميل قبل التأكيد');
        const phone = normPhone(order.phone);
        if (coupon.per_phone_limit != null && Number(coupon.per_phone_limit) > 0) {
          const phoneUsed = Number((await db.get('SELECT COUNT(*) c FROM coupon_redemptions WHERE coupon_id=? AND phone=?', coupon.id, phone)).c || 0);
          if (phoneUsed >= Number(coupon.per_phone_limit))
            throw bad('رقم العميل استخدم كود الخصم ' + coupon.code + ' بالحد الأقصى قبل تأكيد هذا الطلب، تواصل مع العميل قبل التأكيد');
        }
        if (!await db.get('SELECT 1 FROM coupon_redemptions WHERE order_id=?', order.id))
          await db.run('INSERT INTO coupon_redemptions(coupon_id,order_id,phone,discount) VALUES(?,?,?,?)', coupon.id, order.id, phone, order.coupon_discount);
        await db.run('UPDATE coupons SET used_count=used_count+1 WHERE id=?', coupon.id);
      }
    }
    await db.run('UPDATE orders SET usage_counted=1 WHERE id=?', order.id);
    order.usage_counted = 1;
  } else if (!desired && counted) {
    if (order.offer_id)
      await db.run('UPDATE offers SET used_count=GREATEST(used_count-1,0) WHERE id=?', order.offer_id);
    const reds = await db.all('SELECT id,coupon_id FROM coupon_redemptions WHERE order_id=?', order.id);
    if (reds.length) {
      for (const r of reds) await db.run('UPDATE coupons SET used_count=GREATEST(used_count-1,0) WHERE id=?', r.coupon_id);
      await db.run('DELETE FROM coupon_redemptions WHERE order_id=?', order.id);
    } else if (order.coupon_code && Number(order.coupon_discount) > 0) {
      // Legacy counted order whose redemption row is already gone: still
      // give the coupon use back exactly once (usage_counted flips to 0).
      await db.run('UPDATE coupons SET used_count=GREATEST(used_count-1,0) WHERE code=?', String(order.coupon_code).toUpperCase());
    }
    await db.run('UPDATE orders SET usage_counted=0 WHERE id=?', order.id);
    order.usage_counted = 0;
  }
  // Loyalty: reconcile the ledger to the desired net for the target status.
  const rows = await db.all('SELECT points FROM loyalty_ledger WHERE order_id=?', order.id);
  const delta = enterprise.loyaltyTransitionDelta(rows, targetStatus, order.loyalty_points, enterprise.loyaltyPoints(order.total));
  if (delta) {
    let customerId = null;
    if (order.account_id) {
      const acct = await db.get('SELECT id,customer_id FROM accounts WHERE id=? FOR UPDATE', order.account_id);
      customerId = acct ? acct.customer_id : null;
    }
    const phone = normPhone(order.phone) || null;
    if (delta < 0) {
      const bal = Number((await db.get('SELECT COALESCE(SUM(points),0) s FROM loyalty_ledger WHERE account_id=? OR phone=?',
        order.account_id || null, phone)).s || 0);
      if (bal + delta < 0) throw bad('رصيد نقاط العميل لا يكفي لإعادة خصم نقاط هذا الطلب، عدّل النقاط أولاً من صفحة نقاط الولاء');
    }
    const reason = targetStatus === 'cancelled' ? 'order_cancelled ' + (order.code || order.id)
      : targetStatus === 'pending' ? 'order_restored ' + (order.code || order.id)
      : 'order ' + (order.code || order.id);
    await db.run('INSERT INTO loyalty_ledger(account_id,customer_id,phone,points,reason,order_id) VALUES(?,?,?,?,?,?)',
      order.account_id || null, customerId, phone, delta, reason, order.id);
  }
  return { usage_counted: desired ? 1 : 0, loyalty_delta: delta };
}
/* Availability gate at confirmation (no reservation model - see the order
 * creation comment): warn the admin when aggregated demand now exceeds
 * stock, without blocking confirmation of a backorder. Plain reads only:
 * locking products here would invert the global lock order vs POS. */
async function orderStockWarning(order) {
  let items = []; try { items = JSON.parse(order.items); } catch (_) {}
  const prodNeed = enterprise.aggregateQty(items, it => int(it.product_id) || null);
  const varNeed = enterprise.aggregateQty(items.filter(it => int(it.variant_id) > 0), it => int(it.variant_id));
  const short = [];
  for (const [pid, qty] of prodNeed) {
    const p = await db.get('SELECT name,stock FROM products WHERE id=?', pid);
    if (p && Number(p.stock) < qty) short.push(`${p.name} (المطلوب ${qty} والمتاح ${p.stock})`);
  }
  for (const [vid, qty] of varNeed) {
    const v = await db.get('SELECT v.stock, p.name FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=?', vid);
    if (v && Number(v.stock) < qty) short.push(`${v.name} متغير (المطلوب ${qty} والمتاح ${v.stock})`);
  }
  return short.length ? 'تنبيه مخزون: ' + short.join('، ') : null;
}

app.get('/api/orders', P('orders'), async (req, res) => {
  const q = 'SELECT o.*, a.name account_name, a.phone account_phone, a.customer_id customer_id FROM orders o LEFT JOIN accounts a ON a.id=o.account_id';
  const rows = req.query.status ? await db.all(q + ' WHERE o.status=? ORDER BY o.id DESC LIMIT 300', req.query.status) : await db.all(q + ' ORDER BY o.id DESC LIMIT 300');
  res.json(rows.map(r => ({ ...r, items: JSON.parse(r.items) })));
});
app.delete('/api/orders/:id', P('orders'), h(async (req, res) => {
  const i = id(req.params.id);
  const cur = await db.tx(async () => {
    const o = await db.get('SELECT * FROM orders WHERE id=? FOR UPDATE', i);
    if (!o) throw new HttpError(404, 'غير موجود');
    if (o.status !== 'cancelled') throw new HttpError(409, 'يمكن حذف الطلبات الملغية فقط');
    if (await db.get('SELECT 1 FROM sales WHERE order_id=?', i)) throw new HttpError(409, 'الطلب مرتبط بفاتورة');
    // A cancelled order should already have usage restored and loyalty net
    // zero; reconcile anyway (legacy orders counted at creation) so deleting
    // can never leave a coupon/offer use or points behind.
    await applyOrderBenefits(o, 'cancelled');
    await db.run('DELETE FROM order_events WHERE order_id=?', i);
    await db.run('DELETE FROM coupon_redemptions WHERE order_id=?', i);
    await db.run('UPDATE loyalty_ledger SET order_id=NULL WHERE order_id=?', i);
    await db.run('DELETE FROM orders WHERE id=?', i);
    return o;
  });
  await log(req, 'delete', 'orders', i, cur.code || null); res.json({ ok: true });
}));
app.put('/api/orders/:id', P('orders'), h(async (req, res) => {
  const i = id(req.params.id); if (!['pending', 'confirmed', 'completed', 'cancelled'].includes(req.body.status)) throw bad('حالة غير صالحة');
  const target = req.body.status;
  const out = await db.tx(async () => {
    // Lock the order row: concurrent status changes serialise, so usage and
    // loyalty can never be applied/reversed twice for one transition.
    const cur = await db.get('SELECT * FROM orders WHERE id=? FOR UPDATE', i);
    if (!cur) throw new HttpError(404, 'غير موجود');
    // Benefits first: if a usage limit is exhausted or the points balance
    // cannot cover a re-debit, the whole transition is refused unchanged.
    await applyOrderBenefits(cur, target);
    await db.run('UPDATE orders SET status=? WHERE id=?', target, i);
    if (cur.status !== target) await db.run('INSERT INTO order_events(order_id,status,note,user_id) VALUES(?,?,?,?)', i, target, str(req.body.note, 300), req.user.id);
    const stock_warning = enterprise.orderBenefitsCounted(target) && cur.status !== target
      ? await orderStockWarning(cur) : null;
    return { stock_warning };
  });
  await log(req, 'order_status', 'orders', i, target);
  res.json({ ok: true, ...(out.stock_warning ? { stock_warning: out.stock_warning } : {}) });
}));

// ---------- messages ----------
app.get('/api/messages', P('orders', 'content'), async (req, res) => res.json(await db.all('SELECT * FROM messages ORDER BY id DESC LIMIT 300')));
app.put('/api/messages/:id', P('orders', 'content'), h(async (req, res) => { await db.run('UPDATE messages SET status=? WHERE id=?', req.body.status === 'new' ? 'new' : 'done', id(req.params.id)); res.json({ ok: true }); }));

// ---------- reports ----------
function range(q) {
  const to = isDate(q.to) ? q.to : today();
  const from = isDate(q.from) ? q.from : to.slice(0, 8) + '01';
  return { from, to };
}
async function summary(from, to) {
  const s = await db.get("SELECT COUNT(*) n, COALESCE(SUM(total),0) revenue, COALESCE(SUM(cogs),0) cogs, COALESCE(SUM(paid),0) collected, COALESCE(SUM(discount),0) discounts FROM sales WHERE status='completed' AND date(created_at) BETWEEN ? AND ?", from, to);
  // profit only counts items whose cost is recorded: cost 0 means "not entered yet", not "free"
  const k = await db.get("SELECT COALESCE(SUM(CASE WHEN i.cost>0 THEN i.qty*(i.price-i.cost) ELSE 0 END),0) profit, COALESCE(SUM(CASE WHEN i.cost>0 THEN i.qty*i.cost ELSE 0 END),0) cogs, COALESCE(SUM(CASE WHEN i.cost>0 THEN 1 ELSE 0 END),0) costed, COALESCE(SUM(CASE WHEN i.cost>0 THEN 0 ELSE 1 END),0) unknown_items FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.status='completed' AND date(s.created_at) BETWEEN ? AND ?", from, to);
  const r = await db.get("SELECT COUNT(*) n, COALESCE(SUM(price),0) revenue, COALESCE(SUM(parts_cost),0) cost FROM repairs WHERE status='delivered' AND date(delivered_at) BETWEEN ? AND ?", from, to);
  const e = (await db.get('SELECT COALESCE(SUM(amount),0) t FROM expenses WHERE date BETWEEN ? AND ?', from, to)).t;
  const gross = k.profit, repairProfit = r.revenue - r.cost;
  return { from, to, sales_count: s.n, sales_revenue: s.revenue, sales_cogs: k.cogs, sales_profit: gross, items_without_cost: k.unknown_items, profit_incomplete: k.unknown_items > 0, discounts: s.discounts, collected: s.collected, repairs_count: r.n, repairs_revenue: r.revenue, repairs_profit: repairProfit, expenses: e, net_profit: gross + repairProfit - e, total_revenue: s.revenue + r.revenue };
}
app.get('/api/reports/summary', P('reports'), async (req, res) => { const { from, to } = range(req.query); res.json(await summary(from, to)); });
app.get('/api/reports/series', P('reports'), async (req, res) => {
  const { from, to } = range(req.query), fmt = req.query.group === 'month' ? '%Y-%m' : '%Y-%m-%d';
  res.json(await db.all(`SELECT DATE_FORMAT(created_at,'${fmt}') period, COUNT(*) n, SUM(total) revenue, SUM(CASE WHEN cogs>0 THEN total-cogs ELSE 0 END) profit FROM sales WHERE status='completed' AND date(created_at) BETWEEN ? AND ? GROUP BY 1 ORDER BY 1`, from, to));
});
app.get('/api/reports/top-products', P('reports'), async (req, res) => {
  const { from, to } = range(req.query);
  res.json(await db.all("SELECT i.product_id, i.name, SUM(i.qty) qty, SUM(i.qty*i.price) revenue, SUM(CASE WHEN i.cost>0 THEN i.qty*(i.price-i.cost) ELSE 0 END) profit FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.status='completed' AND date(s.created_at) BETWEEN ? AND ? GROUP BY i.product_id, i.name ORDER BY qty DESC LIMIT 20", from, to));
});
app.get('/api/reports/debts', P('reports'), async (req, res) => res.json({
  customers: await db.all("SELECT c.id,c.name,c.phone, SUM(s.total-s.paid) balance FROM sales s JOIN customers c ON c.id=s.customer_id WHERE s.status='completed' GROUP BY c.id HAVING balance>0.001 ORDER BY balance DESC"),
  suppliers: await db.all("SELECT c.id,c.name,c.phone, SUM(s.total-s.paid) balance FROM purchases s JOIN suppliers c ON c.id=s.supplier_id WHERE s.status='completed' GROUP BY c.id HAVING balance>0.001 ORDER BY balance DESC"),
}));
app.get('/api/reports/expenses', P('reports'), async (req, res) => { const { from, to } = range(req.query); res.json(await db.all('SELECT category, SUM(amount) total, COUNT(*) n FROM expenses WHERE date BETWEEN ? AND ? GROUP BY category ORDER BY total DESC', from, to)); });
app.get('/api/dashboard', requireAuth, h(async (req, res) => {
  const t = today(), m = t.slice(0, 8) + '01', can = p => auth.can(req.user.role, p);
  /* Field-level scoping (audit M5): each block is served only to roles
   * whose permissions cover it, mirroring /api/notifications. Technician
   * (repairs+products_view) gets repairs + low stock, not sales revenue,
   * pending orders or debts; cashier (sales+customers+orders) keeps sales
   * and customer debts but not supplier dues or repair details. */
  const out = {};
  if (can('reports')) { out.today = await summary(t, t); out.month = await summary(m, t); }
  else if (can('sales')) { const s = await summary(t, t); out.today = { sales_count: s.sales_count, sales_revenue: s.sales_revenue }; }
  if (can('inventory') || can('products_view') || can('sales') || can('reports')) {
    out.low_stock = (await db.get('SELECT COUNT(*) c FROM products WHERE active=1 AND stock<=min_stock')).c;
    out.low_items = await db.all('SELECT id,name,stock,min_stock FROM products WHERE active=1 AND stock<=min_stock ORDER BY stock LIMIT 8');
  }
  if (can('orders')) out.pending_orders = (await db.get("SELECT COUNT(*) c FROM orders WHERE status='pending'")).c;
  if (can('repairs')) {
    out.open_repairs = (await db.get("SELECT COUNT(*) c FROM repairs WHERE status NOT IN ('delivered','cancelled')")).c;
    out.repair_board = await db.all("SELECT status, COUNT(*) n FROM repairs WHERE status NOT IN ('delivered','cancelled') GROUP BY status");
    out.repair_open = await db.all("SELECT id,code,customer_name,device,status,updated_at FROM repairs WHERE status NOT IN ('delivered','cancelled') ORDER BY updated_at DESC, id DESC LIMIT 10");
  }
  if (can('orders') || can('content')) {
    out.new_messages = (await db.get("SELECT COUNT(*) c FROM messages WHERE status='new'")).c;
    out.chat_unread = Number((await db.get('SELECT COALESCE(SUM(admin_unread),0) c FROM chats')).c || 0);
  }
  if (can('reports') || can('customers'))
    out.customer_debts = (await db.get("SELECT COALESCE(SUM(total-paid),0) t FROM sales WHERE status='completed'")).t;
  if (can('reports') || can('suppliers') || can('purchases'))
    out.supplier_dues = (await db.get("SELECT COALESCE(SUM(total-paid),0) t FROM purchases WHERE status='completed'")).t;
  if (can('view_cost'))
    out.stock_value = (await db.get('SELECT COALESCE(SUM(stock*cost),0) t FROM products')).t;
  if (can('sales') || can('reports')) {
    const d0 = new Date(); d0.setDate(d0.getDate() - 6);
    out.week = await db.all("SELECT date(created_at) day, SUM(total) revenue, COUNT(*) n FROM sales WHERE status='completed' AND date(created_at)>=? GROUP BY 1 ORDER BY 1", d0.toLocaleDateString('sv-SE'));
    out.recent_sales = await db.all("SELECT s.id,s.invoice_no,s.total,s.created_at,c.name customer_name FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.status='completed' ORDER BY s.id DESC LIMIT 6");
  }
  res.json(out);
}));

// ---------- warranty register (sold devices with IMEI + warranty months) ----------
app.get('/api/warranty', P('reports', 'repairs', 'sales'), h(async (req, res) => {
  const w = ["s.status='completed'", 'i.imei IS NOT NULL'], p = [];
  if (req.query.q) { w.push(`(i.imei LIKE ?${LIKE_ESC} OR i.name LIKE ?${LIKE_ESC} OR s.invoice_no LIKE ?${LIKE_ESC} OR c.name LIKE ?${LIKE_ESC})`); const q = likePat(req.query.q, 40); p.push(q, q, q, q); }
  if (isDate(req.query.from)) { w.push('date(s.created_at)>=?'); p.push(req.query.from); }
  if (isDate(req.query.to)) { w.push('date(s.created_at)<=?'); p.push(req.query.to); }
  const rows = await db.all(`SELECT i.id, i.name, i.imei, i.warranty_months, s.invoice_no, s.created_at sold_at, c.name customer_name, c.phone customer_phone,
      DATE_ADD(s.created_at, INTERVAL i.warranty_months MONTH) ends_at
    FROM sale_items i JOIN sales s ON s.id=i.sale_id LEFT JOIN customers c ON c.id=s.customer_id
    WHERE ${w.join(' AND ')} ORDER BY s.created_at DESC LIMIT 500`, ...p);
  const t = Date.now();
  res.json(rows.map(r => { const end = new Date(String(r.ends_at).replace(' ', 'T')); const days = Math.ceil((end - t) / 864e5); return { ...r, ends_at: String(r.ends_at).slice(0, 10), days_left: days, active: days >= 0 ? 1 : 0 }; }));
}));

// ---------- analytics (visitors, pages, products) ----------
app.get('/api/analytics', P('reports'), h(async (req, res) => {
  const to = isDate(req.query.to) ? req.query.to : today();
  const from = isDate(req.query.from) ? req.query.from : to.slice(0, 8) + '01';
  const head = await db.get("SELECT COUNT(*) views, COUNT(DISTINCT session) visitors FROM page_views WHERE date(created_at) BETWEEN ? AND ?", from, to);
  const byDevice = await db.all("SELECT device, COUNT(*) views, COUNT(DISTINCT session) visitors FROM page_views WHERE date(created_at) BETWEEN ? AND ? GROUP BY device", from, to);
  const topPages = await db.all("SELECT path, COUNT(*) views, COUNT(DISTINCT session) visitors FROM page_views WHERE date(created_at) BETWEEN ? AND ? GROUP BY path ORDER BY views DESC LIMIT 12", from, to);
  const sections = await db.all(`SELECT CASE WHEN path LIKE '/c/%' THEN substring_index(path,'/',3) WHEN path LIKE '/product/%' THEN '/product' WHEN path LIKE '/products%' THEN '/products' ELSE path END section,
      COUNT(*) views, COUNT(DISTINCT session) visitors FROM page_views WHERE date(created_at) BETWEEN ? AND ? GROUP BY section ORDER BY views DESC LIMIT 10`, from, to);
  const topProducts = await db.all(`SELECT p.id, p.name, COUNT(*) views, COUNT(DISTINCT v.session) visitors FROM page_views v JOIN products p ON p.id=v.product_id
      WHERE v.product_id IS NOT NULL AND date(v.created_at) BETWEEN ? AND ? GROUP BY p.id, p.name ORDER BY views DESC LIMIT 10`, from, to);
  const daily = await db.all("SELECT date(created_at) day, COUNT(*) views, COUNT(DISTINCT session) visitors FROM page_views WHERE date(created_at) BETWEEN ? AND ? GROUP BY 1 ORDER BY 1", from, to);
  const best = await db.all(`SELECT i.product_id id, i.name, SUM(i.qty) qty, SUM(i.qty*i.price) revenue FROM sale_items i JOIN sales s ON s.id=i.sale_id
      WHERE s.status='completed' AND date(s.created_at) BETWEEN ? AND ? GROUP BY i.product_id, i.name ORDER BY qty DESC LIMIT 10`, from, to);
  const requested = new Map();
  for (const o of await db.all("SELECT items FROM orders WHERE date(created_at) BETWEEN ? AND ? AND status<>'cancelled'", from, to)) {
    let items = []; try { items = JSON.parse(o.items); } catch (_) {}
    for (const it of items) { const k = it.product_id || it.name; const cur = requested.get(k) || { name: it.name, qty: 0, orders: 0 }; cur.qty += Number(it.qty) || 1; cur.orders += 1; requested.set(k, cur); }
  }
  const searches = await db.all("SELECT term, COUNT(*) n FROM search_terms WHERE date(created_at) BETWEEN ? AND ? GROUP BY term ORDER BY n DESC LIMIT 10", from, to);
  // the storefront assistant (community chat): what visitors actually do with it
  const chatHead = await db.get('SELECT COUNT(*) chats, COUNT(DISTINCT COALESCE(phone,id)) people FROM chats WHERE date(created_at) BETWEEN ? AND ?', from, to);
  const chatMsgs = await db.get("SELECT COUNT(*) n FROM chat_messages WHERE author='customer' AND date(created_at) BETWEEN ? AND ?", from, to);
  const chatReplies = await db.get("SELECT COUNT(*) n FROM chat_messages WHERE author='admin' AND date(created_at) BETWEEN ? AND ?", from, to);
  const chatOpen = await db.get("SELECT COUNT(*) n FROM chats WHERE status='open'");
  const chatRecent = await db.all(`SELECT c.id,c.name,c.phone,c.status,c.last_msg_at,
      (SELECT body FROM chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) last_body,
      (SELECT COUNT(*) FROM chat_messages m WHERE m.chat_id=c.id AND m.author='customer') asked
    FROM chats c ORDER BY COALESCE(c.last_msg_at,c.created_at) DESC LIMIT 8`);
  const assistant = { chats: Number(chatHead.chats || 0), visitors_chatted: Number(chatHead.people || 0), questions: Number(chatMsgs.n || 0), replies: Number(chatReplies.n || 0), open: Number(chatOpen.n || 0), recent: chatRecent };
  // real funnel events (analytics_events) + orders from the orders table
  let evCounts = {}, topBrands = [], topModels = [], dailyEvents = [], cartProducts = [];
  try {
    for (const r of await db.all("SELECT event, COUNT(*) n FROM analytics_events WHERE date(created_at) BETWEEN ? AND ? GROUP BY event", from, to)) evCounts[r.event] = Number(r.n);
    topBrands = await db.all("SELECT brand, COUNT(*) views, COUNT(DISTINCT session_hash) visitors FROM analytics_events WHERE brand IS NOT NULL AND brand<>'' AND date(created_at) BETWEEN ? AND ? GROUP BY brand ORDER BY views DESC LIMIT 10", from, to);
    topModels = await db.all("SELECT model, brand, COUNT(*) views FROM analytics_events WHERE model IS NOT NULL AND model<>'' AND date(created_at) BETWEEN ? AND ? GROUP BY model, brand ORDER BY views DESC LIMIT 10", from, to);
    dailyEvents = await db.all("SELECT date(created_at) day, event, COUNT(*) n FROM analytics_events WHERE date(created_at) BETWEEN ? AND ? GROUP BY 1,2 ORDER BY 1", from, to);
    cartProducts = await db.all(`SELECT p.id, p.name, COUNT(*) adds FROM analytics_events e JOIN products p ON p.id=e.product_id
      WHERE e.event='add_to_cart' AND date(e.created_at) BETWEEN ? AND ? GROUP BY p.id,p.name ORDER BY adds DESC LIMIT 10`, from, to);
  } catch (_) { /* table created at bootstrap; empty funnel until then */ }
  const ordHead = await db.get("SELECT COUNT(*) n, COALESCE(SUM(total),0) revenue FROM orders WHERE status<>'cancelled' AND date(created_at) BETWEEN ? AND ?", from, to);
  if (!evCounts.order) evCounts.order = Number(ordHead.n || 0);
  const funnel = analytics.funnel(evCounts, Number(head.visitors));
  res.json({ from, to, views: Number(head.views), visitors: Number(head.visitors), by_device: byDevice, top_pages: topPages, sections, top_products: topProducts, daily, best_sellers: best,
    most_requested: [...requested.values()].sort((a, b) => b.qty - a.qty).slice(0, 10), searches, assistant,
    funnel, orders_count: Number(ordHead.n || 0), orders_revenue: Number(ordHead.revenue || 0),
    top_brands: topBrands, top_models: topModels, daily_events: dailyEvents, cart_products: cartProducts,
    method: 'أحداث حقيقية من الموقع نفسه؛ الزوار جلسات مجهولة بهاش، البوتات مستبعدة، والتحديث خلال 30 ثانية لا يتكرر' });
}));

// ---------- admin notifications (new messages / new orders) ----------
app.get('/api/notifications', requireAuth, async (req, res) => {
  const canSee = auth.can(req.user.role, 'orders') || auth.can(req.user.role, 'content');
  const messages = canSee ? await db.all("SELECT id,name,phone,kind,body,created_at FROM messages WHERE status='new' ORDER BY id DESC LIMIT 6") : [];
  const orders = auth.can(req.user.role, 'orders') ? await db.all("SELECT id,code,name,phone,total,created_at FROM orders WHERE status='pending' ORDER BY id DESC LIMIT 6") : [];
  const msgCount = canSee ? (await db.get("SELECT COUNT(*) n FROM messages WHERE status='new'")).n : 0;
  const ordCount = auth.can(req.user.role, 'orders') ? (await db.get("SELECT COUNT(*) n FROM orders WHERE status='pending'")).n : 0;
  const chats = canSee ? await db.all("SELECT c.id,c.name,c.phone,c.admin_unread,(SELECT body FROM chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) last_body,c.last_msg_at FROM chats c WHERE c.admin_unread>0 ORDER BY COALESCE(c.last_msg_at,c.created_at) DESC LIMIT 6") : [];
  const chatCount = canSee ? Number((await db.get('SELECT COALESCE(SUM(admin_unread),0) n FROM chats')).n || 0) : 0;
  const canStock = auth.can(req.user.role, 'inventory') || auth.can(req.user.role, 'products') || auth.can(req.user.role, 'products_view') || auth.can(req.user.role, 'reports');
  const threshold = Math.max(0, Math.min(100, int(await db.setting('low_stock_threshold', '2'), 2)));
  const lowStock = canStock ? await db.all('SELECT id,name,stock,min_stock FROM products WHERE active=1 AND (stock<=min_stock OR stock<=?) ORDER BY stock ASC, name LIMIT 8', threshold) : [];
  const lowCount = canStock ? Number((await db.get('SELECT COUNT(*) n FROM products WHERE active=1 AND (stock<=min_stock OR stock<=?)', threshold)).n || 0) : 0;
  const outCount = canStock ? Number((await db.get('SELECT COUNT(*) n FROM products WHERE active=1 AND stock<=0')).n || 0) : 0;
  const reviews = canSee ? await db.all("SELECT r.id,r.name,r.rating,r.body,r.created_at,p.name product_name FROM reviews r LEFT JOIN products p ON p.id=r.product_id WHERE r.status='pending' ORDER BY r.id DESC LIMIT 5").catch(() => []) : [];
  const reviewCount = canSee ? Number(((await db.get("SELECT COUNT(*) n FROM reviews WHERE status='pending'").catch(() => ({ n: 0 }))).n) || 0) : 0;
  const stockAlerts = canSee ? await db.all("SELECT a.id,a.phone,a.created_at,p.name product_name FROM stock_alerts a LEFT JOIN products p ON p.id=a.product_id WHERE a.status='pending' ORDER BY a.id DESC LIMIT 5").catch(() => []) : [];
  const stockAlertCount = canSee ? Number(((await db.get("SELECT COUNT(*) n FROM stock_alerts WHERE status='pending'").catch(() => ({ n: 0 }))).n) || 0) : 0;
  res.json({ messages, orders, chats, low_stock: lowStock, reviews, stock_alerts: stockAlerts,
    counts: { messages: Number(msgCount), orders: Number(ordCount), chats: chatCount, low_stock: lowCount, out_stock: outCount, reviews: reviewCount, stock_alerts: stockAlertCount } });
});

// ---------- settings ----------
// Ticker contract (phase 2): ticker_enabled '1'/'0', ticker_items (newline- or
// |-separated texts, optional "text::/path" link), ticker_speed (seconds/loop,
// default 30). Unset keys are served with defaults by tickerSettings(); the
// parsed `ticker` object rides along for the storefront.
const PUBLIC_KEYS = ['shop_name', 'tagline', 'phone', 'whatsapp', 'address', 'hours', 'facebook', 'instagram', 'tiktok', 'currency', 'warranty_policy', 'payment_methods', 'repair_info', 'footer_text', 'invoice_footer', 'delivery_fee', 'free_delivery_over', 'ticker_enabled', 'ticker_items', 'ticker_speed', 'loyalty_redeem_enabled', 'loyalty_point_value', 'loyalty_max_redeem_percent', 'seo_title', 'seo_description', 'low_stock_threshold'];
async function publicSettings() {
  const o = {}; for (const k of PUBLIC_KEYS) o[k] = await db.setting(k, undefined);
  try { o.payment_methods = JSON.parse(o.payment_methods || '[]'); } catch (_) { o.payment_methods = []; }
  Object.assign(o, enterprise.tickerSettings(o));
  Object.assign(o, enterprise.loyaltySettings(o));
  for (const k of PUBLIC_KEYS) if (o[k] === undefined) o[k] = '';
  // owner contact defaults (admin-editable in Settings; only fill blanks)
  if (!o.whatsapp || o.whatsapp === '201005824568') o.whatsapp = '201220569022';
  if (!o.phone || o.phone === '01005824568') o.phone = '01220569022';
  if (!o.facebook || /^https?:\/\/(www\.)?facebook\.com\/?$/.test(o.facebook)) o.facebook = 'https://www.facebook.com/share/1J5JSoV8NY/';
  return o;
}
app.get('/api/settings', requireAuth, async (req, res) => res.json({
  ...(await publicSettings()),
  pos_cashier_max_discount_percent: guards.parseDiscountCap(await db.setting('pos_cashier_max_discount_percent', undefined)),
}));
app.put('/api/settings', P('settings'), h(async (req, res) => {
  const ent = require('./enterprise');
  if (req.body.pos_cashier_max_discount_percent !== undefined) {
    const x = num(req.body.pos_cashier_max_discount_percent, NaN);
    if (!Number.isFinite(x) || x < 0 || x > 100) throw bad('حد خصم الكاشير نسبة بين 0 و100');
    await db.setSetting('pos_cashier_max_discount_percent', String(x));
  }
  await db.tx(async () => {
    for (const k of PUBLIC_KEYS) if (req.body[k] !== undefined) {
      let v;
      if (k === 'payment_methods') v = JSON.stringify((Array.isArray(req.body[k]) ? req.body[k] : []).map(x => str(x, 40)).filter(Boolean).slice(0, 12));
      else if (k === 'ticker_enabled') v = ent.tickerSettings({ ticker_enabled: req.body[k] }).ticker_enabled;
      else if (k === 'ticker_speed') v = ent.tickerSettings({ ticker_speed: req.body[k] }).ticker_speed;
      else if (k === 'ticker_items') v = str(Array.isArray(req.body[k]) ? req.body[k].join('\n') : req.body[k], 4000) || '';
      else if (k === 'loyalty_redeem_enabled') v = enterprise.loyaltySettings({ loyalty_redeem_enabled: req.body[k] }).loyalty_redeem_enabled;
      else if (k === 'loyalty_point_value') { const x = num(req.body[k], NaN); if (!Number.isFinite(x) || x <= 0 || x > 1000) throw bad('قيمة النقطة يجب أن تكون أكبر من صفر'); v = String(Math.round(x * 100) / 100); }
      else if (k === 'loyalty_max_redeem_percent') { const x = num(req.body[k], NaN); if (!Number.isFinite(x) || x < 0 || x > 100) throw bad('الحد الأقصى لاستبدال النقاط نسبة بين 0 و100'); v = String(x); }
      else v = str(req.body[k], 3000);
      await db.setSetting(k, v);
    }
  });
  await log(req, 'update', 'settings', null, Object.keys(req.body).join(',')); res.json({ ok: true });
}));

// ---------- logs ----------
app.get('/api/logs', P('logs'), async (req, res) => {
  const w = [], p = [];
  if (req.query.q) { w.push(`(username LIKE ?${LIKE_ESC} OR action LIKE ?${LIKE_ESC} OR entity LIKE ?${LIKE_ESC} OR detail LIKE ?${LIKE_ESC})`); const q = likePat(req.query.q, 40); p.push(q, q, q, q); }
  if (req.query.action) { w.push('action LIKE ?'); p.push(String(req.query.action).replace(/[^a-z_]/g,'').slice(0,30) + '%'); }
  if (isDate(req.query.from)) { w.push('date(created_at)>=?'); p.push(req.query.from); }
  if (isDate(req.query.to)) { w.push('date(created_at)<=?'); p.push(req.query.to); }
  res.json(await db.all(`SELECT * FROM activity_logs ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT ${enterprise.clampLimit(req.query.limit, 300, 1000)}`, ...p));
});

// ---------- maintenance: wipe the demo/test transactions once, when the shop goes live ----------
// The catalog, products, stock, brands, banners and pages are never touched.
app.post('/api/maintenance/purge-demo', P('settings'), h(async (req, res) => {
  if (String((req.body || {}).confirm || '') !== 'PURGE-DEMO') throw bad('أكد المسح أول');
  if (!req.user || req.user.role !== 'admin') throw new HttpError(403, 'للمدير فقط');
  const order = ['sale_return_items', 'sale_returns', 'sale_items', 'payments', 'sales', 'orders', 'repair_parts', 'repairs', 'expenses', 'chat_messages', 'chats', 'customers', 'accounts', 'page_views'];
  const counts = {};
  for (const t of order) {
    try { const n = (await db.get('SELECT COUNT(*) n FROM ' + t)).n; await db.run('DELETE FROM ' + t); counts[t] = Number(n); }
    catch (e) { counts[t] = 'skip'; }
  }
  for (const t of ['sales', 'orders', 'repairs', 'expenses', 'customers', 'chats']) {
    try { await db.run('ALTER TABLE ' + t + ' AUTO_INCREMENT=1'); } catch (_) {}
  }
  await log(req, 'purge_demo', 'maintenance', 'purge', counts);
  res.json({ ok: true, counts });
}));

// ---------- backups (JSON snapshots stored in the database; downloadable / uploadable for off-site copies) ----------
const BK = /^zstore-[A-Za-z0-9_-]+\.json\.gz$/;
const zlib = require('zlib');
async function bkRow(n) { if (!BK.test(n || '')) throw bad('اسم نسخة غير صالح'); const r = await db.get('SELECT * FROM backups WHERE name=?', n); if (!r) throw new HttpError(404, 'النسخة غير موجودة'); return r; }
async function makeBackup(tag) {
  const stamp = new Date().toLocaleString('sv-SE', { timeZone: db.TZ }).replace(' ', '_').replace(/:/g, '-');
  const name = `zstore-${stamp}${tag ? '-' + tag : ''}.json.gz`;
  let dump = await db.exportAll();
  let gz = zlib.gzipSync(Buffer.from(JSON.stringify(dump)));
  // the row limit of the database is 6MB: the uploaded-image blobs can blow past it, so they are
  // dropped from the snapshot (and named in the response) instead of losing the whole backup
  if (gz.length > 5.2e6) {
    dump = await db.exportAll({ skip: ['images'] });
    gz = zlib.gzipSync(Buffer.from(JSON.stringify(dump)));
  }
  await db.run('INSERT INTO backups(name,size,data) VALUES(?,?,?)', name, gz.length, gz);
  return { name, size: gz.length, skipped: dump.skipped || [], excluded: dump.excluded || [] };
}
const listBackups = () => db.all('SELECT name,size,created_at FROM backups ORDER BY id DESC LIMIT 100');
app.get('/api/backups', P('backup'), async (req, res) => res.json(await listBackups()));
app.post('/api/backups', P('backup'), h(async (req, res) => {
  try {
    const b = await makeBackup(req.body.tag ? slugify(req.body.tag).slice(0, 20) : '');
    await log(req, 'backup', 'backup', b.name, b.skipped);
    res.json(b);
  } catch (e) { throw new HttpError(500, 'تعذر إنشاء النسخة: ' + (e && e.message ? e.message : 'خطأ')); }
}));
app.get('/api/backups/:name/download', P('backup'), async (req, res) => { const r = await bkRow(req.params.name); await log(req, 'backup_download', 'backup', r.name); res.setHeader('Content-Type', 'application/gzip'); res.setHeader('Content-Disposition', `attachment; filename="${r.name}"`); res.end(r.data); });
app.delete('/api/backups/:name', P('backup'), async (req, res) => { const r = await bkRow(req.params.name); await db.run('DELETE FROM backups WHERE id=?', r.id); await log(req, 'backup_delete', 'backup', r.name); res.json({ ok: true }); });
function parseDump(buf) { try { return JSON.parse(zlib.gunzipSync(buf, { maxOutputLength: 64 * 1024 * 1024 }).toString()); } catch (_) { throw bad('ملف النسخة غير صالح'); } }
app.post('/api/backups/:name/restore', P('backup'), async (req, res) => {
  if (req.body.confirm !== true) throw bad('يلزم تأكيد الاستعادة');
  const r = await bkRow(req.params.name), dump = parseDump(r.data);
  if (dump.format !== 'zstore-backup') throw bad('ملف النسخة غير صالح');
  const pre = await makeBackup('pre-restore');
  const keep = await db.all('SELECT * FROM backups');
  await db.importAll(dump);
  for (const b of keep) await db.run('INSERT IGNORE INTO backups(name,size,data,created_at) VALUES(?,?,?,?)', b.name, b.size, b.data, b.created_at);
  await log(req, 'restore', 'backup', r.name, { pre_restore: pre }); res.json({ ok: true, pre_restore: pre });
});
app.post('/api/backups/upload', P('backup'), async (req, res) => {
  const buf = req.body; if (!Buffer.isBuffer(buf) || !buf.length) throw bad('ملف فارغ');
  const dump = parseDump(buf); if (dump.format !== 'zstore-backup') throw bad('الملف ليس نسخة Z.STORE صالحة');
  const name = `zstore-uploaded-${Date.now()}.json.gz`; await db.run('INSERT INTO backups(name,size,data) VALUES(?,?,?)', name, buf.length, buf);
  await log(req, 'backup_upload', 'backup', name); res.json({ name });
});
// Lazy daily backup (serverless has no timers): runs after the first admin request of each day.
let lastAuto = '';
async function autoBackup() {
  const t = today(); if (lastAuto === t) return; lastAuto = t;
  try {
    if (await db.get("SELECT 1 FROM backups WHERE name LIKE ?", `zstore-${t}%-auto.json.gz`)) return { skipped: true };
    const made = await makeBackup('auto');
    const { pruneList } = require('./backupPolicy');
    const autos = await db.all("SELECT id,name FROM backups WHERE name LIKE '%-auto.json.gz' ORDER BY id DESC LIMIT 100");
    const drop = new Set(pruneList(autos.map(b => b.name)));
    let pruned = 0;
    for (const b of autos) if (drop.has(b.name)) { await db.run('DELETE FROM backups WHERE id=?', b.id); pruned++; }
    await log({ user: null, ip: 'system' }, 'auto_backup', 'backup', made.name, { pruned, kept: 5 });
    return { made: made.name, pruned };
  } catch (e) { lastAuto = ''; console.error('auto backup failed', e.message); return { error: e.message }; }
}

/* Vercel Cron (daily): protected by CRON_SECRET bearer token that Vercel
 * sends automatically when the env var is set. The lazy dashboard catch-up
 * above covers days the cron cannot run. */
app.get('/api/cron/backup', h(async (req, res) => {
  const secret = process.env.CRON_SECRET || '';
  if (!secret || req.headers.authorization !== 'Bearer ' + secret) throw new HttpError(401, 'غير مصرح');
  lastAuto = ''; // force today's check even if a warm instance already ran
  res.json({ ok: true, ...(await autoBackup()) });
}));

// Catalog seed and versioned migrations (idempotent, settings-keyed). Lazy, once per cold start.
let catalogRan = false;
let catalogRunning = null;
async function ensureCatalog() {
  if (catalogRan) return;
  if (!catalogRunning) catalogRunning = require('./catalog').sync({ db, addDevices, move, recalcStock }).then(() => { catalogRan = true; }).catch(e => console.error('catalog sync failed', e.message)).finally(() => { catalogRunning = null; });
  await catalogRunning;
}

// ---------- public API ----------
const pub = express.Router();
wrapRoutes(pub);
pub.use((req, res, next) => { if (catalogRan) return next(); ensureCatalog().finally(() => next()); });
const pubProduct = (p, full) => {
  const ram = enterprise.ramOf(p) || RAM_BY_NAME[p.name] || null;
  const o = { id: p.id, name: p.name, brand: p.brand, category_id: p.category_id, category_name: p.category_name, price: p.price, old_price: p.old_price, image: p.image, condition: p.condition, warranty_months: p.warranty_months, is_new: p.is_new, featured: p.featured, in_stock: p.stock > 0, stock: Math.min(p.stock, 10), ram,
    colors: (p.colors || '').split(',').map(s => s.trim()).filter(Boolean), storages: (p.storages || '').split(',').map(s => s.trim()).filter(Boolean) };
  if (full) { o.description = p.description; o.description_en = p.description_en || null; o.tags = (p.tags || '').split(',').map(s => s.trim()).filter(Boolean); o.colors = (p.colors || '').split(',').map(s => s.trim()).filter(Boolean); o.storages = (p.storages || '').split(',').map(s => s.trim()).filter(Boolean);
    // curated bilingual content (server/content.js) is the source of truth for specs, features and usage
    const own = (() => { try { const a = JSON.parse(p.specs || '[]'); return Array.isArray(a) ? a.filter(x => x && x.k && String(x.v || '').trim()) : []; } catch (_) { return []; } })();
    const c = content(p.name);
    // the product's own specs (entered in the admin) win; the curated sheet only fills in when the product has none
    if (own.length) { o.specs = own.map(x => ({ k: x.k, v: x.v, k_ar: x.k })); o.features = null; o.usage = null; }
    else if (c) { o.specs = c.specs.map(x => ({ k: x.k, v: x.v, k_ar: LABEL_AR[x.k] || x.k })); o.features = c.features; o.usage = c.usage; }
    else { o.specs = []; o.features = null; o.usage = null; }
    // The ram column is authoritative for the specs sheet too.
    if (ram) {
      const isRamKey = x => /^(ram|memory|الرام|الذاكرة العشوائية)$/i.test(String(x.k || '').trim());
      if (o.specs.some(isRamKey)) o.specs = o.specs.map(x => (isRamKey(x) ? { ...x, k: 'RAM', v: ram, k_ar: 'الرام' } : x));
      else o.specs = [...o.specs, { k: 'RAM', v: ram, k_ar: 'الرام' }];
    }
    try { o.gallery = JSON.parse(p.gallery || '[]'); } catch (_) { o.gallery = []; } o.color_images = colorImages(p.name, p.image, o.colors);
    // admin per-color uploads are stored in the gallery column as "@c:<color>=<url>" entries and take precedence
    const adm = {}; o.gallery = o.gallery.filter(g => { const m = /^@c:([^=]+)=(.+)$/.exec(String(g)); if (m) { adm[m[1]] = m[2]; return false; } return true; });
    applyReal(o); Object.assign(o.color_images, adm); return o; }
  return applyReal(o);
};
// real visits only: the device is read from the actual user agent, the session id from the browser.
pub.post('/track', limit(600, 3600e3, { db: true }), h(async (req, res) => {
  const ua = String(req.headers['user-agent'] || '');
  if (analytics.isBot(ua)) return res.json({ ok: true, skipped: 'bot' });
  const path = str(req.body.path, 180) || '/';
  const pid = req.body.product_id ? int(req.body.product_id) : null;
  const sess = str(req.body.sid, 64);
  if (!sess) return res.json({ ok: true, skipped: true });
  const device = analytics.deviceOf(ua);
  // dedupe refresh: same session+path within 30s counts once
  const dup = await db.get("SELECT 1 FROM page_views WHERE session=? AND path=? AND created_at>=DATE_SUB(NOW(),INTERVAL 30 SECOND) LIMIT 1", analytics.hashSession(sess), path);
  if (!dup) await db.run('INSERT INTO page_views(path,product_id,session,lang,device) VALUES(?,?,?,?,?)', path, pid, analytics.hashSession(sess), req.body.lang === 'en' ? 'en' : 'ar', device);
  const brand = str(req.body.brand, 80) || null, model = str(req.body.model, 80) || null;
  await analytics.record(db, { event: 'page_view', path, product_id: pid, brand, model }, sess, ua).catch(() => {});
  if (pid) await analytics.record(db, { event: 'product_view', path, product_id: pid, brand, model }, sess, ua).catch(() => {});
  else if (model) await analytics.record(db, { event: 'model_view', path, brand, model }, sess, ua).catch(() => {});
  else if (brand || path.startsWith('/c/')) await analytics.record(db, { event: 'brand_view', path, brand: brand || path.split('/')[2] || null }, sess, ua).catch(() => {});
  res.json({ ok: true });
}));
// funnel events from the storefront (add_to_cart / checkout_start / search)
pub.post('/events', limit(600, 3600e3, { db: true }), h(async (req, res) => {
  const ua = String(req.headers['user-agent'] || '');
  const ev = analytics.cleanEvent(req.body);
  if (!ev) return res.json({ ok: true, skipped: 'invalid' });
  const r = await analytics.record(db, ev, str(req.body.sid, 64), ua).catch(() => ({ recorded: false }));
  res.json({ ok: true, recorded: !!r.recorded });
}));
pub.get('/settings', async (req, res) => res.json({ ...(await publicSettings()), branches: await db.all('SELECT id,name,address,phone,map_url,hours FROM branches WHERE active=1 ORDER BY id') }));
pub.get('/categories', async (req, res) => res.json(await db.all('SELECT c.id,c.name,c.slug,(SELECT COUNT(*) FROM products p WHERE p.category_id=c.id AND p.active=1) count FROM categories c WHERE c.active=1 ORDER BY c.sort,c.id')));
pub.get('/home', async (req, res) => {
  const base = 'SELECT p.*, c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.active=1 ';
  res.json({
    hero: await db.all("SELECT * FROM banners WHERE kind='hero' AND active=1 ORDER BY sort,id"),
    offers: await db.all("SELECT * FROM banners WHERE kind='offer' AND active=1 ORDER BY sort,id"),
    promos: await db.all("SELECT * FROM banners WHERE kind='promo' AND active=1 ORDER BY sort,id"),
    home_videos: await db.all("SELECT * FROM banners WHERE kind='home-video' AND active=1 AND video IS NOT NULL AND video<>'' ORDER BY sort,id"),
    offers_videos: await db.all("SELECT * FROM banners WHERE kind='offers-video' AND active=1 AND video IS NOT NULL AND video<>'' ORDER BY sort,id"),
    about_videos: await db.all("SELECT * FROM banners WHERE kind='about-video' AND active=1 AND video IS NOT NULL AND video<>'' ORDER BY sort,id"),
    featured: (await db.all(base + 'AND p.featured=1 ORDER BY p.id DESC LIMIT 12')).map(p => pubProduct(p)),
    newest: (await db.all(base + 'AND p.is_new=1 ORDER BY p.id DESC LIMIT 12')).map(p => pubProduct(p)),
    deals: (await db.all(base + 'AND p.price>0 AND p.old_price>p.price ORDER BY (p.old_price-p.price)/p.old_price DESC LIMIT 12')).map(p => pubProduct(p)),
  });
});
pub.get('/products', async (req, res) => {
  const q = req.query, w = ['p.active=1'], p = [];
  if (q.q) {
    const raw = String(q.q).slice(0, 60).trim();
    // Arabic-aware expansion shared with /search/suggest (enterprise.js):
    // ايفون/آيفون -> iphone+apple, سامسونج -> samsung, موبايل alone -> phones,
    // ة/ه + ي/ى + hamza normalised on both sides. The old exact-match alias
    // map missed anything beyond the bare brand word (ايفون 15 returned []).
    const clause = enterprise.buildSearchClause(raw, { name: 'p.name', brand: 'p.brand', category: 'c.name', slug: 'c.slug' });
    if (clause) { w.push(clause.sql); p.push(...clause.params); }
    else w.push('1=0');
    if (raw) db.run('INSERT INTO search_terms(term) VALUES(?)', raw.slice(0, 120)).catch(() => {});
  }
  if (q.category) { w.push('(c.slug=? OR c.id=?)'); p.push(String(q.category), int(q.category, -1)); }
  if (q.brand) { w.push('p.brand=?'); p.push(String(q.brand)); }
  if (q.condition) { w.push('p.`condition`=?'); p.push(String(q.condition)); }
  if (q.min) { w.push('p.price>=?'); p.push(num(q.min)); }
  if (q.max) { w.push('p.price<=?'); p.push(num(q.max)); }
  if (q.in_stock) w.push('p.stock>0');
  if (q.offers) w.push('p.price>0 AND p.old_price>p.price'); // price=0 = price-on-request, never a 100% deal
  // Phase 2 attribute filters: exact token match inside the comma lists
  // (colours/storages), or an active variant carrying that value. RAM matches
  // the products.ram column, with legacy specs JSON as a fallback.
  const likeEsc = s => String(s).replace(/[\\%_]/g, c => '\\' + c);
  const tokenMatch = (col, variantCol, value) => {
    const v = String(value).slice(0, 60).trim();
    w.push(`(CONCAT(',',REPLACE(REPLACE(LOWER(COALESCE(p.${col},'')),', ',','),' ,',','),',') LIKE CONCAT('%,',LOWER(?),',%') ESCAPE '\\\\'
      OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id=p.id AND v.active=1 AND LOWER(COALESCE(v.${variantCol},''))=LOWER(?)))`);
    p.push(likeEsc(v), v);
  };
  if (q.storage) tokenMatch('storages', 'storage', q.storage);
  if (q.color || q.colour) tokenMatch('colors', 'color', q.color || q.colour);
  if (q.ram) {
    const ram = require('./enterprise').normRam(q.ram);
    if (ram) {
      const gb = parseInt(ram, 10);
      w.push(`(p.ram=? OR LOWER(COALESCE(p.specs,'')) REGEXP ?)`);
      p.push(ram, `"k"[[:space:]]*:[[:space:]]*"(ram|memory|الرام|الذاكرة العشوائية)"[^}]*"v"[[:space:]]*:[[:space:]]*"[^"]*${gb}[[:space:]]*(gb|جيجا)`);
    }
  }
  const sort = { price_asc: 'p.price<=0, p.price ASC', price_desc: 'p.price DESC', newest: 'p.id DESC', name: 'p.name' }[q.sort] || 'p.featured DESC, p.id DESC'; // unpriced last when sorting low->high
  const lim = enterprise.clampLimit(q.limit, 24, 60), off = Math.max(int(q.offset, 0), 0);
  const from = `FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE ${w.join(' AND ')}`;
  // Model buttons: derived from every product matching the other filters, so
  // counts stay truthful; ?model=<key> then filters to that model only.
  const modelRows = await db.all(`SELECT p.name, p.brand, c.name category_name, c.slug category_slug ${from}`, ...p);
  const models = enterprise.modelsFromProducts(modelRows);
  const model = q.model ? String(q.model).slice(0, 80) : '';
  let total, rows;
  if (model) {
    const all = await db.all(`SELECT p.*, c.name category_name, c.slug category_slug ${from} ORDER BY ${sort} LIMIT 2000`, ...p);
    const filtered = all.filter(r => enterprise.modelOf(r).key === model);
    total = filtered.length;
    rows = filtered.slice(off, off + lim);
  } else {
    total = (await db.get(`SELECT COUNT(*) n ${from}`, ...p)).n;
    rows = await db.all(`SELECT p.*, c.name category_name ${from} ORDER BY ${sort} LIMIT ${lim} OFFSET ${off}`, ...p);
  }
  const brands = (await db.all("SELECT DISTINCT brand FROM products WHERE active=1 AND brand IS NOT NULL AND brand<>'' ORDER BY brand")).map(r => r.brand);
  // Facets for the filter UI: every storage/colour/RAM present on active
  // products (ram column or legacy specs) or their active variants.
  const facetRows = await db.all(`SELECT DISTINCT colors, storages, specs, ram FROM products WHERE active=1
    UNION ALL SELECT color, storage, NULL, NULL FROM product_variants WHERE active=1`);
  const facets = require('./enterprise').facetsFromProducts(facetRows);
  res.json({ total, items: rows.map(r => pubProduct(r)), brands, facets, models });
});
pub.get('/products/:id', h(async (req, res) => {
  const p = await db.get('SELECT p.*, c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.id=? AND p.active=1', id(req.params.id)); if (!p) throw new HttpError(404, 'المنتج غير موجود');
  const rel = (await db.all('SELECT p.*, c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.active=1 AND p.category_id <=> ? AND p.id<>? ORDER BY p.featured DESC, RAND() LIMIT 4', p.category_id, p.id)).map(r => pubProduct(r));
  res.json({ ...pubProduct(p, true), related: rel });
}));
pub.get('/pages/:slug', h(async (req, res) => { const p = await db.get('SELECT slug,title,content FROM pages WHERE slug=? AND active=1', String(req.params.slug)); if (!p) throw new HttpError(404, 'الصفحة غير موجودة'); res.json(p); }));
pub.get('/pages', async (req, res) => res.json(await db.all('SELECT slug,title FROM pages WHERE active=1 ORDER BY id')));
// SEO: one sitemap with every public page and product, each with its ar/en alternates.
pub.get('/sitemap.xml', async (req, res) => {
  const base = 'https://zstore-wine.vercel.app', urls = [];
  const add = (path, pri, freq) => urls.push({ path, pri, freq });
  add('/', '1.0', 'daily'); add('/products', '0.9', 'daily'); add('/offers', '0.8', 'weekly');
  add('/brands', '0.6', 'weekly'); add('/trade-in', '0.7', 'weekly'); add('/repair', '0.6', 'monthly'); add('/warranty', '0.6', 'monthly'); add('/contact', '0.6', 'monthly');
  try {
    for (const c of await db.all('SELECT slug FROM categories ORDER BY id')) add('/c/' + c.slug, '0.7', 'weekly');
    for (const g of await db.all('SELECT slug FROM pages WHERE active=1 ORDER BY id')) add('/page/' + g.slug, '0.5', 'monthly');
    for (const r of await db.all('SELECT id FROM products WHERE active=1 ORDER BY id')) add('/product/' + r.id, '0.6', 'weekly');
  } catch (e) { console.error('sitemap', e.message); }
  const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = urls.map(u => {
    const loc = esc(base + u.path), en = esc(base + u.path + '?lang=en');
    return '  <url>\n    <loc>' + loc + '</loc>\n' +
      '    <xhtml:link rel="alternate" hreflang="ar" href="' + loc + '"/>\n' +
      '    <xhtml:link rel="alternate" hreflang="en" href="' + en + '"/>\n' +
      '    <xhtml:link rel="alternate" hreflang="x-default" href="' + loc + '"/>\n' +
      '    <changefreq>' + u.freq + '</changefreq>\n    <priority>' + u.pri + '</priority>\n  </url>';
  }).join('\n');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  res.send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + body + '\n</urlset>');
});
// ---------- customer accounts (storefront) ----------
const CUST_COOKIE = 'zs_cust', CUST_TTL = 30 * 24 * 3600e3;
const normPhone = v => { let d = String(v || '').replace(/[^\d+]/g, ''); if (d.startsWith('+')) d = d.slice(1); if (d.startsWith('0020')) d = d.slice(4); if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2); return d; };
const validPhone = d => /^\d{8,15}$/.test(d);
const custSecure = req => process.env.NODE_ENV === 'production' || req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
const custIssue = (req, res, a) => res.setHeader('Set-Cookie', `${CUST_COOKIE}=${encodeURIComponent(auth.sign({ aid: a.id, tv: Number(a.token_version || 0), exp: Date.now() + CUST_TTL }))}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${CUST_TTL / 1000}${custSecure(req) ? '; Secure' : ''}`);
const custClear = (req, res) => res.setHeader('Set-Cookie', `${CUST_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${custSecure(req) ? '; Secure' : ''}`);
async function custAttach(req, _res, next) {
  try {
    const p = auth.unsign(auth.cookies(req)[CUST_COOKIE]);
    if (p && p.aid) { const a = await db.get('SELECT id,name,phone,address,email,photo,token_version FROM accounts WHERE id=?', int(p.aid)); if (a && auth.tokenVersionOk(p, a)) req.customer = a; }
    next();
  } catch (e) { next(e); }
}
const custOut = a => ({ id: a.id, name: a.name, phone: a.phone, address: a.address || '', email: a.email || '', photo: a.photo || '' });
// every storefront account is mirrored into the admin's customers list (matched by phone, never duplicated)
async function ensureCustomer(a) {
  const cur = await db.get('SELECT customer_id FROM accounts WHERE id=?', a.id);
  if (cur && cur.customer_id && await db.get('SELECT 1 FROM customers WHERE id=?', cur.customer_id)) return cur.customer_id;
  const ph = normPhone(a.phone);
  let c = await db.get("SELECT id,address FROM customers WHERE REPLACE(REPLACE(phone,' ',''),'-','')=? ORDER BY id LIMIT 1", ph);
  let cid;
  if (c) { cid = c.id; if (!c.address && a.address) await db.run('UPDATE customers SET address=? WHERE id=?', a.address, cid); }
  else cid = (await db.run('INSERT INTO customers(name,phone,address,notes) VALUES(?,?,?,?)', a.name, ph, a.address || null, 'حساب من الموقع')).insertId;
  await db.run('UPDATE accounts SET customer_id=? WHERE id=?', cid, a.id);
  return cid;
}
const noStore = (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); };
pub.post('/account/register', noStore, limit(10, 3600e3, { db: true }), h(async (req, res) => {
  const b = req.body || {}, name = str(b.name, 100), phone = normPhone(b.phone), password = String(b.password || ''), address = str(b.address, 300) || null;
  if (!name || name.length < 2) throw bad('الاسم مطلوب');
  if (!validPhone(phone)) throw bad('رقم هاتف صحيح مطلوب');
  if (password.length < 8 || password.length > 100) throw bad('كلمة المرور من 8 إلى 100 حرف');
  if (await db.get('SELECT 1 FROM accounts WHERE phone=?', phone)) throw new HttpError(409, 'هذا الرقم مسجّل بالفعل، سجّل الدخول');
  const r = await db.run('INSERT INTO accounts(name,phone,pass_hash,address,last_login) VALUES(?,?,?,?,NOW())', name, phone, auth.hash(password), address);
  const a = { id: r.insertId, name, phone, address }; try { await ensureCustomer(a); } catch (e) { console.error('ensureCustomer', e.message); } custIssue(req, res, a); res.json({ account: custOut(a) });
}));
pub.post('/account/login', noStore, limit(30, 3600e3, { db: true }), h(async (req, res) => {
  const phone = normPhone(req.body && req.body.phone), password = String((req.body && req.body.password) || '');
  // Key on req.ip only (trust proxy is set): raw x-forwarded-for is
  // client-rotatable and would bypass the per-phone lockout.
  const key = 'cust:' + phone + ':' + (req.ip || '');
  if (await auth.tooMany(key)) throw new HttpError(429, 'محاولات كثيرة، جرّب بعد 15 دقيقة');
  const a = validPhone(phone) ? await db.get('SELECT * FROM accounts WHERE phone=?', phone) : null;
  const okPw = a ? auth.verify(password, a.pass_hash) : auth.verifyDummy(password);
  if (!okPw) { await auth.fail(key); throw new HttpError(401, 'رقم الهاتف أو كلمة المرور غير صحيحة'); }
  await auth.ok(key); await db.run('UPDATE accounts SET last_login=NOW() WHERE id=?', a.id); custIssue(req, res, a); res.json({ account: custOut(a) });
}));
// logout revokes every customer session for the account (token_version)
pub.post('/account/logout', noStore, custAttach, h(async (req, res) => {
  if (req.customer) await auth.revokeSessions('accounts', req.customer.id);
  custClear(req, res); res.json({ ok: true });
}));
pub.get('/account/me', noStore, custAttach, h(async (req, res) => {
  if (!req.customer) return res.json({ account: null, orders: [], loyalty: { balance: 0 } });
  const rows = await db.all('SELECT id,code,subtotal,discount,offer_title,offer_discount,coupon_discount,loyalty_points,loyalty_discount,delivery_fee,coupon_code,total,status,payment_method,address,note,items,created_at FROM orders WHERE account_id=? ORDER BY id DESC LIMIT 100', req.customer.id);
  const bal = await db.get('SELECT COALESCE(SUM(points),0) balance FROM loyalty_ledger WHERE account_id=? OR phone=?', req.customer.id, normPhone(req.customer.phone));
  res.json({
    account: custOut(req.customer),
    loyalty: {
      balance: Number(bal.balance || 0), points_per_100_egp: 1,
      redeem: enterprise.loyaltySettings({
        loyalty_redeem_enabled: await db.setting('loyalty_redeem_enabled', undefined),
        loyalty_point_value: await db.setting('loyalty_point_value', undefined),
        loyalty_max_redeem_percent: await db.setting('loyalty_max_redeem_percent', undefined),
      }).loyalty,
    },
    orders: rows.map(r => { let items = []; try { items = JSON.parse(r.items); } catch (_) {} return { ...r, items }; }),
  });
}));
pub.put('/account/me', noStore, custAttach, limit(30, 3600e3, { db: true }), h(async (req, res) => {
  if (!req.customer) throw new HttpError(401, 'سجّل الدخول أولاً');
  const b = req.body || {};
  const name = b.name === undefined ? req.customer.name : str(b.name, 100);
  const address = b.address === undefined ? req.customer.address : (str(b.address, 300) || null);
  const email = b.email === undefined ? (req.customer.email || null) : (str(b.email, 160) || null);
  const photo = b.photo === undefined ? (req.customer.photo || null) : (b.photo === null || b.photo === '' ? null : String(b.photo));
  if (!name || name.length < 2) throw bad('الاسم مطلوب');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw bad('البريد الإلكتروني غير صحيح');
  if (photo) {
    const pm = /^data:(image\/(png|jpe?g|webp));base64,([A-Za-z0-9+/=]+)$/.exec(photo);
    if (!pm || photo.length > 400000 || !guards.declaredMatches(Buffer.from(pm[3], 'base64'), pm[1]))
      throw bad('الصورة كبيرة أو غير مدعومة');
  }
  await db.run('UPDATE accounts SET name=?, address=?, email=?, photo=? WHERE id=?', name, address, email, photo, req.customer.id);
  try { const cid = await ensureCustomer({ ...req.customer, name, address }); await db.run('UPDATE customers SET name=?, address=? WHERE id=?', name, address, cid); } catch (e) { console.error('customer sync', e.message); }
  res.json({ account: custOut({ ...req.customer, name, address, email, photo }) });
}));
pub.post('/orders', noStore, custAttach, limit(Number(process.env.ORDER_RATE_LIMIT) || 8, 3600e3, { db: true }), h(async (req, res) => {
  // the store UI asks customers to sign in first; the API still accepts a guest order so a partial deploy can never break ordering
  const b = req.body, name = str(b.name, 100), phone = str(b.phone, 30);
  if (!name || !/^[0-9+\s-]{8,20}$/.test(phone || '')) throw bad('الاسم ورقم هاتف صحيح مطلوبان');
  const items = Array.isArray(b.items) ? b.items.slice(0, 30) : []; if (!items.length) throw bad('السلة فارغة');
  const pickup = b.delivery === 'pickup', branchName = str(b.branch, 80);
  if (pickup) { if (!branchName) throw bad('اختر الفرع للاستلام'); }
  else if (!str(b.address, 300)) throw bad('العنوان مطلوب للتوصيل');
  // Payment method is required and must be one the shop actually offers
  // (the checkout UI enforces the same; empty used to slip through the API).
  const paymentMethod = str(b.payment_method, 40);
  if (!paymentMethod) throw bad('اختر طريقة الدفع');
  const offeredMethods = (await publicSettings()).payment_methods;
  if (Array.isArray(offeredMethods) && offeredMethods.length && !offeredMethods.includes(paymentMethod))
    throw bad('طريقة دفع غير متاحة، اختر من طرق الدفع المتاحة');
  const redeemRequested = int(b.redeem_points != null ? b.redeem_points : b.loyalty_points, 0);
  if (redeemRequested < 0) throw bad('عدد نقاط غير صالح');
  // Points are money: only the signed-in account holder may spend them.
  if (redeemRequested > 0 && !req.customer) throw bad('سجّل الدخول أولاً لاستبدال نقاط الولاء');
  const out = await db.tx(async () => {
    // Lines are priced from the DB only. A variant_id must belong to the
    // product and be active; its price/colour/storage override anything the
    // client sent. Stock is checked cumulatively per product and per
    // variant (duplicate lines aggregated) against rows locked in sorted
    // order (products, then variants - the global lock order), so the
    // availability check is consistent with concurrent POS sales.
    // NOTE (documented model): orders do NOT reserve/decrement stock -
    // that happens at POS invoicing, and IMEI devices are only allocated
    // then, so a reservation here would double-count. This is an
    // availability gate at order time, re-checked as a warning at
    // confirmation (orderStockWarning); the hard gate is the conditional
    // decrement in createSale, which can never oversell.
    const lockIds = [...new Set(items.map(it => int(it.product_id)).filter(x => x > 0))].sort((a, b2) => a - b2);
    const lockedProducts = new Map((lockIds.length
      ? await db.all(`SELECT * FROM products WHERE id IN (${lockIds.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`, ...lockIds)
      : []).map(r => [Number(r.id), r]));
    const lockVids = [...new Set(items.map(it => int(it.variant_id, 0)).filter(x => x > 0))].sort((a, b2) => a - b2);
    const lockedVariants = new Map((lockVids.length
      ? await db.all(`SELECT * FROM product_variants WHERE id IN (${lockVids.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`, ...lockVids)
      : []).map(r => [Number(r.id), r]));
    const lines = [], productRows = [], variantRows = [];
    const prodQty = new Map(), varQty = new Map();
    for (const it of items) {
      const p = lockedProducts.get(int(it.product_id));
      if (!p || !p.active) throw bad('منتج غير متاح');
      const qty = Math.min(Math.max(int(it.qty, 1), 1), 20);
      prodQty.set(p.id, (prodQty.get(p.id) || 0) + qty);
      if (p.stock < prodQty.get(p.id)) throw bad(`الكمية المطلوبة غير متاحة: ${p.name}`);
      if (!productRows.some(x => x.id === p.id)) productRows.push({ id: p.id, name: p.name, brand: p.brand, category_id: p.category_id, price: p.price });
      const vid = int(it.variant_id, 0);
      if (vid > 0) {
        const v = lockedVariants.get(vid);
        if (!v || Number(v.product_id) !== Number(p.id) || !v.active) throw bad(`المتغير المختار غير متاح لهذا المنتج: ${p.name}`);
        varQty.set(v.id, (varQty.get(v.id) || 0) + qty);
        if (Number(v.stock) < varQty.get(v.id)) throw bad(`الكمية المطلوبة غير متاحة لهذا المتغير: ${p.name}${v.storage ? ' ' + v.storage : ''}${v.color ? ' ' + v.color : ''}`);
        if (!variantRows.some(x => x.id === v.id)) variantRows.push(v);
        const vPrice = v.price == null ? Number(p.price) : Number(v.price);
        if (!(vPrice > 0)) throw bad(`سعر ${p.name} يُحدد من المحل، فلا يمكن طلبه أونلاين — تواصل معنا لمعرفة السعر`);
        lines.push({
          product_id: p.id, name: p.name, qty,
          price: vPrice,
          color: v.color || str(it.color, 40), storage: v.storage || str(it.storage, 40),
          variant_id: v.id, variant_sku: v.sku || null,
        });
      } else {
        // price<=0 = «السعر يُحدد من المحل»: never orderable online at 0 EGP.
        if (!(Number(p.price) > 0)) throw bad(`سعر ${p.name} يُحدد من المحل، فلا يمكن طلبه أونلاين — تواصل معنا لمعرفة السعر`);
        lines.push({ product_id: p.id, name: p.name, qty, price: p.price, color: str(it.color, 40), storage: str(it.storage, 40), variant_id: null });
      }
    }
    // Offers auto-apply (best single active offer), the coupon stacks on the
    // post-offer amount, then loyalty points redeem on what is left - see
    // stacking rules in server/enterprise.js. Everything is revalidated
    // here, inside the transaction, against DB prices; client totals are
    // never trusted. Usage counts below are COMMITTED usage only (confirmed/
    // completed orders): a pending order consumes no offer/coupon use and
    // earns no loyalty points (audit H1) - that is applied, with limits
    // re-checked under row locks, by applyOrderBenefits at confirmation.
    const offers = await db.all(`SELECT * FROM offers WHERE active=1
      AND (starts_at IS NULL OR starts_at<=NOW()) AND (ends_at IS NULL OR ends_at>=NOW())
      AND (usage_limit IS NULL OR usage_limit<=0 OR used_count<usage_limit)
      ORDER BY priority DESC, id DESC LIMIT 100`);
    let coupon = null, couponCtx = {};
    const couponCode = str(b.coupon_code, 60);
    if (couponCode) {
      coupon = await db.get('SELECT * FROM coupons WHERE code=? FOR UPDATE', couponCode.toUpperCase());
      if (!coupon) throw bad('كود الخصم غير صحيح');
      couponCtx = {
        coupon_used_count: Number((await db.get('SELECT COUNT(*) c FROM coupon_redemptions WHERE coupon_id=?', coupon.id)).c || 0),
        coupon_phone_used: Number((await db.get('SELECT COUNT(*) c FROM coupon_redemptions WHERE coupon_id=? AND phone=?', coupon.id, normPhone(phone))).c || 0),
      };
    }
    // Lock the account row so two simultaneous checkouts cannot spend the
    // same points twice; the balance is then read inside the transaction.
    let customerId = null, loyaltyBalance = null;
    if (req.customer) {
      const acct = await db.get('SELECT id,phone,customer_id FROM accounts WHERE id=? FOR UPDATE', req.customer.id);
      customerId = acct ? acct.customer_id : null;
      loyaltyBalance = Number((await db.get('SELECT COALESCE(SUM(points),0) s FROM loyalty_ledger WHERE account_id=? OR phone=?',
        req.customer.id, normPhone(req.customer.phone))).s || 0);
    }
    const quote = enterprise.checkoutQuote(lines, productRows, {
      offers, coupon, ...couponCtx, delivery: !pickup, variants: variantRows,
      delivery_fee: num(await db.setting('delivery_fee', '0')),
      free_delivery_over: num(await db.setting('free_delivery_over', '0')),
      loyalty_points: redeemRequested, loyalty_balance: loyaltyBalance,
      loyalty_settings: {
        loyalty_redeem_enabled: await db.setting('loyalty_redeem_enabled', undefined),
        loyalty_point_value: await db.setting('loyalty_point_value', undefined),
        loyalty_max_redeem_percent: await db.setting('loyalty_max_redeem_percent', undefined),
      },
    });
    if (coupon && quote.coupon_error) throw bad(quote.coupon_error);
    if (quote.loyalty_error) throw bad(quote.loyalty_error);
    if (quote.unpriced_lines) throw bad('فيه منتج سعره يُحدد من المحل في السلة، شيله وتواصل معنا لمعرفة سعره');
    if (quote.invalid_lines) throw bad('متغير غير متاح في السلة، حدّث الصفحة وحاول تاني');
    const addr = pickup ? 'استلام من الفرع: ' + branchName : str(b.address, 300);
    const note = (pickup ? '[استلام من الفرع] ' : '[توصيل للعنوان] ') + str(b.note, 500);
    const r = await db.run('INSERT INTO orders(name,phone,address,note,items,subtotal,discount,offer_id,offer_title,offer_discount,coupon_discount,loyalty_points,loyalty_discount,delivery_fee,coupon_code,total,payment_method,account_id,usage_counted) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)',
      name, phone, addr, note, JSON.stringify(lines), quote.subtotal, quote.discount,
      quote.offer ? quote.offer.id : null, quote.offer ? quote.offer.title : null, quote.offer_discount, quote.coupon_discount,
      quote.loyalty_points, quote.loyalty_discount,
      quote.delivery_fee, quote.coupon_code, quote.total, paymentMethod, req.customer ? req.customer.id : null);
    const oid = r.insertId, code = 'ORD-' + String(oid).padStart(5, '0'); await db.run('UPDATE orders SET code=? WHERE id=?', code, oid);
    // No offer/coupon usage and no loyalty earn yet: the order is pending
    // and (for guests) the phone is unverified. applyOrderBenefits counts
    // them at confirmation/completion and reverses them on cancel.
    // The redemption debit IS taken now as a hold (signed-in only, account
    // row locked above) so the same points cannot fund two pending orders;
    // cancelling restores it.
    if (quote.loyalty_points > 0)
      await db.run('INSERT INTO loyalty_ledger(account_id,customer_id,phone,points,reason,order_id) VALUES(?,?,?,?,?,?)',
        req.customer.id, customerId, normPhone(req.customer.phone) || null, -quote.loyalty_points, 'redeem order ' + code, oid);
    const points = enterprise.loyaltyPoints(quote.total); // earned on confirmation, reported as pending earn
    const eventNote = 'طلب جديد' + (quote.offer ? ' - عرض: ' + quote.offer.title : '') + (quote.coupon_code ? ' - كوبون ' + quote.coupon_code : '')
      + (quote.loyalty_points > 0 ? ' - استبدال ' + quote.loyalty_points + ' نقطة ولاء' : '');
    await db.run('INSERT INTO order_events(order_id,status,note) VALUES(?,?,?)', oid, 'pending', eventNote);
    return {
      id: oid, code, subtotal: quote.subtotal, discount: quote.discount,
      offer: quote.offer, offer_discount: quote.offer_discount,
      coupon_code: quote.coupon_code, coupon_discount: quote.coupon_discount,
      loyalty_points_redeemed: quote.loyalty_points, loyalty_discount: quote.loyalty_discount,
      loyalty_balance: loyaltyBalance == null ? null : loyaltyBalance - quote.loyalty_points,
      delivery_fee: quote.delivery_fee, total: quote.total,
      loyalty_points_earned: points, items: lines,
    };
  });
  analytics.record(db, { event: 'order', path: '/cart', value: out.total }, str(req.body.sid, 64) || ('order-' + out.id), String(req.headers['user-agent'] || 'Mozilla')).catch(() => {});
  res.json(out);
}));
pub.post('/contact', limit(6, 3600e3, { db: true }), h(async (req, res) => {
  const name = str(req.body.name, 100), body = str(req.body.body, 2000), phone = str(req.body.phone, 30);
  if (!name || !body) throw bad('الاسم والرسالة مطلوبان');
  await db.run('INSERT INTO messages(kind,name,phone,body) VALUES(?,?,?,?)', ['contact', 'repair', 'warranty'].includes(req.body.kind) ? req.body.kind : 'contact', name, phone, body); res.json({ ok: true });
}));
pub.post('/repairs/request', limit(6, 3600e3, { db: true }), h(async (req, res) => {
  const b = req.body || {}, name = str(b.name, 100), phone = str(b.phone, 30), device = str(b.device, 100);
  if (!name || !phone || !device) throw bad('الاسم والهاتف ونوع الجهاز مطلوبة');
  if (!/^[0-9+\s-]{7,20}$/.test(phone)) throw bad('رقم الهاتف غير صالح');
  const imei = cleanImei(b.imei), cust = await customerFor(name, phone, 'طلب صيانة من الموقع');
  const r = await db.run("INSERT INTO repairs(customer_id,customer_name,phone,device,imei,issue,notes) VALUES(?,?,?,?,?,?,?)", cust, name, phone, device, imei, str(b.issue, 500), 'طلب من الموقع');
  const code = svcCode(r.insertId); await db.run('UPDATE repairs SET code=? WHERE id=?', code, r.insertId);
  await db.run('INSERT INTO messages(kind,name,phone,body) VALUES(?,?,?,?)', 'repair', name, phone, 'طلب صيانة ' + code + ': ' + device + (b.issue ? ' - ' + str(b.issue, 300) : ''));
  res.json({ code });
}));
pub.post('/repairs/track', limit(20, 3600e3, { db: true }), h(async (req, res) => {
  const key = String(req.body.code || '').replace(/[\s]/g, '').toUpperCase();
  const r = await db.get('SELECT code,device,status,price,paid,created_at,updated_at FROM repairs WHERE (code=? OR (imei IS NOT NULL AND imei=?)) AND phone=?', key, key, String(req.body.phone || '').trim());
  if (!r) throw new HttpError(404, 'لم يتم العثور على طلب بهذه البيانات'); res.json(r);
}));
// IMEI warranty lookup: per-IP throttle, minimal data out, every lookup notifies the shop.
const WAR_HITS = new Map();
function warAllow(ip) {
  const now = Date.now(), win = 10 * 60e3;
  const arr = (WAR_HITS.get(ip) || []).filter(t => now - t < win);
  arr.push(now); WAR_HITS.set(ip, arr);
  if (WAR_HITS.size > 3000) WAR_HITS.clear();
  return arr.length <= 8;
}
pub.post('/warranty/check', h(async (req, res) => {
  const im = String(req.body.imei || '').replace(/\D/g, '');
  if (im.length < 14 || im.length > 17) throw bad('رقم IMEI غير صحيح (من 14 إلى 17 رقم)');
  const ip = req.ip || 'na'; // req.ip honours trust-proxy; raw x-forwarded-for is spoofable
  if (!warAllow(ip)) throw new HttpError(429, 'محاولات كثيرة، جرّب تاني بعد شوية');
  let row = await db.get("SELECT i.name, i.imei, i.price, i.warranty_months, s.created_at, s.invoice_no FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE i.imei=? AND s.status='completed' ORDER BY s.id DESC LIMIT 1", im);
  if (!row) {
    const d = await db.get("SELECT d.imei, p.name, p.price, p.warranty_months, pu.created_at FROM devices d JOIN products p ON p.id=d.product_id LEFT JOIN purchases pu ON pu.id=d.purchase_id WHERE d.imei=? LIMIT 1", im);
    if (d) row = { name: d.name, imei: d.imei, price: d.price, warranty_months: d.warranty_months, created_at: d.created_at, invoice_no: null };
  }
  try {
    await db.run("INSERT INTO messages(name,phone,kind,body,status,created_at) VALUES(?,?,?,?,'new',?)",
      'استعلام ضمان', null, 'warranty', ('IMEI ' + im + (row ? ' — ' + row.name : ' — غير موجود في السجلات')).slice(0, 300), nowStr());
  } catch (_) { /* notification is best-effort, never blocks the lookup */ }
  if (!row || !row.created_at) throw new HttpError(404, 'الرقم ده مش مسجل عندنا، كلّمنا للتأكد');
  const start = new Date(String(row.created_at).replace(' ', 'T'));
  const months = Number(row.warranty_months || 0);
  const end = new Date(start); end.setMonth(end.getMonth() + months);
  const now = new Date();
  const left = Math.max(0, Math.ceil((end - now) / (30.44 * 24 * 3600e3)));
  res.json({
    name: row.name, imei: im, sold_at: String(row.created_at).slice(0, 10),
    warranty_months: months, ends_at: end.toLocaleDateString('sv-SE'),
    months_remaining: left, active: end >= now,
    price: row.price == null ? null : Number(row.price),
    invoice: row.invoice_no ? String(row.invoice_no).slice(-4).padStart(6, '*') : null,
    policy: await db.setting('warranty_policy')
  });
}));
// ---------- community chat (storefront <-> admin inbox) ----------
require('./chat').mount({ app, pub, h, P, log, limit, int, id, bad, HttpError, str });
// ---------- enterprise: offers/coupons/reviews/sections/bulk/export ----------
require('./enterprise').mount({ app, pub, db, P, h, limit, log, HttpError, bad, str, int, id, prodPrepare, PCOLS, norm, auth, custAttach, noStore });

app.use('/api/public', (req, res, next) => {
  if (req.method === 'GET' && /^\/chat/.test(req.path)) return res.setHeader('Cache-Control', 'private, no-store'), next();
  if (req.method === 'GET' && /^\/(home|categories|settings|pages)/.test(req.path)) res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=60, stale-while-revalidate=60');
  else if (req.method === 'GET' && req.path.startsWith('/products')) res.setHeader('Cache-Control', 'public, max-age=10, s-maxage=30, stale-while-revalidate=60');
  next();
}, pub);

app.use('/api', async (req, res) => res.status(404).json({ error: 'غير موجود' }));

// ---------- static (local / single-process mode; on Vercel the React apps are served by their own projects) ----------
const adminDist = path.join(ROOT, 'apps', 'admin', 'dist'), storeDist = path.join(ROOT, 'apps', 'store', 'dist');
if (fs.existsSync(adminDist)) { app.use('/admin', express.static(adminDist)); app.get('/admin/*', (req, res) => res.sendFile(path.join(adminDist, 'index.html'))); }
if (fs.existsSync(storeDist)) { app.use(express.static(storeDist)); app.get('*', (req, res) => res.sendFile(path.join(storeDist, 'index.html'))); }
else app.get('/', (req, res) => res.json({ name: 'Z.STORE API', docs: '/api/public/settings' }));

app.use((err, req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'الحجم كبير جداً' });
  if (err instanceof SyntaxError && err.status === 400) return res.status(400).json({ error: 'JSON غير صالح' });
  console.error(err); res.status(500).json({ error: 'خطأ داخلي في الخادم' });
});

// ---------- bootstrap ----------
/* One-time reconciliation for the order-benefits security model: orders
 * created before it counted offer/coupon usage and credited loyalty earn
 * while still pending (usage_counted defaults to 1 for those rows). Free
 * the usage held by pending/cancelled orders, drop orphan redemptions
 * left by deleted cancelled orders, and reconcile every order's loyalty
 * ledger net to the desired net for its status. Idempotent via a settings
 * flag inserted inside the same transaction (a failed run rolls the flag
 * back and retries on next boot; concurrent boots serialise on the flag
 * row). Confirmed/completed orders keep their counted usage and earn. */
async function reconcileOrderBenefitsV2() {
  await db.tx(async () => {
    const flag = await db.run("INSERT IGNORE INTO settings(k,v) VALUES('order_benefits_v2',?)", new Date().toISOString());
    if (!flag.affectedRows) return;
    for (const r of await db.all(`SELECT offer_id, COUNT(*) c FROM orders
        WHERE usage_counted=1 AND status IN ('pending','cancelled') AND offer_id IS NOT NULL GROUP BY offer_id`))
      await db.run('UPDATE offers SET used_count=GREATEST(used_count-?,0) WHERE id=?', Number(r.c), r.offer_id);
    for (const r of await db.all(`SELECT cr.coupon_id, COUNT(*) c FROM coupon_redemptions cr
        JOIN orders o ON o.id=cr.order_id
        WHERE o.usage_counted=1 AND o.status IN ('pending','cancelled') GROUP BY cr.coupon_id`))
      await db.run('UPDATE coupons SET used_count=GREATEST(used_count-?,0) WHERE id=?', Number(r.c), r.coupon_id);
    for (const r of await db.all(`SELECT coupon_code, COUNT(*) c FROM orders o
        WHERE o.usage_counted=1 AND o.status IN ('pending','cancelled') AND o.coupon_code IS NOT NULL AND o.coupon_discount>0
          AND NOT EXISTS (SELECT 1 FROM coupon_redemptions cr WHERE cr.order_id=o.id) GROUP BY coupon_code`))
      await db.run('UPDATE coupons SET used_count=GREATEST(used_count-?,0) WHERE code=?', Number(r.c), String(r.coupon_code).toUpperCase());
    for (const r of await db.all('SELECT coupon_id, COUNT(*) c FROM coupon_redemptions WHERE order_id IS NULL GROUP BY coupon_id'))
      await db.run('UPDATE coupons SET used_count=GREATEST(used_count-?,0) WHERE id=?', Number(r.c), r.coupon_id);
    await db.run(`DELETE cr FROM coupon_redemptions cr JOIN orders o ON o.id=cr.order_id
      WHERE o.usage_counted=1 AND o.status IN ('pending','cancelled')`);
    await db.run('DELETE FROM coupon_redemptions WHERE order_id IS NULL');
    await db.run("UPDATE orders SET usage_counted=0 WHERE usage_counted=1 AND status IN ('pending','cancelled')");
    for (const o of await db.all('SELECT id,code,total,loyalty_points,account_id,phone,status FROM orders')) {
      const net = Number((await db.get('SELECT COALESCE(SUM(points),0) s FROM loyalty_ledger WHERE order_id=?', o.id)).s || 0);
      const delta = enterprise.loyaltyDesiredNet(o.status, o.loyalty_points, enterprise.loyaltyPoints(o.total)) - net;
      if (!delta) continue;
      let customerId = null;
      if (o.account_id) { const a = await db.get('SELECT customer_id FROM accounts WHERE id=?', o.account_id); customerId = a ? a.customer_id : null; }
      await db.run('INSERT INTO loyalty_ledger(account_id,customer_id,phone,points,reason,order_id) VALUES(?,?,?,?,?,?)',
        o.account_id || null, customerId, normPhone(o.phone) || null, delta, 'order_benefits_v2 ' + (o.code || o.id), o.id);
    }
  });
}

/* One-time admin password recovery: if ZSTORE_ADMIN_RESET_PASSWORD is set
 * in the API deployment environment, apply it to ZSTORE_ADMIN_RESET_USER
 * (default "admin") on boot - creating the admin if missing, reactivating
 * and promoting it if needed, revoking its sessions and clearing its login
 * lockout. Idempotent: once the stored hash matches, later boots are a
 * no-op, so a forgotten env var cannot keep logging the admin out - but it
 * must still be removed after use (see docs/DEPLOYMENT.md). Runs on every
 * boot, including the bootstrapped fast path below, because changing
 * ZSTORE_ADMIN_PASSWORD alone never updates an existing account. */
async function applyAdminReset() {
  const plan = auth.adminResetFromEnv();
  if (!plan) return;
  if (plan.error) { console.error('[admin-reset] NOT applied: ' + plan.error + '. Fix the env vars in the API project and redeploy.'); return; }
  const u = await db.get('SELECT id,username,role,active,pass_hash FROM users WHERE username=?', plan.username);
  if (!auth.adminResetNeeded(u, plan.password)) {
    console.log('[admin-reset] already applied for user "' + plan.username + '"; remove ZSTORE_ADMIN_RESET_PASSWORD and ZSTORE_ADMIN_RESET_USER from the API env and redeploy.');
    return;
  }
  let id;
  if (u) {
    await db.run("UPDATE users SET pass_hash=?, role='admin', active=1, token_version=token_version+1 WHERE id=?", auth.hash(plan.password), u.id);
    id = u.id;
  } else {
    const r = await db.run('INSERT INTO users(username,name,pass_hash,role,active) VALUES(?,?,?,?,1)', plan.username, 'محمد زعويل', auth.hash(plan.password), 'admin');
    id = r.insertId;
  }
  // clear any login lockout for this username so the new password works now
  try { await db.run("DELETE FROM rate_limits WHERE k LIKE ?", 'fail:%|' + plan.username.replace(/[%_\\]/g, '\\$&').toLowerCase()); } catch (_) {}
  try { await db.run('INSERT INTO activity_logs(user_id,username,action,entity,entity_id,detail,ip) VALUES(?,?,?,?,?,?,?)', id, plan.username, 'admin_password_reset_env', 'user', String(id), u ? 'reset via deployment env' : 'admin created via deployment env', null); } catch (_) {}
  console.log('[admin-reset] ' + (u ? 'password reset' : 'admin created') + ' for user "' + plan.username + '"; sessions revoked. Log in, then REMOVE ZSTORE_ADMIN_RESET_PASSWORD and ZSTORE_ADMIN_RESET_USER from the API env and redeploy.');
}

async function bootstrap() {
  await db.init();
  // English product copy: additive column, safe to re-run
  try { await db.run('ALTER TABLE products ADD COLUMN description_en TEXT NULL'); } catch (_) {}
  try { await db.run('ALTER TABLE products ADD COLUMN tags VARCHAR(255) NULL'); } catch (_) {}
  try { await db.run('ALTER TABLE products ADD COLUMN ram VARCHAR(20) NULL'); } catch (_) {}
  try { await db.run('ALTER TABLE products ADD INDEX ix_products_ram(ram)'); } catch (_) {}
  // customer accounts: orders are linked to the account that placed them
  try { await db.run('CREATE TABLE IF NOT EXISTS accounts(id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, phone VARCHAR(20) UNIQUE NOT NULL, pass_hash VARCHAR(300) NOT NULL, address VARCHAR(300), created_at DATETIME DEFAULT CURRENT_TIMESTAMP, last_login DATETIME NULL)'); } catch (_) {}
  try { await db.run('ALTER TABLE accounts ADD COLUMN customer_id INT NULL'); } catch (_) {}
  try { for (const a of await db.all('SELECT id,name,phone,address FROM accounts WHERE customer_id IS NULL')) await ensureCustomer(a); } catch (e) { console.error('account backfill', e.message); }
  try { await db.run('ALTER TABLE devices ADD COLUMN auto TINYINT NOT NULL DEFAULT 0'); } catch (_) {}
  // session revocation + shared rate limits (additive; existing rows/tokens
  // read as token_version 0, rate_limits is ephemeral and excluded from backups)
  try { await db.run('ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0'); } catch (_) {}
  try { await db.run('ALTER TABLE accounts ADD COLUMN token_version INT NOT NULL DEFAULT 0'); } catch (_) {}
  try { await db.run('CREATE TABLE IF NOT EXISTS rate_limits(k VARCHAR(255) PRIMARY KEY, n INT NOT NULL DEFAULT 0, window_start BIGINT NOT NULL DEFAULT 0, last_at BIGINT NOT NULL DEFAULT 0, INDEX ix_rate_limits_last(last_at))'); } catch (_) {}
  try { await db.run('ALTER TABLE accounts ADD COLUMN email VARCHAR(160) NULL'); } catch (_) {}
  try { await db.run('ALTER TABLE accounts ADD COLUMN photo MEDIUMTEXT NULL'); } catch (_) {}
  try { await db.run('ALTER TABLE orders ADD COLUMN account_id INT NULL'); } catch (_) {}
  try { await db.run('ALTER TABLE orders ADD INDEX ix_orders_account(account_id)'); } catch (_) {}
  for (const col of ['subtotal DOUBLE NULL', 'discount DOUBLE NOT NULL DEFAULT 0', 'delivery_fee DOUBLE NOT NULL DEFAULT 0', 'coupon_code VARCHAR(60) NULL',
    'offer_id INT NULL', 'offer_title VARCHAR(200) NULL', 'offer_discount DOUBLE NOT NULL DEFAULT 0', 'coupon_discount DOUBLE NOT NULL DEFAULT 0',
    'loyalty_points INT NOT NULL DEFAULT 0', 'loyalty_discount DOUBLE NOT NULL DEFAULT 0'])
    try { await db.run('ALTER TABLE orders ADD COLUMN ' + col); } catch (_) {}
  // Existing rows default to usage_counted=1 (they were counted at creation
  // under the old model); new orders insert 0 explicitly. Fresh installs get
  // DEFAULT 0 from schema.sql and this ALTER is a no-op duplicate.
  try { await db.run('ALTER TABLE orders ADD COLUMN usage_counted TINYINT NOT NULL DEFAULT 1'); } catch (_) {}
  try { await db.run('CREATE TABLE IF NOT EXISTS analytics_events(id BIGINT AUTO_INCREMENT PRIMARY KEY, event VARCHAR(30) NOT NULL, path VARCHAR(200), product_id INT NULL, brand VARCHAR(80), model VARCHAR(80), term VARCHAR(120), session_hash VARCHAR(64), device VARCHAR(10), value DOUBLE NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX ix_ae_created(created_at), INDEX ix_ae_event(event,created_at), INDEX ix_ae_prod(product_id,created_at), INDEX ix_ae_sess(session_hash,event,created_at))'); } catch (_) {}
  try { await db.run('ALTER TABLE reviews ADD COLUMN featured TINYINT NOT NULL DEFAULT 0'); } catch (_) {}
  try { await reconcileOrderBenefitsV2(); } catch (e) { console.error('order benefits reconciliation failed', e.message); }
  await applyAdminReset();
  try { await db.run("UPDATE users SET name='محمد زعويل' WHERE role='admin' AND name IN ('مدير النظام','محمود نجم','Mahmoud Mohamed Negm','Mahmoud Negm')"); } catch (_) {}
  if (await db.get("SELECT 1 FROM settings WHERE k='bootstrapped'")) { await auth.loadSecret(); return; } // fast path after the first run
  await auth.loadSecret();
  if (!(await db.get('SELECT 1 FROM users LIMIT 1'))) {
    const pw = process.env.ZSTORE_ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
    await db.run('INSERT INTO users(username,name,pass_hash,role) VALUES(?,?,?,?)', process.env.ZSTORE_ADMIN_USER || 'admin', 'محمد زعويل', auth.hash(pw), 'admin');
    console.log('\n==============================================\n First run: admin account created\n   username: ' + (process.env.ZSTORE_ADMIN_USER || 'admin') + '\n   password: ' + pw + '\n Change it after first login.\n==============================================\n');
  }
  const defaults = { shop_name: 'Z.STORE', tagline: 'متجر الموبايلات والإلكترونيات', phone: '01220569022', whatsapp: '201220569022', facebook: 'https://www.facebook.com/share/1J5JSoV8NY/', address: '', hours: 'يومياً 10 ص - 11 م', currency: 'ج.م', payment_methods: JSON.stringify(['كاش', 'فودافون كاش', 'إنستا باي', 'فيزا', 'تقسيط']), warranty_policy: 'ضمان على الأجهزة حسب المدة المحددة لكل منتج، ولا يشمل سوء الاستخدام.', repair_info: 'نستقبل أجهزتك للصيانة ونتابع الحالة معك خطوة بخطوة.', footer_text: '', delivery_fee: '0', free_delivery_over: '0', invoice_footer: 'شكراً لتعاملكم معنا', ...enterprise.TICKER_DEFAULTS, ...enterprise.LOYALTY_DEFAULTS };
  for (const [k, v] of Object.entries(defaults)) await db.run('INSERT IGNORE INTO settings(k,v) VALUES(?,?)', k, v);
  if (!(await db.get('SELECT 1 FROM categories LIMIT 1'))) { let i = 0; for (const [n, s] of [['iPhone', 'iphone'], ['Samsung', 'samsung'], ['Xiaomi', 'xiaomi'], ['إكسسوارات', 'accessories'], ['قطع غيار', 'parts']]) await db.run('INSERT INTO categories(name,slug,sort) VALUES(?,?,?)', n, s, i++); }
  if (!(await db.get('SELECT 1 FROM pages LIMIT 1'))) {
    await db.run('INSERT INTO pages(slug,title,content) VALUES(?,?,?)', 'warranty', 'سياسة الضمان', 'نقدم ضماناً على جميع الأجهزة حسب المدة المحددة في صفحة كل منتج.\nيبدأ الضمان من تاريخ الفاتورة ويمكن التحقق منه برقم IMEI.\nلا يشمل الضمان الكسر أو السوائل أو سوء الاستخدام.');
    await db.run('INSERT INTO pages(slug,title,content) VALUES(?,?,?)', 'about', 'من نحن', 'Z.STORE متجر متخصص في الموبايلات والإلكترونيات والإكسسوارات والصيانة.');
  }
  await db.run("INSERT INTO settings(k,v) VALUES('bootstrapped','1') ON DUPLICATE KEY UPDATE v=VALUES(v)");
}
let booted; const ensureBoot = () => booted || (booted = bootstrap().catch(e => { booted = null; throw e; }));
module.exports = app; module.exports.ensureBoot = ensureBoot;
if (require.main === module) {
  ensureBoot().then(() => {
    const PORT = int(process.env.PORT, 3000);
    app.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log(`Z.STORE API running on http://localhost:${PORT}`));
  }).catch(e => { console.error('Startup failed:', e.message); process.exit(1); });
}

