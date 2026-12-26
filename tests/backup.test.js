const { test } = require('node:test');
const assert = require('node:assert');
const { KEEP_AUTO, pruneList } = require('../server/backupPolicy');
test('keeps latest 5 auto backups, prunes older', () => {
  const names = Array.from({length:8},(_,i)=>`zstore-2026-12-${20-i}_03-00-00-auto.json.gz`);
  assert.strictEqual(KEEP_AUTO,5);
  assert.deepStrictEqual(pruneList(names), names.slice(5));
});
test('never prunes manual/uploaded/pre-restore', () => {
  const names=['zstore-a-auto.json.gz','zstore-manual.json.gz','zstore-uploaded-1.json.gz','zstore-x-pre-restore.json.gz'];
  assert.deepStrictEqual(pruneList(names),[]);
});
test('exactly 5 kept, 6th pruned', () => {
  const n=Array.from({length:6},(_,i)=>`zstore-${i}-auto.json.gz`);
  assert.deepStrictEqual(pruneList(n),[n[5]]);
});
