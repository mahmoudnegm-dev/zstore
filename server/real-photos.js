'use strict';
// Real product photos (see docs/IMAGE-SOURCES.md). Portfolio demo only: replace with shop-owned photos before commercial use.
// Matched by product id. Files live in apps/store/public/real/.
const SITE = process.env.STORE_URL || 'https://zstore-wine.vercel.app';
const R = f => `${SITE}/real/${f}.jpg`;
const REAL = {
  1: { main: 'c-cosmic', colors: { 'cosmic orange': 'c-cosmic', orange: 'c-cosmic', 'deep blue': 'c-deepblue', blue: 'c-deepblue', silver: 'c-silver' }, gallery: ['a-ip17pro-lineup'] },
  30002: { main: 'a-ip17pro-hero', colors: { 'cosmic orange': 'a-ip17pro-hero', orange: 'a-ip17pro-hero' }, gallery: ['a-ip17pro-lineup'] },
  30003: { main: 'c-i17lav', colors: { black: 'c-i17black', lavender: 'c-i17lav', purple: 'c-i17lav', 'mist blue': 'c-i17mist', blue: 'c-i17mist', sage: 'c-i17sage', green: 'c-i17sage', white: 'c-i17white' }, gallery: ['a-ip15-hero'].slice(0, 0) },
  60002: { main: 'c-airgold', colors: { 'light gold': 'c-airgold', gold: 'c-airgold', 'sky blue': 'c-airblue', blue: 'c-airblue', 'space black': 'c-airblack', black: 'c-airblack' }, gallery: ['a-air-lineup'] },
  30004: { main: 'a-ip16pro-hero', colors: {}, gallery: ['a-ip16pro-lineup'] },
  2: { main: 'a-ip16-hero', colors: {}, gallery: ['a-ip16-lineup'] },
  30007: { main: 'a-ip15pro-lineup', colors: {}, gallery: [] },
  30009: { main: 'a-ip15-hero', colors: {}, gallery: ['a-ip15-lineup'] },
  60006: { main: 's-fold7-navy', colors: { 'blue shadow': 's-fold7-navy', blue: 's-fold7-navy', 'silver shadow': 's-fold7-silver', silver: 's-fold7-silver', jetblack: 's-fold7-black', black: 's-fold7-black', mint: 's-fold7-mint' }, gallery: [] },
  60007: { main: 's-flip7-blue', colors: { 'blue shadow': 's-flip7-blue', blue: 's-flip7-blue', jetblack: 's-flip7-black', black: 's-flip7-black', coralred: 's-flip7-coral', coral: 's-flip7-coral', mint: 's-flip7-mint' }, gallery: [] },
  60005: { main: 's-a56-lineup', colors: {}, gallery: [] },
};
const norm = s => String(s || '').trim().toLowerCase();
// Apply to a serialized product object (o has id, image; full objects also colors/gallery/color_images).
function applyReal(o) {
  const r = REAL[o.id];
  if (!r) return o;
  o.image = R(r.main);
  o.real_photo = true;
  if (o.colors) {
    const ci = {};
    for (const c of o.colors) { const f = r.colors[norm(c)]; if (f) ci[c] = R(f); }
    o.color_images = ci;
    o.gallery = [...(r.gallery || []).map(R), ...(o.gallery || [])].filter((v, i, a) => a.indexOf(v) === i);
  }
  return o;
}
module.exports = { applyReal };
