'use strict';
/* Pure-logic tests for server/auth.js password handling - no DB needed
 * (auth.js only touches the DB in attach/loadSecret, not hash/verify).
 * Run: node --test tests/security.test.js */
const { test } = require('node:test');
const assert = require('node:assert');
const auth = require('../server/auth');

test('password bound: hash rejects over-long passwords before scrypt', () => {
  assert.equal(auth.MAX_PASSWORD, 128);
  assert.ok(auth.passwordOk('12345678'));
  assert.ok(auth.passwordOk('x'.repeat(128)));
  assert.equal(auth.passwordOk('short'), false);
  assert.equal(auth.passwordOk('x'.repeat(129)), false);
  assert.equal(auth.passwordOk(''), false);
  assert.equal(auth.passwordOk(null), false);
  assert.throws(() => auth.hash('x'.repeat(129)), /too long/);
  assert.throws(() => auth.hash('x'.repeat(100000)), /too long/, 'multi-MB password never reaches scrypt');
});

test('verify: correct/wrong/over-long/malformed stored hash', () => {
  const h = auth.hash('correct horse battery');
  assert.equal(auth.verify('correct horse battery', h), true);
  assert.equal(auth.verify('wrong horse', h), false);
  assert.equal(auth.verify('x'.repeat(5000), h), false, 'over-long candidate fails without scrypt');
  assert.equal(auth.verify('whatever', 'garbage'), false);
  assert.equal(auth.verify('whatever', ''), false);
  assert.equal(auth.verify('whatever', null), false);
  assert.equal(auth.verify(null, h), false);
});

test('verifyDummy: always false, accepts any input shape (timing equalisation path)', () => {
  assert.equal(auth.verifyDummy('whatever'), false);
  assert.equal(auth.verifyDummy(''), false);
  assert.equal(auth.verifyDummy(null), false);
  assert.equal(auth.verifyDummy('x'.repeat(100000)), false);
});

/* ---- hardening pass: sniffing, discount cap, branch scope, revocation ---- */
const guards = require('../server/guards');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');
const WEBP = Buffer.concat([Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1'), Buffer.alloc(8)]);
const MP4 = Buffer.concat([Buffer.from('\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2', 'latin1'), Buffer.alloc(8)]);
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x82, 0x88]);
const AVIF = Buffer.from('\x00\x00\x00\x18ftypavif\x00\x00\x00\x00avifmif1', 'latin1');
const PDF = Buffer.from('%PDF-1.7\n%âãÏÓ\n', 'latin1');
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]);
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const HTML = Buffer.from('<html><script>alert(1)</script></html>');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');

test('sniff: real types recognised, html/svg/script recognised as nothing', () => {
  assert.equal(guards.sniffMime(PNG), 'image/png');
  assert.equal(guards.sniffMime(JPEG), 'image/jpeg');
  assert.equal(guards.sniffMime(GIF), 'image/gif');
  assert.equal(guards.sniffMime(WEBP), 'image/webp');
  assert.equal(guards.sniffMime(MP4), 'video/mp4');
  assert.equal(guards.sniffMime(WEBM), 'video/webm');
  assert.equal(guards.sniffMime(AVIF), 'image/avif');
  assert.equal(guards.sniffMime(PDF), 'application/pdf');
  assert.equal(guards.sniffMime(ZIP), 'application/zip');
  assert.equal(guards.sniffMime(HTML), null);
  assert.equal(guards.sniffMime(SVG), null);
  assert.equal(guards.sniffMime(Buffer.alloc(0)), null);
  assert.equal(guards.sniffMime(null), null);
  assert.equal(guards.sniffMime(Buffer.from('RIFF\x10\x00\x00\x00WAVEfmt ', 'latin1')), null, 'WAV is not WEBP');
  assert.equal(guards.sniffMime(Buffer.from('\x00\x00\x00\x14ftypqt  \x00\x00\x00\x00qt  ', 'latin1')), null, 'QuickTime is not mp4');
});

test('declaredMatches: mismatched/spoofed declarations rejected, container aliases accepted', () => {
  assert.ok(guards.declaredMatches(PNG, 'image/png'));
  assert.ok(guards.declaredMatches(JPEG, 'image/jpg'));
  assert.equal(guards.declaredMatches(HTML, 'image/png'), false, 'html renamed to png');
  assert.equal(guards.declaredMatches(SVG, 'image/png'), false);
  assert.equal(guards.declaredMatches(JPEG, 'image/png'), false, 'jpeg declared as png');
  assert.equal(guards.declaredMatches(PNG, 'video/mp4'), false);
  assert.ok(guards.declaredMatches(ZIP, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'docx is a zip container');
  assert.ok(guards.declaredMatches(ZIP, 'application/x-zip-compressed'));
  assert.ok(guards.declaredMatches(OLE, 'application/msword'));
  assert.equal(guards.declaredMatches(ZIP, 'application/msword'), false);
  assert.ok(guards.declaredMatches(Buffer.from('name,phone\nAli,0100\n'), 'text/csv'));
  assert.equal(guards.declaredMatches(Buffer.from([0x41, 0x00, 0x42]), 'text/plain'), false, 'NUL byte is not text');
  assert.equal(guards.declaredMatches(PNG, 'text/plain'), false, 'binary is not text');
  assert.equal(guards.declaredMatches(PNG, ''), false);
});

test('discount cap: cashier effective discount (field + price override) capped, manager/admin uncapped', () => {
  const base = { listSubtotal: 1000, capPercent: 10 };
  assert.equal(guards.discountCapExceeded({ ...base, role: 'cashier', total: 1000 }), false);
  assert.equal(guards.discountCapExceeded({ ...base, role: 'cashier', total: 900 }), false, 'exactly at cap passes');
  assert.equal(guards.discountCapExceeded({ ...base, role: 'cashier', total: 899 }), true);
  assert.equal(guards.discountCapExceeded({ ...base, role: 'cashier', total: 0 }), true, 'free sale by cashier blocked');
  assert.equal(guards.discountCapExceeded({ ...base, role: 'manager', total: 0 }), false);
  assert.equal(guards.discountCapExceeded({ ...base, role: 'admin', total: 0 }), false);
  assert.equal(guards.discountCapExceeded({ role: 'cashier', listSubtotal: 0, total: 0, capPercent: 10 }), false, 'zero list price');
  assert.equal(guards.discountCapExceeded({ ...base, role: 'cashier', total: 1100 }), false, 'above list is not a discount');
  assert.equal(guards.parseDiscountCap(undefined), 10);
  assert.equal(guards.parseDiscountCap(''), 10);
  assert.equal(guards.parseDiscountCap('25'), 25);
  assert.equal(guards.parseDiscountCap('junk'), 10);
  assert.equal(guards.parseDiscountCap(500), 100);
  assert.equal(guards.discountCapExceeded({ role: 'cashier', listSubtotal: 1000, total: 0, capPercent: 100 }), false, '100 disables');
  assert.equal(guards.discountCapExceeded({ role: 'cashier', listSubtotal: 1000, total: 999, capPercent: 0 }), true, '0 allows no discount');
});

test('branch scoping: assigned cashier forced to own branch, others keep requested', () => {
  assert.equal(guards.resolveSaleBranch({ role: 'cashier', branch_id: 2 }, 1), 2);
  assert.equal(guards.resolveSaleBranch({ role: 'cashier', branch_id: 2 }, null), 2);
  assert.equal(guards.resolveSaleBranch({ role: 'cashier', branch_id: null }, 1), 1, 'unassigned cashier unrestricted');
  assert.equal(guards.resolveSaleBranch({ role: 'manager', branch_id: 2 }, 1), 1);
  assert.equal(guards.resolveSaleBranch({ role: 'admin', branch_id: null }, null), null);
});

test('token version: legacy token reads as 0, bump revokes', () => {
  assert.ok(auth.tokenVersionOk({}, { token_version: 0 }), 'pre-migration token vs default column');
  assert.ok(auth.tokenVersionOk({ tv: 3 }, { token_version: 3 }));
  assert.equal(auth.tokenVersionOk({ tv: 3 }, { token_version: 4 }), false, 'bumped after issue');
  assert.equal(auth.tokenVersionOk({}, { token_version: 1 }), false, 'legacy token revoked by first bump');
  assert.ok(auth.tokenVersionOk({ tv: '2' }, { token_version: 2 }), 'DB may return strings');
});

test('rate bucket key: same window same key, next window new key, long keys hashed', () => {
  const ms = 3600e3, t0 = ms * 100 + 5000;
  assert.equal(guards.rateBucketKey('/orders|1.2.3.4', t0, ms), guards.rateBucketKey('/orders|1.2.3.4', t0 + 60000, ms));
  assert.notEqual(guards.rateBucketKey('/orders|1.2.3.4', t0, ms), guards.rateBucketKey('/orders|1.2.3.4', t0 + ms, ms));
  assert.notEqual(guards.rateBucketKey('/orders|1.2.3.4', t0, ms), guards.rateBucketKey('/orders|5.6.7.8', t0, ms));
  assert.ok(guards.rateBucketKey('x'.repeat(500), t0, ms).length <= 240);
});

test('admin reset env: opt-in only, defaults user, validates without leaking password', () => {
  assert.equal(auth.adminResetFromEnv({}), null, 'unset = no reset');
  assert.equal(auth.adminResetFromEnv({ ZSTORE_ADMIN_RESET_PASSWORD: '' }), null, 'empty = no reset');
  assert.deepEqual(
    auth.adminResetFromEnv({ ZSTORE_ADMIN_RESET_PASSWORD: 'new-pass-123' }),
    { username: 'admin', password: 'new-pass-123' }, 'user defaults to admin');
  assert.deepEqual(
    auth.adminResetFromEnv({ ZSTORE_ADMIN_RESET_USER: ' owner.1 ', ZSTORE_ADMIN_RESET_PASSWORD: 'new-pass-123' }),
    { username: 'owner.1', password: 'new-pass-123' });
  const badUser = auth.adminResetFromEnv({ ZSTORE_ADMIN_RESET_USER: 'x', ZSTORE_ADMIN_RESET_PASSWORD: 'new-pass-123' });
  assert.ok(badUser.error && !badUser.error.includes('new-pass-123'), 'error never contains the password');
  const badPw = auth.adminResetFromEnv({ ZSTORE_ADMIN_RESET_PASSWORD: 'short' });
  assert.ok(badPw.error && !badPw.error.includes('short'));
  assert.ok(auth.adminResetFromEnv({ ZSTORE_ADMIN_RESET_PASSWORD: 'x'.repeat(129) }).error, 'over-long rejected before scrypt');
});

test('admin reset needed: missing/inactive/non-admin/changed password only (idempotent)', () => {
  const pw = 'reset-pass-123';
  const good = { role: 'admin', active: 1, pass_hash: auth.hash(pw) };
  assert.equal(auth.adminResetNeeded(null, pw), true, 'missing admin is created');
  assert.equal(auth.adminResetNeeded(good, pw), false, 'already applied = no-op on later boots');
  assert.equal(auth.adminResetNeeded({ ...good, active: 0 }, pw), true, 'inactive admin reactivated');
  assert.equal(auth.adminResetNeeded({ ...good, role: 'manager' }, pw), true, 'promoted back to admin');
  assert.equal(auth.adminResetNeeded(good, 'other-pass-123'), true, 'different env password applies');
});
