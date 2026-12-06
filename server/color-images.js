'use strict';
// Per-color product images: maps a product's color names to generated render files under /products/.
const SITE = process.env.STORE_URL || 'https://zstore-wine.vercel.app';
const P = n => `${SITE}/products/${n}.png`;
// image-file prefix -> {normalized color name: file}
const M = {
  ip: { 'natural titanium': 'ip-natural', titanium: 'ip-natural', 'light gold': 'ip-natural', gold: 'ip-natural', 'black titanium': 'ip-black', black: 'ip-black', 'space black': 'ip-black', graphite: 'ip-black', midnight: 'ip-midnight', 'white titanium': 'ip-white', white: 'ip-white', 'cloud white': 'ip-white', silver: 'ip-white', 'blue titanium': 'ip-blue', blue: 'ip-blue', 'sierra blue': 'ip-blue', 'sky blue': 'ip-blue', 'deep purple': 'ip-deep', purple: 'ip-purple', lavender: 'ip-purple', pink: 'ip-pink', yellow: 'ip-yellow', green: 'ip-green', sage: 'ip-green', teal: 'ip-green', red: 'ip-red', 'desert titanium': 'ip-orange', orange: 'ip-orange' },
  sg: { 'onyx black': 'sg-black', 'phantom black': 'sg-black', 'blue black': 'sg-black', 'midnight blue': 'sg-black', navy: 'sg-black', black: 'sg-black', graphite: 'sg-black', 'titanium black': 'sg-black', 'awesome graphite': 'sg-black', 'marble gray': 'sg-gray', gray: 'sg-gray', 'silver shadow': 'sg-gray', 'titanium gray': 'sg-gray', 'prism silver': 'sg-gray', silver: 'sg-gray', 'titanium whitesilver': 'sg-gray', 'awesome lightgray': 'sg-gray', 'cobalt violet': 'sg-violet', violet: 'sg-violet', 'awesome lilac': 'sg-violet', purple: 'sg-violet', 'awesome pink': 'sg-violet', cream: 'sg-cream', iceblue: 'sg-cream', 'amber yellow': 'sg-lime', yellow: 'sg-lime', lemon: 'sg-lime', green: 'sg-green', mint: 'sg-green', 'awesome olive': 'sg-green', 'awesome navy': 'sg-blue', 'light blue': 'sg-blue', blue: 'sg-blue', icyblue: 'sg-blue', 'waterfall blue': 'sg-blue', 'dark blue': 'sg-blue', 'titanium silverblue': 'sg-blue', 'blue shadow': 'sg-blue', coral: 'sg-orange', orange: 'sg-orange' },
  flip: { lavender: 'flip-lav', 'bora purple': 'flip-lav', 'pink gold': 'flip-lav', purple: 'flip-lav', coralred: 'flip-coralred', coral: 'flip-coralred', mint: 'flip-mint', graphite: 'flip-gray', jetblack: 'flip-gray', black: 'flip-gray', gray: 'flip-gray', cream: 'flip-gray', 'blue shadow': 'flip-blueshadow', blue: 'flip-blueshadow' },
  fold: { 'icy blue': 'fold-blue', blue: 'fold-blue', 'blue shadow': 'fold-blue', 'phantom black': 'fold-black', jetblack: 'fold-black', black: 'fold-black', graygreen: 'fold-gray', gray: 'fold-gray', 'silver shadow': 'fold-gray', beige: 'fold-gray', cream: 'fold-gray' },
  mi: { black: 'mi-black', 'titan black': 'mi-black', 'midnight black': 'mi-black', 'titan gray': 'mi-titan', gray: 'mi-titan', titanium: 'mi-titan', 'silver chrome': 'mi-titan', silver: 'mi-titan', white: 'mi-white', green: 'mi-green', 'lime green': 'mi-green', blue: 'mi-blue', 'ocean blue': 'mi-blue', 'titan blue': 'mi-blue', purple: 'mi-purple', 'mirage purple': 'mi-purple', 'coral purple': 'mi-purple', pink: 'mi-sky', sky: 'mi-sky', yellow: 'mi-yellow', 'mocha gold': 'mi-yellow' },
  buds: { white: 'buds-white', black: 'buds-black' },
  head: { black: 'head-black', white: 'head-white' },
  chg: { white: 'chg-white', black: 'chg-black' },
  case: { clear: 'case-clear', brown: 'case-brown', black: 'case-black', 'army green': 'case-army', green: 'case-army' },
  watch: { orange: 'watch-orange', black: 'watch-black', silver: 'watch-silver', green: 'watch-green' },
};
const norm = s => String(s || '').trim().toLowerCase();
// Resolve {color: imageUrl} for every color that has a distinct render file.
function colorImages(name, image, colors) {
  const base = (image || '').split('/').pop().replace(/\.png$/, '');
  const prefix = base.split('-')[0];
  const map = M[prefix];
  if (!map || !Array.isArray(colors) || !colors.length) return {};
  const out = {};
  for (const c of colors) {
    const f = map[norm(c)];
    if (f && f !== base) out[c] = P(f);
  }
  return out;
}
module.exports = { colorImages };

