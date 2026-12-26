'use strict';
const crypto = require('crypto');
const db = require('./db');

let SECRET = process.env.ZSTORE_SECRET;
// Secret lives in the DB (settings.session_secret) unless ZSTORE_SECRET is set, so serverless instances share it.
async function loadSecret() {
  if (SECRET) return;
  let s = await db.setting('session_secret', '');
  if (!s) { s = crypto.randomBytes(48).toString('hex'); await db.run('INSERT IGNORE INTO settings(k,v) VALUES(?,?)', 'session_secret', s); s = await db.setting('session_secret', s); }
  SECRET = s;
}

const PERMS = {
  admin: ['*'],
  manager: ['products', 'inventory', 'sales', 'sales_void', 'customers', 'suppliers', 'purchases', 'repairs', 'expenses', 'reports', 'content', 'orders', 'view_cost'],
  cashier: ['sales', 'customers', 'orders', 'products_view'],
  technician: ['repairs', 'products_view'],
};
const ROLE_LABELS = { admin: 'مدير النظام', manager: 'مدير المحل', cashier: 'كاشير', technician: 'فني صيانة' };
const can = (role, perm) => { const p = PERMS[role] || []; return p.includes('*') || p.includes(perm); };

/* Passwords are length-bounded BEFORE scrypt: the JSON body limit is 10MB
 * (uploads), so without this an unauthenticated multi-MB "password" would
 * pin the event loop in scryptSync. 128 chars is far beyond any real
 * passphrase here (customer registration already caps at 100). */
const MAX_PASSWORD = 128;
const passwordOk = pw => typeof pw === 'string' && pw.length >= 8 && pw.length <= MAX_PASSWORD;
function hash(pw) {
  if (typeof pw !== 'string' || pw.length > MAX_PASSWORD) throw new RangeError('password too long');
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64);
  return 's1$' + salt.toString('hex') + '$' + h.toString('hex');
}
function verify(pw, stored) {
  try {
    if (typeof pw !== 'string' || pw.length > MAX_PASSWORD) return false;
    const [, s, h] = String(stored || '').split('$');
    if (!s || !h) return false;
    const a = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64);
    const b = Buffer.from(h, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (_) { return false; }
}
/* Timing equalisation for unknown/inactive users: run the same scrypt work
 * against a dummy hash so login latency does not reveal whether the
 * account exists. The dummy is computed lazily once (first unknown-user
 * attempt pays one extra hash) and never matches a real password check
 * result - callers must still fail the login. */
let dummyHash = null;
function verifyDummy(pw) {
  if (!dummyHash) dummyHash = hash(crypto.randomBytes(24).toString('base64url'));
  const probe = typeof pw === 'string' ? pw.slice(0, MAX_PASSWORD) : '';
  verify(probe, dummyHash);
  return false;
}
function sign(payload) {
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
  return b + '.' + sig;
}
function unsign(tok) {
  if (!tok || !tok.includes('.')) return null;
  const [b, sig] = tok.split('.');
  const exp = crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
  if (sig.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) return null;
  try { const p = JSON.parse(Buffer.from(b, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch (_) { return null; }
}
function cookies(req) {
  const o = {};
  (req.headers.cookie || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); });
  return o;
}
const TTL = 12 * 3600 * 1000;
function issue(res, user, secure) {
  const tok = sign({ uid: user.id, exp: Date.now() + TTL });
  res.setHeader('Set-Cookie', `zs_sid=${encodeURIComponent(tok)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${TTL / 1000}${secure || process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}
function clear(res) { res.setHeader('Set-Cookie', `zs_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`); }

async function attach(req, _res, next) {
  try {
    const p = unsign(cookies(req).zs_sid);
    if (p) {
      const u = await db.get('SELECT id,username,name,role,active,branch_id FROM users WHERE id=?', p.uid);
      if (u && u.active) req.user = u;
    }
    next();
  } catch (e) { next(e); }
}
const requireAuth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'غير مسجل الدخول' });
const requirePerm = (...perms) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'غير مسجل الدخول' });
  if (perms.flat().some(p => can(req.user.role, p))) return next();
  res.status(403).json({ error: 'ليس لديك صلاحية لهذه العملية' });
};

// brute-force protection
const fails = new Map();
function tooMany(key) { const f = fails.get(key); return f && f.n >= 5 && Date.now() - f.t < 15 * 60 * 1000; }
function fail(key) { const f = fails.get(key) || { n: 0, t: 0 }; f.n++; f.t = Date.now(); fails.set(key, f); }
function ok(key) { fails.delete(key); }

module.exports = { sign, unsign, cookies, loadSecret, PERMS, ROLE_LABELS, can, hash, verify, verifyDummy, passwordOk, MAX_PASSWORD, issue, clear, attach, requireAuth, requirePerm, tooMany, fail, ok };

