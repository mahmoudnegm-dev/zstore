import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import Icon from './icons.jsx';
import { Routes, Route, Link, NavLink, useNavigate, useParams, useSearchParams, useLocation } from 'react-router-dom';
import { api, money as fmtMoney } from './api.js';
import { LangProvider, useLang, usePageTitle, CAT_EN, SERIES_EN, COLOR_AR, NAME_EN, STR_EN, PAGES_EN, PAGES_AR, specKeyEn, specValEn } from './i18n.jsx';
import { VIDEOS } from './videos.jsx';
import { ChatPage, ChatFab } from './chat.jsx';
import { useSeo, breadcrumbs, productLd } from './seo.js';

// --- perf: cache the boot payload and prefetch /home in parallel ---
const BOOT_KEY = 'zs_boot_v1';
const PREF = new Map();
const apiP = (p) => { if (!PREF.has(p)) { const pr = api(p); pr.catch(() => {}); PREF.set(p, pr); } return PREF.get(p); }; // catch-branch: an unconsumed prefetch must not log an unhandled rejection
function readBoot() { try { const raw = localStorage.getItem(BOOT_KEY); return raw ? JSON.parse(raw) : null; } catch (_) { return null; } }
function writeBoot(s, c) { try { localStorage.setItem(BOOT_KEY, JSON.stringify({ s, c, t: Date.now() })); } catch (_) {} }

const Ctx = createContext(null);
const useShop = () => useContext(Ctx);

function Logo({ light }) {
  return (
    <Link to="/" className={'logo wordmark' + (light ? ' light' : '')} aria-label="Z.STORE">
      <span className="wm-z">Z</span><span className="wm-dot">.</span><span className="wm-rest">STORE</span>
    </Link>
  );
}

function useCart() {
  const [items, setItems] = useState(() => { try { const v = JSON.parse(localStorage.getItem('zs_cart') || '[]'); return Array.isArray(v) ? v.filter(i => i && i.id != null && i.name && Number(i.price) > 0 && Number(i.qty) > 0) /* price<=0 = price-on-request, never cartable */.map(i => ({ ...i, price: Number(i.price), qty: Math.min(Math.trunc(Number(i.qty)) || 1, 20) })) : []; } catch { return []; } });
  useEffect(() => localStorage.setItem('zs_cart', JSON.stringify(items)), [items]);
  const key = i => `${i.id}|${i.variant_id || ''}|${i.color || ''}|${i.storage || ''}`;
  return {
    items,
    // variant (when the product has priced variants) carries its own id+price
    // through the cart; the server re-prices from the DB at checkout anyway.
    add: (p, qty = 1, color, storage, image, variant) => {
      const unit = variant ? (variant.price == null ? Number(p.price) : Number(variant.price)) : Number(p.price);
      if (!(unit > 0)) return false; // «السعر يُحدد من المحل» items cannot be ordered online
      setItems(cur => {
      const it = { id: p.id, name: p.name, price: unit, image: image || p.image, qty, color, storage, variant_id: variant ? variant.id : null, variant_sku: variant ? (variant.sku || null) : null };
      const ex = cur.find(c => key(c) === key(it));
      return ex ? cur.map(c => key(c) === key(it) ? { ...c, qty: Math.min(c.qty + qty, 20) } : c) : [...cur, it];
      });
      return true;
    },
    setQty: (it, qty) => setItems(cur => qty <= 0 ? cur.filter(c => key(c) !== key(it)) : cur.map(c => key(c) === key(it) ? { ...c, qty: Math.min(qty, 20) } : c)),
    clear: () => setItems([]),
    count: items.reduce((s, i) => s + i.qty, 0),
    total: items.reduce((s, i) => s + i.qty * i.price, 0),
  };
}

// --- V2 client-side lists (localStorage only; no backend involved) ---
const readList = k => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v.filter(i => i && i.id != null && i.name) : []; } catch { return []; } };
const snap = p => ({ id: p.id, name: p.name, price: p.price, old_price: p.old_price, image: p.image, in_stock: p.in_stock, brand: p.brand, category_name: p.category_name, condition: p.condition, warranty_months: p.warranty_months, real_photo: p.real_photo });
function useLocalList(key, max) {
  const [items, setItems] = useState(() => readList(key));
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(items)); } catch (_) {} }, [key, items]);
  const has = id => items.some(i => i.id === id);
  // returns 'added' | 'removed' | 'full'
  const toggle = p => {
    if (has(p.id)) { setItems(cur => cur.filter(i => i.id !== p.id)); return 'removed'; }
    if (max && items.length >= max) return 'full';
    setItems(cur => [...cur, snap(p)]); return 'added';
  };
  const pushFront = p => setItems(cur => [snap(p), ...cur.filter(i => i.id !== p.id)].slice(0, max || 12));
  const remove = id => setItems(cur => cur.filter(i => i.id !== id));
  const clear = () => setItems([]);
  return { items, has, toggle, pushFront, remove, clear, count: items.length };
}
// Refresh snapshots from the real API (prices/stock may have changed); fall back to the snapshot.
function useFresh(items) {
  const [fresh, setFresh] = useState(null);
  const ids = items.map(i => i.id).join(',');
  useEffect(() => {
    let off = false;
    if (!items.length) { setFresh([]); return; }
    Promise.all(items.map(i => api('/products/' + i.id).then(x => (x && x.id ? x : i)).catch(() => i)))
      .then(r => { if (!off) setFresh(r); });
    return () => { off = true; };
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  return fresh || items;
}
// Flash-deals countdown target: 'day' = end of today, 'week' = end of this week (Saturday night).
const FLASH_END = 'day';
function flashTarget() {
  const d = new Date(); d.setHours(23, 59, 59, 999);
  if (FLASH_END === 'week') d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  return d.getTime();
}
function FlashBar() {
  const { t } = useLang();
  const [left, setLeft] = useState(() => Math.max(0, flashTarget() - Date.now()));
  useEffect(() => { const tm = setInterval(() => setLeft(Math.max(0, flashTarget() - Date.now())), 1000); return () => clearInterval(tm); }, []);
  const sec = Math.floor(left / 1000);
  const parts = [[Math.floor(sec / 86400), t('d_day')], [Math.floor(sec % 86400 / 3600), t('d_hour')], [Math.floor(sec % 3600 / 60), t('d_min')], [sec % 60, t('d_sec')]];
  return (
    <div className="flashbar" role="timer" aria-label={t(FLASH_END === 'week' ? 'flash_ends_week' : 'flash_ends_day')}>
      <div className="flashbar-txt"><span className="flashbar-tag">{t('flash_deals')}</span><span>{t(FLASH_END === 'week' ? 'flash_ends_week' : 'flash_ends_day')}</span></div>
      <div className="countdown" dir="ltr">{parts.map(([v, l]) => <span key={l} className="cd-cell"><b>{String(v).padStart(2, '0')}</b><small>{l}</small></span>)}</div>
    </div>
  );
}

const waNum = settings => { let n = String(settings?.whatsapp || '201220569022').replace(/\D/g, ''); if (n.startsWith('01')) n = '20' + n.slice(1); return n || '201220569022'; };
const waLink = (settings, text) => `https://wa.me/${waNum(settings)}?text=${encodeURIComponent(text)}`;
const fbLink = settings => (/^https?:\/\//i.test(settings?.facebook || '') ? settings.facebook : 'https://www.facebook.com/share/1J5JSoV8NY/');
const BRAND_ORDER = ['iphone', 'samsung', 'xiaomi', 'accessories'];
const BRAND_LABEL = { iphone: 'iPhone', samsung: 'Samsung', xiaomi: 'Xiaomi', accessories: 'Accessories', parts: 'Parts', realme: 'Realme', honor: 'HONOR', vivo: 'vivo', infinix: 'Infinix', tecno: 'TECNO', huawei: 'Huawei', oneplus: 'OnePlus', motorola: 'Motorola', nothing: 'Nothing', 'nokia-hmd': 'Nokia / HMD', itel: 'Itel', oppo: 'OPPO', other: 'Other' };
const PHONE_EXCLUDE = ['accessories', 'parts'];
const BRAND_HERO = {
  ar: {
    realme: { t: 'ريلمي', s: 'أحدث موديلات ريلمي بأسعار منافسة', tag: 'ريلمي في Z.STORE' },
    honor: { t: 'هونر', s: 'أحدث أجهزة HONOR بضمان رسمي', tag: 'أجهزة HONOR الأصلية' },
    vivo: { t: 'فيفو', s: 'تصوير احترافي وشحن سريع', tag: 'أحدث أجهزة vivo' },
    infinix: { t: 'إنفينكس', s: 'بطارية ضخمة وأداء قوي بسعر مناسب', tag: 'أجهزة Infinix' },
    tecno: { t: 'تكنو', s: 'تصميم أنيق وكاميرا قوية', tag: 'أجهزة TECNO' },
    huawei: { t: 'هواوي', s: 'أجهزة HUAWEI بضمان رسمي', tag: 'أجهزة HUAWEI الأصلية' },
    oneplus: { t: 'ون بلس', s: 'أداء فلاجشيب بسعر أقل', tag: 'أجهزة OnePlus' },
    motorola: { t: 'موتورولا', s: 'بطارية طويلة وتصميم عملي', tag: 'أجهزة Motorola' },
    nothing: { t: 'ناثينج', s: 'تصميم مميز وتجربة أندرويد نظيفة', tag: 'أجهزة Nothing' },
    'nokia-hmd': { t: 'نوكيا / HMD', s: 'أجهزة نوكيا الأصلية ببطارية طويلة', tag: 'أجهزة Nokia و HMD' },
    itel: { t: 'آيتل', s: 'أجهزة اقتصادية وعملية', tag: 'أجهزة itel' },
    oppo: { t: 'أوبو', s: 'أحدث أجهزة OPPO بضمان رسمي', tag: 'أجهزة OPPO الأصلية' },
    other: { t: 'أخرى', s: 'كل ما لم تجده في الأقسام الأخرى', tag: 'أقسام أخرى' },
  },
  en: {
    realme: { t: 'Realme', s: 'The latest Realme models at competitive prices', tag: 'Realme at Z.STORE' },
    honor: { t: 'HONOR', s: 'The latest HONOR devices with official warranty', tag: 'Genuine HONOR devices' },
    vivo: { t: 'vivo', s: 'Pro-grade cameras and fast charging', tag: 'The latest vivo devices' },
    infinix: { t: 'Infinix', s: 'Big battery and strong performance for less', tag: 'Infinix devices' },
    tecno: { t: 'TECNO', s: 'Slim design and a strong camera', tag: 'TECNO devices' },
    huawei: { t: 'Huawei', s: 'HUAWEI devices with official warranty', tag: 'Genuine HUAWEI devices' },
    oneplus: { t: 'OnePlus', s: 'Flagship performance for less', tag: 'OnePlus devices' },
    motorola: { t: 'Motorola', s: 'Long battery life and practical design', tag: 'Motorola devices' },
    nothing: { t: 'Nothing', s: 'Distinct design and clean Android', tag: 'Nothing devices' },
    'nokia-hmd': { t: 'Nokia / HMD', s: 'Genuine Nokia devices with long battery life', tag: 'Nokia and HMD devices' },
    itel: { t: 'Itel', s: 'Practical phones at a low price', tag: 'Itel devices' },
    oppo: { t: 'OPPO', s: 'The latest OPPO devices with official warranty', tag: 'Genuine OPPO devices' },
    other: { t: 'Other', s: 'Everything else in the store', tag: 'More sections' },
  },
};
const heroOf = (slug, cat, t, ar) => {
  const d = BRAND_HERO[ar ? 'ar' : 'en'][slug] || {};
  const kt = 'hero_' + slug + '_t', ks = 'hero_' + slug + '_s';
  const tt = t(kt);
  return { title: tt === kt ? (d.t || cat?.name || slug) : tt, sub: t(ks) === ks ? (d.s || '') : t(ks) };
};

function seriesOf(p, slug) {
  const n = p.name;
  if (slug === 'iphone') { if (/iPhone\s+Air/i.test(n)) return 'iPhone Air'; const m = n.match(/iPhone\s+(\d+)/i); return m ? `iPhone ${m[1]}` : 'iPhone'; }
  if (slug === 'samsung') {
    if (/Z\s*Flip/i.test(n)) return 'Galaxy Z Flip'; if (/Z\s*Fold/i.test(n)) return 'Galaxy Z Fold';
    const m = n.match(/Galaxy\s+([A-Z])\s?\d/i); if (m) return m[1].toUpperCase() === 'S' ? 'Galaxy S' : `Galaxy ${m[1].toUpperCase()}`;
    return 'Samsung';
  }
  if (slug === 'xiaomi') {
    let m = n.match(/POCO\s+([MXFC])/i); if (m) return `POCO ${m[1].toUpperCase()}`;
    m = n.match(/Redmi\s+Note\s+(\d+)/i); if (m) return `Redmi Note ${m[1]}`;
    m = n.match(/Redmi\s+(\d+)/i); if (m) return `Redmi ${m[1]}`;
    m = n.match(/Xiaomi\s+(\d+)/i); if (m) return `Xiaomi ${m[1]}`;
    return 'Xiaomi';
  }
  if (slug === 'accessories') {
    if (/شاشة حماية|protector/i.test(n)) return 'شاشات الموبايلات';
    if (/جراب|case/i.test(n)) return 'جرابات الموبايلات';
    if (/سماعة|headphone|earbuds/i.test(n)) return 'سماعات – Headphones';
    if (/شاحن|كابل|باور|charger|cable/i.test(n)) return 'الشواحن – Chargers';
    if (/ساعة|watch/i.test(n)) return 'السمارت واتش';
    return 'منتجات أخرى';
  }
  return 'Products';
}
const sid = s => 's-' + s.replace(/[^\w\u0600-\u06FF]+/g, '-');
function groupSeries(items, slug) {
  const m = new Map(); items.forEach(p => { const s = seriesOf(p, slug); if (!m.has(s)) m.set(s, []); m.get(s).push(p); });
  const arr = [...m.entries()].map(([name, list]) => ({ name, list, key: sid(name) }));
  const num = s => { const k = s.name.match(/(\d+)/); return k ? Number(k[1]) : -1; };
  return slug === 'accessories' ? arr : arr.sort((a, b) => num(b) - num(a) || a.name.localeCompare(b.name));
}

// Continuous marquee glide (left to right) that stops instantly on hover/touch and resumes on leave.
function Carousel({ children, label, speed = 40 }) {
  const { ar } = useLang();
  const ref = useRef(null);
  const paused = useRef(false);
  const resumeT = useRef(null);
  const [loop, setLoop] = useState(false);
  const kids = React.Children.toArray(children);
  const n = kids.length;
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const measure = () => {
      const one = el.querySelector('[data-set="a"]');
      setLoop(!!one && one.scrollWidth > el.clientWidth + 8);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro && ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro && ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [n]);
  useEffect(() => {
    const el = ref.current; if (!el || !loop) return;
    // The glide never stops for "reduce motion" (the owner's Windows reports it and he wants movement),
    // it just runs at roughly half speed so the preference is still respected.
    const slow = (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 0.45 : 1;
    const setA = el.querySelector('[data-set="a"]');
    const half = () => setA.offsetWidth + parseFloat(getComputedStyle(el).columnGap || 18);
    let pos = half(); el.scrollLeft = pos;
    let last = performance.now(), raf;
    const tick = now => {
      const dt = Math.min(now - last, 64); last = now;
      const h = half();
      if (paused.current) { pos = el.scrollLeft; }
      else {
        pos -= speed * slow * dt / 1000;
        if (pos <= 0) pos += h; else if (pos >= h * 2) pos -= h;
        const r = Math.round(pos); if (el.scrollLeft !== r) el.scrollLeft = r;
      }
      if (paused.current && (el.scrollLeft <= 0 || el.scrollLeft >= h * 2 - el.clientWidth)) { pos = el.scrollLeft <= 0 ? h : el.scrollLeft - h; el.scrollLeft = pos; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [loop, speed, n]);
  const hold = () => { clearTimeout(resumeT.current); paused.current = true; };
  const release = (delay = 0) => { clearTimeout(resumeT.current); resumeT.current = setTimeout(() => { paused.current = false; }, delay); };
  useEffect(() => () => clearTimeout(resumeT.current), []);
  const by = d => { const el = ref.current; if (el) { hold(); el.scrollBy({ left: d * Math.max(232, el.clientWidth * 0.55), behavior: 'smooth' }); release(2500); } };
  return (
    <div className={'car' + (loop ? ' marquee' : '')} onPointerEnter={e => { if (e.pointerType === 'mouse') hold(); }} onPointerLeave={e => { if (e.pointerType === 'mouse') release(0); }}
      onTouchStart={hold} onTouchEnd={() => release(2500)} onTouchCancel={() => release(2500)} onFocus={e => { if (e.target.matches && e.target.matches(':focus-visible')) hold(); }} onBlur={() => release(0)}>
      {loop && <button className="carr prev" onClick={() => by(-1)} aria-label={ar ? 'السابق' : 'Previous'}><Icon n="arrowl" /></button>}
      <div className="track" ref={ref} role="list" aria-label={label}>
        <div className="set" data-set="a">{kids}</div>
        {loop && <div className="set" data-set="b" aria-hidden="true" ref={el => { if (el) el.inert = true; }}>{kids}</div>}
        {loop && <div className="set" data-set="c" aria-hidden="true" ref={el => { if (el) el.inert = true; }}>{kids}</div>}
      </div>
      {loop && <button className="carr next" onClick={() => by(1)} aria-label={ar ? 'التالي' : 'Next'}><Icon n="arrowr" /></button>}
    </div>
  );
}


/* First-party analytics beacon (real events, bot-filtered + deduped server-side) */
export function zsSid() { try { let sid = localStorage.getItem('zs_sid') || ''; if (!sid) { sid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem('zs_sid', sid); } return sid; } catch (_) { return ''; } }
export function zsEvent(event, extra = {}) {
  try { fetch('/api/public/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ event, path: window.location.pathname, sid: zsSid(), ...extra }) }).catch(() => {}); } catch (_) {}
}

export default function App() {
  return <LangProvider><Shop /></LangProvider>;
}

function Shop() {
  const { lang, ar, t } = useLang();
  const [settings, setSettings] = useState(null);
  const [cats, setCats] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [boot, setBoot] = useState('loading');
  const cart = useCart();
  const wishlist = useLocalList('zs_wishlist');
  const compare = useLocalList('zs_compare', 3);
  const recent = useLocalList('zs_recent', 12);
  const { pathname: path0 } = useLocation();
  const [acct, setAcct] = useState(() => { try { return (localStorage.getItem('zs_acct') || /^\/(cart|account|track)/.test(path0)) ? undefined : null; } catch (_) { return null; } });
  const [orders, setOrders] = useState([]);
  const [loyalty, setLoyalty] = useState(null);
  const refreshAcct = useCallback(() => api('/account/me').then(d => { setAcct(d.account || null); setOrders(d.orders || []); setLoyalty(d.loyalty || null); try { d.account ? localStorage.setItem('zs_acct', '1') : localStorage.removeItem('zs_acct'); } catch (_) {} }).catch(() => setAcct(a => (a === undefined ? false : a))), []);
  const account = useMemo(() => ({
    acct, orders, loyalty, refresh: refreshAcct,
    login: a => { setAcct(a); try { localStorage.setItem('zs_acct', '1'); } catch (_) {} refreshAcct(); },
    update: a => setAcct(a),
    logout: () => api('/account/logout', { method: 'POST', body: {} }).catch(() => {}).finally(() => { setAcct(null); setOrders([]); setLoyalty(null); try { localStorage.removeItem('zs_acct'); } catch (_) {} notify(ar ? 'تم تسجيل الخروج' : 'Signed out'); }),
  }), [acct, orders, loyalty, refreshAcct]);
  const load = useCallback(() => {
    const cached = readBoot();
    if (cached && cached.s && cached.c) { setSettings(cached.s); setCats(cached.c); setBoot('ok'); } else { setBoot('loading'); }
    apiP('/home');
    Promise.all([api('/settings'), api('/categories')])
      .then(([s, c]) => { setSettings(s); setCats(c); setBoot('ok'); writeBoot(s, c); })
      .catch(() => setBoot(b => (b === 'ok' ? 'ok' : 'error')));
  }, []);
  useEffect(load, [load]);
  useEffect(() => { if (settings && settings.seo_title) document.title = settings.seo_title;
    if (settings && settings.seo_description) { let m = document.querySelector('meta[name="description"]'); if (!m) { m = document.createElement('meta'); m.name = 'description'; document.head.appendChild(m); } m.content = settings.seo_description; } }, [settings]);
  const notify = useCallback((m, kind) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(list => [...list.slice(-2), { id, m, kind: kind || 'ok' }]);
    setTimeout(() => setToasts(list => list.filter(x => x.id !== id)), 3400);
  }, []);
  const cartUI = {
    ...cart,
    add: (p, qty, color, storage, image, variant) => { if (cart.add(p, qty, color, storage, image, variant) === false) { notify(t('price_on_request'), 'err'); return false; } zsEvent('add_to_cart', { product_id: p.id, brand: p.brand || undefined, value: Number(p.price) || undefined }); notify((ar ? 'تمت الإضافة للسلة · ' : 'Added to cart · ') + ((!ar && NAME_EN[p.name]) || p.name)); return true; },
    setQty: (it, qty) => { cart.setQty(it, qty); if (qty <= 0) notify(ar ? 'تم حذف المنتج من السلة' : 'Removed from cart'); },
  };
  const { pathname } = useLocation();
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [pathname]);
  // Scroll-reveal: sections rise in once. Skipped entirely for reduced motion,
  // and the hidden state is only applied by JS so content is never lost without it.
  useEffect(() => {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.documentElement.classList.add('js-reveal');
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('inview'); io.unobserve(e.target); } }), { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    const scan = () => document.querySelectorAll('main .sec, main .panel, main .offer, main .flashbar, main .svc-card').forEach(el => { if (!el.classList.contains('reveal-init')) { el.classList.add('reveal-init'); io.observe(el); } });
    scan();
    const mo = new MutationObserver(scan);
    const main = document.querySelector('main'); if (main) mo.observe(main, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [pathname]);
  useEffect(() => { let flag = false; try { flag = !!localStorage.getItem('zs_acct'); } catch (_) {} if (flag || /^\/(cart|account|track)/.test(pathname)) refreshAcct(); }, [pathname, refreshAcct]);
  useEffect(() => {
    let sid = ''; try { sid = localStorage.getItem('zs_sid') || ''; if (!sid) { sid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem('zs_sid', sid); } } catch (_) {}
    const pid = (pathname.match(/^\/product\/(\d+)/) || [])[1] || null;
    const qs = new URLSearchParams(window.location.search);
    fetch('/api/public/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ path: pathname, product_id: pid, sid, brand: qs.get('brand') || undefined, model: qs.get('model') || undefined, lang: document.documentElement.lang, device: window.innerWidth < 760 ? 'mobile' : 'desktop' }) }).catch(() => {});
    if (pathname === '/cart') zsEvent('checkout_start', {});
    if (qs.get('q')) zsEvent('search', { term: qs.get('q') });
  }, [pathname]);
  const value = useMemo(() => ({
    settings: settings || {}, cats, cart: cartUI, notify, account, wishlist, compare, recent,
    money: n => fmtMoney(n, ar ? (settings?.currency || 'ج.م') : 'EGP'),
    priceText: n => (Number(n) > 0 ? fmtMoney(n, ar ? (settings?.currency || 'ج.م') : 'EGP') : t('price_on_request')),
    tr: s => (!ar && s && STR_EN[s]) || s,
    pname: p => (!ar && NAME_EN[p.name]) || p.name,
    pcat: c => (!ar && CAT_EN[c.slug]) || c.name,
    pcolor: c => (ar && COLOR_AR[c]) || c,
    pdesc: p => (!ar && (p.description_en || STR_EN[p.description])) || p.description,
    pseries: s => (!ar && SERIES_EN[s]) || s,
  }), [settings, cats, cart, notify, ar, account, wishlist, compare, recent]);
  if (boot !== 'ok') return boot === 'loading' ? <div className="spinner" /> : <div className="retry"><p>{t('boot_error')}</p><button className="btn" onClick={load}>{t('retry')}</button></div>;
  const wa = waLink(settings, t('wa_inquire'));
  return (
    <Ctx.Provider value={value}>
      <Header />
      <OffersTicker />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:slug" element={<Category />} />
          <Route path="/brands" element={<Brands />} />
          <Route path="/products" element={<Products />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/repair" element={<Repair />} />
          <Route path="/warranty" element={<Warranty />} />
          <Route path="/offers" element={<OffersPage />} />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/trade-in" element={<TradeInPage />} />
          <Route path="/track" element={<TrackPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/chat" element={<ChatPage settings={settings} account={account} />} />
          <Route path="/page/:slug" element={<Page />} />
          <Route path="*" element={<div className="container sx"><h2>{t('not_found')}</h2><Link className="btn" to="/">{t('nav_home')}</Link></div>} />
        </Routes>
      </main>
      <Footer />
      <CompareTray />
      <StickyCartBar />
      <ChatFab />
      <a className="wa-fab" href={waLink(settings, ar ? 'أهلاً Z.STORE، عاوز أستفسر' : 'Hello Z.STORE')} target="_blank" rel="noreferrer" aria-label="WhatsApp 01220569022"><Icon n="whatsapp" size={26} /></a>
      {toasts.length > 0 && <div className="toasts" aria-live="polite" role="status">{toasts.map(x => <div key={x.id} className={'toastx ' + x.kind}><span className="toastx-i"><Icon n={x.kind === 'err' ? 'x' : 'check'} size={15} /></span><span className="toastx-t">{x.m}</span></div>)}</div>}
      <span style={{ display: 'none' }}>{lang}</span>
    </Ctx.Provider>
  );
}

/* Moving offers ticker under the header. Driven by admin settings
 * (ticker_enabled / ticker_items / ticker_speed via /settings, parsed
 * server-side into settings.ticker; flat keys parsed here as a fallback for
 * a stale boot cache). Items may carry an internal link as "text::/path".
 * Seamless loop via a duplicated set; pauses on hover/focus/touch and stops
 * entirely under prefers-reduced-motion (then it scrolls manually). */
const TICKER_FALLBACK = {
  ar: [
    { text: 'أجهزة أصلية بضمان حقيقي', link: '/products' },
    { text: 'صيانة على إيد متخصصين', link: '/repair' },
    { text: 'فروعنا: كفر الزيات ومدينة نصر', link: '/contact' },
    { text: 'الدفع كاش أو InstaPay أو فودافون كاش أو Visa', link: null },
    { text: 'تحقق من ضمان جهازك برقم IMEI من الموقع', link: '/warranty' },
    { text: 'تابع حالة صيانة جهازك أونلاين', link: '/repair' },
  ],
  en: [
    { text: 'Genuine devices with a real warranty', link: '/products' },
    { text: 'Repair by specialists', link: '/repair' },
    { text: 'Our branches: Kafr El-Zayat and Nasr City', link: '/contact' },
    { text: 'Pay cash, InstaPay, Vodafone Cash or Visa', link: null },
    { text: 'Check your warranty by IMEI on the site', link: '/warranty' },
    { text: 'Track your repair status online', link: '/repair' },
  ],
};
const tickerSpeed = v => Math.min(120, Math.max(5, Math.round(Number(v)) || 30));
const tickerLink = l => (typeof l === 'string' && /^\/(?!\/)/.test(l.trim()) ? l.trim() : null);
function tickerOf(settings, ar) {
  const s = settings || {};
  const clean = list => (Array.isArray(list) ? list : []).filter(i => i && String(i.text || '').trim()).slice(0, 20)
    .map(i => ({ text: String(i.text).trim(), link: tickerLink(i.link) }));
  // An explicitly disabled ticker stays disabled, whatever shape the
  // settings payload (or a stale boot cache) arrives in.
  if ((s.ticker && s.ticker.enabled === false) || s.ticker_enabled === '0' || s.ticker_enabled === 0 || s.ticker_enabled === false)
    return { enabled: false, speed: 30, items: [] };
  if (s.ticker && Array.isArray(s.ticker.items) && s.ticker.items.length)
    return { enabled: !!s.ticker.enabled, speed: tickerSpeed(s.ticker.speed), items: clean(s.ticker.items) };
  if (s.ticker_enabled === undefined && s.ticker_items === undefined)
    return { enabled: true, speed: 30, items: TICKER_FALLBACK[ar ? 'ar' : 'en'] };
  const items = String(s.ticker_items || '').split(/[\n|]+/).map(x => x.trim()).filter(Boolean).slice(0, 20).map(x => {
    const i = x.indexOf('::');
    return { text: (i >= 0 ? x.slice(0, i) : x).trim(), link: i >= 0 ? tickerLink(x.slice(i + 2)) : null };
  }).filter(i => i.text);
  if (!items.length) return { enabled: true, speed: tickerSpeed(s.ticker_speed), items: TICKER_FALLBACK[ar ? 'ar' : 'en'] };
  return { enabled: true, speed: tickerSpeed(s.ticker_speed), items };
}
function OffersTicker() {
  const { settings } = useShop();
  const { ar } = useLang();
  const [held, setHeld] = useState(false);
  const holdT = useRef(null);
  useEffect(() => () => clearTimeout(holdT.current), []);
  const { enabled, speed, items } = tickerOf(settings, ar);
  if (!enabled || !items.length) return null;
  const hold = () => { clearTimeout(holdT.current); setHeld(true); };
  const release = (delay = 0) => { clearTimeout(holdT.current); holdT.current = setTimeout(() => setHeld(false), delay); };
  const set = (dup) => (
    <div className="ticker-set" aria-hidden={dup || undefined}>
      {items.map((it, i) => (
        <span className="ticker-item" key={i}>
          <span className="ticker-dot" aria-hidden="true">◆</span>
          {it.link
            ? <Link to={it.link} tabIndex={dup ? -1 : undefined}>{it.text}</Link>
            : <span>{it.text}</span>}
        </span>
      ))}
    </div>
  );
  return (
    <div className={'offers-ticker' + (held ? ' held' : '')} role="region" aria-label={ar ? 'عروض المتجر' : 'Store offers'}
      onTouchStart={hold} onTouchEnd={() => release(2500)} onTouchCancel={() => release(2500)}>
      <div className="ticker-track" style={{ '--ticker-speed': speed + 's' }}>
        {set(false)}
        {set(true)}
      </div>
    </div>
  );
}

/* Sticky mobile cart bar: count + total + one-tap to checkout (hidden on
 * the cart page itself and on wider screens via CSS). */
function StickyCartBar() {
  const { cart, money } = useShop();
  const { t, ar } = useLang();
  const { pathname } = useLocation();
  if (!cart.count || pathname === '/cart') return null;
  return (
    <Link to="/cart" className="sticky-cart" aria-label={t('view_cart')}>
      <span className="sticky-cart-info">
        <Icon n="cart" size={20} />
        <span>{ar ? `${cart.count} منتج في السلة` : `${cart.count} item${cart.count === 1 ? '' : 's'} in cart`}</span>
        <b>{money(cart.total)}</b>
      </span>
      <span className="sticky-cart-cta">{t('view_cart')}</span>
    </Link>
  );
}

function LangToggle() {
  const { ar, setLang } = useLang();
  return <button className="btn ghost sm lang-toggle" onClick={() => setLang(ar ? 'en' : 'ar')} aria-label={ar ? 'التبديل إلى الإنجليزية' : 'Switch to Arabic'}>{ar ? 'EN' : 'عربي'}</button>;
}

function ThemeToggle() {
  const { ar } = useLang();
  const [theme, setTheme] = useState(() => {
    try { const s = localStorage.getItem('zs_theme'); if (s === 'dark' || s === 'light') return s; } catch (e) {}
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('zs_theme', theme); } catch (e) {} }, [theme]);
  const dark = theme === 'dark';
  return <button className="btn ghost sm theme-toggle" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={ar ? (dark ? 'الوضع الفاتح' : 'الوضع الليلي') : (dark ? 'Light mode' : 'Dark mode')} title={ar ? (dark ? 'الوضع الفاتح' : 'الوضع الليلي') : (dark ? 'Light mode' : 'Dark mode')} aria-pressed={dark}>{dark ? '\u2600' : '\u263e'}</button>;
}

function useSeriesMenu(cats) {
  const [menus, setMenus] = useState({});
  useEffect(() => {
    let off = false;
    Promise.all(cats.filter(c => BRAND_ORDER.includes(c.slug)).map(c => api('/products?limit=60&category=' + c.slug).then(d => [c.slug, groupSeries(d.items, c.slug).map(s => ({ name: s.name, key: s.key }))]))).then(r => { if (!off) setMenus(Object.fromEntries(r)); }).catch(() => {});
    return () => { off = true; };
  }, [cats]);
  return menus;
}

function Header() {
  const { settings, cart, cats, pseries, wishlist, compare, money, priceText, pname } = useShop();
  const { t, ar } = useLang();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sOpen, setSOpen] = useState(false);
  const [sugg, setSugg] = useState(null); // {products,brands} | 'loading' | 'error' | null
  const [sIdx, setSIdx] = useState(-1);
  const sRef = useRef(null);
  const sSeq = useRef(0);
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); setSOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const k = e => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', k);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k); };
  }, [open]);
  useEffect(() => { if (sOpen) sRef.current?.focus(); }, [sOpen]);
  useEffect(() => { if (!sOpen) return; const k = e => e.key === 'Escape' && setSOpen(false); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [sOpen]);
  // Live suggestions: debounced, race-guarded, best-effort (a failure never blocks normal search).
  useEffect(() => {
    const term = q.trim();
    setSIdx(-1);
    if (!sOpen || term.length < 2) { setSugg(null); return; }
    setSugg('loading');
    const seq = ++sSeq.current;
    const tm = setTimeout(() => {
      api('/search/suggest?q=' + encodeURIComponent(term), { retries: 1, timeout: 8000 })
        .then(d => { if (sSeq.current === seq) setSugg({ products: d.products || [], brands: d.brands || [] }); })
        .catch(() => { if (sSeq.current === seq) setSugg('error'); });
    }, 250);
    return () => clearTimeout(tm);
  }, [q, sOpen]);
  const suggItems = sugg && typeof sugg === 'object'
    ? [...sugg.products.map(p => ({ kind: 'p', p, to: '/product/' + p.id })), ...sugg.brands.map(b => ({ kind: 'b', b: String(b), to: '/products?brand=' + encodeURIComponent(String(b)) }))]
    : [];
  const goSugg = it => { setSOpen(false); setSugg(null); nav(it.to); };
  const onSearchKey = e => {
    if (!suggItems.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSIdx(i => (i + 1) % suggItems.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSIdx(i => (i <= 0 ? suggItems.length - 1 : i - 1)); }
    else if (e.key === 'Enter' && sIdx >= 0) { e.preventDefault(); goSugg(suggItems[sIdx]); }
  };
  const phoneBrands = cats.filter(c => !PHONE_EXCLUDE.includes(c.slug));
  const wa = waLink(settings, t('wa_order_product'));
  return (
    <header className="site">
      <div className="container">
        <button className="btn ghost sm burger" onClick={() => setOpen(!open)} aria-label={t('menu')} aria-expanded={open} aria-controls="mobile-nav"><Icon n={open ? 'x' : 'menu'} /></button>
        <Logo />
        <nav className="main">
          <NavLink to="/" end>{t('nav_home')}</NavLink>
          <div className="dd">
            <NavLink to="/brands">{t('nav_brands')} ▾</NavLink>
            <div className="menu mega">
              {phoneBrands.map(c => <Link key={c.id} to={`/c/${c.slug}`}>{BRAND_LABEL[c.slug] || c.name}{c.count ? <span className="muted"> ({c.count})</span> : null}</Link>)}
              <Link to="/brands"><b>{t('all_brands')}</b></Link>
            </div>
          </div>
          <NavLink to="/offers">{t('nav_offers')}</NavLink>
          <NavLink to="/repair">{t('nav_repair')}</NavLink>
          <NavLink to="/warranty">{t('nav_warranty')}</NavLink>
          <NavLink to="/contact">{t('nav_contact')}</NavLink>
        </nav>
        <div className="hactions">
          <button className="btn ghost sm search-btn" onClick={() => setSOpen(o => !o)} aria-label={t('search')} aria-expanded={sOpen}><Icon n={sOpen ? 'x' : 'search'} size={18} /></button>
          <span className="hx"><ThemeToggle /></span>
          <span className="hx"><LangToggle /></span>
          <Link to="/account" className="btn ghost acct-btn hx" aria-label={ar ? 'حسابي' : 'My account'} title={ar ? 'حسابي' : 'My account'}><Icon n="users" size={18} /><span className="lbl">{ar ? 'حسابي' : 'Account'}</span></Link>
          <Link to="/wishlist" className="btn ghost cart-btn hx" aria-label={t('nav_wishlist')} title={t('nav_wishlist')}><Icon n="heart" size={18} />{wishlist.count > 0 && <span className="count">{wishlist.count}</span>}</Link>
          <Link to="/compare" className="btn ghost cart-btn hx" aria-label={t('nav_compare')} title={t('nav_compare')}><Icon n="scale" size={18} />{compare.count > 0 && <span className="count">{compare.count}</span>}</Link>
          <Link to="/cart" className="btn ghost cart-btn" aria-label={t('cart')}><Icon n="cart" />{cart.count > 0 && <span className="count">{cart.count}</span>}</Link>
        </div>
      </div>
      {sOpen && <form className="search-pop" onSubmit={e => { e.preventDefault(); nav(`/products?q=${encodeURIComponent(q)}`); setSOpen(false); }}>
        <div className="container search-row"><Icon n="search" size={18} /><input ref={sRef} className="input" placeholder={t('search_ph')} value={q} onChange={e => setQ(e.target.value)} onKeyDown={onSearchKey} aria-label={t('search')} role="combobox" aria-expanded={!!sugg} aria-controls="search-sugg" aria-activedescendant={sIdx >= 0 ? 'sugg-' + sIdx : undefined} autoComplete="off" /><button className="btn sm">{t('search')}</button></div>
        {sugg && <div className="container sugg-wrap"><div className="sugg" id="search-sugg" role="listbox" aria-label={t('search')}>
          {sugg === 'loading' && <p className="sugg-note">{t('suggest_loading')}</p>}
          {sugg === 'error' && <p className="sugg-note">{t('suggest_error')}</p>}
          {sugg && typeof sugg === 'object' && suggItems.length === 0 && <p className="sugg-note">{t('suggest_none')}</p>}
          {sugg && typeof sugg === 'object' && sugg.products.length > 0 && <>
            <p className="sugg-head">{t('suggest_products')}</p>
            {sugg.products.map((p, k) => (
              <button type="button" key={p.id} id={'sugg-' + k} role="option" aria-selected={sIdx === k} className={'sugg-item' + (sIdx === k ? ' on' : '')} onMouseEnter={() => setSIdx(k)} onClick={() => goSugg(suggItems[k])}>
                {p.image ? <img src={p.image} alt="" loading="lazy" /> : <span className="sugg-ph"><Icon n="phone" size={18} /></span>}
                <span className="sugg-name" dir="auto">{pname(p)}</span>
                {p.price != null && <b className="sugg-price">{priceText(p.price)}</b>}
              </button>))}
          </>}
          {sugg && typeof sugg === 'object' && sugg.brands.length > 0 && <>
            <p className="sugg-head">{t('suggest_brands')}</p>
            <div className="sugg-brands">{sugg.brands.map((b, k) => { const idx = sugg.products.length + k; return (
              <button type="button" key={String(b)} id={'sugg-' + idx} role="option" aria-selected={sIdx === idx} className={'sugg-chip' + (sIdx === idx ? ' on' : '')} onMouseEnter={() => setSIdx(idx)} onClick={() => goSugg(suggItems[idx])}>{String(b)}</button>); })}</div>
          </>}
          {sugg && typeof sugg === 'object' && suggItems.length > 0 && <button type="submit" className="sugg-all">{t('see_all_results')} ←</button>}
        </div></div>}
      </form>}
      {open && <div className="mnav-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div id="mobile-nav" className={'mnav' + (open ? ' open' : '')} aria-hidden={!open} role="dialog" aria-modal="true" aria-label={t('menu')}>
        <div className="mnav-head"><h3>{t('menu')}</h3><button type="button" className="btn ghost sm mnav-close" onClick={() => setOpen(false)} aria-label={ar ? 'إغلاق القائمة' : 'Close menu'}><Icon n="x" size={18} /></button></div>
        <NavLink to="/" end>{t('nav_home')}</NavLink>
        <details><summary>{t('nav_brands')} <Icon n="chevron" size={16} /></summary>
          {phoneBrands.map(c => <Link key={c.id} to={`/c/${c.slug}`}>{BRAND_LABEL[c.slug] || c.name}</Link>)}
          <Link to="/brands">{t('all_brands')}</Link>
        </details>
        <NavLink to="/offers">{t('nav_offers')}</NavLink><NavLink to="/repair">{t('nav_repair')}</NavLink><NavLink to="/warranty">{t('nav_warranty')}</NavLink><NavLink to="/trade-in">{t('nav_trade')}</NavLink><NavLink to="/track">{t('nav_track')}</NavLink><NavLink to="/wishlist">{t('nav_wishlist')} ({wishlist.count})</NavLink><NavLink to="/compare">{t('nav_compare')} ({compare.count})</NavLink><NavLink to="/cart">{t('cart')} ({cart.count})</NavLink><NavLink to="/account">{ar ? 'حسابي' : 'My account'}</NavLink><NavLink to="/contact">{t('nav_contact')}</NavLink><NavLink to="/chat">{ar ? 'المحادثة' : 'Chat'}</NavLink>
        <div className="mnav-social"><a className="btn wa sm" href={wa} target="_blank" rel="noreferrer"><Icon n="whatsapp" size={16} /> واتساب <bdi>01220569022</bdi></a><a className="btn ghost sm" href={fbLink(settings)} target="_blank" rel="noreferrer"><Icon n="facebook" size={16} /> Facebook</a></div>
        <div style={{ marginTop: 14, display: 'flex', gap: 8, alignItems: 'center' }}><ThemeToggle /><LangToggle /></div>
      </div>
    </header>
  );
}

function PageLink({ p }) {
  const title = usePageTitle(p);
  return <Link to={`/page/${p.slug}`}>{title}</Link>;
}

function Footer() {
  const { settings, cats, pcat, tr } = useShop();
  const { t } = useLang();
  const [pages, setPages] = useState([]);
  useEffect(() => { api('/pages').then(setPages).catch(() => {}); }, []);
  const fb = fbLink(settings), wa = waLink(settings, t('wa_hi'));
  return (
    <footer className="site"><div className="container">
      <div className="brand"><Logo light /></div>
      <p className="tl">{tr(settings.footer_text || settings.tagline)}</p>
      <div className="cols">
        <div><h4>{t('quick_links')}</h4><Link to="/">{t('nav_home')}</Link><Link to="/offers">{t('nav_offers')}</Link><Link to="/repair">{t('nav_repair')}</Link><Link to="/warranty">{t('warranty_title')}</Link><Link to="/trade-in">{t('nav_trade')}</Link><Link to="/track">{t('nav_track')}</Link><Link to="/wishlist">{t('nav_wishlist')}</Link><Link to="/compare">{t('nav_compare')}</Link><Link to="/contact">{t('nav_contact')}</Link>{pages.map(p => <PageLink key={p.slug} p={p} />)}</div>
        <div><h4>{t('sections')}</h4>{cats.map(c => <Link key={c.id} to={`/c/${c.slug}`}>{pcat(c)}</Link>)}</div>
        <div className="contact"><h4>{t('nav_contact')}</h4>{settings.phone && <div>📞 <bdi>{settings.phone}</bdi></div>}{settings.address && <div>📍 {tr(settings.address)}</div>}{settings.hours && <div>🕒 {tr(settings.hours)}</div>}</div>
      </div>
      <NewsletterForm variant="footer" />
      <h4 style={{ margin: '4px 0' }}>{t('follow_us')}</h4>
      <div className="social">{wa && <a className="wa" href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp"><Icon n="whatsapp" size={18} /></a>}{fb && <a className="fb" href={fb} target="_blank" rel="noreferrer" aria-label="Facebook"><Icon n="facebook" size={18} /></a>}</div>
      <div className="foot-bottom">
        <p className="copy">© {new Date().getFullYear()} Z.STORE · {t('rights')}</p>
        <p className="credit"><span className="credit-by">{t('credit_by')}</span><bdi className="credit-names">{t('credit')}</bdi></p>
      </div>
    </div></footer>
  );
}

// AVIF twin next to the WebP for our own artwork (same file name, .avif). Browsers that cannot read it fall back to the WebP.
const avifOf = s => {
  if (typeof s !== 'string' || !/\.webp$/.test(s)) return null;
  try {
    const u = new URL(s, location.href);
    if (u.host !== location.host) return null;                 // artwork is served from our own domain
    if (!/^\/(real|banners|products)\//.test(u.pathname)) return null;
    return s.replace(/\.webp$/, '.avif');
  } catch { return null; }
};
function Picture({ src, alt, eager, className, onClick }) {
  const a = avifOf(src);
  const img = <img src={src} alt={alt || ''} className={className} onClick={onClick} loading={eager ? 'eager' : 'lazy'} decoding="async" fetchPriority={eager ? 'high' : 'auto'} />;
  return a ? <picture><source srcSet={a} type="image/avif" />{img}</picture> : img;
}
// Only the video that is actually on screen loads and plays: one heavy clip at a time, poster first.
function LazyVideo({ src, poster, className, label, controls }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    if (!('IntersectionObserver' in window)) { v.src = src; v.play && v.play().catch(() => {}); return; }
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { if (v.getAttribute('src') !== src) v.setAttribute('src', src); if (v.play) v.play().catch(() => {}); }
      else if (v.pause) v.pause();
    }), { threshold: 0.2 });
    io.observe(v);
    return () => io.disconnect();
  }, [src]);
  return <video ref={ref} className={className} poster={poster} muted loop playsInline preload="none" controls={!!controls} aria-label={label} />;
}
function Img({ src, alt, eager }) { return src ? <Picture src={src} alt={alt} eager={eager} /> : <span className="ph"><Icon n="phone" size={44} /></span>; }

function CardActions({ p, dark }) {
  const { t, ar } = useLang();
  const { wishlist, compare, notify } = useShop();
  const wished = wishlist.has(p.id), compared = compare.has(p.id);
  const onWish = () => { const r = wishlist.toggle(p); notify(r === 'added' ? (ar ? 'اتضافت للمفضلة' : 'Added to wishlist') : (ar ? 'اتشالت من المفضلة' : 'Removed from wishlist')); };
  const onCompare = () => {
    const r = compare.toggle(p);
    if (r === 'full') notify(t('compare_full'), 'err');
    else notify(r === 'added' ? (ar ? 'اتضافت للمقارنة' : 'Added to compare') : (ar ? 'اتشالت من المقارنة' : 'Removed from compare'));
  };
  return (
    <div className={'card-actions' + (dark ? ' dark' : '')}>
      <button type="button" className={'icon-act' + (wished ? ' on' : '')} onClick={onWish} aria-pressed={wished} aria-label={wished ? t('remove_wishlist') : t('add_wishlist')} title={wished ? t('remove_wishlist') : t('add_wishlist')}><Icon n="heart" size={17} filled={wished} /></button>
      <button type="button" className={'icon-act wide' + (compared ? ' on' : '')} onClick={onCompare} aria-pressed={compared} aria-label={compared ? t('remove_compare') : t('add_compare')} title={compared ? t('remove_compare') : t('add_compare')}><Icon n="scale" size={16} /><span>{t('add_compare')}</span></button>
    </div>
  );
}

function CompareTray() {
  const { t, ar } = useLang();
  const { compare } = useShop();
  const { pathname } = useLocation();
  if (!compare.count || pathname === '/compare') return null;
  return (
    <div className="compare-tray" role="region" aria-label={t('nav_compare')}>
      <div className="ct-items">{compare.items.map(i => <span key={i.id} className="ct-item">{i.image ? <img src={i.image} alt="" /> : <Icon n="phone" size={18} />}<button type="button" onClick={() => compare.remove(i.id)} aria-label={t('remove_compare')}><Icon n="x" size={12} /></button></span>)}</div>
      <span className="ct-txt">{ar ? `${compare.count} من 3 في المقارنة` : `${compare.count} of 3 to compare`}</span>
      <Link className="btn sm" to="/compare">{t('compare_now')}</Link>
      <button type="button" className="btn ghost sm ct-clear" onClick={compare.clear}>{t('clear_all')}</button>
    </div>
  );
}

function ProductCard({ p }) {
  const { t } = useLang();
  const { money, priceText, pname } = useShop();
  const off = p.price > 0 && p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  return (
    <article className="pcard">
      <div className="tags">{!p.in_stock && <span className="tag out">{t('out_of_stock')}</span>}{off > 0 && <span className="tag sale">-{off}%</span>}</div>
      <Link to={`/product/${p.id}`} className="pcard-link">
        <div className={"img" + (p.real_photo ? " real" : "")}><Img src={p.image} alt={pname(p)} /></div>
        <div className="body">
          <h3 dir="auto">{pname(p)}</h3>
          <div className="price">{off > 0 && <s>{money(p.old_price)}</s>}{priceText(p.price)}</div>
          <span className="btn sm">{t('order_now')}</span>
        </div>
      </Link>
      <CardActions p={p} />
    </article>
  );
}

function PanelItem({ p }) {
  const { t } = useLang();
  const { money, priceText, pname } = useShop();
  const off = p.price > 0 && p.old_price > p.price;
  return (
    <article className="pitem">
      <Link to={`/product/${p.id}`} className="pitem-link">
        <div className={"box" + (p.real_photo ? " real" : "")}><Img src={p.image} alt={pname(p)} /></div>
        <h4 dir="auto">{pname(p)}</h4>
        {p.category_name && p.brand && <p>{p.brand} · {p.condition === 'new' ? t('new_warranty') : t('cond_used')}{p.warranty_months > 0 ? ` · ${t('warranty_m', { n: p.warranty_months })}` : ''}</p>}
        <div className="pr">{off && <s>{money(p.old_price)}</s>}{priceText(p.price)}</div>
        <span className="btn green sm">{p.in_stock ? t('shop_now') : t('out_of_stock')}</span>
      </Link>
      <CardActions p={p} dark />
    </article>
  );
}

function SkeletonGrid({ n = 8 }) {
  return <div className="grid">{Array.from({ length: n }).map((_, i) => <div key={i} className="skel skel-card" style={{ height: 232 }} />)}</div>;
}

function Loader({ s, children, retry, skel }) {
  const { t } = useLang();
  return s === null ? (skel ? <SkeletonGrid /> : <div className="spinner" />) : s === 'error' ? <div className="retry"><p>{t('load_error')}</p>{retry && <button className="btn" onClick={retry}>{t('retry')}</button>}</div> : children;
}

function Desc({ text }) {
  const { t } = useLang();
  const lines = String(text || '').split('\n');
  return (
    <div className="prose" style={{ width: '100%', textAlign: 'start' }}>
      {lines.map((ln, i) => {
        const m = /^(.*?)(https?:\/\/\S+)\s*$/.exec(ln);
        if (m) {
          const label = (m[1].split(/[:：]/)[0] || '').replace(/[—\-]+\s*$/, '').trim();
          let host = '';
          try { host = new URL(m[2]).hostname.replace(/^www\./, ''); } catch (_) { host = ''; }
          return (
            <div key={i} style={{ margin: '2px 0' }}>
              <p style={{ margin: 0, textAlign: 'start', width: '100%' }} dir="auto">{label && <span>{label} </span>}<bdi style={{ whiteSpace: 'nowrap' }} dir="ltr">{host}</bdi></p>
              <p style={{ margin: 0, textAlign: 'start', width: '100%' }} dir="auto"><a className="src-link" href={m[2]} target="_blank" rel="noreferrer noopener">{t('source_link')} ↗</a></p>
            </div>
          );
        }
        return ln ? <p key={i} style={{ margin: '2px 0', textAlign: 'start', width: '100%' }} dir="auto">{ln}</p> : null;
      })}
    </div>
  );
}

function useFetch(path, deps = []) {
  const [d, setD] = useState(null);
  const [n, setN] = useState(0);
  useEffect(() => { let off = false; setD(null); const usePref = n === 0 && PREF.has(path); const req = usePref ? PREF.get(path) : api(path); if (usePref) PREF.delete(path); req.then(x => { if (!off) setD(x); }).catch(() => { if (!off) setD('error'); }); return () => { off = true; }; }, [path, n, ...deps]);
  return [d, () => setN(x => x + 1)];
}

function Hero({ products }) {
  const { t, ar } = useLang();
  const { settings, money, priceText, pname } = useShop();
  const picks = (products || []).filter(p => p.image).slice(0, 3);
  const wa = waLink(settings, ar ? 'مرحباً، عايز أستفسر عن منتج' : 'Hello, I have a question about a product');
  const artRef = useRef(null);
  const tilt = e => {
    const el = artRef.current; if (!el) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', (x * 14).toFixed(2) + 'deg');
    el.style.setProperty('--rx', (-y * 10).toFixed(2) + 'deg');
  };
  const untilt = () => { const el = artRef.current; if (el) { el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg'); } };
  return (
    <section className="hero2">
      <div className="container hero2-in">
        <div className="hero2-txt">
          <span className="eyebrow">{ar ? 'موبايلات وإكسسوارات وصيانة' : 'Phones, accessories and repair'}</span>
          <h1 dir="auto">{ar ? 'أجهزة أصلية، ضمان حقيقي، وصيانة على إيد متخصصين.' : 'Genuine phones. A real warranty. Repair done right.'}</h1>
          <p dir="auto">{ar ? 'اختار من أشهر الماركات، وتأكد من ضمان جهازك برقم IMEI، واستلم من الفرع أو اطلب توصيل لأي محافظة.' : 'Shop leading brands, check your warranty by IMEI, and pick up in store or get delivery across Egypt.'}</p>
          <div className="hero2-cta">
            <Link className="btn" to="/products">{t('shop_now')}</Link>
            {wa ? <a className="btn ghost light" href={wa} target="_blank" rel="noopener noreferrer">{ar ? 'اسأل على واتساب' : 'Ask on WhatsApp'}</a> : <Link className="btn ghost light" to="/contact">{t('nav_contact')}</Link>}
          </div>
          <div className="hero2-links">
            <Link to="/offers">{t('nav_offers')}</Link><span aria-hidden="true">·</span>
            <Link to="/trade-in">{t('nav_trade')}</Link><span aria-hidden="true">·</span>
            <Link to="/compare">{t('nav_compare')}</Link><span aria-hidden="true">·</span>
            <Link to="/warranty">{t('nav_warranty')}</Link>
          </div>
        </div>
        <div className="hero2-art" ref={artRef} onPointerMove={tilt} onPointerLeave={untilt}>
          {picks.map((p, k) => (
            <Link key={p.id} to={'/product/' + p.id} className={'hp hp' + k}>
              <img src={p.image} alt={pname(p)} loading="eager" />
              <span className="hp-cap"><b dir="auto">{pname(p)}</b><span className="hp-price">{priceText(p.price)}</span></span>
            </Link>))}
        </div>
      </div>
    </section>
  );
}

function TrustStrip() {
  const { ar } = useLang();
  const items = ar
    ? [['shield', 'أجهزة أصلية', 'من مصادر موثوقة وبفاتورة'], ['check', 'ضمان بفحص IMEI', 'تتأكد من ضمانك أونلاين'], ['wrench', 'صيانة متخصصة', 'وتابع حالة جهازك من الموقع'], ['truck', 'توصيل لكل المحافظات', 'من 1 إلى 3 أيام عمل']]
    : [['shield', 'Genuine devices', 'Sourced reliably, with an invoice'], ['check', 'Warranty by IMEI', 'Check your cover online'], ['wrench', 'Expert repair', 'Track your device status online'], ['truck', 'Delivery nationwide', '1 to 3 business days']];
  return <section className="trust"><div className="container trust-in">{items.map(([ic, h, s]) => <div className="ti" key={h}><span className="ic"><Icon n={ic} size={22} /></span><div><b>{h}</b><small>{s}</small></div></div>)}</div></section>;
}

function BrandRow() {
  const { cats } = useShop();
  const { t } = useLang();
  const list = cats.filter(c => c.count > 0).slice(0, 12);
  if (!list.length) return null;
  return <section className="sec brandrow"><div className="container"><h2 className="title">{t('brands_title')}</h2>
    <div className="chips center">{list.map(c => <Link key={c.id} to={'/c/' + c.slug}>{c.name}</Link>)}</div></div></section>;
}

// Animated infographic-style brand hero: moving gradient, floating devices, shine sweep.
const BRAND_ART = {
  iphone: { cls: 'a-iphone', imgs: ['ip-orange', 'ip-blue', 'ip-white'] },
  samsung: { cls: 'a-samsung', imgs: ['sg-violet', 'fold-blue', 'sg-blue'] },
  xiaomi: { cls: 'a-xiaomi', imgs: ['mi-titan', 'mi-blue', 'mi-yellow'] },
  accessories: { cls: 'a-acc', imgs: ['watch-orange', 'buds-white', 'head-black'] },
  parts: { cls: 'a-acc', imgs: ['prot-1', 'case-clear', 'cable-blue'] },
};
// every brand gets its own clip (downloaded from the brand's own site); no two brands share one
const HERO_CLIP = {
  iphone: 'iphone', samsung: 'samsung', xiaomi: 'xiaomi', parts: 'parts', accessories: 'accessories',
  oppo: 'oppo', vivo: 'vivo', realme: 'realme', honor: 'honor', infinix: 'infinix', tecno: 'tecno',
  huawei: 'huawei', oneplus: 'oneplus', motorola: 'motorola', nothing: 'nothing',
};
function BrandHero({ slug, title, subtitle }) {
  const { t, ar } = useLang();
  const art = BRAND_ART[slug] || BRAND_ART.accessories;
  const clip = HERO_CLIP[slug] || null; // brands with no clip render the art background only
  const tagKey = 'hero_' + slug + '_tag';
  const tag = t(tagKey) === tagKey ? ((BRAND_HERO[ar ? 'ar' : 'en'][slug] || {}).tag || '') : t(tagKey);
  return (
    <section className={'bhero ' + art.cls}>
      {clip && <LazyVideo className="bvid" src={`/videos/brand-${clip}.mp4`} poster={`/videos/brand-${clip}-poster.jpg`} label={title || 'brand video'} />}
      <div className="bwrap container">
        <div className="btxt">
          <span className="pill">{tag}</span>
          <h1 dir="auto">{title}</h1>
          <p dir="auto">{subtitle}</p>
          <div className="feats"><span>✓ {t('official_warranty')}</span><span>✓ {t('original_products')}</span><span>✓ {t('best_prices')}</span></div>
        </div>
      </div>
      <div className="shine" />
    </section>
  );
}

function OfferCards({ offers }) {
  const { tr } = useShop();
  const { t } = useLang();
  return <div className="offers">{offers.map(b => (
    <div className="offer" key={b.id}>
      <div className="pic">
        {b.video
          ? <LazyVideo src={b.video} poster={b.image || undefined} />
          : b.image ? <div className="fill" style={{ backgroundImage: `url(${b.image})` }} /> : null}
      </div>
      <div className="b"><h3>{tr(b.title)}</h3><p>{tr(b.subtitle)}</p>{/^https?:\/\//i.test(b.link || '') ? <a className="btn sm" href={b.link} target="_blank" rel="noreferrer">{tr(b.button_text) || t('see_offer')}</a> : <Link className="btn sm" to={/^\/(?!\/)/.test(b.link || '') ? b.link : '/products?offers=1'}>{tr(b.button_text) || t('see_offer')}</Link>}</div>
    </div>))}</div>;
}


function VideoOffers({ items, title }) {
  const { tr } = useShop(); const { t } = useLang();
  const list = (items || []).filter(b => b.video);
  if (!list.length) return null;
  return <section className="sec voffers"><div className="container">
    {title && <h2 className="title">{title}</h2>}
    <div className="voffer-grid">{list.map(b => (
      <article className="voffer" key={b.id}>
        <LazyVideo className="voffer-vid" src={b.video} poster={b.image || undefined} label={tr(b.title) || 'offer video'} controls />
        {(b.title || b.subtitle || b.button_text) && <div className="voffer-b">
          {b.title && <h3 dir="auto">{tr(b.title)}</h3>}{b.subtitle && <p dir="auto">{tr(b.subtitle)}</p>}
          {b.button_text && (/^https:\/\//i.test(b.link || '') ? <a className="btn sm" href={b.link} target="_blank" rel="noreferrer">{tr(b.button_text)}</a> : <Link className="btn sm" to={/^\/(?!\/)/.test(b.link || '') ? b.link : '/offers'}>{tr(b.button_text)}</Link>)}
        </div>}
      </article>))}
    </div></div></section>;
}
function OwnerSection() {
  const { settings } = useShop(); const { ar } = useLang();
  const [photos, setPhotos] = useState(null);
  useEffect(() => { let on = true; import('./ownerPhotos.js').then(m => on && setPhotos(m)).catch(() => {}); return () => { on = false; }; }, []);
  return <section className="sec owner-sec" id="owner"><div className="container owner-grid">
    <div className="owner-photos">
      <img className="owner-main" src={photos?.OWNER_BLACK} alt={ar ? 'م. محمد زعويل — صاحب Z.STORE' : 'Eng. Mohamed Zewail — Z.STORE owner'} loading="lazy" />
      <img className="owner-side" src={photos?.OWNER_WHITE} alt={ar ? 'داخل فرع Z.STORE' : 'Inside Z.STORE'} loading="lazy" />
    </div>
    <div className="owner-txt">
      <span className="pill">{ar ? 'أصل الآيفون في مصر' : 'The original iPhone destination in Egypt'}</span>
      <h2 className="title start">{ar ? 'م. محمد زعويل' : 'Eng. Mohamed Zewail'}</h2>
      <p>{ar ? 'صاحب Z.STORE. أجهزة أصلية بضمان حقيقي، فحص ضمان برقم IMEI، وصيانة على إيد متخصصين — من أول اختيار جهازك لحد ما بعد البيع.' : 'Owner of Z.STORE. Genuine devices with a real warranty, IMEI warranty checks and specialist repair — from choosing your device to after-sales care.'}</p>
      <div className="owner-cta">
        <a className="btn wa" href={waLink(settings, ar ? 'أهلاً Z.STORE، عاوز أستفسر عن جهاز' : 'Hello Z.STORE')} target="_blank" rel="noreferrer"><Icon n="whatsapp" size={17} /> {ar ? 'كلّمنا واتساب' : 'WhatsApp us'} <bdi>01220569022</bdi></a>
        <a className="btn ghost" href={fbLink(settings)} target="_blank" rel="noreferrer"><Icon n="facebook" size={17} /> {ar ? 'صفحتنا على فيسبوك' : 'Facebook page'}</a>
      </div>
    </div>
  </div></section>;
}

// --- Enterprise wiring: stars, offer countdown/cards, newsletter, reviews ---
function Stars({ value = 0, size = 16 }) {
  const full = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  return <span className="stars" role="img" aria-label={(Number(value) || 0).toFixed(1) + ' / 5'}>{[1, 2, 3, 4, 5].map(i => <span key={i} className={i <= full ? 'star on' : 'star'}><Icon n="star" size={size} filled={i <= full} /></span>)}</span>;
}

function CountdownTo({ endsAt }) {
  const { t } = useLang();
  const target = useMemo(() => { const d = new Date(endsAt); return isNaN(d) ? null : d.getTime(); }, [endsAt]);
  const [left, setLeft] = useState(() => (target ? Math.max(0, target - Date.now()) : 0));
  useEffect(() => {
    if (!target) return;
    setLeft(Math.max(0, target - Date.now()));
    const tm = setInterval(() => setLeft(Math.max(0, target - Date.now())), 1000);
    return () => clearInterval(tm);
  }, [target]);
  if (!target) return null;
  if (left <= 0) return <span className="offer-ended">{t('offer_ended')}</span>;
  const sec = Math.floor(left / 1000);
  const parts = [[Math.floor(sec / 86400), t('d_day')], [Math.floor(sec % 86400 / 3600), t('d_hour')], [Math.floor(sec % 3600 / 60), t('d_min')], [sec % 60, t('d_sec')]];
  return <div className="countdown cd-sm" dir="ltr" role="timer">{parts.map(([v, l]) => <span key={l} className="cd-cell"><b>{String(v).padStart(2, '0')}</b><small>{l}</small></span>)}</div>;
}

// Active offers from GET /offers/active, styled by their template name.
function ActiveOffers({ offers }) {
  const { t, ar } = useLang();
  const { money, cats, tr } = useShop();
  if (!offers || !offers.length) return null;
  const linkFor = o => {
    const ids = Array.isArray(o.product_ids) ? o.product_ids : [];
    if (ids.length === 1) return '/product/' + ids[0];
    if (o.brand) return '/products?brand=' + encodeURIComponent(o.brand);
    const cat = o.category_id != null ? cats.find(c => String(c.id) === String(o.category_id)) : null;
    if (cat) return '/c/' + cat.slug;
    return '/products?offers=1';
  };
  const discLabel = o => {
    const v = Number(o.discount_value);
    if (!v) return null;
    return /percent|%|نسبة/i.test(String(o.discount_type || '')) ? '-' + v + '%' : '-' + money(v);
  };
  return (
    <div className="active-offers">
      {offers.map(o => {
        const tpl = String(o.template || 'black-gold').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
        const ids = Array.isArray(o.product_ids) ? o.product_ids : [];
        const cat = o.category_id != null ? cats.find(c => String(c.id) === String(o.category_id)) : null;
        const scope = o.brand || (cat ? cat.name : '') || (ids.length > 1 ? t('offer_products', { n: ids.length }) : '');
        const ends = o.ends_at ? new Date(o.ends_at) : null;
        return (
          <article key={o.id} className={'aoffer tpl-' + tpl}>
            <div className="aoffer-top">
              {discLabel(o) && <span className="aoffer-disc" dir="ltr">{discLabel(o)}</span>}
              {o.type && <span className="aoffer-type">{tr(String(o.type))}</span>}
            </div>
            <h3 dir="auto">{tr(o.title)}</h3>
            {scope && <p className="aoffer-scope" dir="auto">{scope}</p>}
            {ends && !isNaN(ends) && <p className="aoffer-ends">{t('offer_ends')} {ends.toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long' })}</p>}
            {o.ends_at && <CountdownTo endsAt={o.ends_at} />}
            <Link className="btn sm aoffer-cta" to={linkFor(o)}>{t('see_offer')}</Link>
          </article>
        );
      })}
    </div>
  );
}

function NewsletterForm({ variant = 'home' }) {
  const { t } = useLang();
  const { notify } = useShop();
  const [contact, setContact] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(''); // '' | 'ok' | 'err'
  const [msg, setMsg] = useState('');
  const submit = async e => {
    e.preventDefault();
    const c = contact.trim();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) || c.replace(/\D/g, '').length >= 10;
    if (!valid) { setState('err'); setMsg(t('nl_contact_invalid')); return; }
    if (!consent) { setState('err'); setMsg(t('nl_consent_req')); return; }
    setBusy(true); setState(''); setMsg('');
    try {
      await api('/newsletter', { method: 'POST', body: { contact: c, consent: true } });
      setState('ok'); setMsg(t('newsletter_ok')); setContact(''); setConsent(false); notify(t('newsletter_ok'));
    } catch (x) { setState('err'); setMsg(x.message && !/حدث خطأ/.test(x.message) ? x.message : t('newsletter_error')); }
    finally { setBusy(false); }
  };
  const id = 'nl-' + variant;
  return (
    <div className={'newsletter nl-' + variant}>
      <h4 className="nl-title"><Icon n="mail" size={18} /> {t('newsletter')}</h4>
      <p className="nl-sub">{t('newsletter_sub')}</p>
      {state === 'ok'
        ? <p className="nl-ok" role="status"><Icon n="check" size={17} /> {msg}</p>
        : <form onSubmit={submit} noValidate>
            <div className="nl-row">
              <label className="sr-only" htmlFor={id}>{t('newsletter_ph')}</label>
              <input id={id} className="input" dir="auto" autoComplete="email" placeholder={t('newsletter_ph')} value={contact} onChange={e => setContact(e.target.value)} maxLength={120} />
              <button className="btn sm" disabled={busy}>{busy ? t('sending') : t('newsletter_btn')}</button>
            </div>
            <label className="nl-consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> {t('newsletter_consent')}</label>
            {state === 'err' && <p className="err nl-err" role="alert">{msg}</p>}
          </form>}
    </div>
  );
}

function ReviewsSection({ productId }) {
  const { t, ar } = useLang();
  const { notify } = useShop();
  const [d, setD] = useState(null); // null loading | 'error' | {avg,count,reviews}
  const [n, setN] = useState(0);
  const [f, setF] = useState({ name: '', rating: 0, body: '' });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let off = false; setD(null);
    api('/products/' + productId + '/reviews', { retries: 1, timeout: 12000 })
      .then(x => { if (!off) setD({ avg: Number(x.avg) || 0, count: Number(x.count) || (x.reviews || []).length, reviews: x.reviews || [] }); })
      .catch(() => { if (!off) setD('error'); });
    return () => { off = true; };
  }, [productId, n]);
  const submit = async e => {
    e.preventDefault(); setErr('');
    if (!f.rating) { setErr(t('rating_required')); return; }
    setBusy(true);
    try {
      await api('/products/' + productId + '/reviews', { method: 'POST', body: { name: f.name.trim(), rating: f.rating, body: f.body.trim() } });
      setSent(true); setF(x => ({ ...x, rating: 0, body: '' })); notify(t('review_pending'));
    } catch (x) { setErr(x.message && !/حدث خطأ/.test(x.message) ? x.message : t('review_error')); }
    finally { setBusy(false); }
  };
  const fmtDate = v => { const dt = new Date(v); return isNaN(dt) ? '' : dt.toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };
  return (
    <section className="container sx pdsection reviews-sec" id="reviews">
      <h2 className="title">{t('reviews')}</h2>
      {d === null && <div className="skel skel-card" style={{ height: 120 }} aria-busy="true" />}
      {d === 'error' && <div className="retry"><p>{t('load_error')}</p><button className="btn ghost sm" onClick={() => setN(x => x + 1)}>{t('retry')}</button></div>}
      {d && d !== 'error' && <>
        {d.count > 0
          ? <div className="rev-summary"><b className="rev-avg" dir="ltr">{d.avg.toFixed(1)}</b><Stars value={d.avg} size={20} /><span className="muted">{t('reviews_count', { n: d.count })}</span></div>
          : <p className="muted rev-empty">{t('reviews_empty')}</p>}
        {d.reviews.length > 0 && <div className="rev-list">{d.reviews.map((r, k) => (
          <article key={k} className="rev-card">
            <div className="rev-head"><b dir="auto">{r.name}</b><Stars value={r.rating} size={14} />{r.created_at && <span className="muted rev-date">{fmtDate(r.created_at)}</span>}</div>
            <p dir="auto">{r.body}</p>
          </article>))}</div>}
      </>}
      <form className="rev-form card" onSubmit={submit}>
        <h3>{t('write_review')}</h3>
        {sent && <p className="nl-ok" role="status"><Icon n="check" size={17} /> {t('review_pending')}</p>}
        <div className="rev-grid">
          <div><label htmlFor="rev-name">{t('your_name')}</label><input id="rev-name" className="input" required maxLength={80} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
          <div><span className="rev-rate-lbl" id="rev-rate-lbl">{t('your_rating')}</span>
            <div className="rev-picker" role="radiogroup" aria-labelledby="rev-rate-lbl">
              {[1, 2, 3, 4, 5].map(i => (
                <button type="button" key={i} role="radio" aria-checked={f.rating === i} aria-label={i + ' / 5'}
                  className={'rev-star' + (i <= f.rating ? ' on' : '')} onClick={() => setF({ ...f, rating: i })}>
                  <Icon n="star" size={26} filled={i <= f.rating} />
                </button>))}
            </div>
          </div>
        </div>
        <div><label htmlFor="rev-body">{t('review_body')}</label><textarea id="rev-body" className="input" rows={3} required maxLength={1000} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn" disabled={busy}>{busy ? t('sending') : t('review_submit')}</button>
      </form>
    </section>
  );
}


function HomeReviews({ title }) {
  const { t, ar } = useLang();
  const [d, setD] = useState(null);
  useEffect(() => { let off = false;
    api('/reviews', { retries: 1, timeout: 12000 }).then(x => !off && setD(x)).catch(() => !off && setD({ reviews: [], avg: 0, count: 0 }));
    return () => { off = true; }; }, []);
  if (!d) return null;
  const list = d.reviews || [];
  return <section className="sec" id="home-reviews"><div className="container">
    <h2 className="title">{title || t('reviews')}</h2>
    {d.count > 0 ? <>
      <div className="rev-summary" style={{ justifyContent: 'center', marginBottom: 18 }}>
        <b className="rev-avg" dir="ltr">{Number(d.avg).toFixed(1)}</b><Stars value={d.avg} size={22} />
        <span className="muted">{t('reviews_count', { n: d.count })} · {ar ? 'تقييمات حقيقية معتمدة من عملائنا' : 'Real approved customer reviews'}</span>
      </div>
      <div className="home-rev-grid">{list.map(r => (
        <article key={r.id} className="rev-card home-rev-card">
          <div className="rev-head"><span className="rev-avatar" aria-hidden="true">{String(r.name || '؟').trim().charAt(0)}</span>
            <b dir="auto">{r.name}</b><Stars value={r.rating} size={14} /></div>
          <p dir="auto">{r.body}</p>
          {r.product_id && <Link className="rev-prod" to={`/product/${r.product_id}#reviews`}>{r.product_name} ←</Link>}
        </article>))}
      </div>
    </> : <div className="home-reviews">
      <span className="empty-ic"><Icon n="star" size={30} filled /></span>
      <p className="muted">{ar ? 'لسه مفيش تقييمات منشورة — اشتريت مننا؟ افتح صفحة المنتج وكن أول من يقيّمه.' : t('home_reviews_sub')}</p>
    </div>}
    <div style={{ textAlign: 'center', marginTop: 22 }}>
      <Link className="btn" to="/products">{ar ? 'قيّم منتج اشتريته' : 'Review a product you bought'}</Link>
    </div>
  </div></section>;
}

function ContactForm() {
  const { t } = useLang();
  const { notify } = useShop();
  const [f, setF] = useState({ name: '', email: '', body: '' });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async e => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/contact', { method: 'POST', body: { name: f.name, body: f.body + (f.email ? `\nEmail: ${f.email}` : '') } }); setSent(true); notify(t('msg_sent')); } catch (x) { setErr(x.message); notify(x.message, 'err'); } finally { setBusy(false); } };
  if (sent) return <div className="contactbox" style={{ textAlign: 'center' }}><div style={{ color: 'var(--mint-dark)' }}><Icon n="check" size={44} /></div><b>{t('msg_sent')}</b><span className="muted">{t('msg_sent_sub')}</span></div>;
  return (
    <form className="contactbox" onSubmit={send}>
      <div><label htmlFor="ct-name">{t('contact_name')}</label><input id="ct-name" className="input" required maxLength={100} autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
      <div><label htmlFor="ct-email">{t('contact_email')}</label><input id="ct-email" className="input" type="email" maxLength={120} dir="ltr" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
      <div><label htmlFor="ct-msg">{t('contact_msg')}</label><textarea id="ct-msg" className="input" rows={4} required maxLength={1500} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></div>
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn block" disabled={busy}>{busy ? '...' : t('send_msg')}</button>
    </form>
  );
}

function LocationMap({ settings }) {
  const place = settings.address || 'Delgemoun, Menoufia, Egypt';
  return <iframe title="map" loading="lazy" src={`https://www.google.com/maps?q=${encodeURIComponent('Z store ' + place)}&output=embed`} />;
}

function RecentlyViewed() {
  const { t } = useLang();
  const { recent } = useShop();
  const items = useFresh(recent.items.slice(0, 10));
  if (!recent.count) return null;
  return (
    <section className="sec recent-sec"><div className="container">
      <div className="sec-head"><h2 className="title start">{t('recently_viewed')}</h2><button type="button" className="btn ghost sm" onClick={recent.clear}>{t('clear_all')}</button></div>
      <Carousel label={t('recently_viewed')}>{items.map(p => <ProductCard key={p.id} p={p} />)}</Carousel>
    </div></section>
  );
}

function ServicesStrip() {
  const { t, ar } = useLang();
  const items = [
    ['repeat', t('nav_trade'), ar ? 'قيّم جهازك القديم واخصمه من الجديد' : 'Value your old device against a new one', '/trade-in'],
    ['scale', t('nav_compare'), ar ? 'قارن لحد 3 أجهزة جنب بعض' : 'Compare up to 3 devices side by side', '/compare'],
    ['package', t('nav_track'), ar ? 'تابع طلباتك من حسابك' : 'Follow your orders from your account', '/track'],
    ['shield', t('warranty_title'), ar ? 'اتأكد من ضمانك برقم IMEI' : 'Check your warranty by IMEI', '/warranty'],
  ];
  return (
    <section className="sec svc-sec"><div className="container svc-grid">
      {items.map(([ic, h, sub, to]) => (
        <Link key={to} to={to} className="svc-card"><span className="svc-ic"><Icon n={ic} size={22} /></span><b>{h}</b><small>{sub}</small></Link>
      ))}
    </div></section>
  );
}

function Home() {
  const { settings } = useShop();
  const { t, ar } = useLang();
  useSeo({
    path: '/',
    title: ar ? 'Z.STORE | موبايلات أصلية بضمان وصيانة — كفر الزيات ومدينة نصر' : 'Z.STORE | Genuine phones, warranty and repair in Egypt',
    description: ar ? 'متجر Z.STORE: موبايلات أصلية بضمان رسمي وإكسسوارات وصيانة داخل الفرع. فرعان في كفر الزيات ومدينة نصر، فحص ضمان برقم IMEI، وتوصيل لكل المحافظات.' : 'Z.STORE sells genuine phones with a real warranty, accessories and in-branch repair. Two branches in Kafr El-Zayat and Nasr City, IMEI warranty check and delivery across Egypt.',
  });
  const [d, retry] = useFetch('/home');
  const [all] = useFetch('/products?limit=60');
  const [deals] = useFetch('/products?limit=30&offers=1');
  const [about] = useFetch('/pages/about');
  // Homepage layout from the admin (GET /sections) + live offers: both are
  // best-effort — empty/failing responses keep the current default layout.
  const [sections, setSections] = useState(null);
  const [activeOffers, setActiveOffers] = useState([]);
  useEffect(() => {
    let off = false;
    api('/sections', { retries: 1, timeout: 8000 })
      .then(x => { if (!off) setSections(Array.isArray(x) ? x : (x.sections || [])); })
      .catch(() => { if (!off) setSections([]); });
    api('/offers/active', { retries: 1, timeout: 8000 })
      .then(x => { if (!off) setActiveOffers(Array.isArray(x) ? x : (x.offers || [])); })
      .catch(() => {});
    return () => { off = true; };
  }, []);
  const loc = useLocation();
  useEffect(() => { if (loc.hash && d && d !== 'error') setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 100); }, [loc.hash, d]);
  const aboutPage = about && about !== 'error' ? (ar ? (PAGES_AR.about || about) : (PAGES_EN.about || about)) : null;
  const titleOf = (key, fallback) => {
    const sec = (sections || []).find(x => x.key === key);
    return ar && sec && sec.title ? sec.title : fallback;
  };
  const dealItems = deals && deals !== 'error' && Array.isArray(deals.items) ? deals.items : [];
  const blocks = d && d !== 'error' ? {
    hero: <Hero products={d.newest} />,
    trust: <TrustStrip />,
    brands: <BrandRow />,
    about: <section className="sec" id="about"><div className="container">
      <div className="about2">
        <div><h2 className="title start">{ar ? 'ليه Z.STORE' : 'Why Z.STORE'}</h2><p>{aboutPage ? aboutPage.content.split('\n')[0] : settings.tagline}</p><Link className="btn" to="/page/about">{t('about_more')}</Link></div>
        <ul className="why">{(ar ? ['فاتورة وضمان على كل جهاز', 'فحص ضمان برقم IMEI من الموقع', 'فريق صيانة داخل الفرع', 'أسعار واضحة بالجنيه المصري'] : ['An invoice and warranty with every device', 'Warranty check by IMEI on the site', 'An in-branch repair team', 'Clear prices in Egyptian pounds']).map(x => <li key={x}><span className="tick"><Icon n="check" size={16} /></span>{x}</li>)}</ul>
      </div></div></section>,
    flash: (activeOffers.length > 0 || (d.offers || []).length > 0) && <section className="sec alt" id="offers"><div className="container"><h2 className="title">{titleOf('flash', t('offers'))}</h2><FlashBar />{activeOffers.length > 0 ? <ActiveOffers offers={activeOffers} /> : <OfferCards offers={d.offers} />}</div></section>,
    deals: dealItems.length > 0 && <section className="sec" id="deals"><div className="container"><h2 className="title">{titleOf('deals', t('deals'))}</h2>
      <Carousel label={t('deals')}>{dealItems.map(p => <ProductCard key={p.id} p={p} />)}</Carousel></div></section>,
    recent: <RecentlyViewed />,
    newest: (d.newest || []).length > 0 && <section className="sec" id="newest"><div className="container"><h2 className="title">{titleOf('newest', t('latest'))}</h2>
      <Carousel label={t('latest')}>{d.newest.map(p => <ProductCard key={p.id} p={p} />)}</Carousel></div></section>,
    featured: <section className="sec alt" id="products"><div className="container"><h2 className="title">{titleOf('featured', t('all_products'))}</h2>
      {all && all !== 'error' && Array.isArray(all.items) ? <Carousel label={t('all_products')}>{all.items.slice(0, 30).map(p => <ProductCard key={p.id} p={p} />)}</Carousel> : <div className="spinner" />}
      <div style={{ textAlign: 'center', marginTop: 28 }}><Link className="btn" to="/products">{t('view_all')}</Link></div>
    </div></section>,
    owner: <OwnerSection />,
    homevideos: <VideoOffers items={d.home_videos} title={ar ? 'عروض بالفيديو' : 'Video offers'} />,
    services: <ServicesStrip />,
    // No site-wide reviews endpoint exists, so this never invents testimonials:
    // it points at the real per-product reviews instead.
    reviews: <HomeReviews title={titleOf('reviews', t('reviews'))} />,
    newsletter: <section className="sec alt" id="newsletter"><div className="container"><NewsletterForm variant="home" /></div></section>,
    location: <section className="sec loc" id="location"><div className="container"><h2 className="title">{t('location_title')}</h2><LocationMap settings={settings} /></div></section>,
    contact: <section className="sec alt" id="contact"><div className="container"><h2 className="title">{t('contact_title')}</h2><ContactForm /></div></section>,
  } : {};
  // Default layout = exactly the pre-sections homepage. When /sections returns
  // rows, its order + enabled flags win for the keyed blocks; trust/about/
  // location/contact (not admin keys) keep their relative anchors.
  const DEFAULT_ORDER = ['hero', 'trust', 'brands', 'about', 'owner', 'flash', 'homevideos', 'recent', 'newest', 'featured', 'reviews', 'services', 'location', 'contact'];
  let order = DEFAULT_ORDER;
  if (sections && sections.length) {
    const known = ['hero', 'flash', 'brands', 'featured', 'newest', 'deals', 'recent', 'services', 'reviews', 'newsletter'];
    const keyed = [...sections]
      .filter(x => known.includes(x.key) && x.enabled !== false && x.enabled !== 0)
      .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
      .map(x => x.key)
      .filter((k, i, a) => a.indexOf(k) === i);
    if (keyed.length) {
      order = [...keyed];
      const after = (anchor, keys) => { const i = order.indexOf(anchor); order.splice(i >= 0 ? i + 1 : order.length, 0, ...keys); };
      if (order.includes('hero')) after('hero', ['trust']);
      if (order.includes('brands')) after('brands', ['about', 'owner']);
      else if (order.includes('hero')) after('trust', ['about', 'owner']);
      else order.unshift('about', 'owner');
      if (order.includes('flash')) after('flash', ['homevideos']);
      if (order.includes('services')) after('services', ['location', 'contact']);
      else order.push('location', 'contact');
    }
  }
  return (
    <Loader s={d} retry={retry} skel>{d && d !== 'error' && <>
      {order.map(k => <React.Fragment key={k}>{blocks[k]}</React.Fragment>)}
    </>}</Loader>
  );
}

function OffersPage() {
  const { t, ar } = useLang();
  useSeo({
    path: '/offers',
    title: ar ? 'العروض والتخفيضات | Z.STORE' : 'Offers and deals | Z.STORE',
    description: ar ? 'أقوى عروض Z.STORE على الموبايلات والإكسسوارات: أسعار مخفّضة وضمان رسمي على كل جهاز.' : 'The best Z.STORE deals on phones and accessories, with a genuine warranty on every device.',
  });
  const [d, retry] = useFetch('/home');
  const [deals] = useFetch('/products?limit=60&offers=1');
  const [active, setActive] = useState(null); // null loading | 'error' | offers[]
  useEffect(() => {
    let off = false;
    api('/offers/active', { retries: 1, timeout: 10000 })
      .then(x => { if (!off) setActive(Array.isArray(x) ? x : (x.offers || [])); })
      .catch(() => { if (!off) setActive('error'); });
    return () => { off = true; };
  }, []);
  const dealItems = deals && deals !== 'error' && Array.isArray(deals.items) ? deals.items : [];
  const hasActive = Array.isArray(active) && active.length > 0;
  const nothing = d && d !== 'error' && active !== null && !hasActive && !(d.offers || []).length && dealItems.length === 0 && deals !== null; // deals fallback exhausted too
  return <Loader s={d} retry={retry} skel>{d && d !== 'error' && <>
    <div className="container page-head"><h1 className="title" style={{ marginTop: 20 }}>{t('offers')}</h1></div>
    <div className="container" style={{ paddingBottom: 30 }}>
      {(hasActive || (d.offers || []).length > 0 || dealItems.length > 0) && <FlashBar />}
      {active === null && <div className="active-offers" aria-busy="true">{[0, 1, 2].map(i => <div key={i} className="skel skel-card" style={{ height: 190 }} />)}</div>}
      {active === 'error' && <p className="muted" role="status">{t('offers_load_error')}</p>}
      {hasActive && <><h2 className="title start">{t('offers_active')}</h2><ActiveOffers offers={active} /></>}
      {(d.offers || []).length > 0 && <div style={{ marginTop: hasActive ? 34 : 0 }}><OfferCards offers={d.offers} /></div>}
      <VideoOffers items={d.offers_videos} title={ar ? 'عروض بالفيديو' : 'Video offers'} />
      {nothing && <div className="card empty-state"><span className="empty-ic"><Icon n="tag" size={32} /></span><h2>{t('offers')}</h2><p className="muted">{t('offers_none')}</p><Link className="btn" to="/products">{t('browse')}</Link></div>}
    </div>
    {dealItems.length > 0 && <div className="container sx"><h2 className="title">{t('deals')}</h2>
      {!hasActive && active !== null && <p className="muted" style={{ textAlign: 'center', marginTop: -8 }}>{t('offers_deals_note')}</p>}
      <div className="grid">{dealItems.map(p => <ProductCard key={p.id} p={p} />)}</div></div>}
    {deals === null && <div className="container sx"><div className="spinner" /></div>}
  </>}</Loader>;
}

function ContactPage() {
  const { settings, tr } = useShop();
  const { t, ar } = useLang();
  useSeo({
    path: '/contact',
    title: ar ? 'تواصل معنا | Z.STORE' : 'Contact us | Z.STORE',
    description: ar ? 'عناوين فرعي Z.STORE في كفر الزيات ومدينة نصر، أرقام التواصل، مواعيد العمل، ونموذج مراسلة مباشر.' : 'Z.STORE branch addresses in Kafr El-Zayat and Nasr City, phone numbers, opening hours and a direct message form.',
  });
  const wa = waLink(settings, t('wa_hi'));
  return <div className="container sx">
    <h1 className="title">{t('contact_title')}</h1>
    <ContactForm />
    <div style={{ textAlign: 'center', marginTop: 28, display: 'flex', gap: 18, justifyContent: 'center', flexWrap: 'wrap' }}>
      {settings.phone && <span><Icon n="call" size={15} /> <bdi>{settings.phone}</bdi></span>}{settings.address && <span><Icon n="pin" size={15} /> {tr(settings.address)}</span>}{settings.hours && <span><Icon n="clock" size={15} /> {tr(settings.hours)}</span>}
      <Link className="btn sm" to="/chat">{ar ? 'المحادثة المباشرة' : 'Live chat'}</Link>
      {wa && <a className="btn ghost sm" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
    </div>
    <div className="loc" style={{ marginTop: 30 }}><LocationMap settings={settings} /></div>
  </div>;
}

// Model buttons (iPhone 17 / 16 / 13..., Galaxy S25 / A56...): one button per
// available model with its count; clicking filters the products on screen.
function ModelChips({ models, value, onPick, center }) {
  const { ar } = useLang();
  if (!models || models.length < 2) return null;
  const total = models.reduce((s, m) => s + (m.count || 0), 0);
  return (
    <div className={'model-chips' + (center ? ' center' : '')} role="group" aria-label={ar ? 'فلترة بالموديل' : 'Filter by model'}>
      <button type="button" className={'model-chip' + (!value ? ' on' : '')} aria-pressed={!value} onClick={() => onPick('')}>
        {ar ? 'الكل' : 'All'}<small>{total}</small>
      </button>
      {models.map(m => (
        <button type="button" key={m.key} className={'model-chip' + (value === m.key ? ' on' : '')} aria-pressed={value === m.key}
          onClick={() => onPick(value === m.key ? '' : m.key)}>
          <bdi>{m.label}</bdi><small>{m.count}</small>
        </button>
      ))}
    </div>
  );
}

function Category() {
  const { slug } = useParams();
  const { cats, pseries } = useShop();
  const { t, ar } = useLang();
  const cat = cats.find(c => c.slug === slug);
  const catName = cat ? (ar ? cat.name : (CAT_EN[cat.slug] || cat.name)) : slug;
  useSeo({
    path: '/c/' + slug,
    title: cat ? `${catName} | Z.STORE` : (ar ? 'قسم غير موجود | Z.STORE' : 'Category not found | Z.STORE'),
    description: ar ? `كل أجهزة ${catName} المتاحة في Z.STORE بأسعارها وضمانها الرسمي، مع المواصفات وصور الألوان.` : `Every ${catName} device at Z.STORE with prices, specs, colour photos and a genuine warranty.`,
    jsonLd: cat ? breadcrumbs([{ name: ar ? 'الرئيسية' : 'Home', path: '/' }, { name: catName, path: '/c/' + slug }]) : undefined,
  });
  const [sp, setSp] = useSearchParams();
  const model = sp.get('model') || '';
  const pickModel = k => { const n = new URLSearchParams(sp); k ? n.set('model', k) : n.delete('model'); setSp(n); };
  const [d, retry] = useFetch('/products?limit=60&category=' + encodeURIComponent(slug) + (model ? '&model=' + encodeURIComponent(model) : ''));
  const loc = useLocation();
  const series = useMemo(() => d && d !== 'error' && Array.isArray(d.items) ? groupSeries(d.items, slug) : [], [d, slug]);
  const blocks = useMemo(() => {
    const big = series.filter(x => x.list.length >= 5);
    const used = new Set();
    big.forEach(x => x.list.forEach(p => used.add(p.id)));
    const rest = (d && d !== 'error' && Array.isArray(d.items) ? d.items : []).filter(p => !used.has(p.id));
    // one "more models" block only, so the page never shows the same section title twice
    const chunks = rest.length >= 5 ? [{ name: ar ? 'موديلات تانية' : 'More models', list: rest, key: 'more' }] : [];
    return [...big, ...chunks];
  }, [series, d, ar]);
  useEffect(() => { if (loc.hash && d && d !== 'error') setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 120); }, [loc.hash, d]);
  if (!cat) return <div className="container sx"><h2>{t('cat_not_found')}</h2><Link className="btn" to="/products">{t('all_products')}</Link></div>;
  return (
    <>
      <BrandHero slug={slug} title={heroOf(slug, cat, t, ar).title} subtitle={heroOf(slug, cat, t, ar).sub} />
      <div className="container">
        <ModelChips center models={d && d !== 'error' ? d.models : []} value={model} onPick={pickModel} />
      </div>
      <Loader s={d} retry={retry} skel>{d && d !== 'error' && <>
        <div className="container">
          {model ? <>
            <div className="series-head"><h2 dir="auto">{(d.models || []).find(m => m.key === model)?.label || model}</h2>
              <span className="muted">{t('n_products', { n: d.total })}</span></div>
            {(d.items || []).length
              ? <div className="grid">{d.items.map(p => <ProductCard key={p.id} p={p} />)}</div>
              : <div className="card empty-state"><h2>{t('no_results')}</h2><p className="muted">{t('no_results_sub')}</p>
                  <button type="button" className="btn" onClick={() => pickModel('')}>{ar ? 'عرض كل الموديلات' : 'Show all models'}</button></div>}
          </> : <>
            <div className="series-head"><h2>{t('all_products')}</h2></div>
            {(d.items || []).length ? <Carousel label={t('all_products')}>{d.items.map(p => <ProductCard key={p.id} p={p} />)}</Carousel> : <div className="card" style={{ padding: 40, textAlign: 'center' }}>{t('no_products_cat')}</div>}
            {blocks.map(s => (
              <div key={s.key} id={s.key} className="series-block">
                <div className="series-head"><h2 dir="auto">{pseries(s.name)}</h2></div>
                <div className="panel"><h3 dir="auto">{pseries(s.name)}</h3><Carousel label={pseries(s.name)}>{s.list.map(p => <PanelItem key={p.id} p={p} />)}</Carousel></div>
              </div>))}
          </>}
        </div>
        <div style={{ height: 40 }} />
      </>}</Loader>
    </>
  );
}

function Brands() {
  const { cats } = useShop();
  const { t, ar } = useLang();
  useSeo({
    path: '/brands',
    title: ar ? 'البراندات | Z.STORE' : 'Brands | Z.STORE',
    description: ar ? 'تصفح الموبايلات حسب البراند في Z.STORE: iPhone وسامسونج وشاومي وأوبو وريلمي وأكثر، بضمان رسمي.' : 'Browse phones by brand at Z.STORE: iPhone, Samsung, Xiaomi, Oppo, realme and more, all with a genuine warranty.',
  });
  const phoneBrands = cats.filter(c => !PHONE_EXCLUDE.includes(c.slug) && (c.count || 0) > 0);
  return (
    <div className="container sx">
      <div className="series-head"><h1 className="page-h1">{t('brands_title')}</h1></div>
      <p className="muted" style={{ marginBottom: 18 }}>{t('brands_sub')}</p>
      {!phoneBrands.length && <div className="card empty-state"><span className="empty-ic"><Icon n="phone" size={32} /></span><h2>{t('brands_title')}</h2><p className="muted">{t('no_products_cat')}</p><Link className="btn" to="/products">{t('browse')}</Link></div>}
      <div className="brand-grid">
        {phoneBrands.map(c => (
          <Link key={c.id} to={`/c/${c.slug}`} className="brand-card">
            <strong>{BRAND_LABEL[c.slug] || c.name}</strong>
            <span className="muted">{ar ? `${c.count || 0} منتج` : `${c.count || 0} ${(c.count || 0) === 1 ? 'product' : 'products'}`}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Products() {
  const { cats, pcat, pcolor } = useShop();
  const { t, ar } = useLang();
  useSeo({
    path: '/products',
    title: ar ? 'كل المنتجات | Z.STORE' : 'All products | Z.STORE',
    description: ar ? 'تصفح كل الموبايلات والإكسسوارات المتاحة في Z.STORE مع الأسعار والمواصفات والضمان. فلتر بالبراند أو الحالة أو السعر.' : 'Browse every phone and accessory at Z.STORE with prices, specs and warranty. Filter by brand, condition and price.',
  });
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState(null);
  const [view, setView] = useState(() => { try { return localStorage.getItem('zs_view') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } });
  const pickView = v => { setView(v); try { localStorage.setItem('zs_view', v); } catch (_) {} };
  const get = k => sp.get(k) || '';
  const set = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); n.delete('offset'); if (k === 'category' || k === 'brand') n.delete('model'); setSp(n); };
  const setRange = (min, max) => { const n = new URLSearchParams(sp); min ? n.set('min', min) : n.delete('min'); max ? n.set('max', max) : n.delete('max'); n.delete('offset'); setSp(n); };
  // Storage / colour / RAM filters are server-side (see /products params +
  // facets in the response); RAM options appear only when specs carry RAM.
  const ranges = ar
    ? [['الكل', '', ''], ['أقل من 10 آلاف', '', '10000'], ['10 – 25 ألف', '10000', '25000'], ['25 – 50 ألف', '25000', '50000'], ['أكثر من 50 ألف', '50000', '']]
    : [['All', '', ''], ['Under 10k', '', '10000'], ['10k – 25k', '10000', '25000'], ['25k – 50k', '25000', '50000'], ['Over 50k', '50000', '']];
  const qs = sp.toString();
  const [reloadN, setReloadN] = useState(0);
  useEffect(() => { let off = false; setData(null); api('/products?limit=24&' + qs).then(d => { if (!off) setData(d && Array.isArray(d.items) ? d : 'error'); }).catch(() => { if (!off) setData('error'); }); return () => { off = true; }; }, [qs, reloadN]);
  const offset = Number(get('offset') || 0);
  const facets = (data && data !== 'error' && data.facets) || { storages: [], colors: [], rams: [] };
  const facetOpts = (list, cur) => [...new Set([...(cur ? [cur] : []), ...list])];
  const hasFilters = [...sp.keys()].some(k => k !== 'offset');
  return (
    <div className="container">
      <h1 className="sr-only">{ar ? 'كل المنتجات' : 'All products'}</h1>
      <div className="cat-chips" role="group" aria-label={t('f_cat')}>
        <button type="button" className={'cat-chip' + (!get('category') ? ' on' : '')} aria-pressed={!get('category')} onClick={() => set('category', '')}>{t('all_products')}</button>
        {cats.filter(c => (c.count || 0) > 0).map(c => (
          <button type="button" key={c.id} className={'cat-chip' + (get('category') === c.slug ? ' on' : '')} aria-pressed={get('category') === c.slug} onClick={() => set('category', get('category') === c.slug ? '' : c.slug)}>{pcat(c)}</button>
        ))}
      </div>
      {(get('category') || get('brand') || get('model')) && data && data !== 'error' &&
        <ModelChips models={data.models} value={get('model')} onPick={k => set('model', k)} />}
    <div className="shop-layout">
      <aside className="card filters">
        <div><label htmlFor="f-q">{t('f_search')}</label><input id="f-q" className="input" defaultValue={get('q')} key={get('q')} onKeyDown={e => e.key === 'Enter' && set('q', e.target.value)} placeholder={t('f_search_ph')} /></div>
        <div><label htmlFor="f-cat">{t('f_cat')}</label><select id="f-cat" className="input" value={get('category')} onChange={e => set('category', e.target.value)}><option value="">{t('all')}</option>{cats.map(c => <option key={c.id} value={c.slug}>{pcat(c)}</option>)}</select></div>
        <div><label htmlFor="f-brand">{t('f_brand')}</label><select id="f-brand" className="input" value={get('brand')} onChange={e => set('brand', e.target.value)}><option value="">{t('all')}</option>{[...new Set([...(get('brand') ? [get('brand')] : []), ...((data && data !== 'error' && data.brands) || [])])].map(b => <option key={b}>{b}</option>)}</select></div>
        <div><label htmlFor="f-cond">{t('f_cond')}</label><select id="f-cond" className="input" value={get('condition')} onChange={e => set('condition', e.target.value)}><option value="">{t('all')}</option><option value="new">{t('cond_new')}</option><option value="used">{t('cond_used')}</option><option value="refurbished">{t('cond_refurbished')}</option></select></div>
        {facetOpts(facets.storages, get('storage')).length > 0 && <div><label htmlFor="f-storage">{t('f_storage')}</label><select id="f-storage" className="input" value={get('storage')} onChange={e => set('storage', e.target.value)}><option value="">{t('all')}</option>{facetOpts(facets.storages, get('storage')).map(v => <option key={v} value={v}>{v}</option>)}</select></div>}
        {facetOpts(facets.colors, get('color')).length > 0 && <div><label htmlFor="f-color">{t('f_color')}</label><select id="f-color" className="input" value={get('color')} onChange={e => set('color', e.target.value)}><option value="">{t('all')}</option>{facetOpts(facets.colors, get('color')).map(v => <option key={v} value={v}>{pcolor(v)}</option>)}</select></div>}
        {facetOpts(facets.rams, get('ram')).length > 0 && <div><label htmlFor="f-ram">{t('f_ram')}</label><select id="f-ram" className="input" value={get('ram')} onChange={e => set('ram', e.target.value)}><option value="">{t('all')}</option>{facetOpts(facets.rams, get('ram')).map(v => <option key={v} value={v}>{v}</option>)}</select></div>}
        <div><label>{t('f_price')}</label><div style={{ display: 'flex', gap: 8 }}><input className="input" type="number" min="0" aria-label={t('f_price') + ' min'} defaultValue={get('min')} key={'a' + get('min')} onBlur={e => set('min', e.target.value)} /><input className="input" type="number" min="0" aria-label={t('f_price') + ' max'} defaultValue={get('max')} key={'b' + get('max')} onBlur={e => set('max', e.target.value)} /></div>
          <div className="range-chips" role="group" aria-label={t('price_ranges')}>{ranges.map(([label, mn, mx]) => (
            <button type="button" key={label} className={'range-chip' + (get('min') === mn && get('max') === mx ? ' on' : '')} aria-pressed={get('min') === mn && get('max') === mx} onClick={() => setRange(mn, mx)}>{label}</button>))}</div></div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!get('in_stock')} onChange={e => set('in_stock', e.target.checked ? '1' : '')} /> {t('f_in_stock')}</label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!get('offers')} onChange={e => set('offers', e.target.checked ? '1' : '')} /> {t('f_offers')}</label>
        <button className="btn ghost sm" onClick={() => setSp({})}>{t('f_clear')}</button>
      </aside>
      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10, flexWrap: 'wrap' }}>
          <span className="muted">{data && data !== 'error' ? t('n_products', { n: data.total }) : '...'}</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="view-toggle" role="group" aria-label={t('view_grid') + ' / ' + t('view_list')}>
              <button type="button" className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} aria-label={t('view_grid')} title={t('view_grid')} onClick={() => pickView('grid')}><Icon n="grid" size={17} /></button>
              <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} aria-label={t('view_list')} title={t('view_list')} onClick={() => pickView('list')}><Icon n="list" size={17} /></button>
            </div>
            <select className="input" style={{ width: 200 }} aria-label={t('sort_featured')} value={get('sort')} onChange={e => set('sort', e.target.value)}><option value="">{t('sort_featured')}</option><option value="newest">{t('sort_newest')}</option><option value="price_asc">{t('sort_price_asc')}</option><option value="price_desc">{t('sort_price_desc')}</option></select>
          </div>
        </div>
        <Loader s={data} skel retry={() => setReloadN(n => n + 1)}>{data && data !== 'error' && (data.items.length ? <div className={'grid' + (view === 'list' ? ' list' : '')}>{data.items.map(p => <ProductCard key={p.id} p={p} />)}</div> : (
          <div className="card empty-state">
            <span className="empty-ic"><Icon n="search" size={32} /></span>
            <h2>{t('no_results')}</h2>
            <p className="muted">{t('no_results_sub')}</p>
            {hasFilters && <button type="button" className="btn" onClick={() => setSp({})}>{t('f_clear')}</button>}
          </div>))}</Loader>
        {data && data !== 'error' && data.total > 24 && <div className="pager"><button className="btn ghost" disabled={offset === 0} onClick={() => { const n = new URLSearchParams(sp); n.set('offset', Math.max(offset - 24, 0)); setSp(n); }}>{t('prev')}</button><button className="btn ghost" disabled={offset + 24 >= data.total} onClick={() => { const n = new URLSearchParams(sp); n.set('offset', offset + 24); setSp(n); }}>{t('next')}</button></div>}
      </section>
    </div>
    </div>
  );
}

function Product() {
  const { id } = useParams();
  const { settings, cart, notify, money, priceText, pname, pcat, pcolor, pdesc, recent } = useShop();
  const { t, ar } = useLang();
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const [color, setColor] = useState('');
  const [storage, setStorage] = useState('');
  const [qty, setQty] = useState(1);
  const [img, setImg] = useState(0);
  const [reel, setReel] = useState(false);
  const [variants, setVariants] = useState([]);
  const nav = useNavigate();
  useEffect(() => { setP(null); setErr(''); setReel(false); setVariants([]); api('/products/' + id).then(x => {
    setP(x); if (x && x.id) recent.pushFront(x);
    const withImg = (x.colors || []).filter(c => (x.color_images || {})[c]);
    setColor(withImg[0] || ''); setStorage((x.storages || [])[0] || ''); setImg(0);
  }).catch(e => setErr(e.message)); }, [id]);
  // Priced variants (storage/colour with their own price+stock). When the
  // product has any, selection is driven by them and the chosen variant id
  // travels through the cart to the order; otherwise the legacy colour/
  // storage pickers apply. The server re-validates price and stock.
  useEffect(() => {
    let off = false;
    api('/products/' + id + '/variants').then(list => {
      if (off || !Array.isArray(list) || !list.length) return;
      setVariants(list);
      const first = list.find(v => Number(v.stock) > 0) || list[0];
      setColor(first.color || ''); setStorage(first.storage || '');
    }).catch(() => {});
    return () => { off = true; };
  }, [id]);
  const hasVariants = variants.length > 0;
  const variant = hasVariants
    ? (variants.find(v => (v.color || '') === color && (v.storage || '') === storage) || null)
    : null;
  const variantColors = [...new Set(variants.map(v => v.color).filter(Boolean))];
  const variantStorages = [...new Set(variants.map(v => v.storage).filter(Boolean))];
  const pickColor = c => {
    setColor(c);
    if (hasVariants && !variants.some(v => (v.color || '') === c && (v.storage || '') === storage)) {
      const alt = variants.find(v => (v.color || '') === c);
      if (alt) setStorage(alt.storage || '');
    }
  };
  const pickStorage = st => {
    setStorage(st);
    if (hasVariants && !variants.some(v => (v.storage || '') === st && (v.color || '') === color)) {
      const alt = variants.find(v => (v.storage || '') === st);
      if (alt) setColor(alt.color || '');
    }
  };
  const cimgs = p?.color_images || {};
  // only colours we can actually show are selectable, so the picture always matches the chosen colour
  const colorList = useMemo(() => (p ? (p.colors || []).filter(c => cimgs[c]) : []), [p]);
  const colorKey = colorList.join('|');
  useEffect(() => {
    if (!reel || colorList.length < 2 || hasVariants) return;
    const tm = setInterval(() => setColor(c => { const i = colorList.indexOf(c); return colorList[(i + 1) % colorList.length]; }), 1500);
    return () => clearInterval(tm);
  }, [reel, colorKey]);
  useEffect(() => { setImg(0); }, [color]);
  useEffect(() => { const st = variant ? Number(variant.stock) || 0 : (p ? p.stock : 0); if (st > 0) setQty(q => Math.min(q, st)); }, [variant, p]);
  const pTitle = p ? (ar ? p.name : (NAME_EN[p.name] || p.name)) : '';
  useSeo({
    path: '/product/' + id,
    title: p ? `${pTitle}${Number(p.price) > 0 ? ' — ' + money(p.price) : ''} | Z.STORE` : (ar ? 'منتج | Z.STORE' : 'Product | Z.STORE'),
    description: p ? (ar ? p.description : (p.description_en || p.description)) : undefined,
    image: p ? p.image : undefined,
    type: 'product',
    jsonLd: p ? [productLd(p, pTitle), breadcrumbs([
      { name: ar ? 'الرئيسية' : 'Home', path: '/' },
      { name: ar ? 'كل المنتجات' : 'All products', path: '/products' },
      { name: pTitle, path: '/product/' + p.id },
    ])] : undefined,
  });
  if (err) return <div className="container sx"><h2>{err}</h2><Link className="btn" to="/products">{t('browse')}</Link></div>;
  if (!p) return <div className="spinner" />;
  if (!p.id) return <div className="container sx"><h2>{t('not_found')}</h2><Link className="btn" to="/products">{t('browse')}</Link></div>;
  const video = VIDEOS[p.name] ? `/videos/${VIDEOS[p.name]}.mp4` : null;
  const imgs = [...new Set([cimgs[color] || p.image, p.image, ...(Array.isArray(p.gallery) ? p.gallery : []), ...Object.values(cimgs)])].filter(Boolean);
  const cur = img === 0 ? (cimgs[color] || p.image) : imgs[img];
  const effPrice = variant ? (variant.price == null ? Number(p.price) : Number(variant.price)) : Number(p.price);
  const effStock = variant ? Number(variant.stock) || 0 : p.stock;
  const priced = effPrice > 0; // price<=0 = «السعر يُحدد من المحل», not orderable online
  const canBuy = priced && p.in_stock && (!hasVariants || (!!variant && effStock > 0));
  const off = priced && p.old_price > effPrice ? Math.round((1 - effPrice / p.old_price) * 100) : 0;
  const feats = p.features ? (ar ? p.features.ar : p.features.en) : null;
  const usage = p.usage ? (ar ? p.usage.ar : p.usage.en) : null;
  const msg = `${t('wa_order_product')}: ${p.name}${color ? ' - ' + color : ''}${storage ? ' - ' + storage : ''} (${qty})${priced ? ' - ' + money(effPrice * qty) : ' - ' + t('price_on_request')}`;
  return (
    <>
      <div className="container pd">
        <div className={"gal" + (p.real_photo ? " real" : "")} onMouseEnter={() => setReel(false)}>
          <div className="main">
            {video && img === 'v' ? <video src={video} autoPlay muted loop playsInline className="pvid" /> : <Img src={cur} alt={pname(p)} eager />}
          </div>
          <div className="thumbs">
            {video && <button className={'vthumb' + (img === 'v' ? ' on' : '')} onClick={() => setImg('v')} aria-label="video">▶</button>}
            {imgs.map((s, k) => <button type="button" key={k} className={'thumb-btn' + (k === img ? ' on' : '')} onClick={() => setImg(k)} aria-label={(ar ? 'صورة ' : 'Photo ') + (k + 1)} aria-pressed={k === img}><Picture src={s} alt="" eager={k === 0} /></button>)}
          </div>
          {colorList.length > 1 && <button className="btn ghost sm reel" onClick={() => setReel(r => !r)}>{reel ? '⏸ ' + t('pause') : '▶ ' + t('play_colors')}</button>}
        </div>
        <div className="pdinfo">
          <span className="muted">{pcat({ slug: '', name: p.category_name })}{p.brand && p.brand !== p.category_name ? ' · ' + p.brand : ''}</span>
          <h1 style={{ margin: '6px 0 12px' }} dir="auto">{pname(p)}</h1>
          <div className="price" style={{ fontSize: '1.8rem' }}>{priceText(effPrice)}{off > 0 && <><s>{money(p.old_price)}</s> <span className="tag sale">-{off}%</span></>}</div>
          <p><span className={'badge ' + (canBuy ? 'ok' : 'bad')}>{!priced ? t('price_on_request') : canBuy ? (effStock <= 3 ? t('only_left', { n: effStock }) : t('in_stock')) : t('out_of_stock')}</span> {p.ram && <span className="badge">{t('f_ram')}: {p.ram}</span>} {p.warranty_months > 0 && <span className="badge ok">{t('warranty_m', { n: p.warranty_months })}</span>} <span className="badge">{p.condition === 'new' ? t('cond_new') : p.condition === 'used' ? t('cond_used') : t('cond_refurbished')}</span></p>
          {(p.tags || []).length > 0 && <div className="tagrow">{p.tags.map(tg => <span key={tg} className="badge">{tg}</span>)}</div>}
          {pdesc(p) && <Desc text={pdesc(p)} />}
          {hasVariants && variantColors.length > 0
            ? <><b>{t('color')}</b><div className="opt">{variantColors.map(c => <button key={c} className={c === color ? 'on' : ''} aria-pressed={c === color} onClick={() => pickColor(c)} dir="auto">{pcolor(c)}</button>)}</div></>
            : colorList.length > 0 && <><b>{t('color')}</b><div className="opt">{colorList.map(c => <button key={c} className={c === color ? 'on' : ''} aria-pressed={c === color} onClick={() => setColor(c)} dir="auto">{pcolor(c)}</button>)}</div></>}
          {!hasVariants && colorList.length === 0 && (p.colors || []).length > 0 && <p className="muted" style={{ fontSize: '.9rem' }}>{t('colors_available')}: {(p.colors || []).map(c => pcolor(c)).join(' · ')}</p>}
          {hasVariants && variantStorages.length > 0
            ? <><b>{t('storage')}</b><div className="opt">{variantStorages.map(c => { const v = variants.find(x => (x.storage || '') === c && (x.color || '') === color); return <button key={c} className={c === storage ? 'on' : ''} aria-pressed={c === storage} onClick={() => pickStorage(c)}>{c}{v && v.price != null && Number(v.price) !== Number(p.price) ? ' · ' + priceText(v.price) : ''}</button>; })}</div></>
            : (p.storages || []).length > 0 && <><b>{t('storage')}</b><div className="opt">{p.storages.map(c => <button key={c} className={c === storage ? 'on' : ''} aria-pressed={c === storage} onClick={() => setStorage(c)}>{c}</button>)}</div></>}
          {hasVariants && !variant && <p className="err" role="alert">{t('variant_unavailable')}</p>}
          <div className="pactions">
            <div className="qty"><button type="button" aria-label={ar ? 'تقليل الكمية' : 'Decrease quantity'} onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span aria-live="polite">{qty}</span><button type="button" aria-label={ar ? 'زيادة الكمية' : 'Increase quantity'} onClick={() => setQty(Math.min(Math.max(effStock, 1), qty + 1))}>+</button></div>
            <button className="btn" disabled={!canBuy} onClick={() => { cart.add(p, qty, color, storage, cimgs[color] || p.image, variant); }}>{priced ? t('add_to_cart') : t('price_on_request')}</button>
            <button className="btn ghost" disabled={!canBuy} onClick={() => { if (cart.add(p, qty, color, storage, cimgs[color] || p.image, variant)) nav('/cart'); }}>{t('buy_now')}</button>
            {waLink(settings, msg) && <a className="btn ghost" href={waLink(settings, msg)} target="_blank" rel="noreferrer">{t('order_wa')}</a>}
          </div>
          <div className="pd-tools">
            <CardActions p={p} />
            <Link className="pd-trade" to="/trade-in"><Icon n="repeat" size={16} /> {ar ? 'عندك جهاز قديم؟ قيّمه واخصمه' : 'Have an old device? Trade it in'}</Link>
          </div>
          {priced && !canBuy && <StockAlert p={p} />}
          {priced && <InstallmentCalc p={{ ...p, price: effPrice }} />}
        </div>
      </div>
      {(p.specs || []).length > 0 && <section className="container sx pdsection"><h2 className="title">{t('specs_title')}</h2>
        <div className="card"><table className="specs"><tbody>{p.specs.map((s, k) => <tr key={k}><td>{ar ? (s.k_ar || s.k) : specKeyEn(s.k)}</td><td dir="auto">{ar ? s.v : specValEn(s.v)}</td></tr>)}</tbody></table></div></section>}
      {feats && feats.length > 0 && <section className="container sx pdsection"><h2 className="title">{t('features_title')}</h2>
        <div className="featgrid">{feats.map((f, k) => <div className="card feat" key={k}><span className="tick">✓</span><span>{f}</span></div>)}</div></section>}
      {usage && <section className="container sx pdsection"><h2 className="title">{t('usage_title')}</h2>
        <div className="card" style={{ padding: 24 }}><p className="prose" style={{ margin: 0 }}>{usage}</p></div></section>}
      <ReviewsSection productId={p.id} />
      {(p.related || []).length > 0 && <section className="container sx"><h2>{t('related')}</h2><div className="grid">{p.related.map(r => <ProductCard key={r.id} p={r} />)}</div></section>}
    </>
  );
}

function InstallmentCalc({ p }) {
  const { t, ar } = useLang();
  const { settings, money } = useShop();
  const [months, setMonths] = useState(12);
  const [downPct, setDownPct] = useState(25);
  const down = Math.round(p.price * downPct / 100);
  const monthly = Math.ceil(Math.max(p.price - down, 0) / months);
  const wa = waLink(settings, ar
    ? `مرحباً، عايز أستفسر عن تقسيط ${p.name} على ${months} شهر بمقدم ${money(down)}`
    : `Hello, I want to ask about installments for ${p.name} over ${months} months with ${money(down)} down`);
  return (
    <div className="calc-card">
      <h3><Icon n="calc" size={19} /> {t('installment')}</h3>
      <div className="calc-row">
        <label>{t('months')}
          <span className="opt calc-months">{[3, 6, 9, 12, 18, 24].map(m => <button type="button" key={m} className={m === months ? 'on' : ''} onClick={() => setMonths(m)} aria-pressed={m === months}>{m}</button>)}</span>
        </label>
      </div>
      <div className="calc-row">
        <label htmlFor="down-range">{t('down_payment')}: <b>{money(down)}</b> <span className="muted">({downPct}%)</span></label>
        <input id="down-range" type="range" min="0" max="70" step="5" value={downPct} onChange={e => setDownPct(Number(e.target.value))} />
      </div>
      <div className="calc-result"><span>{t('monthly')}</span><b>{money(monthly)}</b><span className="muted">× {months} {ar ? 'شهر' : 'months'}</span></div>
      <p className="muted calc-note">{t('estimate_note')}</p>
      {wa && <a className="btn ghost sm" href={wa} target="_blank" rel="noreferrer">{ar ? 'اسأل عن التقسيط على واتساب' : 'Ask about installments on WhatsApp'}</a>}
    </div>
  );
}

function StockAlert({ p }) {
  const { t, ar } = useLang();
  const { settings, notify } = useShop();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Only an alert the server actually accepted counts as saved (older local-only
  // markers from before this endpoint existed are not shown as "sent").
  const [saved, setSaved] = useState(() => readList('zs_stock_alerts').some(a => a.id === p.id && a.sent));
  const save = async e => {
    e.preventDefault();
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10) { setErr(ar ? 'اكتب رقم هاتف صحيح عشان نقدر نبلغك' : 'Enter a valid phone number so we can notify you'); return; }
    setBusy(true); setErr('');
    try {
      await api('/stock-alerts', { method: 'POST', body: { product_id: p.id, phone: digits } });
      const cur = readList('zs_stock_alerts').filter(a => a.id !== p.id);
      try { localStorage.setItem('zs_stock_alerts', JSON.stringify([...cur, { id: p.id, name: p.name, phone: digits, ts: Date.now(), sent: true }])); } catch (_) {}
      setSaved(true); notify(t('notify_saved'));
    } catch (x) {
      setErr(x.message && !/حدث خطأ/.test(x.message) ? x.message : t('notify_failed'));
      notify(t('notify_failed'), 'err');
    } finally { setBusy(false); }
  };
  const wa = waLink(settings, ar ? `مرحباً، عايز أعرف لما ${p.name} يتوفر تاني` : `Hello, please tell me when ${p.name} is back in stock`);
  return (
    <form className="alert-card" onSubmit={save}>
      <h3><Icon n="bell" size={18} /> {t('notify_me')}</h3>
      {saved
        ? <p className="alert-saved"><Icon n="check" size={16} /> {t('notify_saved')}</p>
        : <div className="alert-row">
            <input className="input" inputMode="tel" dir="ltr" required placeholder={ar ? 'رقم الهاتف' : 'Phone number'} value={phone} onChange={e => setPhone(e.target.value)} aria-label={ar ? 'رقم الهاتف' : 'Phone number'} />
            <button className="btn sm" disabled={busy}>{busy ? t('sending') : t('notify_me')}</button>
          </div>}
      {err && <p className="err" role="alert">{err}</p>}
      <p className="muted calc-note">{t('notify_note')}</p>
      {wa && <a className="btn wa sm" href={wa} target="_blank" rel="noreferrer"><Icon n="whatsapp" size={16} /> {ar ? 'ابعت لنا على واتساب' : 'Message us on WhatsApp'}</a>}
    </form>
  );
}

function Cart() {
  const { settings, cart, money, priceText, pname, pcolor, account, notify } = useShop();
  const { t, ar } = useLang();
  useSeo({ path: '/cart', title: ar ? 'السلة | Z.STORE' : 'Cart | Z.STORE', description: ar ? 'سلة مشترياتك في Z.STORE.' : 'Your Z.STORE cart.', noindex: true });
  const [f, setF] = useState({ name: '', phone: '', address: '', note: '', payment_method: '', delivery: 'home', branch: '' });
  const acct = account.acct;
  useEffect(() => { if (acct) setF(x => ({ ...x, name: x.name || acct.name, phone: x.phone || acct.phone, address: x.address || acct.address || '' })); }, [acct]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const [coupon, setCoupon] = useState('');
  const [applied, setApplied] = useState(null); // {code, discount, subtotal}
  const [cBusy, setCBusy] = useState(false);
  const [cMsg, setCMsg] = useState(null); // {kind:'ok'|'err', text}
  const [quote, setQuote] = useState(null); // server quote: auto offer + coupon + loyalty + delivery
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [redeem, setRedeem] = useState(''); // loyalty points the customer wants to spend
  const loyaltyBalance = acct && account.loyalty ? Number(account.loyalty.balance) || 0 : 0;
  const redeemSettings = (account.loyalty && account.loyalty.redeem) || settings.loyalty || null;
  const redeemEnabled = !redeemSettings || redeemSettings.enabled !== false;
  const redeemPoints = Math.min(Math.max(Math.trunc(Number(redeem) || 0), 0), loyaltyBalance || Number.MAX_SAFE_INTEGER);
  const couponSeq = useRef(0);
  const validateCoupon = useCallback(async code => {
    const seq = ++couponSeq.current;
    const clean = String(code || '').trim();
    if (!clean) return null;
    setCBusy(true);
    try {
      const r = await api('/coupons/validate', { method: 'POST', body: { code: clean, phone: f.phone || undefined, items: cart.items.map(i => ({ id: i.id, qty: i.qty, variant_id: i.variant_id || undefined })) } });
      if (couponSeq.current !== seq) return null; // a newer validation superseded this one
      if (r && r.ok) {
        const a = { code: r.code || clean, discount: Number(r.discount) || 0, subtotal: r.subtotal };
        setApplied(a); setCMsg({ kind: 'ok', text: r.message || t('coupon_applied') });
        return a;
      }
      setApplied(null); setCMsg({ kind: 'err', text: (r && r.message) || t('coupon_invalid') });
      return null;
    } catch (x) {
      if (couponSeq.current !== seq) return null;
      setApplied(null);
      setCMsg({ kind: 'err', text: (x.data && x.data.message) || (x.message && !/حدث خطأ/.test(x.message) ? x.message : t('coupon_invalid')) });
      return null;
    } finally { if (couponSeq.current === seq) setCBusy(false); }
  }, [cart.items, t, f.phone]);
  // Cart changed under an applied code: revalidate so the shown discount stays true.
  const itemsSig = cart.items.map(i => i.id + ':' + (i.variant_id || '') + ':' + i.qty).join(',');
  const appliedCode = applied ? applied.code : '';
  useEffect(() => {
    if (!appliedCode) return;
    if (!cart.items.length) { setApplied(null); setCMsg(null); return; }
    validateCoupon(appliedCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsSig]);
  // Server quote: the best active offer applies automatically (no code
  // needed); the coupon stacks on the post-offer amount. Best-effort - if
  // the quote fails the summary falls back to local math and checkout still
  // applies everything server-side.
  useEffect(() => {
    if (!cart.items.length) { setQuote(null); return; }
    let off = false;
    setQuote(null); // never show a total priced for a previous cart/coupon
    setQuoteBusy(true);
    const tm = setTimeout(() => {
      api('/checkout/quote', { method: 'POST', body: { items: cart.items.map(i => ({ id: i.id, qty: i.qty, variant_id: i.variant_id || undefined })), ...(appliedCode ? { coupon_code: appliedCode } : {}), ...(redeemPoints > 0 ? { redeem_points: redeemPoints } : {}), phone: f.phone || undefined, delivery: f.delivery } })
        .then(q => { if (!off) setQuote(q); })
        .catch(() => { if (!off) setQuote(null); })
        .finally(() => { if (!off) setQuoteBusy(false); });
    }, 300);
    return () => { off = true; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsSig, appliedCode, f.delivery, redeemPoints, acct && acct.id]);
  const offerDiscount = quote ? Number(quote.offer_discount) || 0 : 0;
  const couponDiscount = quote && applied ? Number(quote.coupon_discount) || 0 : (applied ? applied.discount : 0);
  const loyaltyDiscount = quote ? Number(quote.loyalty_discount) || 0 : 0;
  const deliveryFee = quote ? Number(quote.delivery_fee) || 0 : 0;
  // The server quote is authoritative (variant prices, offer, coupon,
  // loyalty, delivery); local math is only the pre-quote fallback.
  const finalTotal = quote ? Number(quote.total) || 0
    : Math.max(cart.total - offerDiscount - couponDiscount, 0) + deliveryFee;
  const submit = async e => {
    e.preventDefault(); if (busy) return;
    if (cart.items.some(i => !(Number(i.price) > 0))) { setErr(t('unpriced_cart')); return; }
    if (!f.name.trim()) { setErr(ar ? 'اكتب الاسم' : 'Enter your name'); document.getElementById('co-name')?.focus(); return; }
    if (f.delivery === 'home' && !f.address.trim()) { setErr(ar ? 'اكتب عنوان التوصيل' : 'Enter the delivery address'); document.getElementById('co-address')?.focus(); return; }
    if (f.delivery === 'pickup' && !f.branch) { setErr(ar ? 'اختر الفرع للاستلام' : 'Choose a pickup branch'); document.getElementById('co-branch')?.focus(); return; }
    if (!f.payment_method) { setErr(t('payment_required')); document.getElementById('co-payment')?.focus(); return; }
    if (f.phone.replace(/\D/g, '').length < 10) { setErr(ar ? 'اكتب رقم هاتف صحيح (10 أرقام على الأقل)' : 'Enter a valid phone number (at least 10 digits)'); return; }
    if (f.delivery === 'pickup' && !(settings.branches || []).length) { setErr(ar ? 'الاستلام من الفرع غير متاح حالياً — اختر التوصيل' : 'Pickup is unavailable right now — choose home delivery'); return; }
    setBusy(true); setErr('');
    try {
      // A typed-but-unapplied code is validated first; an invalid/expired code
      // stops here with a clear message instead of silently charging full price.
      let codeToSend = applied ? applied.code : '';
      let usedDiscount = applied ? applied.discount : 0;
      if (coupon.trim() && coupon.trim().toUpperCase() !== String(codeToSend).toUpperCase()) {
        const v = await validateCoupon(coupon);
        if (!v) { setBusy(false); return; }
        codeToSend = v.code; usedDiscount = v.discount;
      }
      const o = await api('/orders', { method: 'POST', body: { ...f, ...(codeToSend ? { coupon_code: codeToSend } : {}), ...(redeemPoints > 0 ? { redeem_points: redeemPoints } : {}), sid: zsSid(), items: cart.items.map(i => ({ product_id: i.id, qty: i.qty, color: i.color, storage: i.storage, variant_id: i.variant_id || undefined })) } });
      const where = f.delivery === 'pickup' ? ((ar ? 'الاستلام: من الفرع ' : 'Pickup: ') + f.branch) : ((ar ? 'التوصيل إلى: ' : 'Delivery to: ') + f.address);
      const disc = Number(o.discount_amount ?? o.discount ?? usedDiscount) || 0;
      const offerDisc = Number(o.offer_discount) || 0;
      const couponDisc = Number(o.coupon_discount) || 0;
      const loyaltyDisc = Number(o.loyalty_discount) || 0;
      const loyaltyPts = Number(o.loyalty_points_redeemed) || 0;
      setDone({ ...o, discountShown: disc, offerShown: offerDisc, couponDiscShown: couponDisc, loyaltyDiscShown: loyaltyDisc, loyaltyPtsShown: loyaltyPts, couponShown: o.coupon_code || codeToSend, text: `${t('order_received')} ${o.code}\n${t('name')}: ${f.name}\n${t('phone')}: ${f.phone}\n${where}\n` + o.items.map(i => `- ${i.name}${i.color ? ' ' + i.color : ''}${i.storage ? ' ' + i.storage : ''} × ${i.qty}`).join('\n') + (offerDisc ? `\n${t('offer_discount')}${o.offer && o.offer.title ? ' (' + o.offer.title + ')' : ''}: -${money(offerDisc)}` : '') + (couponDisc ? `\n${t('discount')}${codeToSend ? ' (' + codeToSend + ')' : ''}: -${money(couponDisc)}` : '') + (loyaltyDisc ? `\n${t('loyalty_discount')} (${loyaltyPts}): -${money(loyaltyDisc)}` : '') + `\n${t('total')}: ${money(o.total)}` });
      cart.clear(); setApplied(null); setCoupon(''); setCMsg(null); setRedeem(''); account.refresh(); notify(ar ? 'تم إرسال طلبك بنجاح' : 'Order placed successfully');
    } catch (x) {
      setErr(x.message); notify(x.message, 'err');
      if (/coupon|كوبون|خصم/i.test(x.message)) { setApplied(null); setCMsg({ kind: 'err', text: x.message }); }
      if (/401|سجّل الدخول/.test(x.message)) account.refresh();
    } finally { setBusy(false); }
  };
  if (done) return (
    <div className="container sx card" style={{ padding: 30, textAlign: 'center' }}>
      <div style={{ color: 'var(--mint)' }}><Icon n="check" size={56} /></div><h2 style={{ justifyContent: 'center' }}>{t('order_received')}</h2>
      <p>{t('order_no')}: <b className="mint"><bdi>{done.code}</bdi></b> · {t('total')} {money(done.total)}</p>
      {done.offerShown > 0 && <p className="coupon-done"><Icon n="tag" size={15} /> {t('offer_discount')}{done.offer && done.offer.title ? ' (' + done.offer.title + ')' : ''}: <b dir="ltr">-{money(done.offerShown)}</b></p>}
      {done.couponDiscShown > 0 && <p className="coupon-done"><Icon n="tag" size={15} /> {t('discount')}{done.couponShown ? ' (' + done.couponShown + ')' : ''}: <b dir="ltr">-{money(done.couponDiscShown)}</b></p>}
      {done.loyaltyDiscShown > 0 && <p className="coupon-done"><Icon n="star" size={15} /> {t('points_redeemed', { n: done.loyaltyPtsShown })}: <b dir="ltr">-{money(done.loyaltyDiscShown)}</b></p>}
      {done.discountShown > 0 && !done.offerShown && !done.couponDiscShown && !done.loyaltyDiscShown && <p className="coupon-done"><Icon n="tag" size={15} /> {t('discount')}: <b dir="ltr">-{money(done.discountShown)}</b></p>}
      {Number(done.loyalty_points_earned) > 0 && <p className="coupon-done"><Icon n="star" size={15} /> {t('points_earned', { n: done.loyalty_points_earned })}</p>}
      <p className="muted">{t('order_confirm_note')}</p>
      {waLink(settings, done.text) && <a className="btn" href={waLink(settings, done.text)} target="_blank" rel="noreferrer">{t('send_wa')}</a>} <Link className="btn ghost" to="/account">{ar ? 'طلباتي' : 'My orders'}</Link> <Link className="btn ghost" to="/">{t('continue_shopping')}</Link>
    </div>
  );
  if (!cart.items.length) return <div className="container sx card" style={{ padding: 40, textAlign: 'center' }}><div style={{ opacity: .6 }}><Icon n="cart" size={56} /></div><h2 style={{ justifyContent: 'center' }}>{t('cart_empty')}</h2><Link className="btn" to="/products">{t('browse')}</Link></div>;
  return (
    <div className="container cart">
      <div className="card">
        {cart.items.map(i => (
          <div className="row" key={`${i.id}|${i.variant_id || ''}|${i.color || ''}|${i.storage || ''}`}>
            <Img src={i.image} />
            <div style={{ flex: 1 }}><Link to={`/product/${i.id}`}><b dir="auto">{pname(i)}</b></Link><div className="muted">{[i.color && pcolor(i.color), i.storage].filter(Boolean).join(' · ')}</div><div className="price">{priceText(i.price)}</div></div>
            <div className="qty"><button type="button" aria-label={ar ? 'تقليل الكمية' : 'Decrease quantity'} onClick={() => cart.setQty(i, i.qty - 1)}>−</button><span aria-live="polite">{i.qty}</span><button type="button" aria-label={ar ? 'زيادة الكمية' : 'Increase quantity'} onClick={() => cart.setQty(i, i.qty + 1)}>+</button></div>
            <button type="button" className="btn ghost sm" aria-label={(ar ? 'حذف ' : 'Remove ') + pname(i)} onClick={() => cart.setQty(i, 0)}><Icon n="x" size={14} /></button>
          </div>
        ))}
        <div className="coupon-box">
          <label htmlFor="coupon-input"><Icon n="tag" size={15} /> {t('coupon')}</label>
          <div className="coupon-row">
            <input id="coupon-input" className="input" dir="ltr" placeholder={t('coupon_ph')} value={coupon} maxLength={40}
              onChange={e => { setCoupon(e.target.value); if (applied && e.target.value.trim().toUpperCase() !== applied.code.toUpperCase()) { setApplied(null); setCMsg(null); } }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); validateCoupon(coupon); } }} autoComplete="off" />
            <button type="button" className="btn sm" disabled={cBusy || !coupon.trim()} onClick={() => validateCoupon(coupon)}>{cBusy ? t('sending') : t('apply')}</button>
            {applied && <button type="button" className="btn ghost sm" onClick={() => { setApplied(null); setCoupon(''); setCMsg(null); }}>{t('coupon_remove')}</button>}
          </div>
          {cMsg && <p className={cMsg.kind === 'ok' ? 'coupon-ok' : 'err'} role={cMsg.kind === 'ok' ? 'status' : 'alert'}>{cMsg.kind === 'ok' && <Icon n="check" size={14} />} {cMsg.text}{applied && cMsg.kind === 'ok' ? ' · ' + applied.code : ''}</p>}
          <p className="muted calc-note">{t('coupon_hint')}</p>
        </div>
        {acct && loyaltyBalance > 0 && redeemEnabled && (
          <div className="coupon-box">
            <label htmlFor="redeem-input"><Icon n="star" size={15} /> {t('loyalty_redeem')} · {t('loyalty_balance', { n: loyaltyBalance })}</label>
            <div className="coupon-row">
              <input id="redeem-input" className="input" type="number" min="0" max={loyaltyBalance} step="1" inputMode="numeric" dir="ltr"
                placeholder="0" value={redeem} onChange={e => setRedeem(e.target.value.replace(/[^0-9]/g, '').slice(0, 7))} autoComplete="off" />
              <button type="button" className="btn sm" onClick={() => setRedeem(String(quote && quote.loyalty_max_points != null ? quote.loyalty_max_points : loyaltyBalance))}>{t('loyalty_use_max')}</button>
              {redeemPoints > 0 && <button type="button" className="btn ghost sm" onClick={() => setRedeem('')}>{t('coupon_remove')}</button>}
            </div>
            <p className="muted calc-note">{t('loyalty_redeem_hint', { v: money(quote ? quote.loyalty_point_value : (redeemSettings ? redeemSettings.point_value : 1)), max: quote ? quote.loyalty_max_percent : (redeemSettings ? redeemSettings.max_percent : 20) })}</p>
            {quote && quote.loyalty_error && redeemPoints > 0 && <p className="err" role="alert">{quote.loyalty_error}</p>}
            {loyaltyDiscount > 0 && <p className="coupon-ok" role="status"><Icon n="check" size={14} /> {t('loyalty_discount')}: <b dir="ltr">-{money(loyaltyDiscount)}</b></p>}
          </div>
        )}
        <div className="row"><span style={{ flex: 1 }}>{t('subtotal')}</span><span>{money(quote ? quote.subtotal : cart.total)}</span></div>
        {quoteBusy && !quote && <div className="row"><span className="muted" style={{ flex: 1 }}>{t('quote_loading')}</span></div>}
        {offerDiscount > 0 && <div className="row coupon-line"><span style={{ flex: 1 }}><Icon n="tag" size={14} /> {t('offer_discount')}{quote && quote.offer && quote.offer.title ? ' (' + quote.offer.title + ')' : ''}</span><span dir="ltr">-{money(offerDiscount)}</span></div>}
        {applied && couponDiscount > 0 && <div className="row coupon-line"><span style={{ flex: 1 }}>{t('discount')} ({applied.code})</span><span dir="ltr">-{money(couponDiscount)}</span></div>}
        {loyaltyDiscount > 0 && <div className="row coupon-line"><span style={{ flex: 1 }}><Icon n="star" size={14} /> {t('loyalty_discount')} ({quote.loyalty_points})</span><span dir="ltr">-{money(loyaltyDiscount)}</span></div>}
        {quote && f.delivery !== 'pickup' && Number(settings.delivery_fee) > 0 && <div className="row"><span style={{ flex: 1 }}>{t('delivery_fee')}</span><span>{deliveryFee > 0 ? money(deliveryFee) : t('free')}</span></div>}
        <div className="row"><b style={{ flex: 1 }}>{offerDiscount > 0 || applied || loyaltyDiscount > 0 ? t('final_total') : t('total')}</b><span className="price" style={{ fontSize: '1.4rem' }}>{money(finalTotal)}</span></div>
      </div>
      {acct === undefined ? <div className="card form" style={{ alignItems: 'center' }}><div className="spinner" /></div> : acct === null ? <AuthBox intro={ar ? 'سجّل الدخول أو أنشئ حساباً لإتمام الطلب. سلتك محفوظة.' : 'Sign in or create an account to place your order. Your cart is saved.'} /> :
      <form className="card form" onSubmit={submit} noValidate>
        <h3 style={{ margin: 0 }}>{t('order_data')}</h3>
        {acct && <div className="muted" style={{ fontSize: '.85rem' }}>{ar ? 'مسجّل باسم ' : 'Signed in as '}<b dir="auto">{acct.name}</b> · <Link to="/account">{ar ? 'حسابي' : 'My account'}</Link></div>}
        <div><label htmlFor="co-name">{t('name')}</label><input id="co-name" className="input" required maxLength={100} autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div><label htmlFor="co-phone">{t('phone')}</label><input id="co-phone" className="input" required inputMode="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
        <div><label>{ar ? 'طريقة الاستلام' : 'Delivery'}</label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ flex: 1, display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px', border: '1px solid ' + (f.delivery === 'home' ? 'var(--gold-dark)' : 'var(--line)'), borderRadius: 12, cursor: 'pointer' }}>
              <input type="radio" name="delivery" checked={f.delivery === 'home'} onChange={() => setF({ ...f, delivery: 'home' })} /> {ar ? 'توصيل للعنوان' : 'Home delivery'}
            </label>
            <label style={{ flex: 1, display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px', border: '1px solid ' + (f.delivery === 'pickup' ? 'var(--gold-dark)' : 'var(--line)'), borderRadius: 12, cursor: 'pointer' }}>
              <input type="radio" name="delivery" checked={f.delivery === 'pickup'} onChange={() => setF({ ...f, delivery: 'pickup' })} /> {ar ? 'استلام من الفرع' : 'Pickup from shop'}
            </label>
          </div>
        </div>
        {f.delivery === 'home'
          ? <div><label htmlFor="co-address">{t('address')}</label><input id="co-address" className="input" required maxLength={300} autoComplete="street-address" value={f.address} onChange={e => setF({ ...f, address: e.target.value })} placeholder={ar ? 'المدينة، الشارع، رقم المبنى' : 'City, street, building'} /></div>
          : <div><label htmlFor="co-branch">{ar ? 'الفرع' : 'Branch'}</label><select id="co-branch" className="input" required value={f.branch} onChange={e => setF({ ...f, branch: e.target.value })}><option value="">{ar ? 'اختر الفرع' : 'Choose a branch'}</option>{(settings.branches || []).map(b => <option key={b.id} value={b.name}>{b.name}{b.address ? ' — ' + b.address : ''}</option>)}</select></div>}
        <div><label htmlFor="co-payment">{t('payment')} *</label><select id="co-payment" className="input" required aria-required="true" value={f.payment_method} onChange={e => { setF({ ...f, payment_method: e.target.value }); if (e.target.value) setErr(''); }}><option value="">{t('choose')}</option>{(settings.payment_methods || []).map(m => <option key={m} value={m}>{ar ? m : (STR_EN[m] || m)}</option>)}</select>{!(settings.payment_methods || []).length && <p className="err" role="alert">{t('payment_required')}</p>}</div>
        <div><label htmlFor="co-notes">{t('notes')}</label><textarea id="co-notes" className="input" rows={2} maxLength={500} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
        {offerDiscount > 0 && <p className="coupon-ok"><Icon n="tag" size={14} /> {t('offer_discount')}{quote && quote.offer && quote.offer.title ? ' (' + quote.offer.title + ')' : ''}: <b dir="ltr">-{money(offerDiscount)}</b></p>}
        {applied && couponDiscount > 0 && <p className="coupon-ok"><Icon n="tag" size={14} /> {t('discount')} ({applied.code}): <b dir="ltr">-{money(couponDiscount)}</b> · {t('final_total')} {money(finalTotal)}</p>}
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn block" disabled={busy}>{busy ? '...' : t('confirm_order')}</button>
        <span className="muted" style={{ fontSize: '.8rem' }}>{t('cod_note')}</span>
      </form>}
    </div>
  );
}

const ORDER_ST = { pending: ['قيد المراجعة', 'Pending', 'warn'], confirmed: ['مؤكد', 'Confirmed', ''], completed: ['مكتمل', 'Completed', 'ok'], cancelled: ['ملغي', 'Cancelled', 'bad'] };

function AuthBox({ intro }) {
  const { account, notify } = useShop();
  const { ar } = useLang();
  const [mode, setMode] = useState('register');
  const [f, setF] = useState({ name: '', phone: '', password: '', address: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const reg = mode === 'register';
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const d = await api('/account/' + mode, { method: 'POST', body: reg ? f : { phone: f.phone, password: f.password } });
      account.login(d.account); notify(reg ? (ar ? 'تم إنشاء حسابك' : 'Account created') : (ar ? 'تم تسجيل الدخول' : 'Signed in'));
    } catch (x) { setErr(x.message); notify(x.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <form className="card form" onSubmit={submit}>
      <h3 style={{ margin: 0 }}>{reg ? (ar ? 'إنشاء حساب جديد' : 'Create an account') : (ar ? 'تسجيل الدخول' : 'Sign in')}</h3>
      {intro && <div className="muted" style={{ fontSize: '.85rem' }}>{intro}</div>}
      {reg && <div><label htmlFor="auth-name">{ar ? 'الاسم' : 'Name'}</label><input id="auth-name" className="input" required maxLength={100} autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>}
      <div><label htmlFor="auth-phone">{ar ? 'رقم الهاتف' : 'Phone number'}</label><input id="auth-phone" className="input" required inputMode="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
      <div><label htmlFor="auth-password">{ar ? 'كلمة المرور' : 'Password'}{reg && <span className="muted"> {ar ? '(8 أحرف على الأقل)' : '(8+ characters)'}</span>}</label><input id="auth-password" className="input" type="password" required minLength={reg ? 8 : 1} maxLength={100} dir="ltr" autoComplete={reg ? 'new-password' : 'current-password'} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></div>
      {reg && <div><label htmlFor="auth-address">{ar ? 'العنوان (اختياري)' : 'Address (optional)'}</label><input id="auth-address" className="input" maxLength={300} autoComplete="street-address" value={f.address} onChange={e => setF({ ...f, address: e.target.value })} placeholder={ar ? 'المدينة، الشارع، رقم المبنى' : 'City, street, building'} /></div>}
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn block" disabled={busy}>{busy ? '...' : reg ? (ar ? 'إنشاء الحساب' : 'Create account') : (ar ? 'دخول' : 'Sign in')}</button>
      <button type="button" className="btn ghost block" onClick={() => { setMode(reg ? 'login' : 'register'); setErr(''); }}>{reg ? (ar ? 'عندي حساب بالفعل' : 'I already have an account') : (ar ? 'إنشاء حساب جديد' : 'Create a new account')}</button>
    </form>
  );
}

function AccountPage() {
  const { account, money, notify } = useShop();
  const { ar, t } = useLang();
  useSeo({ path: '/account', title: ar ? 'حسابي | Z.STORE' : 'My account | Z.STORE', description: ar ? 'حسابك في Z.STORE وطلباتك السابقة.' : 'Your Z.STORE account and previous orders.', noindex: true });
  const acct = account.acct;
  const [f, setF] = useState({ name: '', address: '', email: '', photo: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (acct) setF({ name: acct.name || '', address: acct.address || '', email: acct.email || '', photo: acct.photo || '' }); }, [acct]);
  if (acct === undefined) return <div className="container sx"><div className="skel skel-card" style={{ height: 220 }} /></div>;
  if (!acct) return <div className="container sx" style={{ maxWidth: 460 }}><AuthBox intro={ar ? 'سجّل الدخول لمتابعة طلباتك السابقة.' : 'Sign in to see your previous orders.'} /></div>;
  const initials = (f.name || acct.name || '?').trim().slice(0, 1);
  const pick = e => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    if (!/^image\//.test(file.type)) { setErr(ar ? 'اختار صورة من جهازك' : 'Pick an image file'); return; }
    setErr('');
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const side = 200, sc = Math.min(side / Math.max(img.width, img.height), 1);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * sc)); c.height = Math.max(1, Math.round(img.height * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        setF(v => ({ ...v, photo: c.toDataURL('image/jpeg', 0.82) }));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  };
  const save = async e => {
    e.preventDefault(); setBusy(true); setMsg(''); setErr('');
    try { const d = await api('/account/me', { method: 'PUT', body: f }); account.update(d.account); setMsg(ar ? 'تم حفظ بياناتك' : 'Profile saved'); notify(ar ? 'تم حفظ بياناتك' : 'Profile saved'); }
    catch (x) { setErr(x.message); notify(x.message, 'err'); } finally { setBusy(false); }
  };
  const dt = v => String(v || '').slice(0, 16).replace('T', ' ');
  return (
    <div className="container sx" style={{ display: 'grid', gap: 22, maxWidth: 900 }}>
      <h2 style={{ margin: 0 }}>{ar ? 'حسابي' : 'My account'}</h2>
      <form className="card form profile-card" onSubmit={save}>
        <div className="profile-top">
          <span className="avatar-lg">{f.photo ? <img src={f.photo} alt="" /> : initials}</span>
          <div className="profile-actions">
            <label className="btn ghost sm" style={{ cursor: 'pointer' }}>
              {ar ? 'تغيير الصورة' : 'Change photo'}
              <input type="file" accept="image/*" onChange={pick} hidden />
            </label>
            {f.photo ? <button type="button" className="btn ghost sm" onClick={() => setF(v => ({ ...v, photo: '' }))}>{ar ? 'إزالة' : 'Remove'}</button> : null}
          </div>
        </div>
        <div><label>{ar ? 'الاسم' : 'Name'}</label><input className="input" required maxLength={100} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div><label>{ar ? 'البريد الإلكتروني' : 'Email'}</label><input className="input" type="email" dir="ltr" maxLength={160} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="you@example.com" /></div>
        <div><label>{ar ? 'رقم الهاتف' : 'Phone number'}</label><input className="input" dir="ltr" value={acct.phone} readOnly /></div>
        <div><label>{ar ? 'العنوان' : 'Address'}</label><input className="input" maxLength={300} value={f.address} onChange={e => setF({ ...f, address: e.target.value })} /></div>
        {msg && <div className="okmsg" role="status">{msg}</div>}
        {err && <div className="err" role="alert">{err}</div>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn" disabled={busy}>{busy ? '...' : (ar ? 'حفظ' : 'Save')}</button>
          <button type="button" className="btn ghost" onClick={account.logout}>{ar ? 'تسجيل الخروج' : 'Sign out'}</button>
        </div>
      </form>
      {account.loyalty && (
        <div className="card loyalty-card">
          <span className="empty-ic"><Icon n="star" size={26} filled /></span>
          <div style={{ flex: 1 }}>
            <b>{t('loyalty_points')}: {Number(account.loyalty.balance) || 0}</b>
            <div className="muted" style={{ fontSize: '.85rem' }}>{t('loyalty_hint')}{account.loyalty.redeem && account.loyalty.redeem.enabled ? ' ' + t('loyalty_redeem_hint', { v: money(account.loyalty.redeem.point_value), max: account.loyalty.redeem.max_percent }) : ''}</div>
          </div>
        </div>
      )}
      <div className="card" style={{ padding: 20 }}>
        <h3 style={{ marginTop: 0 }}>{ar ? 'طلباتي' : 'My orders'}</h3>
        {!account.orders.length ? <p className="muted">{ar ? 'لا توجد طلبات بعد.' : 'No orders yet.'} <Link to="/products">{ar ? 'تصفّح المنتجات' : 'Browse products'}</Link></p> : account.orders.map(o => {
          const st = ORDER_ST[o.status] || [o.status, o.status, ''];
          return (
            <div className="row" key={o.id} style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <b><bdi>{o.code}</bdi></b> <span className={'badge ' + st[2]}>{ar ? st[0] : st[1]}</span>
                <div className="muted" style={{ fontSize: '.82rem' }}><bdi>{dt(o.created_at)}</bdi></div>
                <div style={{ marginTop: 6 }}>{(o.items || []).map((i, k) => <div key={k} style={{ fontSize: '.88rem' }} dir="auto">{i.name}{i.color ? ' · ' + i.color : ''}{i.storage ? ' · ' + i.storage : ''} × {i.qty}</div>)}</div>
                {Number(o.loyalty_points) > 0 && <div className="muted" style={{ fontSize: '.82rem', marginTop: 4 }}>{t('loyalty_discount')}: {o.loyalty_points} · <b dir="ltr">-{money(o.loyalty_discount)}</b></div>}
                <div className="muted" style={{ fontSize: '.82rem', marginTop: 4 }} dir="auto">{o.address}</div>
              </div>
              <div className="price">{money(o.total)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Page() {
  const { slug } = useParams();
  const { ar } = useLang();
  const metaPage = (ar ? PAGES_AR[slug] : PAGES_EN[slug]) || {};
  const [p, setP] = useState(null);
  const cmsPage = p && p.title ? p : null;
  useSeo({
    path: '/page/' + slug,
    title: (cmsPage ? cmsPage.title : metaPage.title) ? ((cmsPage ? cmsPage.title : metaPage.title) + ' | Z.STORE') : 'Z.STORE',
    description: cmsPage ? cmsPage.content : metaPage.content,
  });
  const [err, setErr] = useState('');
  useEffect(() => { setP(null); setErr(''); api('/pages/' + slug).then(setP).catch(e => { const fb = (ar ? PAGES_AR[slug] : PAGES_EN[slug]); if (fb) setP(fb); else setErr(e.message); }); }, [slug, ar]);
  if (err) return <div className="container sx"><h2>{err}</h2><Link className="btn" to="/">{ar ? 'الرئيسية' : 'Home'}</Link></div>;
  const content = p && (ar ? PAGES_AR[slug] : PAGES_EN[slug]) || p;
  return <Loader s={p}>{p && <article className="container sx card" style={{ padding: 28 }}><h1 style={{ marginTop: 0 }}>{content.title}</h1><div className="prose">{content.content}</div></article>}</Loader>;
}

function Repair() {
  const { settings, tr, notify } = useShop();
  const { t, ar } = useLang();
  useSeo({
    path: '/repair',
    title: ar ? 'خدمة الصيانة | Z.STORE' : 'Repair service | Z.STORE',
    description: ar ? 'صيانة موبايلات داخل الفرع على إيد متخصصين، مع تتبع حالة الجهاز بكود الصيانة ورقم الهاتف.' : 'In-branch phone repair by specialists, with live status tracking by repair code and phone number.',
  });
  const [tq, setTq] = useState({ code: '', phone: '' });
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ name: '', phone: '', device: '', issue: '', imei: '' });
  const [sent, setSent] = useState(null);
  const track = async e => { e.preventDefault(); setErr(''); setRes(null); try { setRes(await api('/repairs/track', { method: 'POST', body: tq })); notify(ar ? 'تم جلب حالة الجهاز' : 'Device status loaded'); } catch (x) { setErr(x.message); notify(x.message, 'err'); } };
  const send = async e => { e.preventDefault(); setErr(''); try { const r = await api('/repairs/request', { method: 'POST', body: f }); setSent(r.code); notify(ar ? 'تم استلام طلب الصيانة' : 'Repair request received'); } catch (x) { setErr(x.message); notify(x.message, 'err'); } };
  return (
    <div className="container sx">
      <h1 className="page-h1">{t('repair_title')}</h1><p className="muted">{tr(settings.repair_info)}</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
        <form className="card form" onSubmit={track}><h3 style={{ margin: 0 }}>{t('track_title')}</h3>
          <input className="input" aria-label={ar ? 'رقم الخدمة أو IMEI' : 'Service number or IMEI'} placeholder={ar ? 'رقم الخدمة (SVC-000123) أو IMEI' : 'Service number (SVC-000123) or IMEI'} dir="ltr" value={tq.code} onChange={e => setTq({ ...tq, code: e.target.value })} required />
          <input className="input" aria-label={t('phone_ph')} placeholder={t('phone_ph')} dir="ltr" inputMode="tel" value={tq.phone} onChange={e => setTq({ ...tq, phone: e.target.value })} required />
          <button className="btn">{t('track')}</button>
          {res && <div className="card" style={{ padding: 14 }}><b>{res.device}</b><br /><span className={'badge ' + (res.status === 'ready' || res.status === 'delivered' ? 'ok' : 'warn')}>{t('rs_' + res.status)}</span><div className="muted" style={{ marginTop: 6 }}>{t('last_update')}: {res.updated_at}</div>{res.price > 0 && <div>{t('cost')}: {fmtMoney(res.price)} · {t('paid')}: {fmtMoney(res.paid)}</div>}</div>}
        </form>
        <form className="card form" onSubmit={send}><h3 style={{ margin: 0 }}>{t('request_repair')}</h3>
          {sent ? <div className="card" style={{ padding: 14 }}><span className="badge ok">{t('req_sent')}</span><p style={{ margin: '10px 0 4px' }}>{ar ? 'رقم الخدمة بتاعك:' : 'Your service number:'}</p><b dir="ltr" style={{ fontSize: '1.4rem', letterSpacing: '.04em' }}>{sent}</b><p className="muted" style={{ margin: '8px 0 0' }}>{ar ? 'احتفظ بالرقم ده وتابع حالة الجهاز بيه من المربع جنبه مع رقم تليفونك.' : 'Keep this number and use it with your phone number to track the repair.'}</p></div> : <>
            <input className="input" placeholder={t('name')} required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
            <input className="input" placeholder={t('phone')} dir="ltr" required value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
            <input className="input" placeholder={ar ? 'نوع الجهاز (مثال: Samsung A54)' : 'Device (e.g. Samsung A54)'} required value={f.device} onChange={e => setF({ ...f, device: e.target.value })} />
            <textarea className="input" rows={3} placeholder={ar ? 'وصف العطل' : 'What is wrong with it?'} value={f.issue} onChange={e => setF({ ...f, issue: e.target.value })} />
            <input className="input" placeholder={ar ? 'IMEI (اختياري، 15 رقم. اطلب *#06# من الجهاز)' : 'IMEI (optional, 15 digits. Dial *#06# on the device)'} dir="ltr" inputMode="numeric" maxLength={15} value={f.imei} onChange={e => setF({ ...f, imei: e.target.value.replace(/\D/g, '') })} />
            <button className="btn">{t('send_request')}</button></>}
        </form>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function Warranty() {
  const { settings, tr, notify } = useShop();
  const { t, ar } = useLang();
  useSeo({
    path: '/warranty',
    title: ar ? 'فحص الضمان برقم IMEI | Z.STORE' : 'IMEI warranty check | Z.STORE',
    description: ar ? 'اعرف حالة ضمان جهازك في ثواني: اكتب رقم IMEI وشوف تاريخ البيع ومدة الضمان المتبقية.' : 'Check your device warranty in seconds: enter the IMEI to see the sale date and the warranty remaining.',
  });
  const [imei, setImei] = useState('');
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  const check = async e => { e.preventDefault(); setErr(''); setR(null); try { const d = await api('/warranty/check', { method: 'POST', body: { imei } }); setR(d); notify(d && d.active ? (ar ? 'الضمان ساري' : 'Warranty is active') : (ar ? 'الضمان منتهي' : 'Warranty expired')); } catch (x) { setErr(x.message); notify(x.message, 'err'); } };
  return (
    <div className="container sx" style={{ maxWidth: 640 }}>
      <h1 className="page-h1">{t('warranty_title')}</h1><p className="prose muted">{tr(settings.warranty_policy)}</p>
      <form className="card form" onSubmit={check}><input className="input" dir="ltr" inputMode="numeric" maxLength={17} aria-label={t('imei_ph')} placeholder={t('imei_ph')} value={imei} onChange={e => setImei(e.target.value.replace(/\D/g, '').slice(0, 17))} required /><button className="btn">{t('check')}</button>
        {err && <div className="err">{err}</div>}
        {r && <div className="card wres" style={{ padding: 14 }}>
          <b dir="auto">{r.name}</b>
          <div className="muted" dir="ltr" style={{ fontSize: 12 }}>{r.imei}</div>
          <div className="wrow"><span>{t('sold_at')}</span><b>{r.sold_at}</b></div>
          <div className="wrow"><span>{t('w_months')}</span><b>{r.warranty_months} {t('w_month')}</b></div>
          <div className="wrow"><span>{t('w_left')}</span><b>{r.months_remaining} {t('w_month')}</b></div>
          <div className="wrow"><span>{t('ends_at')}</span><b>{r.ends_at}</b></div>
          {r.price != null && <div className="wrow"><span>{t('w_price')}</span><b>{r.price} {settings.currency || 'EGP'}</b></div>}
          {r.invoice && <div className="wrow"><span>{t('w_invoice')}</span><b dir="ltr">{r.invoice}</b></div>}
          <span className={'badge ' + (r.active ? 'ok' : 'bad')}>{r.active ? t('w_active') : t('w_expired')}</span>
        </div>}
      </form>
    </div>
  );
    }


// ================= V2 pages: wishlist / compare / trade-in / order tracking =================

function EmptyState({ icon, title, sub }) {
  const { t } = useLang();
  return (
    <div className="card empty-state">
      <span className="empty-ic"><Icon n={icon} size={40} /></span>
      <h2>{title}</h2><p className="muted">{sub}</p>
      <Link className="btn" to="/products">{t('browse')}</Link>
    </div>
  );
}

function WishlistPage() {
  const { t, ar } = useLang();
  const { wishlist } = useShop();
  const items = useFresh(wishlist.items);
  useSeo({ path: '/wishlist', title: ar ? 'المفضلة | Z.STORE' : 'Wishlist | Z.STORE', description: ar ? 'منتجاتك المحفوظة في Z.STORE.' : 'Your saved products at Z.STORE.', noindex: true });
  return (
    <div className="container sx">
      <div className="sec-head"><h1 className="title start">{t('nav_wishlist')}</h1>
        {wishlist.count > 0 && <button type="button" className="btn ghost sm" onClick={wishlist.clear}><Icon n="trash" size={15} /> {t('clear_all')}</button>}</div>
      <p className="muted" style={{ marginTop: -8 }}>{t('saved_on_device')} · {wishlist.count}</p>
      {!wishlist.count
        ? <EmptyState icon="heart" title={t('wishlist_empty')} sub={t('wishlist_empty_sub')} />
        : <div className="grid">{items.map(p => <ProductCard key={p.id} p={p} />)}</div>}
    </div>
  );
}

function ComparePage() {
  const { t, ar } = useLang();
  const { compare, cart, money, priceText, pname, pcolor } = useShop();
  const items = useFresh(compare.items);
  useSeo({ path: '/compare', title: ar ? 'مقارنة الأجهزة | Z.STORE' : 'Compare devices | Z.STORE', description: ar ? 'قارن السعر والمواصفات بين الأجهزة في Z.STORE.' : 'Compare prices and specs side by side at Z.STORE.', noindex: true });
  if (compare.count < 2) return (
    <div className="container sx">
      <h1 className="title start">{t('nav_compare')}</h1>
      <EmptyState icon="scale" title={t('compare_empty')} sub={t('compare_empty_sub')} />
      {compare.count === 1 && <div className="grid" style={{ marginTop: 20, maxWidth: 260 }}>{items.map(p => <ProductCard key={p.id} p={p} />)}</div>}
    </div>
  );
  const specKeys = [];
  items.forEach(p => (p.specs || []).forEach(sp => { const k = ar ? (sp.k_ar || sp.k) : specKeyEn(sp.k); if (!specKeys.includes(k)) specKeys.push(k); }));
  const specVal = (p, k) => { const sp = (p.specs || []).find(x => (ar ? (x.k_ar || x.k) : specKeyEn(x.k)) === k); return sp ? (ar ? sp.v : specValEn(sp.v)) : '—'; };
  const rows = [
    [ar ? 'السعر' : 'Price', p => <span className="price">{priceText(p.price)}{p.price > 0 && p.old_price > p.price && <s>{money(p.old_price)}</s>}</span>],
    [ar ? 'التوفر' : 'Availability', p => <span className={'badge ' + (p.in_stock ? 'ok' : 'bad')}>{p.in_stock ? t('in_stock') : t('out_of_stock')}</span>],
    [ar ? 'البراند' : 'Brand', p => p.brand || p.category_name || '—'],
    [ar ? 'الحالة' : 'Condition', p => p.condition === 'new' ? t('cond_new') : p.condition === 'used' ? t('cond_used') : t('cond_refurbished')],
    [ar ? 'الضمان' : 'Warranty', p => p.warranty_months > 0 ? t('warranty_m', { n: p.warranty_months }) : '—'],
    [t('storage'), p => (p.storages || []).join(' · ') || '—'],
    [t('color'), p => (p.colors || []).map(c => pcolor(c)).join(' · ') || '—'],
    ...specKeys.map(k => [k, p => specVal(p, k)]),
  ];
  return (
    <div className="container sx">
      <div className="sec-head"><h1 className="title start">{t('nav_compare')}</h1>
        <button type="button" className="btn ghost sm" onClick={compare.clear}><Icon n="trash" size={15} /> {t('clear_all')}</button></div>
      <div className="card compare-wrap">
        <table className="compare-table">
          <thead><tr><th aria-label="" />{items.map(p => (
            <th key={p.id}>
              <Link to={`/product/${p.id}`} className="ct-head">
                <span className="ct-img"><Img src={p.image} alt={pname(p)} /></span>
                <b dir="auto">{pname(p)}</b>
              </Link>
              <button type="button" className="btn ghost sm" onClick={() => compare.remove(p.id)}><Icon n="x" size={13} /> {ar ? 'شيل' : 'Remove'}</button>
            </th>))}</tr></thead>
          <tbody>
            {rows.map(([label, fn]) => <tr key={label}><td className="ct-label">{label}</td>{items.map(p => <td key={p.id} dir="auto">{fn(p)}</td>)}</tr>)}
            <tr><td className="ct-label" />{items.map(p => (
              <td key={p.id}><button type="button" className="btn sm" disabled={!p.in_stock || !(Number(p.price) > 0)} onClick={() => cart.add(p, 1, (p.colors || [])[0], (p.storages || [])[0], p.image)}>{!(Number(p.price) > 0) ? t('price_on_request') : p.in_stock ? t('add_to_cart') : t('out_of_stock')}</button></td>))}</tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

const TRADE_BASE = { iphone: 18000, samsung: 12000, xiaomi: 7000, oppo: 6500, realme: 6500, honor: 6500, vivo: 6000, other: 4000 };
const TRADE_BRANDS = [['iphone', 'iPhone'], ['samsung', 'Samsung'], ['xiaomi', 'Xiaomi'], ['oppo', 'OPPO'], ['realme', 'Realme'], ['honor', 'HONOR'], ['vivo', 'vivo'], ['other', 'أخرى / Other']];
function TradeInPage() {
  const { t, ar } = useLang();
  const { settings, money } = useShop();
  useSeo({
    path: '/trade-in',
    title: ar ? 'استبدال جهازك القديم | Z.STORE' : 'Trade in your old device | Z.STORE',
    description: ar ? 'قيّم جهازك القديم تقديريًا واخصم قيمته من جهازك الجديد في Z.STORE. التقييم النهائي بعد فحص الجهاز في الفرع.' : 'Get an estimated trade-in value for your old device at Z.STORE. Final value is set after in-branch inspection.',
  });
  const [brand, setBrand] = useState('iphone');
  const [model, setModel] = useState('');
  const [storage, setStorage] = useState(128);
  const [cond, setCond] = useState('good');
  const storageF = { 64: 0.8, 128: 1, 256: 1.25, 512: 1.5, 1024: 1.8 }[storage] || 1;
  const condF = { excellent: 1.15, good: 1, fair: 0.7, damaged: 0.35 }[cond] || 1;
  const mid = TRADE_BASE[brand] * storageF * condF;
  const round500 = v => Math.max(500, Math.round(v / 500) * 500);
  const lo = round500(mid * 0.85), hi = round500(mid * 1.15);
  const brandLabel = (TRADE_BRANDS.find(b => b[0] === brand) || [])[1] || brand;
  const condLabel = { excellent: ar ? 'ممتازة' : 'Excellent', good: ar ? 'جيدة' : 'Good', fair: ar ? 'فيها ملاحظات' : 'Fair', damaged: ar ? 'فيها عيب' : 'Damaged' }[cond];
  const wa = waLink(settings, ar
    ? `مرحباً، عايز أستبدل جهازي: ${brandLabel} ${model} ${storage >= 1024 ? '1TB' : storage + 'GB'} — الحالة: ${condLabel}. التقدير من الموقع: ${money(lo)} – ${money(hi)} (تقديري)`
    : `Hello, I want to trade in my ${brandLabel} ${model} ${storage >= 1024 ? '1TB' : storage + 'GB'} — condition: ${condLabel}. Website estimate: ${money(lo)} – ${money(hi)} (estimate)`);
  return (
    <div className="container sx" style={{ maxWidth: 860 }}>
      <h1 className="title start">{t('trade_title')}</h1>
      <p className="muted">{t('trade_sub')}</p>
      <div className="trade-grid">
        <form className="card form" onSubmit={e => e.preventDefault()}>
          <div><label>{ar ? 'البراند' : 'Brand'}</label>
            <select className="input" value={brand} onChange={e => setBrand(e.target.value)}>{TRADE_BRANDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><label>{ar ? 'الموديل (اختياري)' : 'Model (optional)'}</label>
            <input className="input" maxLength={60} placeholder={ar ? 'مثال: iPhone 13 / Galaxy A54' : 'e.g. iPhone 13 / Galaxy A54'} value={model} onChange={e => setModel(e.target.value)} /></div>
          <div><label>{t('storage')}</label>
            <div className="opt">{[64, 128, 256, 512, 1024].map(v => <button type="button" key={v} className={v === storage ? 'on' : ''} onClick={() => setStorage(v)} aria-pressed={v === storage}>{v >= 1024 ? '1TB' : v + 'GB'}</button>)}</div></div>
          <div><label>{ar ? 'حالة الجهاز' : 'Condition'}</label>
            <div className="opt">
              {[['excellent', ar ? 'ممتازة — بدون خدوش' : 'Excellent'], ['good', ar ? 'جيدة — خدوش بسيطة' : 'Good'], ['fair', ar ? 'فيها ملاحظات' : 'Fair'], ['damaged', ar ? 'فيها عيب (شاشة/بطارية)' : 'Damaged']].map(([v, l]) => (
                <button type="button" key={v} className={v === cond ? 'on' : ''} onClick={() => setCond(v)} aria-pressed={v === cond}>{l}</button>))}
            </div></div>
        </form>
        <div className="trade-result">
          <span className="trade-tag">{ar ? 'تقديري' : 'Estimate'}</span>
          <p>{t('estimate_range')}</p>
          <b className="trade-range" dir="auto">{money(lo)} – {money(hi)}</b>
          <p className="trade-note">{t('estimate_only')} {ar ? 'السعر النهائي بيتحدد بعد فحص الجهاز والبطارية والملحقات في الفرع.' : 'The final price is set after inspecting the device, battery and accessories in branch.'}</p>
          {wa && <a className="btn wa" href={wa} target="_blank" rel="noreferrer"><Icon n="whatsapp" size={17} /> {ar ? 'ابعت التقييم على واتساب' : 'Send this estimate on WhatsApp'}</a>}
          <Link className="btn ghost light" to="/products">{ar ? 'شوف الأجهزة الجديدة' : 'Browse new devices'}</Link>
        </div>
      </div>
    </div>
  );
}

function TrackPage() {
  const { t, ar } = useLang();
  const { settings, account, money } = useShop();
  useSeo({
    path: '/track',
    title: ar ? 'تتبع طلبك | Z.STORE' : 'Track your order | Z.STORE',
    description: ar ? 'تابع حالة طلبك في Z.STORE من حسابك بعد تسجيل الدخول.' : 'Follow your Z.STORE order status from your account after signing in.',
  });
  const acct = account.acct;
  const wa = waLink(settings, ar ? 'مرحباً، عايز أستفسر عن حالة طلبي' : 'Hello, I want to ask about my order status');
  const dt = v => String(v || '').slice(0, 16).replace('T', ' ');
  return (
    <div className="container sx" style={{ maxWidth: 760 }}>
      <h1 className="title start">{t('track_order_title')}</h1>
      <p className="muted">{t('track_order_sub')}</p>
      {acct === undefined
        ? <div className="skel skel-card" style={{ height: 200 }} />
        : acct
          ? <div className="card" style={{ padding: 20 }}>
              <h3 style={{ marginTop: 0 }}>{ar ? 'طلباتي' : 'My orders'}</h3>
              {!account.orders.length
                ? <p className="muted">{ar ? 'لا توجد طلبات بعد.' : 'No orders yet.'} <Link to="/products">{t('browse')}</Link></p>
                : account.orders.map(o => {
                    const st = ORDER_ST[o.status] || [o.status, o.status, ''];
                    return (
                      <div className="row" key={o.id} style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                        <div style={{ flex: 1, minWidth: 220 }}>
                          <b><bdi>{o.code}</bdi></b> <span className={'badge ' + st[2]}>{ar ? st[0] : st[1]}</span>
                          <div className="muted" style={{ fontSize: '.82rem' }}><bdi>{dt(o.created_at)}</bdi></div>
                          <div style={{ marginTop: 6 }}>{(o.items || []).map((i, k) => <div key={k} style={{ fontSize: '.88rem' }} dir="auto">{i.name}{i.color ? ' · ' + i.color : ''}{i.storage ? ' · ' + i.storage : ''} × {i.qty}</div>)}</div>
                        </div>
                        <div className="price">{money(o.total)}</div>
                      </div>
                    );
                  })}
              <div style={{ marginTop: 14 }}><Link className="btn ghost sm" to="/account">{ar ? 'حسابي' : 'My account'}</Link></div>
            </div>
          : <div className="card empty-state">
              <span className="empty-ic"><Icon n="package" size={40} /></span>
              <h2>{ar ? 'سجّل الدخول لمتابعة طلبك' : 'Sign in to track your order'}</h2>
              <p className="muted">{ar ? 'مفيش بحث برقم الطلب من غير حساب — طلباتك مرتبطة برقم هاتفك وبتظهر في حسابك بس.' : 'There is no guest order lookup — your orders are tied to your phone number and only show in your account.'}</p>
              <Link className="btn" to="/account">{t('view_my_orders')}</Link>
            </div>}
      <div className="track-alt">
        <Link className="btn ghost sm" to="/repair">{ar ? 'تتبع صيانة جهازك' : 'Track a repair'}</Link>
        {wa && <a className="btn wa sm" href={wa} target="_blank" rel="noreferrer"><Icon n="whatsapp" size={15} /> {ar ? 'اسأل على واتساب' : 'Ask on WhatsApp'}</a>}
      </div>
    </div>
  );
}
