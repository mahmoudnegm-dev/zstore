'use strict';
// Real product photos (see docs/IMAGE-SOURCES.md). Portfolio demo only: replace with shop-owned photos before commercial use.
// Matched by product id. Files live in apps/store/public/real/.
const SITE = process.env.STORE_URL || 'https://zstore-wine.vercel.app';
const R = f => `${SITE}/real/cut/${f}.webp`;
const REAL = {
  1: { main: 'c-cosmic', colors: { 'cosmic orange': 'c-cosmic', orange: 'c-cosmic', 'deep blue': 'c-deepblue', blue: 'c-deepblue', silver: 'c-silver' }, gallery: [] },
  30002: { main: 'a-ip17pro-hero', colors: { 'cosmic orange': 'a-ip17pro-hero', orange: 'a-ip17pro-hero' }, gallery: [] },
  30003: { main: 'c-i17lav', colors: { black: 'c-i17black', lavender: 'c-i17lav', purple: 'c-i17lav', 'mist blue': 'c-i17mist', blue: 'c-i17mist', sage: 'c-i17sage', green: 'c-i17sage', white: 'c-i17white' }, gallery: [] },
  60002: { main: 'c-airgold', colors: { 'light gold': 'c-airgold', gold: 'c-airgold', 'sky blue': 'c-airblue', blue: 'c-airblue', 'space black': 'c-airblack', black: 'c-airblack' }, gallery: [] },
  30004: { main: 'a-ip16pro-hero', colors: {}, gallery: [] },
  2: { main: 'a-ip16-hero', colors: {}, gallery: [] },
  30009: { main: 'a-ip15-hero', colors: {}, gallery: [] },
  60003: { main: 's-s25u', colors: {}, gallery: [] },
  60004: { main: 's-s25', colors: {}, gallery: [] },
  4: { main: 's-s24u', colors: {}, gallery: [] },
  30019: { main: 's-a55-ice', colors: { 'awesome iceblue': 's-a55-ice', iceblue: 's-a55-ice', 'ice blue': 's-a55-ice', blue: 's-a55-ice', 'awesome lilac': 's-a55-lilac', lilac: 's-a55-lilac', purple: 's-a55-lilac', 'awesome lemon': 's-a55-lemon', lemon: 's-a55-lemon', yellow: 's-a55-lemon' }, gallery: [] },
  30027: { main: 's-fold4-gray', colors: { graygreen: 's-fold4-gray', gray: 's-fold4-gray', green: 's-fold4-gray', beige: 's-fold4-beige', cream: 's-fold4-beige', 'phantom black': 's-fold4-black', black: 's-fold4-black' }, gallery: [] },
  30025: { main: 's-flip4-graphite', colors: { graphite: 's-flip4-graphite', black: 's-flip4-graphite', blue: 's-flip4-blue', 'bora purple': 's-flip4-purple', purple: 's-flip4-purple', 'pink gold': 's-flip4-pink', pink: 's-flip4-pink' }, gallery: [] },
  60008: { main: 'x-xiaomi-15-0', colors: {}, gallery: [] },
  30030: { main: 'x-xiaomi-15-ultra-0', colors: {}, gallery: [] },
  30028: { main: 'x-xiaomi-15t-1', colors: {}, gallery: [] },
  30029: { main: 'x-xiaomi-15t-pro-0', colors: {}, gallery: [] },
  30033: { main: 'x-redmi-note-14-pro-plus-5g-0', colors: {}, gallery: [] },
  6: { main: 'x-redmi-note-14-pro-5g-0', colors: {}, gallery: [] },
  30032: { main: 'x-redmi-note-14-0', colors: {}, gallery: [] },
  30031: { main: 'x-xiaomi-14t-pro-0', colors: {}, gallery: [] },
  30034: { main: 'x-redmi-13-0', colors: {}, gallery: [] },
  60009: { main: 'x-redmi-note-15-pro-5g-0', colors: {}, gallery: [] },
  30035: { main: 'x-redmi-13c-0', colors: {}, gallery: [] },
  60010: { main: 'x-poco-f7-0', colors: {}, gallery: [] },
  30040: { main: 'x-poco-x7-pro-0', colors: {}, gallery: [] },
  30038: { main: 'x-poco-m7-1', colors: {}, gallery: [] },
  60005: { main: 's-a56', colors: {}, gallery: [] },
  30039: { main: 'x-poco-m7-pro', colors: {}, gallery: [] },
  60006: { main: 's-fold7-navy', colors: { 'blue shadow': 's-fold7-navy', blue: 's-fold7-navy', 'silver shadow': 's-fold7-silver', silver: 's-fold7-silver', jetblack: 's-fold7-black', black: 's-fold7-black', mint: 's-fold7-mint' }, gallery: [] },
  60007: { main: 's-flip7-blue', colors: { 'blue shadow': 's-flip7-blue', blue: 's-flip7-blue', jetblack: 's-flip7-black', black: 's-flip7-black', coralred: 's-flip7-coral', coral: 's-flip7-coral', mint: 's-flip7-mint' }, gallery: [] },
  30026: { main: 's-fold5-blue', colors: { 'icy blue': 's-fold5-blue', blue: 's-fold5-blue' }, gallery: [] },
  30024: { main: 's-flip5-mint', colors: { mint: 's-flip5-mint' }, gallery: [] },
  30016: { main: 's-s24p', colors: {}, gallery: [] },
  30017: { main: 's-s24', colors: {}, gallery: [] },
  30018: { main: 's-s23', colors: {}, gallery: [] },
  5: { main: 's-s24fe', colors: {}, gallery: [] },
  30020: { main: 's-a35', colors: {}, gallery: [] },
  30022: { main: 's-m54', colors: {}, gallery: [] },
  30023: { main: 's-m34', colors: {}, gallery: [] },
  30007: { main: 'i15pro', colors: {}, gallery: [] },
  30008: { main: 'i15pro', colors: {}, gallery: [] },
  3: { main: 'i15pro', colors: {}, gallery: [] },
  30006: { main: 'a-ip16-hero', colors: {}, gallery: [] },
  30005: { main: 'a-ip16pro-hero', colors: {}, gallery: [] },
  30010: { main: 'i14pm', colors: {}, gallery: [] },
  30011: { main: 'i14', colors: {}, gallery: [] },
  30012: { main: 'i13', colors: {}, gallery: [] },
  30013: { main: 'i13pro', colors: {}, gallery: [] },
  30014: { main: 'i13pro', colors: {}, gallery: [] },
  30015: { main: 'i11', colors: {}, gallery: [] },
  30036: { main: 'x-m6', colors: {}, gallery: [] },
  30037: { main: 'x-m6p', colors: {}, gallery: [] },
  7: { main: 'x-xiaomi-14t', colors: {}, gallery: [] },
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

