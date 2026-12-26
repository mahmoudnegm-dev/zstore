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
