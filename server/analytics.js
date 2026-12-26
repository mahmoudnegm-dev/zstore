'use strict';
/* Real first-party analytics: events recorded by the store itself.
 * Privacy: no IP, no raw session id stored - only a salted SHA-256 hash of
 * the browser's random session id, so visitors are countable, not trackable.
 * Bots are filtered by user-agent; refreshes are deduped server-side. */
const crypto = require('crypto');
const EVENTS = ['page_view', 'product_view', 'brand_view', 'model_view', 'search', 'add_to_cart', 'checkout_start', 'order'];
const BOT_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegram|discord|slack|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|curl|wget|python-requests|axios|node-fetch|go-http|java\/|libwww|scrapy|semrush|ahrefs|mj12|dotbot|petalbot|yandex|baidu|sogou|duckduckbot|applebot|amazonbot|gptbot|claudebot|ccbot|bytespider/i;
const isBot = ua => !ua || BOT_RE.test(String(ua));
const deviceOf = ua => /iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua || '') ? 'tablet'
  : (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua || '') ? 'mobile' : 'desktop');
const hashSession = sid => sid ? crypto.createHash('sha256').update('zstore-analytics:' + String(sid).slice(0, 64)).digest('hex').slice(0, 32) : null;
const clean = (v, n) => { const s = String(v == null ? '' : v).trim().slice(0, n); return s || null; };
/* Validate + normalise a client event. Returns null for anything invalid. */
function cleanEvent(body) {
  const b = body || {};
  const event = String(b.event || '');
  if (!EVENTS.includes(event) || event === 'order') return null; // orders are server-recorded only
  const path = clean(b.path, 180) || '/';
  if (!path.startsWith('/')) return null;
  return {
    event, path,
    product_id: Number.isFinite(Number(b.product_id)) && Number(b.product_id) > 0 ? Math.trunc(Number(b.product_id)) : null,
    brand: clean(b.brand, 80), model: clean(b.model, 80), term: clean(b.term, 120),
    value: Number.isFinite(Number(b.value)) ? Math.max(0, Math.min(Number(b.value), 1e7)) : null,
  };
}
/* Dedupe window (seconds) per event: a refresh / double-fire inside the
 * window for the same session+target counts once. */
const DEDUPE = { page_view: 30, product_view: 30, brand_view: 30, model_view: 30, search: 60, add_to_cart: 3, checkout_start: 120, order: 0 };
async function record(db, ev, sid, ua) {
  if (!ev || isBot(ua)) return { recorded: false, reason: 'bot' };
  const session = hashSession(sid);
  if (!session) return { recorded: false, reason: 'no-session' };
  const win = DEDUPE[ev.event] || 0;
  if (win > 0) {
    const dup = await db.get(
      `SELECT 1 FROM analytics_events WHERE event=? AND session_hash=? AND COALESCE(path,'')=COALESCE(?,'')
       AND COALESCE(product_id,0)=COALESCE(?,0) AND COALESCE(term,'')=COALESCE(?,'')
       AND created_at >= DATE_SUB(NOW(), INTERVAL ? SECOND) LIMIT 1`,
      ev.event, session, ev.path, ev.product_id, ev.term, win);
    if (dup) return { recorded: false, reason: 'duplicate' };
  }
  await db.run('INSERT INTO analytics_events(event,path,product_id,brand,model,term,session_hash,device,value) VALUES(?,?,?,?,?,?,?,?,?)',
    ev.event, ev.path, ev.product_id, ev.brand, ev.model, ev.term, session, deviceOf(ua), ev.value);
  return { recorded: true };
}
/* Funnel math, pure for tests. */
function funnel(counts, visitors) {
  const c = k => Number((counts || {})[k] || 0);
  const pct = (a, b) => b > 0 ? Math.round(a / b * 1000) / 10 : 0;
  return {
    visitors: Number(visitors || 0), page_views: c('page_view'), product_views: c('product_view'),
    searches: c('search'), add_to_cart: c('add_to_cart'), checkout_start: c('checkout_start'), orders: c('order'),
    view_to_cart_pct: pct(c('add_to_cart'), c('product_view')),
    cart_to_checkout_pct: pct(c('checkout_start'), c('add_to_cart')),
    checkout_to_order_pct: pct(c('order'), c('checkout_start')),
    visitor_conversion_pct: pct(c('order'), Number(visitors || 0)),
  };
}
module.exports = { EVENTS, isBot, deviceOf, hashSession, cleanEvent, record, funnel, DEDUPE };
