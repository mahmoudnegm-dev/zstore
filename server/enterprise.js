'use strict';
/* Z.STORE enterprise phase: offers, coupons, reviews, stock alerts, newsletter,
 * homepage sections (draft/publish), search suggest, bulk products, CSV export.
 * Pure pricing logic is exported and unit-tested without a DB (tests/enterprise.test.js);
 * this module deliberately requires nothing at load time - mount() receives its deps
 * from server.js, mirroring server/chat.js.
 *
 * Conventions (documented for the admin/storefront built against this contract):
 * - Offer `type` (daily/flash/weekend/...) is a classification/template label; the
 *   active window is governed by active + starts_at/ends_at + usage_limit.
 * - Offer scope: every scope that is set must match (product_ids AND brand AND category_id).
 * - Offer min_subtotal is checked against the eligible (in-scope) subtotal.
 * - bogo: discount_value = % off the cheapest unit of each pair (default 100 = free).
 * - bundle: needs >= 2 distinct eligible products, then percent/fixed per discount_type.
 * - Coupon min_subtotal / max_discount are checked against the whole cart subtotal.
 * - calcTotals free-delivery threshold is checked after the discount; 0 disables it.
 * - All money is rounded to 2 decimals; discounts never exceed their base.
 *
 * Phase 2 (storefront + server):
 * - Offers auto-apply at checkout: the SINGLE best active offer wins (largest
 *   discount; ties broken by priority DESC then id DESC). Offers never stack
 *   with each other. A coupon DOES stack on top, but its percent/min_subtotal/
 *   max_discount are computed on the post-offer amount (subtotal - offer
 *   discount), so the same pound is never discounted twice. Total discount is
 *   capped at the subtotal. POST /checkout/quote and order creation share
 *   checkoutQuote() so the preview can never disagree with the charge.
 * - Ticker settings contract (admin UI writes these settings keys):
 *   ticker_enabled '1'/'0', ticker_items (newline- or |-separated Arabic
 *   texts, optional internal link as "text::/path"), ticker_speed (seconds
 *   per loop, default 30, clamped 5-120). Unset keys fall back to enabled +
 *   default offer lines; an explicitly empty ticker_items hides the ticker.
 * - Loyalty: 1 point per full 100 EGP of the final order total, earned only
 *   when the shop confirms/completes the order (account and/or normalised
 *   phone) - a pending guest order with an unverified phone earns nothing,
 *   so fake orders cannot farm points. Signed-in customers may redeem
 *   points at checkout (settings: loyalty_redeem_enabled,
 *   loyalty_point_value EGP/point default 1, loyalty_max_redeem_percent
 *   default 20% of the post-offer/coupon merchandise amount, before
 *   delivery). Redemption is a ledger debit (a hold) inside the order
 *   transaction so the same points cannot be spent twice; cancelling
 *   restores the hold and reverses any earned points, and every status
 *   transition reconciles the ledger to the desired net for that status
 *   (loyaltyTransitionDelta), so cancel/restore cycles stay truthful.
 *   Guests cannot redeem: a phone number alone must never spend someone
 *   else's balance.
 * - Offer/coupon usage likewise counts only on confirmation/completion
 *   (orders.usage_counted tracks it; usage limits are re-checked under row
 *   locks at that moment, first confirmed wins). Pending orders therefore
 *   cannot burn a limited coupon/offer, and cancelling a confirmed order
 *   restores the usage. The discount on a pending order is provisional
 *   until confirmation, which the storefront already tells the customer.
 * - Variants: a cart line may carry variant_id; the variant must belong to
 *   the product and be active, and its DB price (fallback: product price)
 *   is what gets charged. A mismatched/inactive variant marks the line
 *   invalid instead of silently pricing it as the base product.
 * - Warehouse stock is per-location bookkeeping; it does NOT change
 *   products.stock (the sellable quantity), avoiding double counting. */

const OFFER_TYPES = ['daily', 'flash', 'weekend', 'seasonal', 'percent', 'fixed', 'bundle', 'bogo', 'brand', 'category', 'clearance'];
const DISCOUNT_TYPES = ['percent', 'fixed', 'bogo', 'bundle'];
const REVIEW_STATUSES = ['pending', 'approved', 'rejected'];
const ALERT_STATUSES = ['pending', 'notified', 'done', 'cancelled'];
const DEFAULT_SECTIONS = [
  { key: 'hero', title: 'البانر الرئيسي', type: 'hero', enabled: 1, sort: 0 },
  { key: 'offers', title: 'العروض', type: 'offers', enabled: 1, sort: 1 },
  { key: 'featured', title: 'منتجات مميزة', type: 'products', enabled: 1, sort: 2 },
  { key: 'newest', title: 'وصل حديثاً', type: 'products', enabled: 1, sort: 3 },
  { key: 'deals', title: 'خصومات', type: 'products', enabled: 1, sort: 4 },
  { key: 'brands', title: 'العلامات التجارية', type: 'brands', enabled: 1, sort: 5 },
  { key: 'reviews', title: 'تقييمات العملاء', type: 'reviews', enabled: 1, sort: 6 },
  { key: 'newsletter', title: 'النشرة البريدية', type: 'newsletter', enabled: 1, sort: 7 },
];

const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const truthy = v => v === true || v === 1 || v === '1' || v === 'true';

/* Parse a date/datetime bound. Date-only ends_at means "through that day".
 * Naive datetimes are local (server TZ = Africa/Cairo, same as the DB session). */
function parseBound(v, isEnd) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const d = new Date(s + (isEnd ? 'T23:59:59' : 'T00:00:00')); return isNaN(d) ? null : d; }
  const d = new Date(s.replace(' ', 'T'));
  return isNaN(d) ? null : d;
}
const asDate = v => (v instanceof Date ? v : parseBound(v, false)) || new Date();

function windowActive(row, now) {
  if (!row || !truthy(row.active === undefined ? 1 : row.active)) return false;
  const t = asDate(now).getTime();
  const from = parseBound(row.starts_at, false), to = parseBound(row.ends_at, true);
  if (from && t < from.getTime()) return false;
  if (to && t > to.getTime()) return false;
  const limit = row.usage_limit == null || row.usage_limit === '' ? null : num(row.usage_limit);
  if (limit != null && limit > 0 && num(row.used_count) >= limit) return false;
  return true;
}
function offerActive(offer, now) { return windowActive(offer, now); }

function productMap(products) {
  const m = new Map();
  if (!products) return m;
  if (products instanceof Map) { for (const [k, v] of products) m.set(Number(k), v); return m; }
  if (Array.isArray(products)) { for (const p of products) if (p && p.id != null) m.set(Number(p.id), p); return m; }
  for (const [k, v] of Object.entries(products)) m.set(Number(k), v);
  return m;
}
function parseIdList(v) {
  if (Array.isArray(v)) return v.map(x => Math.trunc(num(x))).filter(x => x > 0);
  if (typeof v === 'string' && v.trim()) { try { return parseIdList(JSON.parse(v)); } catch (_) { return v.split(',').map(x => Math.trunc(num(x))).filter(x => x > 0); } }
  return [];
}
/* Normalise cart lines against server-side product rows. Client prices are never read.
 * A line may carry variant_id: the variant row (from `variants`, DB-loaded) must
 * belong to the product and be active, otherwise the line is flagged invalid and
 * priced 0 - callers must reject it, never fall back to the base price.
 * A price of 0 (or less) means "price set in shop" (السعر يُحدد من المحل): such
 * a line is likewise invalid + unpriced, so quote/coupon/order paths reject it
 * instead of ever charging 0 EGP for it. */
function cartLines(items, products, variants) {
  const byId = productMap(products), byVariant = productMap(variants), lines = [];
  const priced = line => (line.price > 0 ? line : { ...line, price: 0, invalid: true, unpriced: true });
  for (const it of Array.isArray(items) ? items : []) {
    const pid = Math.trunc(num(it && (it.product_id != null ? it.product_id : it.id)));
    const p = byId.get(pid); if (!p) continue;
    const qty = Math.min(Math.max(Math.trunc(num(it.qty, 1)) || 1, 1), 1000);
    const vid = Math.trunc(num(it && it.variant_id));
    if (vid > 0) {
      const v = byVariant.get(vid);
      if (!v || Number(v.product_id) !== pid || !truthy(v.active === undefined ? 1 : v.active)) {
        lines.push({ product_id: pid, product: p, qty, price: 0, variant_id: vid, variant: null, invalid: true });
        continue;
      }
      lines.push(priced({
        product_id: pid, product: p, qty,
        price: Math.max(num(v.price == null ? p.price : v.price), 0),
        variant_id: vid,
        variant: { id: vid, product_id: pid, color: v.color || null, storage: v.storage || null, sku: v.sku || null, stock: v.stock },
      }));
      continue;
    }
    lines.push(priced({ product_id: pid, product: p, qty, price: Math.max(num(p.price), 0), variant_id: null, variant: null }));
  }
  return lines;
}
const linesSubtotal = lines => round2(lines.reduce((s, l) => s + l.price * l.qty, 0));

function offerEligible(offer, line) {
  const ids = parseIdList(offer.product_ids);
  if (ids.length && !ids.includes(line.product_id)) return false;
  if (offer.brand && String(line.product.brand || '').trim().toLowerCase() !== String(offer.brand).trim().toLowerCase()) return false;
  if (offer.category_id != null && offer.category_id !== '' && Number(line.product.category_id) !== Number(offer.category_id)) return false;
  return true;
}

/* Discount (EGP) an offer gives on a cart. 0 when inactive / out of scope / below min. */
function offerDiscount(offer, items, products, now, variants) {
  if (!offer || !offerActive(offer, now)) return 0;
  const lines = cartLines(items, products, variants).filter(l => !l.invalid && offerEligible(offer, l));
  if (!lines.length) return 0;
  const base = linesSubtotal(lines);
  if (base <= 0 || base < num(offer.min_subtotal)) return 0;
  const type = String(offer.type || '').toLowerCase();
  const dtype = String(offer.discount_type || (type === 'bogo' || type === 'bundle' ? type : 'percent')).toLowerCase();
  const value = Math.max(num(offer.discount_value != null ? offer.discount_value : offer.value), 0);
  let discount = 0;
  if (type === 'bogo' || dtype === 'bogo') {
    const pct = value > 0 ? Math.min(value, 100) : 100;
    const units = [];
    for (const l of lines) for (let i = 0; i < l.qty; i++) units.push(l.price);
    units.sort((a, b) => a - b);
    const free = Math.floor(units.length / 2);
    discount = units.slice(0, free).reduce((s, p) => s + p, 0) * pct / 100;
  } else if (type === 'bundle' || dtype === 'bundle') {
    if (new Set(lines.map(l => l.product_id)).size < 2) return 0;
    discount = dtype === 'fixed' ? value : base * Math.min(value, 100) / 100;
  } else if (dtype === 'fixed') discount = value;
  else discount = base * Math.min(value, 100) / 100; // percent (default)
  return round2(Math.min(Math.max(discount, 0), base));
}

/* ctx: { now, subtotal, used_count, phone_used (or phone_redemptions), phone }.
 * used_count falls back to coupon.used_count; the route passes live redemption counts. */
function validateCouponRules(coupon, ctx = {}) {
  const subtotal = round2(Math.max(num(ctx.subtotal), 0));
  const fail = message => ({ ok: false, code: coupon ? String(coupon.code || '').toUpperCase() : null, discount: 0, subtotal, total: subtotal, message });
  if (!coupon) return fail('كود الخصم غير صحيح');
  const code = String(coupon.code || '').toUpperCase();
  if (!truthy(coupon.active === undefined ? 1 : coupon.active)) return fail('كود الخصم غير مفعّل');
  const t = asDate(ctx.now).getTime();
  const from = parseBound(coupon.starts_at, false), to = parseBound(coupon.ends_at, true);
  if (from && t < from.getTime()) return fail('كود الخصم لم يبدأ بعد');
  if (to && t > to.getTime()) return fail('كود الخصم منتهي الصلاحية');
  const used = ctx.used_count != null ? num(ctx.used_count) : num(coupon.used_count);
  if (coupon.usage_limit != null && coupon.usage_limit !== '' && num(coupon.usage_limit) > 0 && used >= num(coupon.usage_limit))
    return fail('تم استنفاد عدد مرات استخدام كود الخصم');
  const phoneUsed = ctx.phone_used != null ? num(ctx.phone_used) : (ctx.phone_redemptions != null ? num(ctx.phone_redemptions) : null);
  if (coupon.per_phone_limit != null && coupon.per_phone_limit !== '' && num(coupon.per_phone_limit) > 0 && phoneUsed != null && phoneUsed >= num(coupon.per_phone_limit))
    return fail('لقد استخدمت كود الخصم بالحد الأقصى المسموح لرقمك');
  if (subtotal < num(coupon.min_subtotal)) return fail('الحد الأدنى للطلب لاستخدام الكود هو ' + round2(num(coupon.min_subtotal)));
  const value = Math.max(num(coupon.value), 0);
  let discount = String(coupon.type || 'percent').toLowerCase() === 'fixed' ? value : subtotal * Math.min(value, 100) / 100;
  if (coupon.max_discount != null && coupon.max_discount !== '' && num(coupon.max_discount) > 0) discount = Math.min(discount, num(coupon.max_discount));
  discount = round2(Math.min(Math.max(discount, 0), subtotal));
  if (discount <= 0) return fail('كود الخصم لا يمنح خصماً على هذا الطلب');
  return { ok: true, code, discount, subtotal, total: round2(subtotal - discount), message: 'تم تطبيق كود الخصم' };
}

/* calcTotals({ subtotal, discount, delivery (bool, default true),
 *              delivery_fee, free_delivery_over }) -> { subtotal, discount, delivery_fee, total }
 * Also accepts calcTotals(items, products, opts). */
function calcTotals(input, products, opts) {
  let o = input || {};
  if (Array.isArray(input)) o = { ...(opts || {}), subtotal: linesSubtotal(cartLines(input, products)) };
  const subtotal = round2(Math.max(num(o.subtotal), 0));
  const discount = round2(Math.min(Math.max(num(o.discount), 0), subtotal));
  const isDelivery = o.delivery === undefined && o.is_delivery === undefined ? true : truthy(o.delivery !== undefined ? o.delivery : o.is_delivery);
  let fee = isDelivery ? Math.max(num(o.delivery_fee != null ? o.delivery_fee : o.deliveryFee), 0) : 0;
  const freeOver = num(o.free_delivery_over != null ? o.free_delivery_over : o.freeDeliveryOver);
  if (fee > 0 && freeOver > 0 && subtotal - discount >= freeOver) fee = 0;
  fee = round2(fee);
  return { subtotal, discount, delivery_fee: fee, total: round2(subtotal - discount + fee) };
}

/* ---------------- phase 2: ticker, checkout quote, loyalty, filters ---------------- */
const TICKER_DEFAULT_ITEMS = [
  'أجهزة أصلية بضمان حقيقي::/products',
  'صيانة على إيد متخصصين::/repair',
  'فروعنا: كفر الزيات ومدينة نصر::/contact',
  'الدفع كاش أو InstaPay أو فودافون كاش أو Visa',
  'تحقق من ضمان جهازك برقم IMEI من الموقع::/warranty',
  'تابع حالة صيانة جهازك أونلاين::/repair',
];
const TICKER_DEFAULTS = { ticker_enabled: '1', ticker_items: TICKER_DEFAULT_ITEMS.join('\n'), ticker_speed: '30' };

/* Parse ticker_items: newline- or |-separated, optional "text::/path" link.
 * Only internal paths are kept as links (no external/javascript: URLs). */
function parseTickerItems(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(/[\n|]+/);
  const out = [];
  for (const part of parts) {
    const s = String(part == null ? '' : part).trim();
    if (!s) continue;
    const i = s.indexOf('::');
    let text = (i >= 0 ? s.slice(0, i) : s).trim().slice(0, 160);
    let link = i >= 0 ? s.slice(i + 2).trim() : null;
    if (link && !/^\/(?!\/)[^\s"'<>]*$/.test(link)) link = null;
    if (text) out.push({ text, link: link || null });
    if (out.length >= 20) break;
  }
  return out;
}

/* Normalise the three ticker settings. Unset or empty items -> seeded
 * defaults (admin hides the ticker via ticker_enabled='0'); speed 5-120. */
function tickerSettings(raw = {}) {
  const enabledRaw = raw.ticker_enabled;
  const enabled = enabledRaw === undefined || enabledRaw === null || enabledRaw === '' ? true : truthy(enabledRaw);
  const itemsRaw = raw.ticker_items === undefined || raw.ticker_items === null || !String(raw.ticker_items).trim() ? TICKER_DEFAULTS.ticker_items : String(raw.ticker_items);
  const speedNum = num(raw.ticker_speed, NaN);
  const speed = Number.isFinite(speedNum) && speedNum > 0 ? Math.min(Math.max(Math.round(speedNum), 5), 120) : 30;
  const items = parseTickerItems(itemsRaw);
  return {
    ticker_enabled: enabled ? '1' : '0',
    ticker_items: itemsRaw,
    ticker_speed: String(speed),
    ticker: { enabled: enabled && items.length > 0, speed, items },
  };
}

/* Best single active offer for a cart (see stacking rules in the header). */
function bestOffer(offers, items, products, now, variants) {
  let best = null;
  for (const offer of Array.isArray(offers) ? offers : []) {
    const discount = offerDiscount(offer, items, products, now, variants);
    if (discount <= 0) continue;
    const cand = { offer, discount };
    if (!best || discount > best.discount ||
        (discount === best.discount && (num(offer.priority) > num(best.offer.priority) ||
          (num(offer.priority) === num(best.offer.priority) && num(offer.id) > num(best.offer.id)))))
      best = cand;
  }
  return best; // { offer, discount } | null
}

/* Loyalty redemption settings (admin-editable via /api/settings). Unset keys
 * default to enabled, 1 EGP per point, max 20% of the merchandise amount
 * after offer+coupon. Values are clamped so a bad setting can never make
 * points worth more than the order. */
const LOYALTY_DEFAULTS = { loyalty_redeem_enabled: '1', loyalty_point_value: '1', loyalty_max_redeem_percent: '20' };
function loyaltySettings(raw = {}) {
  const enRaw = raw.loyalty_redeem_enabled;
  const enabled = enRaw === undefined || enRaw === null || enRaw === '' ? true : truthy(enRaw);
  const pv = num(raw.loyalty_point_value, NaN);
  const pointValue = Number.isFinite(pv) && pv > 0 ? Math.min(Math.max(round2(pv), 0.01), 1000) : 1;
  const mp = num(raw.loyalty_max_redeem_percent, NaN);
  const maxPercent = Number.isFinite(mp) ? Math.min(Math.max(mp, 0), 100) : 20;
  return {
    loyalty_redeem_enabled: enabled ? '1' : '0',
    loyalty_point_value: String(pointValue),
    loyalty_max_redeem_percent: String(maxPercent),
    loyalty: { enabled, point_value: pointValue, max_percent: maxPercent, points_per_100_egp: 1 },
  };
}

/* How many points may be spent on `base` (post-offer/coupon merchandise,
 * before delivery). Requested points are clamped to balance / max-% / base;
 * `error` is set only for hard failures (redemption disabled, or requesting
 * more points than the balance) so order creation can reject those. */
function loyaltyRedemption({ requested, balance, base, point_value, max_percent, enabled } = {}) {
  const req = Math.max(Math.trunc(num(requested)), 0);
  const bal = Math.max(Math.trunc(num(balance)), 0);
  const b = round2(Math.max(num(base), 0));
  const pv = num(point_value) > 0 ? num(point_value) : 1;
  const mp = Math.min(Math.max(num(max_percent, 20), 0), 100);
  const maxPoints = enabled === false ? 0
    : Math.max(Math.min(bal, Math.floor(b * mp / 100 / pv), Math.floor(b / pv)), 0);
  const points = Math.min(req, maxPoints);
  let error = null;
  if (req > 0 && enabled === false) error = 'استبدال نقاط الولاء غير مفعّل حالياً';
  else if (req > bal) error = 'رصيد نقاط الولاء لا يكفي (رصيدك ' + bal + ' نقطة)';
  return {
    requested: req, points, discount: round2(Math.min(points * pv, b)),
    max_points: maxPoints, balance: bal, point_value: pv, max_percent: mp,
    capped: req > points && !error, error,
  };
}

/* Net loyalty effect of an order from its ledger rows. Earn rows are
 * 'order CODE', redemption debits 'redeem order CODE'; cancel/restore rows
 * are excluded from the original net. loyaltyOrderDelta returns the points
 * to insert when crossing the cancelled boundary (0 = nothing to do), so
 * cancel -> restore -> cancel cycles stay truthful. */
function loyaltyOrderOriginal(rows) {
  let net = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const reason = String((r && r.reason) || '');
    if (reason.startsWith('order ') || reason.startsWith('redeem order ')) net += Math.trunc(num(r.points));
  }
  return net;
}
function loyaltyOrderDelta(rows, toCancelled) {
  const list = Array.isArray(rows) ? rows : [];
  const net = list.reduce((sum, r) => sum + Math.trunc(num(r && r.points)), 0);
  if (toCancelled) return net !== 0 ? -net : 0;
  return net === 0 ? loyaltyOrderOriginal(list) : 0;
}

/* Order-benefit state machine (security phase): offer/coupon usage and
 * loyalty EARN count only once the shop confirms/completes the order;
 * the loyalty redemption hold applies from creation until cancellation.
 * Desired ledger net for a status: cancelled 0, pending -redeemed,
 * confirmed/completed earned-redeemed. The transition delta is simply
 * desired - current net, which is cycle-safe for any sequence of status
 * changes and also reconciles legacy orders whose earn was credited at
 * creation (their pending net already includes it, so confirming adds 0
 * and cancelling reverses it). */
const ORDER_COMMITTED = ['confirmed', 'completed'];
const orderBenefitsCounted = status => ORDER_COMMITTED.includes(String(status || ''));
/* Whether usage is currently counted for an order row. A confirmed/completed
 * order with usage_counted=0 can only come from restoring a pre-fix backup
 * (or a manual edit): its usage was counted under the old model, so treat
 * it as counted rather than counting it a second time. */
const usageCountedEffective = order => Number(order && order.usage_counted || 0) === 1 || orderBenefitsCounted(order && order.status);
function loyaltyDesiredNet(status, redeemed, earned) {
  const r = Math.max(Math.trunc(num(redeemed)), 0), e = Math.max(Math.trunc(num(earned)), 0);
  if (status === 'cancelled') return 0;
  return (orderBenefitsCounted(status) ? e : 0) - r;
}
function loyaltyTransitionDelta(rows, status, redeemed, earned) {
  const net = (Array.isArray(rows) ? rows : []).reduce((sum, r) => sum + Math.trunc(num(r && r.points)), 0);
  return loyaltyDesiredNet(status, redeemed, earned) - net;
}

/* Escape LIKE wildcards in user search text (pair with ESCAPE '\\' in SQL)
 * and clamp a user-supplied LIMIT into [1, max] so a negative limit can
 * never reach MySQL as LIMIT -5. */
const likeEscape = s => String(s == null ? '' : s).replace(/[\\%_]/g, c => '\\' + c);
function clampLimit(v, dflt, max) {
  const n = Math.trunc(num(v, NaN));
  if (!Number.isFinite(n)) return dflt;
  return Math.min(Math.max(n, 1), max);
}

/* ---------- Arabic-aware product search ----------
 * Shoppers type brand names in Arabic (ايفون، سامسونج...) while product
 * names/brands are stored in English, and Arabic spelling varies freely
 * (آيفون/ايفون، شاشة/شاشه، على/علي). Both the public product search and the
 * suggest endpoint share this: the query is normalised (hamza forms, ة/ه,
 * ي/ى, diacritics, Arabic-Indic digits), split into tokens, and each token
 * expands to its synonyms; tokens AND together, synonyms OR. The SQL side
 * normalises the stored columns the same way so شاشه finds شاشة.
 * Generic words (موبايل/هاتف/phone...) carry no signal next to a real term
 * and are dropped; on their own they mean "phones" = everything outside the
 * accessories/parts categories. A half-typed token (ايفو) still expands via
 * prefix match against the synonym keys, which is what suggest needs. */
function normalizeSearchText(v) {
  return String(v == null ? '' : v)
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '') // diacritics + tatweel
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[^a-z0-9؀-ۿ]+/g, ' ')
    .trim().replace(/\s+/g, ' ');
}
/* Keys are stored already normalised (ة->ه etc.); values are extra LIKE terms
 * (the typed token itself is always searched too). */
const SEARCH_SYNONYMS = {
  'ايفون': ['iphone', 'apple'], 'ابل': ['apple', 'iphone'],
  'سامسونج': ['samsung'], 'جالاكسي': ['galaxy'], 'جالكسي': ['galaxy'],
  'شاومي': ['xiaomi'], 'ريدمي': ['redmi', 'xiaomi'], 'بوكو': ['poco', 'xiaomi'],
  'اوبو': ['oppo'], 'ريلمي': ['realme'], 'هواوي': ['huawei'], 'هونر': ['honor'],
  'فيفو': ['vivo'], 'نوكيا': ['nokia'], 'انفينكس': ['infinix'], 'تكنو': ['tecno'],
  'موتورولا': ['motorola'], 'ناثينج': ['nothing'], 'ايتل': ['itel'], 'ونبلس': ['oneplus'],
  'جراب': ['case', 'cover'], 'كفر': ['جراب', 'case'], 'اكسسوار': ['accessories'],
  'اكسسوارات': ['accessories', 'اكسسوار'], 'شاحن': ['charger'], 'سماعه': ['earbuds', 'headphones'],
  'ساعه': ['watch'], 'برو': ['pro'], 'ماكس': ['max'], 'بلس': ['plus'],
  'الترا': ['ultra'], 'نوت': ['note'], 'اير': ['air'], 'ميني': ['mini'], 'لايت': ['lite'],
  'charger': ['شاحن'], 'case': ['جراب'], 'cover': ['جراب'], 'watch': ['ساعه'],
};
const SEARCH_PHRASES = [['اي فون', 'ايفون'], ['ون بلس', 'ونبلس'], ['وان بلس', 'ونبلس'], ['one plus', 'oneplus']];
const SEARCH_GENERIC = new Set(['موبايل', 'موبايلات', 'هاتف', 'هواتف', 'جوال', 'تليفون', 'تلفون', 'محمول', 'جهاز', 'اجهزه', 'phone', 'phones', 'mobile', 'smartphone', 'smartphones', 'cellphone']);
/* -> { groups: [[term, ...], ...], genericOnly } one group per meaningful token. */
function searchTermGroups(query) {
  let text = ' ' + normalizeSearchText(String(query == null ? '' : query).slice(0, 120)) + ' ';
  for (const [phrase, joined] of SEARCH_PHRASES) text = text.split(' ' + phrase + ' ').join(' ' + joined + ' ');
  const tokens = text.trim().split(' ').filter(Boolean).slice(0, 6);
  const meaningful = tokens.filter(t => !SEARCH_GENERIC.has(t));
  const groups = meaningful.map(token => {
    const terms = new Set([token]);
    for (const [key, syns] of Object.entries(SEARCH_SYNONYMS)) {
      // exact token, or a half-typed prefix of the Arabic brand word (suggest)
      if (key === token || (token.length >= 3 && key.startsWith(token))) syns.forEach(s => terms.add(s));
    }
    return [...terms];
  });
  return { groups, genericOnly: tokens.length > 0 && meaningful.length === 0 };
}
/* SQL mirror of normalizeSearchText for a stored column (no diacritic strip:
 * catalogue text does not carry them; digits stay as stored). */
const searchNormCol = col => {
  let e = `LOWER(COALESCE(${col},''))`;
  for (const [from, to] of [['أ', 'ا'], ['إ', 'ا'], ['آ', 'ا'], ['ة', 'ه'], ['ى', 'ي'], ['ؤ', 'و'], ['ئ', 'ي']])
    e = `REPLACE(${e},'${from}','${to}')`;
  return e;
};
/* Build a parameterised WHERE fragment for a product search.
 * cols: { name, brand, category, slug } SQL column expressions (category/slug
 * optional). Returns { sql, params } or null when the query has no terms. */
function buildSearchClause(query, cols) {
  const { groups, genericOnly } = searchTermGroups(query);
  const columns = [cols.name, cols.brand, cols.category, cols.slug].filter(Boolean).map(searchNormCol);
  if (genericOnly) {
    if (!cols.slug) return { sql: '1=1', params: [] };
    return { sql: `(COALESCE(${cols.slug},'') NOT IN ('accessories','parts'))`, params: [] };
  }
  if (!groups.length) return null;
  const params = [], parts = groups.map(terms => {
    const ors = [];
    for (const term of terms) for (const col of columns) { ors.push(`${col} LIKE ? ESCAPE '\\\\'`); params.push('%' + likeEscape(term) + '%'); }
    return '(' + ors.join(' OR ') + ')';
  });
  return { sql: '(' + parts.join(' AND ') + ')', params };
}
/* Sum quantities per key (duplicate cart/order lines for one product or
 * variant must be judged against stock as a single aggregated demand). */
function aggregateQty(items, keyOf) {
  const m = new Map();
  for (const it of Array.isArray(items) ? items : []) {
    const k = keyOf(it);
    if (k == null) continue;
    m.set(k, (m.get(k) || 0) + Math.max(Math.trunc(num(it && it.qty, 1)) || 0, 0));
  }
  return m;
}

/* Full server-side checkout pricing. ctx: { offers, coupon, coupon_used_count,
 * coupon_phone_used, now, delivery, delivery_fee, free_delivery_over, variants,
 * loyalty_points (requested), loyalty_balance (null = guest/unknown),
 * loyalty_settings (raw settings object) }.
 * An invalid coupon does not throw: coupon_error carries the message and the
 * coupon discount is 0 (order creation rejects when a code was supplied).
 * Loyalty points act like a payment tender after offer+coupon: they do not
 * change the free-delivery threshold, which is judged on promo discounts. */
function checkoutQuote(items, products, ctx = {}) {
  const lines = cartLines(items, products, ctx.variants);
  const subtotal = linesSubtotal(lines);
  const best = subtotal > 0 ? bestOffer(ctx.offers, items, products, ctx.now, ctx.variants) : null;
  const offerDiscountAmt = best ? best.discount : 0;
  const afterOffer = round2(Math.max(subtotal - offerDiscountAmt, 0));
  let couponDiscount = 0, couponError = null, couponCode = null;
  if (ctx.coupon) {
    const v = validateCouponRules(ctx.coupon, { now: ctx.now, subtotal: afterOffer, used_count: ctx.coupon_used_count, phone_used: ctx.coupon_phone_used });
    couponCode = v.code;
    if (v.ok) couponDiscount = v.discount; else couponError = v.message;
  }
  const promoDiscount = round2(Math.min(offerDiscountAmt + couponDiscount, subtotal));
  const loySettings = loyaltySettings(ctx.loyalty_settings || {}).loyalty;
  const loyBase = round2(Math.max(subtotal - promoDiscount, 0));
  const loyRequested = Math.max(Math.trunc(num(ctx.loyalty_points != null ? ctx.loyalty_points : ctx.redeem_points)), 0);
  let loy = loyaltyRedemption({
    requested: loyRequested,
    balance: ctx.loyalty_balance == null ? 0 : ctx.loyalty_balance,
    base: loyBase, point_value: loySettings.point_value,
    max_percent: loySettings.max_percent, enabled: loySettings.enabled,
  });
  if (loyRequested > 0 && ctx.loyalty_balance == null)
    loy = { ...loy, points: 0, discount: 0, error: 'سجّل الدخول أولاً لاستبدال نقاط الولاء' };
  const discount = round2(Math.min(promoDiscount + loy.discount, subtotal));
  const totals = calcTotals({ subtotal, discount: promoDiscount, delivery: ctx.delivery, delivery_fee: ctx.delivery_fee, free_delivery_over: ctx.free_delivery_over });
  return {
    subtotal, after_offer: afterOffer,
    offer: best ? { id: best.offer.id != null ? Number(best.offer.id) : null, title: best.offer.title || null, type: best.offer.type || null } : null,
    offer_discount: offerDiscountAmt,
    coupon_code: couponDiscount > 0 ? couponCode : null,
    coupon_discount: couponDiscount,
    coupon_error: couponError,
    loyalty_points: loy.points,
    loyalty_discount: loy.discount,
    loyalty_max_points: loy.max_points,
    loyalty_balance: ctx.loyalty_balance == null ? null : loy.balance,
    loyalty_point_value: loy.point_value,
    loyalty_max_percent: loy.max_percent,
    loyalty_enabled: loySettings.enabled,
    loyalty_error: loy.error,
    invalid_lines: lines.filter(l => l.invalid).length,
    unpriced_lines: lines.filter(l => l.unpriced).length,
    discount, delivery_fee: totals.delivery_fee, total: round2(Math.max(totals.total - loy.discount, 0)),
  };
}

const LOYALTY_EGP_PER_POINT = 100;
const loyaltyPoints = total => Math.max(Math.floor(Math.max(num(total), 0) / LOYALTY_EGP_PER_POINT), 0);

/* Product attribute filters (storage / colour / RAM). Products store colours
 * and storages as comma lists; RAM is a first-class `ram` column ('8GB'),
 * with the legacy specs JSON ([{k:'RAM'|'Memory'|'الرام', v:'8GB'}]) as a
 * fallback for rows entered before the column existed. */
const splitList = v => (Array.isArray(v) ? v : String(v == null ? '' : v).split(',')).map(x => String(x).trim()).filter(Boolean);
const RAM_KEY = /^(ram|memory|الرام|الذاكرة العشوائية)$/;
function ramOf(product) {
  const col = normRam(product && product.ram);
  if (col) return col;
  let specs = product && product.specs;
  if (typeof specs === 'string') { try { specs = JSON.parse(specs); } catch (_) { specs = null; } }
  if (!Array.isArray(specs)) return null;
  for (const s of specs) {
    const k = String((s && s.k) || '').trim().toLowerCase();
    if (!RAM_KEY.test(k)) continue;
    const m = /(\d+(?:\.\d+)?)\s*(gb|جيجا)?/i.exec(String(s.v || ''));
    if (m) return Math.round(Number(m[1])) + 'GB';
  }
  return null;
}
const normRam = v => { const m = /(\d+(?:\.\d+)?)/.exec(String(v == null ? '' : v)); return m ? Math.round(Number(m[1])) + 'GB' : null; };
/* Admin-entered RAM: normalised '8GB', or null when empty/implausible. */
function validRam(v) {
  if (v == null || String(v).trim() === '') return null;
  const m = /^(\d+(?:\.\d+)?)\s*(gb|جيجا)?$/i.exec(String(v).trim());
  if (!m) return null;
  const n = Math.round(Number(m[1]));
  return n >= 1 && n <= 64 ? n + 'GB' : null;
}
/* Keep the specs sheet in sync with the ram column: set/replace the RAM row,
 * or drop it when ram is null. Other spec rows are preserved as-is. */
function syncRamSpecs(specs, ram) {
  const list = (Array.isArray(specs) ? specs : []).filter(s => !RAM_KEY.test(String((s && s.k) || '').trim().toLowerCase()));
  if (ram) list.push({ k: 'RAM', v: ram });
  return list;
}
function productMatchesFilters(product, f = {}) {
  if (!product) return false;
  const has = (list, want) => splitList(list).some(x => x.toLowerCase() === String(want).trim().toLowerCase());
  if (f.storage && !has(product.storages, f.storage)) return false;
  if (f.color && !has(product.colors, f.color)) return false;
  if (f.ram && ramOf(product) !== normRam(f.ram)) return false;
  return true;
}
/* Model grouping for brand pages: every available model gets its own filter
 * button (iPhone 17 / 16 / 13..., Galaxy S25 / A56..., Redmi Note 14...),
 * derived from the real product name so new stock appears automatically.
 * Variant words (Pro/Max/Ultra/Plus/FE...) stay inside their model group. */
const MODEL_RULES = [
  [/iphone\s+air/i, () => 'iPhone Air'],
  [/iphone\s+se\b/i, () => 'iPhone SE'],
  [/iphone\s+(xs|xr|x)\b/i, m => 'iPhone ' + m[1].toUpperCase()],
  [/iphone\s+(\d+)/i, m => 'iPhone ' + m[1]],
  [/galaxy\s+z\s*fold\s*(\d+)/i, m => 'Galaxy Z Fold ' + m[1]],
  [/galaxy\s+z\s*flip\s*(\d+)/i, m => 'Galaxy Z Flip ' + m[1]],
  [/galaxy\s+note\s*(\d+)/i, m => 'Galaxy Note ' + m[1]],
  [/galaxy\s+tab\s*([a-z]?\d+)/i, m => 'Galaxy Tab ' + m[1].toUpperCase()],
  [/galaxy\s+([samf])\s?(\d+)/i, m => 'Galaxy ' + m[1].toUpperCase() + m[2]],
  [/poco\s+([a-z])\s?(\d+)/i, m => 'POCO ' + m[1].toUpperCase() + m[2]],
  [/redmi\s+note\s+(\d+)/i, m => 'Redmi Note ' + m[1]],
  [/redmi\s+(\d+[a-z]?)/i, m => 'Redmi ' + m[1].toUpperCase()],
  [/xiaomi\s+(\d+t?)/i, m => 'Xiaomi ' + m[1].toUpperCase()],
  [/realme\s+note\s+(\d+)/i, m => 'Realme Note ' + m[1]],
  [/realme\s+c\s?(\d+)/i, m => 'Realme C' + m[1]],
  [/realme\s+gt\s*(\d*)/i, m => 'Realme GT' + (m[1] ? ' ' + m[1] : '')],
  [/realme\s+(\d+t?)/i, m => 'Realme ' + m[1].toUpperCase()],
  [/honor\s+magic\s*v\s*(\d+)/i, m => 'HONOR Magic V' + m[1]],
  [/honor\s+magic\s*(\d+)/i, m => 'HONOR Magic ' + m[1]],
  [/honor\s+win\s*rt\s*(\d*)/i, m => 'HONOR Win RT' + m[1]],
  [/honor\s+win/i, () => 'HONOR Win'],
  [/honor\s+robot/i, () => 'HONOR Robot Phone'],
  [/honor\s+choice\s+([a-z]\d+)/i, m => 'HONOR Choice ' + m[1].toUpperCase()],
  [/honor\s+play\s+(\d+[a-z]?)/i, m => 'HONOR Play ' + m[1].toUpperCase()],
  [/honor\s+x\s?(\d+[a-z]?)/i, m => 'HONOR X' + m[1].toLowerCase()],
  [/honor\s+(\d+)/i, m => 'HONOR ' + m[1]],
  [/iqoo\s+([a-z]\d+)/i, m => 'iQOO ' + m[1].toUpperCase()],
  [/vivo\s+([vxy])\s?(\d+)/i, m => 'vivo ' + m[1].toUpperCase() + m[2]],
  [/infinix\s+(note|hot|smart|zero|gt)\s+(edge|\d+)/i, m => 'Infinix ' + m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + ' ' + (m[2].toLowerCase() === 'edge' ? 'Edge' : m[2])],
  [/tecno\s+(spark\s+go|spark|camon|pova|phantom|pop)\s+(\d+|slim)/i, m => 'TECNO ' + m[1].replace(/\b\w/g, c => c.toUpperCase()) + ' ' + (m[2].toLowerCase() === 'slim' ? 'Slim' : m[2])],
  [/huawei\s+nova\s+y\s?(\d+)/i, m => 'Huawei Nova Y' + m[1]],
  [/huawei\s+nova\s+(\d+)/i, m => 'Huawei Nova ' + m[1]],
  [/huawei\s+mate\s*x\s?(\d+)/i, m => 'Huawei Mate X' + m[1]],
  [/huawei\s+mate\s+(\d+)/i, m => 'Huawei Mate ' + m[1]],
  [/huawei\s+pura\s+(\d+)/i, m => 'Huawei Pura ' + m[1]],
  [/huawei\s+p\s?(\d+)/i, m => 'Huawei P' + m[1]],
  [/oneplus\s+(nord|ace|turbo)\s+(\d+)/i, m => 'OnePlus ' + m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + ' ' + m[2]],
  [/oneplus\s+(\d+[a-z]?)/i, m => 'OnePlus ' + m[1].toUpperCase()],
  [/motorola\s+edge\s+(\d+)/i, m => 'Motorola Edge ' + m[1]],
  [/motorola\s+razr\s+(\d+)/i, m => 'Motorola Razr ' + m[1]],
  [/moto\s+g\s?(\d+)/i, m => 'Moto G' + m[1]],
  [/cmf\s+phone\s+(\d+)/i, m => 'CMF Phone ' + m[1]],
  [/nothing\s+phone\s*\(?\s*(\d+[a-z]?)/i, m => 'Nothing Phone (' + m[1].toLowerCase() + ')'],
  [/oppo\s+reno\s*(\d+)/i, m => 'OPPO Reno ' + m[1]],
  [/oppo\s+find\s+x\s?(\d+)/i, m => 'OPPO Find X' + m[1]],
  [/oppo\s+a\s?(\d+)/i, m => 'OPPO A' + m[1]],
];
const ACCESSORY_RULES = [
  [/شاشة حماية|protector/i, 'شاشات حماية'],
  [/جراب|case|cover/i, 'جرابات'],
  [/سماعة|headphone|earbuds|neckband/i, 'سماعات'],
  [/شاحن|كابل|باور|charger|cable|power\s*bank/i, 'شواحن وكابلات'],
  [/ساعة|watch/i, 'ساعات ذكية'],
];
const modelKey = label => String(label).toLowerCase().replace(/[^\w\u0600-\u06FF]+/g, '-').replace(/^-+|-+$/g, '');
function modelOf(product) {
  const p = product || {};
  const name = String(p.name || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const slug = String(p.category_slug || '').toLowerCase();
  if (slug === 'accessories' || /إكسسوار/.test(String(p.category_name || ''))) {
    for (const [re, label] of ACCESSORY_RULES) if (re.test(name)) return { key: modelKey(label), label };
    return { key: 'other-accessories', label: 'إكسسوارات أخرى' };
  }
  for (const [re, make] of MODEL_RULES) { const m = name.match(re); if (m) { const label = make(m); return { key: modelKey(label), label }; } }
  // Generic fallback: brand + first model-like token with a number, else brand.
  const brand = String(p.brand || p.category_name || '').trim();
  const rest = brand && name.toLowerCase().startsWith(brand.toLowerCase()) ? name.slice(brand.length).trim() : name;
  const tok = rest.match(/([A-Za-z\u0600-\u06FF]+\s?\d+[A-Za-z]?|\d+[A-Za-z]?)/);
  const label = (brand ? brand + ' ' : '') + (tok ? tok[1].trim() : 'أخرى');
  return { key: modelKey(label), label: label.trim() };
}
const MODEL_RANK = ['iphone air', 'iphone', 'galaxy z fold', 'galaxy z flip', 'galaxy s', 'galaxy note', 'galaxy a', 'galaxy m', 'galaxy f',
  'xiaomi', 'redmi note', 'redmi', 'poco', 'oppo find', 'oppo reno', 'oppo a', 'honor magic', 'honor', 'oneplus', 'nothing', 'cmf'];
function modelsFromProducts(rows) {
  const map = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const m = modelOf(r);
    if (!map.has(m.key)) map.set(m.key, { ...m, count: 0 });
    map.get(m.key).count++;
  }
  const rank = label => { const l = label.toLowerCase(); const i = MODEL_RANK.findIndex(r => l.startsWith(r)); return i < 0 ? 99 : i; };
  const num = label => { const m = label.match(/(\d+)/); return m ? Number(m[1]) : -1; };
  return [...map.values()].sort((a, b) => rank(a.label) - rank(b.label) || num(b.label) - num(a.label) || b.count - a.count || a.label.localeCompare(b.label));
}

function facetsFromProducts(rows) {
  const storages = new Map(), colors = new Map(), rams = new Map();
  const add = (m, v) => { const k = String(v).toLowerCase(); if (!m.has(k)) m.set(k, v); };
  for (const r of Array.isArray(rows) ? rows : []) {
    splitList(r && r.storages).forEach(v => add(storages, v));
    splitList(r && r.colors).forEach(v => add(colors, v));
    const ram = ramOf(r || {}); if (ram) add(rams, ram);
  }
  const size = v => { const m = /([\d.]+)\s*(tb|gb|mb)?/i.exec(v); if (!m) return 0; const n = Number(m[1]); return /tb/i.test(m[2] || '') ? n * 1024 : /mb/i.test(m[2] || '') ? n / 1024 : n; };
  return {
    storages: [...storages.values()].sort((a, b) => size(a) - size(b) || a.localeCompare(b)),
    colors: [...colors.values()].sort((a, b) => a.localeCompare(b)),
    rams: [...rams.values()].sort((a, b) => size(a) - size(b)),
  };
}

function normalizeSections(input) {
  const arr = Array.isArray(input) ? input : (input && Array.isArray(input.sections) ? input.sections : null);
  if (!arr) return null;
  const seen = new Set(), out = [];
  for (const [i, s] of arr.entries()) {
    if (!s || typeof s !== 'object') return null;
    const key = String(s.key || s.section_key || s.slug || '').trim().toLowerCase().slice(0, 60);
    if (!/^[a-z0-9_-]+$/.test(key) || seen.has(key)) return null;
    seen.add(key);
    out.push({
      key, section_key: key,
      title: String(s.title == null ? key : s.title).trim().slice(0, 200),
      subtitle: s.subtitle == null ? null : String(s.subtitle).trim().slice(0, 300),
      type: String(s.type || key).trim().slice(0, 40),
      config: s.config && typeof s.config === 'object' ? s.config : null,
      enabled: s.enabled === undefined ? 1 : (truthy(s.enabled) ? 1 : 0),
      sort: Math.trunc(num(s.sort != null ? s.sort : (s.order != null ? s.order : i))),
    });
  }
  return out.sort((a, b) => a.sort - b.sort).map((s, i) => ({ ...s, sort: i }));
}

function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // spreadsheet formula-injection guard
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const toCsv = (headers, rows) => '\ufeff' + [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

/* ---------------- routes ---------------- */
function mount(deps) {
  const { app, pub, db, P, h, limit, log, HttpError, bad, str, int, id, prodPrepare, PCOLS, norm, auth, custAttach, noStore } = deps;
  const n = (v, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
  const likeEsc = s => String(s).replace(/[\\%_]/g, c => '\\' + c);
  const normPhone = v => { let d = String(v || '').replace(/[^\d+]/g, ''); if (d.startsWith('+')) d = d.slice(1); if (d.startsWith('0020')) d = d.slice(4); if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2); return d; };

  /* Normalise an admin-supplied datetime for MySQL; throws on garbage. Date-only end = 23:59:59. */
  function dtInput(v, isEnd, label) {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    const s = String(v).trim();
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
    if (!m) throw bad('تاريخ غير صالح: ' + label);
    const time = m[2] ? `${m[2]}:${m[3]}:${m[4] || '00'}` : (isEnd ? '23:59:59' : '00:00:00');
    if (isNaN(new Date(`${m[1]}T${time}`))) throw bad('تاريخ غير صالح: ' + label);
    return `${m[1]} ${time}`;
  }
  function windowCheck(o) {
    if (o.starts_at && o.ends_at && o.ends_at < o.starts_at) throw bad('تاريخ الانتهاء قبل تاريخ البدء');
  }
  const optLimit = (v, label) => { if (v === undefined) return undefined; if (v === null || v === '' || n(v) <= 0) return null; const x = Math.trunc(n(v)); if (x <= 0) throw bad(label + ' غير صالح'); return x; };
  const nonNeg = (v, label) => { const x = n(v, -1); if (x < 0) throw bad(label + ' يجب ألا يكون سالباً'); return x; };

  /* Generic validated CRUD for offers/coupons (prepare returns column map; undefined = untouched). */
  function crud(name, table, perm, prepare, mapRow) {
    app.get(`/api/${name}`, P(perm), h(async (req, res) => {
      const rows = await db.all(`SELECT * FROM ${table} ORDER BY ${name === 'offers' ? 'priority DESC, id DESC' : 'id DESC'} LIMIT 500`);
      res.json(rows.map(mapRow));
    }));
    app.get(`/api/${name}/:id`, P(perm), h(async (req, res) => {
      const r = await db.get(`SELECT * FROM ${table} WHERE id=?`, id(req.params.id));
      if (!r) throw new HttpError(404, 'غير موجود');
      res.json(mapRow(r));
    }));
    app.post(`/api/${name}`, P(perm), h(async (req, res) => {
      const data = prepare(req.body || {}, null);
      const use = Object.keys(data).filter(c => data[c] !== undefined);
      let r;
      try { r = await db.run(`INSERT INTO ${table}(${use.map(c => '`' + c + '`').join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map(c => norm(data[c]))); }
      catch (e) { if (/duplicate/i.test(e.message)) throw new HttpError(409, 'القيمة مكررة (الكود مستخدم من قبل)'); throw e; }
      await log(req, 'create', name, r.insertId, data.title || data.code || null);
      res.json({ id: r.insertId, ...mapRow(await db.get(`SELECT * FROM ${table} WHERE id=?`, r.insertId)) });
    }));
    app.put(`/api/${name}/:id`, P(perm), h(async (req, res) => {
      const i = id(req.params.id), cur = await db.get(`SELECT * FROM ${table} WHERE id=?`, i);
      if (!cur) throw new HttpError(404, 'غير موجود');
      const data = prepare(req.body || {}, cur);
      const use = Object.keys(data).filter(c => data[c] !== undefined);
      if (use.length) {
        try { await db.run(`UPDATE ${table} SET ${use.map(c => '`' + c + '`=?').join(',')},updated_at=NOW() WHERE id=?`, ...use.map(c => norm(data[c])), i); }
        catch (e) { if (/duplicate/i.test(e.message)) throw new HttpError(409, 'القيمة مكررة (الكود مستخدم من قبل)'); throw e; }
      }
      await log(req, 'update', name, i, cur.title || cur.code || null);
      res.json({ ok: true, ...mapRow(await db.get(`SELECT * FROM ${table} WHERE id=?`, i)) });
    }));
    app.delete(`/api/${name}/:id`, P(perm), h(async (req, res) => {
      const i = id(req.params.id), cur = await db.get(`SELECT * FROM ${table} WHERE id=?`, i);
      if (!cur) throw new HttpError(404, 'غير موجود');
      try { await db.run(`DELETE FROM ${table} WHERE id=?`, i); }
      catch (e) { if (/FOREIGN KEY/i.test(e.message)) throw new HttpError(409, 'لا يمكن الحذف لوجود بيانات مرتبطة، استخدم الإيقاف بدلاً من الحذف'); throw e; }
      await log(req, 'delete', name, i, cur.title || cur.code || null);
      res.json({ ok: true });
    }));
  }

  const mapOffer = r => (r ? { ...r, product_ids: parseIdList(r.product_ids), active: Number(r.active) ? 1 : 0 } : r);
  function offerPrepare(b, cur) {
    const o = {};
    const type = b.type === undefined ? (cur ? cur.type : 'percent') : String(b.type).toLowerCase();
    if (!OFFER_TYPES.includes(type)) throw bad('نوع العرض غير صالح');
    if (b.type !== undefined || !cur) o.type = type;
    let dtype = b.discount_type === undefined ? (cur ? cur.discount_type : (type === 'bogo' || type === 'bundle' ? type : type === 'fixed' ? 'fixed' : 'percent')) : String(b.discount_type).toLowerCase();
    if (dtype === 'amount') dtype = 'fixed';
    if (!DISCOUNT_TYPES.includes(dtype)) throw bad('نوع الخصم غير صالح');
    if (b.discount_type !== undefined || !cur) o.discount_type = dtype;
    if (b.title !== undefined || !cur) { o.title = str(b.title, 200); if (!o.title) throw bad('عنوان العرض مطلوب'); }
    if (b.subtitle !== undefined) o.subtitle = str(b.subtitle, 300);
    if (b.description !== undefined) o.description = str(b.description, 2000);
    if (b.image !== undefined) o.image = str(b.image, 400);
    if (b.template !== undefined) o.template = str(b.template, 60);
    if (b.discount_value !== undefined || b.value !== undefined || !cur) {
      o.discount_value = nonNeg(b.discount_value != null ? b.discount_value : (b.value != null ? b.value : 0), 'قيمة الخصم');
      if ((dtype === 'percent' || dtype === 'bogo') && o.discount_value > 100) throw bad('نسبة الخصم لا تتجاوز 100%');
    }
    if (b.product_ids !== undefined) {
      const ids = parseIdList(b.product_ids);
      if (ids.length > 200) throw bad('عدد المنتجات كبير');
      o.product_ids = ids.length ? JSON.stringify(ids) : null;
    }
    if (b.brand !== undefined) o.brand = str(b.brand, 80) || null;
    if (b.category_id !== undefined) o.category_id = b.category_id ? int(b.category_id) : null;
    o.starts_at = dtInput(b.starts_at, false, 'بداية العرض');
    o.ends_at = dtInput(b.ends_at, true, 'نهاية العرض');
    windowCheck({ starts_at: o.starts_at !== undefined ? o.starts_at : cur && cur.starts_at, ends_at: o.ends_at !== undefined ? o.ends_at : cur && cur.ends_at });
    if (b.priority !== undefined) o.priority = int(b.priority);
    o.usage_limit = optLimit(b.usage_limit, 'حد الاستخدام');
    if (b.used_count !== undefined) o.used_count = Math.max(int(b.used_count), 0);
    if (b.min_subtotal !== undefined) o.min_subtotal = nonNeg(b.min_subtotal, 'الحد الأدنى');
    if (b.active !== undefined) o.active = truthy(b.active) ? 1 : 0;
    return o;
  }
  crud('offers', 'offers', 'content', offerPrepare, mapOffer);

  const mapCoupon = r => (r ? { ...r, active: Number(r.active) ? 1 : 0 } : r);
  function couponPrepare(b, cur) {
    const o = {};
    if (b.code !== undefined || !cur) {
      o.code = String(b.code || '').trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,40}$/.test(o.code)) throw bad('كود الخصم 3-40 حرفاً إنجليزياً/أرقام');
    }
    const type = b.type === undefined ? (cur ? cur.type : 'percent') : String(b.type).toLowerCase();
    if (!['percent', 'fixed'].includes(type)) throw bad('نوع الكوبون غير صالح');
    if (b.type !== undefined || !cur) o.type = type;
    if (b.value !== undefined || !cur) {
      o.value = nonNeg(b.value, 'قيمة الكوبون');
      if (o.value <= 0) throw bad('قيمة الكوبون يجب أن تكون أكبر من صفر');
      if (type === 'percent' && o.value > 100) throw bad('نسبة الخصم لا تتجاوز 100%');
    }
    if (b.min_subtotal !== undefined) o.min_subtotal = nonNeg(b.min_subtotal, 'الحد الأدنى');
    if (b.max_discount !== undefined) o.max_discount = b.max_discount === null || b.max_discount === '' || n(b.max_discount) <= 0 ? null : nonNeg(b.max_discount, 'الحد الأقصى للخصم');
    o.starts_at = dtInput(b.starts_at, false, 'بداية الكوبون');
    o.ends_at = dtInput(b.ends_at, true, 'نهاية الكوبون');
    windowCheck({ starts_at: o.starts_at !== undefined ? o.starts_at : cur && cur.starts_at, ends_at: o.ends_at !== undefined ? o.ends_at : cur && cur.ends_at });
    o.usage_limit = optLimit(b.usage_limit, 'حد الاستخدام');
    o.per_phone_limit = optLimit(b.per_phone_limit, 'حد الاستخدام للرقم');
    if (b.active !== undefined) o.active = truthy(b.active) ? 1 : 0;
    return o;
  }
  crud('coupons', 'coupons', 'content', couponPrepare, mapCoupon);

  /* Load cart products from DB (active only) and price the cart server-side. */
  async function priceCart(items) {
    const list = (Array.isArray(items) ? items : []).slice(0, 30);
    const ids = [...new Set(list.map(it => Math.trunc(n(it && (it.product_id != null ? it.product_id : it.id)))))].filter(x => x > 0);
    if (!ids.length) return { lines: [], subtotal: 0, missing: list.length > 0, variants: [] };
    const rows = await db.all(`SELECT id,name,brand,category_id,price,stock FROM products WHERE active=1 AND id IN (${ids.map(() => '?').join(',')})`, ...ids);
    const vids = [...new Set(list.map(it => Math.trunc(n(it && it.variant_id))))].filter(x => x > 0);
    const variants = vids.length
      ? await db.all(`SELECT id,product_id,color,storage,sku,price,stock,active FROM product_variants WHERE active=1 AND id IN (${vids.map(() => '?').join(',')})`, ...vids)
      : [];
    const lines = cartLines(list, rows, variants);
    return { lines, subtotal: linesSubtotal(lines), missing: lines.length !== list.length || lines.some(l => l.invalid), variants };
  }
  async function loyaltySettingsDb() {
    return loyaltySettings({
      loyalty_redeem_enabled: await db.setting('loyalty_redeem_enabled', undefined),
      loyalty_point_value: await db.setting('loyalty_point_value', undefined),
      loyalty_max_redeem_percent: await db.setting('loyalty_max_redeem_percent', undefined),
    });
  }
  /* Redemption rows are written only when an order is confirmed/completed
   * (see server.js applyOrderBenefits), so these counts are committed usage:
   * pending/fake orders never consume the coupon. */
  async function couponContext(coupon, subtotal, phone) {
    const used = Number((await db.get('SELECT COUNT(*) c FROM coupon_redemptions WHERE coupon_id=?', coupon.id)).c || 0);
    let phoneUsed = null;
    const ph = normPhone(phone);
    if (ph) phoneUsed = Number((await db.get('SELECT COUNT(*) c FROM coupon_redemptions WHERE coupon_id=? AND phone=?', coupon.id, ph)).c || 0);
    return { subtotal, used_count: used, phone_used: phoneUsed };
  }

  /* ---------- public ---------- */
  pub.get('/offers/active', h(async (req, res) => {
    const rows = await db.all(`SELECT * FROM offers WHERE active=1
      AND (starts_at IS NULL OR starts_at<=NOW()) AND (ends_at IS NULL OR ends_at>=NOW())
      AND (usage_limit IS NULL OR usage_limit<=0 OR used_count<usage_limit)
      ORDER BY priority DESC, id DESC LIMIT 100`);
    res.json(rows.filter(r => offerActive(r)).map(mapOffer));
  }));

  /* Price a cart with the auto-applied best offer + optional coupon.
   * Shared by /checkout/quote and /coupons/validate; order creation in
   * server.js runs the same checkoutQuote() inside its transaction with
   * FOR UPDATE locks. Client prices/totals are never read. */
  async function quoteCart(items, { couponCode, phone, delivery, redeemPoints, customer } = {}) {
    const { lines, subtotal, missing, variants } = await priceCart(items);
    const offers = subtotal > 0 ? await db.all(`SELECT * FROM offers WHERE active=1
      AND (starts_at IS NULL OR starts_at<=NOW()) AND (ends_at IS NULL OR ends_at>=NOW())
      AND (usage_limit IS NULL OR usage_limit<=0 OR used_count<usage_limit)
      ORDER BY priority DESC, id DESC LIMIT 100`) : [];
    let coupon = null, couponCtx = {};
    const code = String(couponCode || '').trim().toUpperCase();
    if (code) {
      coupon = await db.get('SELECT * FROM coupons WHERE code=?', code) || null;
      if (coupon) { const c = await couponContext(coupon, subtotal, phone); couponCtx = { coupon_used_count: c.used_count, coupon_phone_used: c.phone_used }; }
    }
    // Redemption needs a signed-in customer: the balance is read from the
    // ledger for that account (incl. guest-order points on the same phone),
    // never from anything the client sends.
    let loyaltyBalanceValue = null;
    if (customer) loyaltyBalanceValue = await loyaltyBalance({ accountId: customer.id, phone: normPhone(customer.phone) });
    const quote = checkoutQuote(lines.map(l => ({ product_id: l.product_id, qty: l.qty, variant_id: l.variant_id })), lines.map(l => l.product), {
      offers, coupon, ...couponCtx, delivery, variants,
      delivery_fee: num(await db.setting('delivery_fee', '0')),
      free_delivery_over: num(await db.setting('free_delivery_over', '0')),
      loyalty_points: redeemPoints, loyalty_balance: loyaltyBalanceValue,
      loyalty_settings: await loyaltySettingsDb(),
    });
    if (code && !coupon) quote.coupon_error = 'كود الخصم غير صحيح';
    return { ...quote, missing, coupon_row: coupon };
  }

  /* POST /checkout/quote { items:[{id|product_id,qty}], coupon_code?, phone?, delivery?:'home'|'pickup' }
   * -> { subtotal, offer, offer_discount, coupon_code, coupon_discount,
   *      coupon_error, discount, delivery_fee, total, missing } */
  pub.post('/checkout/quote', limit(120, 15 * 60e3), ...(custAttach ? [custAttach] : []), h(async (req, res) => {
    const b = req.body || {};
    const { coupon_row, ...quote } = await quoteCart(b.items, {
      couponCode: b.coupon_code, phone: b.phone,
      delivery: b.delivery === 'pickup' ? false : undefined,
      redeemPoints: b.redeem_points != null ? b.redeem_points : b.loyalty_points,
      customer: req.customer || null,
    });
    res.json({ ok: !quote.coupon_error && !quote.loyalty_error && !quote.missing, ...quote });
  }));

  pub.post('/coupons/validate', limit(60, 15 * 60e3, { db: true }), h(async (req, res) => {
    const b = req.body || {}, code = String(b.code || '').trim().toUpperCase();
    const { subtotal, missing } = await priceCart(b.items);
    if (!code) return res.json({ ok: false, code: null, discount: 0, subtotal, message: 'أدخل كود الخصم' });
    if (!subtotal || missing) return res.json({ ok: false, code, discount: 0, subtotal, message: 'السلة فارغة أو بها منتج غير متاح' });
    const { coupon_row: coupon, ...q } = await quoteCart(b.items, { couponCode: code, phone: b.phone });
    if (!coupon) return res.json({ ok: false, code, discount: 0, subtotal, offer: q.offer, offer_discount: q.offer_discount, message: 'كود الخصم غير صحيح' });
    const ok = q.coupon_discount > 0 && !q.coupon_error;
    res.json({
      ok, code, discount: q.coupon_discount, subtotal,
      offer: q.offer, offer_discount: q.offer_discount, total_discount: q.discount,
      total: round2(q.subtotal - q.discount), // after offer + coupon, before delivery
      message: ok ? 'تم تطبيق كود الخصم' : (q.coupon_error || 'كود الخصم لا يمنح خصماً على هذا الطلب'),
      coupon: ok ? { code: coupon.code, type: coupon.type, value: coupon.value, max_discount: coupon.max_discount, min_subtotal: coupon.min_subtotal } : undefined,
    });
  }));

  pub.get('/reviews', h(async (req, res) => {
    const agg = await db.get("SELECT COUNT(*) c, COALESCE(AVG(rating),0) a FROM reviews WHERE status='approved'");
    const reviews = await db.all(`SELECT r.id,r.name,r.rating,r.body,r.created_at,r.product_id,p.name product_name,p.image product_image
      FROM reviews r JOIN products p ON p.id=r.product_id WHERE r.status='approved' AND p.active=1
      ORDER BY COALESCE(r.featured,0) DESC, r.rating DESC, r.id DESC LIMIT 12`).catch(async () =>
      db.all(`SELECT r.id,r.name,r.rating,r.body,r.created_at,r.product_id,p.name product_name,p.image product_image
      FROM reviews r JOIN products p ON p.id=r.product_id WHERE r.status='approved' AND p.active=1 ORDER BY r.id DESC LIMIT 12`));
    res.json({ reviews, avg: round2(agg.a), average: round2(agg.a), count: Number(agg.c || 0) });
  }));
  pub.get('/products/:id/reviews', h(async (req, res) => {
    const pid = id(req.params.id);
    if (!await db.get('SELECT 1 FROM products WHERE id=? AND active=1', pid)) throw new HttpError(404, 'المنتج غير موجود');
    const agg = await db.get("SELECT COUNT(*) c, COALESCE(AVG(rating),0) a FROM reviews WHERE product_id=? AND status='approved'", pid);
    const reviews = await db.all("SELECT id,name,rating,body,created_at FROM reviews WHERE product_id=? AND status='approved' ORDER BY id DESC LIMIT 100", pid);
    const count = Number(agg.c || 0), average = round2(agg.a);
    res.json({ reviews, average, avg: average, count, total: count });
  }));
  pub.post('/products/:id/reviews', limit(5, 3600e3, { db: true }), h(async (req, res) => {
    const pid = id(req.params.id), b = req.body || {};
    if (!await db.get('SELECT 1 FROM products WHERE id=? AND active=1', pid)) throw new HttpError(404, 'المنتج غير موجود');
    const name = str(b.name, 80), rating = Math.trunc(n(b.rating)), body = str(b.body, 1000);
    if (!name || name.length < 2) throw bad('الاسم مطلوب');
    if (rating < 1 || rating > 5) throw bad('التقييم من 1 إلى 5');
    if (!body) throw bad('اكتب رأيك');
    const r = await db.run("INSERT INTO reviews(product_id,name,rating,body,status,ip) VALUES(?,?,?,?,'pending',?)", pid, name, rating, body, req.ip || null);
    res.json({ ok: true, id: r.insertId, status: 'pending', message: 'شكراً! سيظهر تقييمك بعد المراجعة' });
  }));

  pub.post('/newsletter', limit(10, 3600e3, { db: true }), h(async (req, res) => {
    const b = req.body || {};
    if (!truthy(b.consent)) throw bad('يلزم الموافقة على الاشتراك في النشرة');
    const contact = str(b.contact, 160);
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact || '');
    const phone = normPhone(contact);
    if (!isEmail && !/^\d{8,15}$/.test(phone)) throw bad('أدخل بريداً إلكترونياً أو رقم هاتف صحيحاً');
    const key = isEmail ? contact.toLowerCase() : phone;
    await db.run("INSERT INTO newsletter_subscribers(contact,consent,status,source) VALUES(?,1,'active',?) ON DUPLICATE KEY UPDATE consent=1,status='active',updated_at=NOW()",
      key, str(b.source, 40) || 'storefront');
    res.json({ ok: true });
  }));

  pub.post('/stock-alerts', limit(10, 3600e3, { db: true }), h(async (req, res) => {
    const b = req.body || {}, pid = Math.trunc(n(b.product_id != null ? b.product_id : b.id)), phone = normPhone(b.phone);
    if (pid <= 0) throw bad('المنتج مطلوب');
    if (!/^\d{8,15}$/.test(phone)) throw bad('رقم هاتف صحيح مطلوب');
    const p = await db.get('SELECT id,name,stock FROM products WHERE id=? AND active=1', pid);
    if (!p) throw new HttpError(404, 'المنتج غير موجود');
    const existing = await db.get("SELECT id FROM stock_alerts WHERE product_id=? AND phone=? AND status='pending'", pid, phone);
    if (existing) return res.json({ ok: true, id: existing.id, duplicate: true });
    const r = await db.run("INSERT INTO stock_alerts(product_id,phone,status) VALUES(?,?,'pending')", pid, phone);
    res.json({ ok: true, id: r.insertId, in_stock: p.stock > 0 });
  }));

  async function readSettingJson(key) {
    const raw = await db.setting(key, '');
    if (!raw) return null;
    try { const v = JSON.parse(raw); return Array.isArray(v) ? v : null; } catch (_) { return null; }
  }
  pub.get('/sections', h(async (req, res) => {
    const published = await readSettingJson('sections_published');
    const list = published !== null ? (normalizeSections(published) || []) : DEFAULT_SECTIONS.map(s => ({ ...s, section_key: s.key }));
    res.json(list.filter(s => s.enabled).sort((a, b) => a.sort - b.sort));
  }));

  pub.get('/search/suggest', limit(120, 60e3), h(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    if (q.length < 2) return res.json({ products: [], brands: [] });
    // Same Arabic-aware expansion as the product search (ايفون -> iPhone/Apple),
    // so suggestions and results can never disagree.
    const clause = buildSearchClause(q, { name: 'p.name', brand: 'p.brand', category: 'c.name', slug: 'c.slug' });
    if (!clause) return res.json({ products: [], brands: [] });
    const products = await db.all(`SELECT p.id,p.name,p.brand,p.category_id,p.price,p.old_price,p.image,p.stock FROM products p
      LEFT JOIN categories c ON c.id=p.category_id
      WHERE p.active=1 AND ${clause.sql}
      ORDER BY p.featured DESC, p.id DESC LIMIT 8`, ...clause.params);
    const brandClause = buildSearchClause(q, { brand: 'brand' });
    const brands = brandClause ? (await db.all(`SELECT DISTINCT brand FROM products WHERE active=1 AND brand IS NOT NULL AND brand<>''
      AND ${brandClause.sql} ORDER BY brand LIMIT 8`, ...brandClause.params)).map(r => r.brand) : [];
    res.json({ products: products.map(p => ({ ...p, in_stock: p.stock > 0, stock: undefined })), brands });
  }));

  /* ---------- admin: reviews / stock alerts ---------- */
  app.get('/api/reviews', P('content'), h(async (req, res) => {
    const w = [], p = [];
    if (req.query.status) { if (!REVIEW_STATUSES.includes(req.query.status)) throw bad('حالة غير صالحة'); w.push('r.status=?'); p.push(req.query.status); }
    if (req.query.product_id) { w.push('r.product_id=?'); p.push(int(req.query.product_id)); }
    res.json(await db.all(`SELECT r.*, p.name product_name FROM reviews r JOIN products p ON p.id=r.product_id
      ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY r.id DESC LIMIT 500`, ...p));
  }));
  app.put('/api/reviews/:id', P('content'), h(async (req, res) => {
    const i = id(req.params.id), b = req.body || {};
    if (!await db.get('SELECT 1 FROM reviews WHERE id=?', i)) throw new HttpError(404, 'غير موجود');
    if (b.featured !== undefined) {
      try { await db.run('ALTER TABLE reviews ADD COLUMN featured TINYINT NOT NULL DEFAULT 0'); } catch (_) {}
      await db.run('UPDATE reviews SET featured=?,updated_at=NOW() WHERE id=?', truthy(b.featured) ? 1 : 0, i);
      await log(req, 'review_featured', 'reviews', i, truthy(b.featured) ? '1' : '0');
      return res.json({ ok: true, featured: truthy(b.featured) ? 1 : 0 });
    }
    const status = String(b.status || '');
    if (!REVIEW_STATUSES.includes(status)) throw bad('حالة غير صالحة');
    await db.run('UPDATE reviews SET status=?,updated_at=NOW() WHERE id=?', status, i);
    await log(req, 'review_status', 'reviews', i, status);
    res.json({ ok: true, status });
  }));
  app.delete('/api/reviews/:id', P('content'), h(async (req, res) => {
    const i = id(req.params.id);
    if (!await db.get('SELECT 1 FROM reviews WHERE id=?', i)) throw new HttpError(404, 'غير موجود');
    await db.run('DELETE FROM reviews WHERE id=?', i);
    await log(req, 'delete', 'reviews', i, null);
    res.json({ ok: true });
  }));

  app.get('/api/stock-alerts', P('orders'), h(async (req, res) => {
    const w = [], p = [];
    if (req.query.status) { if (!ALERT_STATUSES.includes(req.query.status)) throw bad('حالة غير صالحة'); w.push('a.status=?'); p.push(req.query.status); }
    res.json(await db.all(`SELECT a.*, p.name product_name, p.stock product_stock FROM stock_alerts a JOIN products p ON p.id=a.product_id
      ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY a.id DESC LIMIT 500`, ...p));
  }));
  app.put('/api/stock-alerts/:id', P('orders'), h(async (req, res) => {
    const i = id(req.params.id), status = String((req.body || {}).status || '');
    if (!ALERT_STATUSES.includes(status)) throw bad('حالة غير صالحة');
    if (!await db.get('SELECT 1 FROM stock_alerts WHERE id=?', i)) throw new HttpError(404, 'غير موجود');
    await db.run('UPDATE stock_alerts SET status=?, notified_at=CASE WHEN ?=\'notified\' THEN NOW() ELSE notified_at END, updated_at=NOW() WHERE id=?', status, status, i);
    await log(req, 'stock_alert_status', 'stock_alerts', i, status);
    res.json({ ok: true, status });
  }));

  /* ---------- admin: homepage sections draft/publish ---------- */
  app.get('/api/sections', P('content'), h(async (req, res) => {
    const draft = await readSettingJson('sections_draft');
    const published = await readSettingJson('sections_published');
    const sections = draft !== null ? (normalizeSections(draft) || []) : (published !== null ? (normalizeSections(published) || []) : DEFAULT_SECTIONS.map(s => ({ ...s, section_key: s.key })));
    if (req.query.format === 'object') return res.json({ sections, draft: sections, published: published === null ? null : (normalizeSections(published) || []) });
    res.json(sections);
  }));
  app.put('/api/sections', P('content'), h(async (req, res) => {
    const sections = normalizeSections(req.body);
    if (!sections || sections.length > 50) throw bad('أقسام غير صالحة (مفتاح إنجليزي فريد لكل قسم، بحد أقصى 50)');
    await db.setSetting('sections_draft', JSON.stringify(sections));
    await log(req, 'sections_draft', 'sections', null, sections.map(s => s.key).join(','));
    res.json({ ok: true, sections });
  }));
  app.post('/api/sections/publish', P('content'), h(async (req, res) => {
    let sections = normalizeSections(req.body);
    if (!sections) { const draft = await readSettingJson('sections_draft'); sections = draft === null ? null : normalizeSections(draft); }
    if (!sections || sections.length > 50) throw bad('لا توجد مسودة صالحة للنشر');
    await db.tx(async () => {
      await db.setSetting('sections_draft', JSON.stringify(sections));
      await db.setSetting('sections_published', JSON.stringify(sections));
      await db.run('DELETE FROM homepage_sections');
      for (const s of sections)
        await db.run('INSERT INTO homepage_sections(section_key,title,subtitle,type,config,sort,enabled) VALUES(?,?,?,?,?,?,?)',
          s.key, s.title, s.subtitle, s.type, s.config ? JSON.stringify(s.config) : null, s.sort, s.enabled);
    });
    await log(req, 'sections_publish', 'sections', null, sections.filter(s => s.enabled).map(s => s.key).join(','));
    res.json({ ok: true, sections, published: sections });
  }));

  /* ---------- admin: bulk products + duplicate ---------- */
  const IMAGE_OK = v => !v || (/^(https?:\/\/|\/uploads\/)/i.test(v) && v.length <= 400 && !/[\s"'<>]/.test(v));
  function bulkRow(raw, catIds) {
    if (!raw || typeof raw !== 'object') throw bad('صف غير صالح');
    const b = { ...raw };
    if (Array.isArray(b.colors)) b.colors = b.colors.map(x => str(x, 40)).filter(Boolean).join(',');
    if (Array.isArray(b.storages)) b.storages = b.storages.map(x => str(x, 40)).filter(Boolean).join(',');
    if (b.image !== undefined && b.image !== null && b.image !== '' && !IMAGE_OK(String(b.image))) throw bad('رابط صورة غير صالح (http/https أو /uploads/)');
    if (Array.isArray(b.gallery)) for (const g of b.gallery) if (!IMAGE_OK(String(g || ''))) throw bad('رابط صورة في المعرض غير صالح');
    if (b.price === undefined || b.price === null || b.price === '') throw bad('السعر مطلوب');
    const d = prodPrepare(b, null); // shared validation/normalisation with single-product create
    if (d.category_id != null && catIds && !catIds.has(Number(d.category_id))) throw bad('التصنيف غير موجود: ' + d.category_id);
    return d;
  }
  app.post('/api/products/bulk', P('products'), h(async (req, res) => {
    const list = req.body && Array.isArray(req.body.products) ? req.body.products : null;
    if (!list || !list.length) throw bad('أرسل products كمصفوفة غير فارغة');
    if (list.length > 200) throw bad('الحد الأقصى 200 منتج في المرة');
    const catIds = new Set((await db.all('SELECT id FROM categories')).map(r => Number(r.id)));
    const valid = [], errors = [];
    list.forEach((raw, index) => { try { valid.push({ index, data: bulkRow(raw, catIds) }); } catch (e) { errors.push({ index, name: raw && raw.name ? String(raw.name).slice(0, 80) : null, error: e.message }); } });
    const atomic = truthy(req.body.atomic) || truthy(req.query.atomic);
    if (atomic && errors.length) return res.status(400).json({ ok: false, inserted: 0, ids: [], errors });
    const ids = [];
    if (valid.length) await db.tx(async () => {
      for (const { data } of valid) {
        const init = data._initialStock || 0; delete data._initialStock;
        const use = PCOLS.filter(c => data[c] !== undefined);
        const r = await db.run(`INSERT INTO products(${use.map(c => '`' + c + '`').join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map(c => norm(data[c])));
        ids.push(r.insertId);
        if (init) await db.run("INSERT INTO stock_moves(product_id,type,qty,ref,note,user_id) VALUES(?,?,?,?,?,?)", r.insertId, 'in', init, 'bulk', 'إدخال جماعي', req.user.id);
      }
    });
    await log(req, 'bulk_create', 'products', null, { inserted: ids.length, errors: errors.length });
    res.status(ids.length || !errors.length ? 200 : 400).json({ ok: !errors.length, inserted: ids.length, ids, errors });
  }));

  app.post('/api/products/:id/duplicate', P('products'), h(async (req, res) => {
    const i = id(req.params.id), cur = await db.get('SELECT * FROM products WHERE id=?', i);
    if (!cur) throw new HttpError(404, 'غير موجود');
    const data = {};
    for (const c of PCOLS) if (cur[c] !== undefined) data[c] = cur[c];
    data.name = (String(cur.name).slice(0, 190) + ' (نسخة)').slice(0, 200);
    data.sku = null; data.barcode = null; data.stock = 0; // never duplicate inventory or identifiers
    const use = PCOLS.filter(c => data[c] !== undefined);
    const r = await db.run(`INSERT INTO products(${use.map(c => '`' + c + '`').join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map(c => norm(data[c])));
    await log(req, 'duplicate', 'products', r.insertId, { from: i, name: data.name });
    res.json({ id: r.insertId });
  }));

  /* ---------- phase 2: product variants ---------- */
  const mapVariant = (r, productPrice) => (r ? {
    ...r, price: r.price == null ? (productPrice == null ? null : Number(productPrice)) : Number(r.price),
    active: Number(r.active) ? 1 : 0, in_stock: Number(r.stock) > 0,
  } : r);
  function variantPrepare(b, cur) {
    const o = {};
    if (b.product_id !== undefined || !cur) o.product_id = int(b.product_id);
    if (b.sku !== undefined) o.sku = str(b.sku, 80) || null;
    if (b.barcode !== undefined) o.barcode = str(b.barcode, 80) || null;
    if (b.color !== undefined) o.color = str(b.color, 60) || null;
    if (b.storage !== undefined) o.storage = str(b.storage, 60) || null;
    if (b.price !== undefined) o.price = b.price === null || b.price === '' ? null : nonNeg(b.price, 'سعر المتغير');
    if (b.stock !== undefined) o.stock = Math.max(int(b.stock), 0);
    if (b.active !== undefined) o.active = truthy(b.active) ? 1 : 0;
    return o;
  }
  async function variantWrite(req, res, cur) {
    const data = variantPrepare(req.body || {}, cur);
    const pid = data.product_id !== undefined ? data.product_id : cur.product_id;
    const product = await db.get('SELECT id,price FROM products WHERE id=?', pid);
    if (!product) throw bad('المنتج غير موجود');
    const use = Object.keys(data).filter(c => data[c] !== undefined);
    try {
      if (!cur) {
        const r = await db.run(`INSERT INTO product_variants(${use.map(c => '`' + c + '`').join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map(c => norm(data[c])));
        await log(req, 'create', 'variants', r.insertId, { product_id: pid });
        return res.json({ id: r.insertId, ...mapVariant(await db.get('SELECT * FROM product_variants WHERE id=?', r.insertId), product.price) });
      }
      if (use.length) await db.run(`UPDATE product_variants SET ${use.map(c => '`' + c + '`=?').join(',')},updated_at=NOW() WHERE id=?`, ...use.map(c => norm(data[c])), cur.id);
      await log(req, 'update', 'variants', cur.id, { product_id: pid });
      return res.json({ ok: true, ...mapVariant(await db.get('SELECT * FROM product_variants WHERE id=?', cur.id), product.price) });
    } catch (e) {
      if (/duplicate/i.test(e.message)) throw new HttpError(409, 'SKU مستخدم من قبل');
      throw e;
    }
  }
  app.get('/api/variants', P('products', 'products_view', 'inventory'), h(async (req, res) => {
    const w = [], p = [];
    if (req.query.product_id) { w.push('v.product_id=?'); p.push(int(req.query.product_id)); }
    const rows = await db.all(`SELECT v.*, p.name product_name, p.price product_price FROM product_variants v
      JOIN products p ON p.id=v.product_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY v.product_id, v.id LIMIT 1000`, ...p);
    res.json(rows.map(r => mapVariant(r, r.product_price)));
  }));
  app.post('/api/variants', P('products'), h(async (req, res) => variantWrite(req, res, null)));
  app.put('/api/variants/:id', P('products'), h(async (req, res) => {
    const cur = await db.get('SELECT * FROM product_variants WHERE id=?', id(req.params.id));
    if (!cur) throw new HttpError(404, 'غير موجود');
    return variantWrite(req, res, cur);
  }));
  app.delete('/api/variants/:id', P('products'), h(async (req, res) => {
    const i = id(req.params.id);
    if (!await db.get('SELECT 1 FROM product_variants WHERE id=?', i)) throw new HttpError(404, 'غير موجود');
    await db.tx(async () => {
      await db.run('DELETE FROM warehouse_stock WHERE variant_id=?', i);
      await db.run('DELETE FROM product_variants WHERE id=?', i);
    });
    await log(req, 'delete', 'variants', i, null);
    res.json({ ok: true });
  }));
  /* Public: active variants of one product (price falls back to product price). */
  pub.get('/products/:id/variants', h(async (req, res) => {
    const pid = id(req.params.id);
    const p = await db.get('SELECT id,price FROM products WHERE id=? AND active=1', pid);
    if (!p) throw new HttpError(404, 'المنتج غير موجود');
    const rows = await db.all('SELECT * FROM product_variants WHERE product_id=? AND active=1 ORDER BY id LIMIT 100', pid);
    res.json(rows.map(r => { const v = mapVariant(r, p.price); delete v.barcode; return v; }));
  }));

  /* ---------- phase 2: warehouses + per-location stock ---------- */
  function warehousePrepare(b, cur) {
    const o = {};
    if (b.name !== undefined || !cur) { o.name = str(b.name, 100); if (!o.name) throw bad('اسم المخزن مطلوب'); }
    if (b.address !== undefined) o.address = str(b.address, 300) || null;
    if (b.phone !== undefined) o.phone = str(b.phone, 40) || null;
    if (b.branch_id !== undefined) o.branch_id = b.branch_id ? int(b.branch_id) : null;
    if (b.active !== undefined) o.active = truthy(b.active) ? 1 : 0;
    return o;
  }
  app.get('/api/warehouses', P('inventory', 'products_view', 'sales', 'orders'), h(async (req, res) => {
    res.json(await db.all(`SELECT w.*, b.name branch_name,
      (SELECT COALESCE(SUM(qty),0) FROM warehouse_stock s WHERE s.warehouse_id=w.id) total_qty
      FROM warehouses w LEFT JOIN branches b ON b.id=w.branch_id ORDER BY w.id LIMIT 200`));
  }));
  app.post('/api/warehouses', P('inventory'), h(async (req, res) => {
    const data = warehousePrepare(req.body || {}, null);
    if (data.branch_id && !await db.get('SELECT 1 FROM branches WHERE id=?', data.branch_id)) throw bad('الفرع غير موجود');
    const use = Object.keys(data).filter(c => data[c] !== undefined);
    const r = await db.run(`INSERT INTO warehouses(${use.map(c => '`' + c + '`').join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map(c => norm(data[c])));
    await log(req, 'create', 'warehouses', r.insertId, data.name);
    res.json({ id: r.insertId, ...await db.get('SELECT * FROM warehouses WHERE id=?', r.insertId) });
  }));
  app.put('/api/warehouses/:id', P('inventory'), h(async (req, res) => {
    const i = id(req.params.id), cur = await db.get('SELECT * FROM warehouses WHERE id=?', i);
    if (!cur) throw new HttpError(404, 'غير موجود');
    const data = warehousePrepare(req.body || {}, cur);
    if (data.branch_id && !await db.get('SELECT 1 FROM branches WHERE id=?', data.branch_id)) throw bad('الفرع غير موجود');
    const use = Object.keys(data).filter(c => data[c] !== undefined);
    if (use.length) await db.run(`UPDATE warehouses SET ${use.map(c => '`' + c + '`=?').join(',')},updated_at=NOW() WHERE id=?`, ...use.map(c => norm(data[c])), i);
    await log(req, 'update', 'warehouses', i, cur.name);
    res.json({ ok: true, ...await db.get('SELECT * FROM warehouses WHERE id=?', i) });
  }));
  app.delete('/api/warehouses/:id', P('inventory'), h(async (req, res) => {
    const i = id(req.params.id), cur = await db.get('SELECT * FROM warehouses WHERE id=?', i);
    if (!cur) throw new HttpError(404, 'غير موجود');
    if (await db.get('SELECT 1 FROM warehouse_stock WHERE warehouse_id=? AND qty<>0 LIMIT 1', i))
      throw new HttpError(409, 'المخزن فيه كميات مسجلة، صفّرها أو انقلها قبل الحذف');
    await db.tx(async () => {
      await db.run('DELETE FROM warehouse_stock WHERE warehouse_id=?', i);
      await db.run('DELETE FROM warehouses WHERE id=?', i);
    });
    await log(req, 'delete', 'warehouses', i, cur.name);
    res.json({ ok: true });
  }));
  app.get('/api/warehouses/:id/stock', P('inventory', 'products_view', 'sales', 'orders'), h(async (req, res) => {
    const i = id(req.params.id);
    if (!await db.get('SELECT 1 FROM warehouses WHERE id=?', i)) throw new HttpError(404, 'المخزن غير موجود');
    res.json(await db.all(`SELECT s.*, p.name product_name, p.stock product_stock,
      v.color variant_color, v.storage variant_storage, v.sku variant_sku
      FROM warehouse_stock s JOIN products p ON p.id=s.product_id
      LEFT JOIN product_variants v ON v.id=s.variant_id
      WHERE s.warehouse_id=? ORDER BY p.name, s.variant_id LIMIT 1000`, i));
  }));
  /* Upsert one location quantity. Bookkeeping only - products.stock (the
   * sellable quantity) is intentionally not touched. */
  app.put('/api/warehouses/:id/stock', P('inventory'), h(async (req, res) => {
    const i = id(req.params.id), b = req.body || {};
    if (!await db.get('SELECT 1 FROM warehouses WHERE id=?', i)) throw new HttpError(404, 'المخزن غير موجود');
    const pid = int(b.product_id), vid = b.variant_id ? int(b.variant_id) : 0, qty = int(b.qty, -1);
    if (pid <= 0 || !await db.get('SELECT 1 FROM products WHERE id=?', pid)) throw bad('المنتج غير موجود');
    if (vid && !await db.get('SELECT 1 FROM product_variants WHERE id=? AND product_id=?', vid, pid)) throw bad('المتغير لا يتبع هذا المنتج');
    if (qty < 0) throw bad('الكمية يجب ألا تكون سالبة');
    await db.run(`INSERT INTO warehouse_stock(warehouse_id,product_id,variant_id,qty) VALUES(?,?,?,?)
      ON DUPLICATE KEY UPDATE qty=VALUES(qty),updated_at=NOW()`, i, pid, vid, qty);
    await log(req, 'warehouse_stock', 'warehouses', i, { product_id: pid, variant_id: vid, qty });
    res.json({ ok: true, warehouse_id: i, product_id: pid, variant_id: vid, qty });
  }));

  /* ---------- phase 2: loyalty ---------- */
  const loyaltyWhere = ({ accountId, customerId, phone }) => {
    const w = [], p = [];
    if (accountId) { w.push('account_id=?'); p.push(accountId); }
    if (customerId) { w.push('customer_id=?'); p.push(customerId); }
    if (phone) { w.push('phone=?'); p.push(phone); }
    return { sql: w.length ? '(' + w.join(' OR ') + ')' : '1=0', p };
  };
  async function loyaltyBalance(sel) {
    const { sql, p } = loyaltyWhere(sel);
    const row = await db.get(`SELECT COALESCE(SUM(points),0) balance FROM loyalty_ledger WHERE ${sql}`, ...p);
    return Number(row.balance || 0);
  }
  app.get('/api/loyalty', P('customers', 'orders'), h(async (req, res) => {
    const phone = req.query.phone ? normPhone(req.query.phone) : null;
    const accountId = req.query.account_id ? int(req.query.account_id) : null;
    const customerId = req.query.customer_id ? int(req.query.customer_id) : null;
    if (!phone && !accountId && !customerId) throw bad('حدد phone أو account_id أو customer_id');
    const sel = { accountId, customerId, phone };
    const { sql, p } = loyaltyWhere(sel);
    const history = await db.all(`SELECT * FROM loyalty_ledger WHERE ${sql} ORDER BY id DESC LIMIT 200`, ...p);
    res.json({ balance: await loyaltyBalance(sel), points_per_100_egp: 1, redeem: (await loyaltySettingsDb()).loyalty, history });
  }));
  app.post('/api/loyalty/adjust', P('customers'), h(async (req, res) => {
    if (!['admin', 'manager'].includes(req.user.role)) throw new HttpError(403, 'تعديل النقاط للمدير فقط');
    const b = req.body || {}, points = int(b.points), reason = str(b.reason, 200);
    if (!points || Math.abs(points) > 100000) throw bad('عدد نقاط غير صالح');
    if (!reason) throw bad('سبب التعديل مطلوب');
    const phone = b.phone ? normPhone(b.phone) : null;
    const accountId = b.account_id ? int(b.account_id) : null;
    const customerId = b.customer_id ? int(b.customer_id) : null;
    if (!phone && !accountId && !customerId) throw bad('حدد phone أو account_id أو customer_id');
    if (phone && !/^\d{8,15}$/.test(phone)) throw bad('رقم هاتف صحيح مطلوب');
    if (accountId && !await db.get('SELECT 1 FROM accounts WHERE id=?', accountId)) throw bad('الحساب غير موجود');
    if (customerId && !await db.get('SELECT 1 FROM customers WHERE id=?', customerId)) throw bad('العميل غير موجود');
    const sel = { accountId, customerId, phone };
    // Serialise concurrent adjustments: lock the account/customer row (or the
    // existing ledger rows for a phone-only balance) before the balance
    // check, so two simultaneous debits cannot drive the balance negative.
    const out = await db.tx(async () => {
      if (accountId) await db.get('SELECT id FROM accounts WHERE id=? FOR UPDATE', accountId);
      if (customerId) await db.get('SELECT id FROM customers WHERE id=? FOR UPDATE', customerId);
      if (!accountId && !customerId && phone)
        await db.all('SELECT id FROM loyalty_ledger WHERE phone=? ORDER BY id FOR UPDATE', phone);
      if (points < 0 && await loyaltyBalance(sel) + points < 0) throw bad('الرصيد لا يكفي لهذا الخصم');
      const r = await db.run('INSERT INTO loyalty_ledger(account_id,customer_id,phone,points,reason) VALUES(?,?,?,?,?)',
        accountId, customerId, phone, points, reason);
      return { id: r.insertId, balance: await loyaltyBalance(sel) };
    });
    await log(req, 'loyalty_adjust', 'loyalty', out.id, { ...sel, points, reason });
    res.json({ ok: true, id: out.id, balance: out.balance });
  }));
  /* Signed-in customer's own balance (guest-order points earned by the same
   * phone are included). Registered only when server.js passes custAttach. */
  if (custAttach) pub.get('/account/loyalty', ...(noStore ? [noStore] : []), custAttach, h(async (req, res) => {
    if (!req.customer) throw new HttpError(401, 'سجّل الدخول أولاً');
    const sel = { accountId: req.customer.id, phone: normPhone(req.customer.phone) };
    const { sql, p } = loyaltyWhere(sel);
    const history = await db.all(`SELECT id,points,reason,order_id,created_at FROM loyalty_ledger WHERE ${sql} ORDER BY id DESC LIMIT 50`, ...p);
    res.json({ balance: await loyaltyBalance(sel), points_per_100_egp: 1, redeem: (await loyaltySettingsDb()).loyalty, history });
  }));

  /* ---------- admin: CSV export ---------- */
  app.get('/api/reports/export.csv', P('reports'), h(async (req, res) => {
    const type = String(req.query.type || '');
    const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
    const range = (col) => {
      const w = [], p = [];
      if (isDate(req.query.from)) { w.push(`date(${col})>=?`); p.push(req.query.from); }
      if (isDate(req.query.to)) { w.push(`date(${col})<=?`); p.push(req.query.to); }
      return { sql: w.length ? ' WHERE ' + w.join(' AND ') : '', p };
    };
    let headers, rows;
    if (type === 'sales') {
      const r = range('s.created_at');
      const data = await db.all(`SELECT s.invoice_no,s.created_at,c.name customer_name,c.phone customer_phone,s.subtotal,s.discount,s.total,s.paid,s.method,s.status
        FROM sales s LEFT JOIN customers c ON c.id=s.customer_id${r.sql} ORDER BY s.id DESC LIMIT 5000`, ...r.p);
      headers = ['invoice_no', 'created_at', 'customer_name', 'customer_phone', 'subtotal', 'discount', 'total', 'paid', 'method', 'status'];
      rows = data.map(x => headers.map(k => x[k]));
    } else if (type === 'products') {
      const cost = auth.can(req.user.role, 'view_cost');
      const data = await db.all(`SELECT p.id,p.name,p.brand,c.name category_name,p.price,p.old_price,${cost ? 'p.cost,' : ''}p.stock,p.ram,p.barcode,p.sku,p.condition,p.active
        FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.id LIMIT 5000`);
      headers = ['id', 'name', 'brand', 'category_name', 'price', 'old_price', ...(cost ? ['cost'] : []), 'stock', 'ram', 'barcode', 'sku', 'condition', 'active'];
      rows = data.map(x => headers.map(k => x[k]));
    } else if (type === 'orders') {
      const r = range('created_at');
      const data = await db.all(`SELECT * FROM orders${r.sql} ORDER BY id DESC LIMIT 5000`, ...r.p);
      headers = ['code', 'created_at', 'name', 'phone', 'address', 'subtotal', 'discount', 'offer_title', 'offer_discount', 'coupon_discount', 'loyalty_points', 'loyalty_discount', 'delivery_fee', 'coupon_code', 'total', 'payment_method', 'status'];
      rows = data.map(x => headers.map(k => x[k]));
    } else if (type === 'customers') {
      const data = await db.all(`SELECT c.id,c.name,c.phone,c.address,c.created_at,
        COALESCE((SELECT SUM(total-paid) FROM sales WHERE customer_id=c.id AND status='completed'),0) balance
        FROM customers c ORDER BY c.id LIMIT 5000`);
      headers = ['id', 'name', 'phone', 'address', 'balance', 'created_at'];
      rows = data.map(x => headers.map(k => x[k]));
    } else throw bad('type يجب أن يكون sales أو products أو orders أو customers');
    await log(req, 'export_csv', 'reports', type, { rows: rows.length });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="zstore-${type}.csv"`);
    res.send(toCsv(headers, rows));
  }));

  return { priceCart, couponContext, quoteCart, loyaltyBalance };
}

module.exports = {
  offerActive, offerDiscount, validateCouponRules, calcTotals, normalizeSections, parseIdList, cartLines, toCsv, mount,
  OFFER_TYPES, DEFAULT_SECTIONS,
  parseTickerItems, tickerSettings, TICKER_DEFAULTS, TICKER_DEFAULT_ITEMS,
  bestOffer, checkoutQuote, loyaltyPoints, LOYALTY_EGP_PER_POINT,
  loyaltySettings, loyaltyRedemption, loyaltyOrderOriginal, loyaltyOrderDelta, LOYALTY_DEFAULTS,
  ORDER_COMMITTED, orderBenefitsCounted, usageCountedEffective, loyaltyDesiredNet, loyaltyTransitionDelta,
  likeEscape, clampLimit, aggregateQty,
  normalizeSearchText, searchTermGroups, buildSearchClause, SEARCH_SYNONYMS,
  ramOf, normRam, validRam, syncRamSpecs, productMatchesFilters, facetsFromProducts, splitList,
  modelOf, modelsFromProducts,
};
