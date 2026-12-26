'use strict';
/* Hardening helpers shared by server.js / auth.js / chat.js / enterprise.js:
 * upload magic-byte sniffing, POS discount cap, POS branch scoping and the
 * DB-backed rate-limit counter. Pure functions first (unit-tested in
 * tests/security.test.js); the only DB touch is rateHit(). */
const crypto = require('crypto');
const db = require('./db');

/* ---------------- upload magic-byte sniffing ----------------
 * The declared data-URL MIME is client-controlled, so the bytes must prove
 * they are the claimed type before anything is stored and later served
 * inline from /uploads. Returns the canonical MIME the bytes actually are,
 * or null when they match nothing we accept (HTML/SVG/scripts land here). */
function sniffMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  const b = buf;
  const ascii = (from, len) => b.toString('latin1', from, from + len);
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4);
    if (['avif', 'avis', 'mif1', 'mif2', 'msf1'].includes(brand)) return 'image/avif';
    if (brand === 'qt  ') return null; // QuickTime .mov is not an accepted upload type
    return 'video/mp4'; // isom/iso2/avc1/mp41/mp42/M4V /dash/... all share the ftyp box
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm'; // EBML (webm/mkv container)
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  if (b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 0x03 && b[3] === 0x04) || (b[2] === 0x05 && b[3] === 0x06) || (b[2] === 0x07 && b[3] === 0x08)))
    return 'application/zip'; // also the container for docx/xlsx/pptx
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'application/x-ole-storage'; // legacy doc/xls/ppt
  return null;
}
/* Text has no magic bytes: accept only NUL/control-free content, so a
 * binary or HTML payload cannot ride in as text/plain (it would still be
 * served as an attachment with nosniff, this is defence in depth). */
function looksLikeText(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) return false;
  const n = Math.min(buf.length, 8192);
  for (let i = 0; i < n; i++) {
    const c = buf[i];
    if (c === 0 || (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d)) return false;
  }
  return true;
}
/* Does the payload match the declared MIME? Aliases/container types map to
 * the sniffed family; anything else must match exactly. */
function declaredMatches(buf, declared) {
  const mime = String(declared || '').toLowerCase().split(';')[0].trim();
  if (mime === 'text/plain' || mime === 'text/csv') return looksLikeText(buf);
  const sniffed = sniffMime(buf);
  if (!sniffed) return false;
  if (mime === 'image/jpg') return sniffed === 'image/jpeg';
  if (mime === 'application/x-zip-compressed') return sniffed === 'application/zip';
  if (/^application\/vnd\.openxmlformats-officedocument\./.test(mime)) return sniffed === 'application/zip';
  if (['application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint'].includes(mime))
    return sniffed === 'application/x-ole-storage';
  return sniffed === mime;
}

/* ---------------- POS discount cap ----------------
 * A cashier's *effective* discount counts both the invoice discount field
 * and any below-list line price override, measured against the list-price
 * subtotal. Managers/admins are uncapped (they approve exceptions by
 * ringing the sale themselves). capPercent >= 100 disables the cap. */
const DEFAULT_CASHIER_DISCOUNT_CAP = 10;
function parseDiscountCap(raw) {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_CASHIER_DISCOUNT_CAP;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_CASHIER_DISCOUNT_CAP;
  return Math.min(Math.max(n, 0), 100);
}
function discountCapExceeded({ role, listSubtotal, total, capPercent }) {
  if (role !== 'cashier') return false;
  const cap = parseDiscountCap(capPercent);
  if (cap >= 100) return false;
  const list = Number(listSubtotal) || 0;
  if (list <= 0) return false;
  const effective = list - (Number(total) || 0);
  // epsilon: prices are floats, an exactly-at-cap sale must pass
  return effective > (list * cap) / 100 + 0.01;
}

/* ---------------- POS branch scoping ----------------
 * A cashier assigned to a branch always sells into that branch: a
 * client-supplied branch_id for another branch is overridden (forced, not
 * rejected, so a UI defaulting to the first branch cannot break branch-2
 * cashiers). Managers/admins and unassigned cashiers keep the requested
 * branch. Broader read scoping (lists/reports) is deliberately not done
 * here - see docs/SECURITY.md. */
function resolveSaleBranch(user, requested) {
  const own = user && user.branch_id ? Number(user.branch_id) : null;
  if (own && user.role === 'cashier') return own;
  return requested ? Number(requested) : own;
}

/* ---------------- DB-backed rate limit ----------------
 * Fixed aligned windows: the bucket number is part of the key, so the
 * counter is a single atomic upsert (no conditional-assignment semantics
 * to differ between MySQL/MariaDB/TiDB) shared by every serverless
 * instance. Boundary bursts can reach 2x the limit across a window edge;
 * that is the standard fixed-window trade-off and still far stronger than
 * per-instance memory. Rows are pruned opportunistically by last_at. */
function rateBucketKey(key, now, ms) {
  const k = 'rl:' + key + '|' + Math.floor(now / ms);
  return k.length <= 240 ? k : 'rl:' + crypto.createHash('sha256').update(k).digest('hex');
}
let pruneCounter = 0;
async function rateHit(key, ms) {
  const now = Date.now();
  const k = rateBucketKey(key, now, ms);
  await db.run('INSERT INTO rate_limits(k,n,window_start,last_at) VALUES(?,1,?,?) ON DUPLICATE KEY UPDATE n=n+1, last_at=VALUES(last_at)', k, now, now);
  const row = await db.get('SELECT n FROM rate_limits WHERE k=?', k);
  if (++pruneCounter % 200 === 0) db.run('DELETE FROM rate_limits WHERE last_at<?', now - 2 * 3600e3).catch(() => {});
  return row ? Number(row.n) : 1;
}

module.exports = {
  sniffMime, looksLikeText, declaredMatches,
  DEFAULT_CASHIER_DISCOUNT_CAP, parseDiscountCap, discountCapExceeded,
  resolveSaleBranch, rateBucketKey, rateHit,
};
