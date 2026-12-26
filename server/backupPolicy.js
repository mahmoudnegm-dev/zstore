'use strict';
/* Daily auto-backup retention: keep the latest 5 automatic copies only.
 * Manual/uploaded/pre-restore copies are never auto-deleted. */
const KEEP_AUTO = 5;
const isAuto = name => /-auto\.json\.gz$/.test(String(name || ''));
function pruneList(names, keep = KEEP_AUTO) {
  const autos = (names || []).filter(isAuto); // newest first, as listed
  return autos.slice(Math.max(0, keep));
}
module.exports = { KEEP_AUTO, isAuto, pruneList };
