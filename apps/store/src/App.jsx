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
const apiP = (p) => { if (!PREF.has(p)) PREF.set(p, api(p)); return PREF.get(p); };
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
  const [items, setItems] = useState(() => { try { return JSON.parse(localStorage.getItem('zs_cart') || '[]'); } catch { return []; } });
  useEffect(() => localStorage.setItem('zs_cart', JSON.stringify(items)), [items]);
  const key = i => `${i.id}|${i.color || ''}|${i.storage || ''}`;
  return {
    items,
    add: (p, qty = 1, color, storage, image) => setItems(cur => {
      const it = { id: p.id, name: p.name, price: p.price, image: image || p.image, qty, color, storage };
      const ex = cur.find(c => key(c) === key(it));
      return ex ? cur.map(c => key(c) === key(it) ? { ...c, qty: Math.min(c.qty + qty, 20) } : c) : [...cur, it];
    }),
    setQty: (it, qty) => setItems(cur => qty <= 0 ? cur.filter(c => key(c) !== key(it)) : cur.map(c => key(c) === key(it) ? { ...c, qty: Math.min(qty, 20) } : c)),
    clear: () => setItems([]),
    count: items.reduce((s, i) => s + i.qty, 0),
    total: items.reduce((s, i) => s + i.qty * i.price, 0),
  };
}

const waLink = (settings, text) => { const n = String(settings?.whatsapp || '').replace(/\D/g, ''); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null; };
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
      <button className="carr prev" onClick={() => by(-1)} aria-label="Previous"><Icon n="arrowl" /></button>
      <div className="track" ref={ref} role="list" aria-label={label}>
        <div className="set" data-set="a">{kids}</div>
        {loop && <div className="set" data-set="b" aria-hidden="true">{kids}</div>}
        {loop && <div className="set" data-set="c" aria-hidden="true">{kids}</div>}
      </div>
      <button className="carr next" onClick={() => by(1)} aria-label="Next"><Icon n="arrowr" /></button>
    </div>
  );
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
  const { pathname: path0 } = useLocation();
  const [acct, setAcct] = useState(() => { try { return (localStorage.getItem('zs_acct') || /^\/(cart|account)/.test(path0)) ? undefined : null; } catch (_) { return null; } });
  const [orders, setOrders] = useState([]);
  const refreshAcct = useCallback(() => api('/account/me').then(d => { setAcct(d.account || null); setOrders(d.orders || []); try { d.account ? localStorage.setItem('zs_acct', '1') : localStorage.removeItem('zs_acct'); } catch (_) {} }).catch(() => setAcct(a => (a === undefined ? false : a))), []);
  const account = useMemo(() => ({
    acct, orders, refresh: refreshAcct,
    login: a => { setAcct(a); try { localStorage.setItem('zs_acct', '1'); } catch (_) {} refreshAcct(); },
    update: a => setAcct(a),
    logout: () => api('/account/logout', { method: 'POST', body: {} }).catch(() => {}).finally(() => { setAcct(null); setOrders([]); try { localStorage.removeItem('zs_acct'); } catch (_) {} notify(ar ? 'تم تسجيل الخروج' : 'Signed out'); }),
  }), [acct, orders, refreshAcct]);
  const load = useCallback(() => {
    const cached = readBoot();
    if (cached && cached.s && cached.c) { setSettings(cached.s); setCats(cached.c); setBoot('ok'); } else { setBoot('loading'); }
    apiP('/home');
    Promise.all([api('/settings'), api('/categories')])
      .then(([s, c]) => { setSettings(s); setCats(c); setBoot('ok'); writeBoot(s, c); })
      .catch(() => setBoot(b => (b === 'ok' ? 'ok' : 'error')));
  }, []);
  useEffect(load, [load]);
  const notify = useCallback((m, kind) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(list => [...list.slice(-2), { id, m, kind: kind || 'ok' }]);
    setTimeout(() => setToasts(list => list.filter(x => x.id !== id)), 3400);
  }, []);
  const cartUI = {
    ...cart,
    add: (p, qty, color, storage, image) => { cart.add(p, qty, color, storage, image); notify((ar ? 'تمت الإضافة للسلة · ' : 'Added to cart · ') + ((!ar && NAME_EN[p.name]) || p.name)); },
    setQty: (it, qty) => { cart.setQty(it, qty); if (qty <= 0) notify(ar ? 'تم حذف المنتج من السلة' : 'Removed from cart'); },
  };
  const { pathname } = useLocation();
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => { let flag = false; try { flag = !!localStorage.getItem('zs_acct'); } catch (_) {} if (flag || /^\/(cart|account)/.test(pathname)) refreshAcct(); }, [pathname, refreshAcct]);
  useEffect(() => {
    let sid = ''; try { sid = localStorage.getItem('zs_sid') || ''; if (!sid) { sid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem('zs_sid', sid); } } catch (_) {}
    const pid = (pathname.match(/^\/product\/(\d+)/) || [])[1] || null;
    fetch('/api/public/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ path: pathname, product_id: pid, sid, lang: document.documentElement.lang, device: window.innerWidth < 760 ? 'mobile' : 'desktop' }) }).catch(() => {});
  }, [pathname]);
  const value = useMemo(() => ({
    settings: settings || {}, cats, cart: cartUI, notify, account,
    money: n => fmtMoney(n, ar ? (settings?.currency || 'ج.م') : 'EGP'),
    tr: s => (!ar && s && STR_EN[s]) || s,
    pname: p => (!ar && NAME_EN[p.name]) || p.name,
    pcat: c => (!ar && CAT_EN[c.slug]) || c.name,
    pcolor: c => (ar && COLOR_AR[c]) || c,
    pdesc: p => (!ar && (p.description_en || STR_EN[p.description])) || p.description,
    pseries: s => (!ar && SERIES_EN[s]) || s,
  }), [settings, cats, cart, notify, ar, account]);
  if (boot !== 'ok') return boot === 'loading' ? <div className="spinner" /> : <div className="retry"><p>{t('boot_error')}</p><button className="btn" onClick={load}>{t('retry')}</button></div>;
  const wa = waLink(settings, t('wa_inquire'));
  return (
    <Ctx.Provider value={value}>
      <Header />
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
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/chat" element={<ChatPage settings={settings} account={account} />} />
          <Route path="/page/:slug" element={<Page />} />
          <Route path="*" element={<div className="container sx"><h2>{t('not_found')}</h2><Link className="btn" to="/">{t('nav_home')}</Link></div>} />
        </Routes>
      </main>
      <Footer />
      <ChatFab />
      {toasts.length > 0 && <div className="toasts" aria-live="polite" role="status">{toasts.map(x => <div key={x.id} className={'toastx ' + x.kind}><span className="toastx-i"><Icon n={x.kind === 'err' ? 'x' : 'check'} size={15} /></span><span className="toastx-t">{x.m}</span></div>)}</div>}
      <span style={{ display: 'none' }}>{lang}</span>
    </Ctx.Provider>
  );
}

function LangToggle() {
  const { ar, setLang } = useLang();
  return <button className="btn ghost sm lang-toggle" onClick={() => setLang(ar ? 'en' : 'ar')} aria-label="Switch language">{ar ? 'EN' : 'عربي'}</button>;
}

function ThemeToggle() {
  const [theme, setTheme] = useState(() => {
    try { const s = localStorage.getItem('zs_theme'); if (s === 'dark' || s === 'light') return s; } catch (e) {}
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('zs_theme', theme); } catch (e) {} }, [theme]);
  const dark = theme === 'dark';
  return <button className="btn ghost sm theme-toggle" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={dark ? 'الوضع الفاتح' : 'الوضع الليلي'} title={dark ? 'Light mode' : 'Dark mode'} aria-pressed={dark}>{dark ? '\u2600' : '\u263e'}</button>;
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
  const { settings, cart, cats, pseries } = useShop();
  const { t, ar } = useLang();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sOpen, setSOpen] = useState(false);
  const sRef = useRef(null);
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); setSOpen(false); }, [pathname]);
  useEffect(() => { if (sOpen) sRef.current?.focus(); }, [sOpen]);
  useEffect(() => { if (!sOpen) return; const k = e => e.key === 'Escape' && setSOpen(false); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [sOpen]);
  const phoneBrands = cats.filter(c => !PHONE_EXCLUDE.includes(c.slug));
  const wa = waLink(settings, t('wa_order_product'));
  return (
    <header className="site">
      <div className="container">
        <button className="btn ghost sm burger" onClick={() => setOpen(!open)} aria-label="Menu"><Icon n={open ? 'x' : 'menu'} /></button>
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
          <Link to="/cart" className="btn ghost cart-btn" aria-label={t('cart')}><Icon n="cart" />{cart.count > 0 && <span className="count">{cart.count}</span>}</Link>
        </div>
      </div>
      {sOpen && <form className="search-pop" onSubmit={e => { e.preventDefault(); nav(`/products?q=${encodeURIComponent(q)}`); setSOpen(false); }}>
        <div className="container"><Icon n="search" size={18} /><input ref={sRef} className="input" placeholder={t('search_ph')} value={q} onChange={e => setQ(e.target.value)} aria-label={t('search')} /><button className="btn sm">{t('search')}</button></div>
      </form>}
      <div className={'mnav' + (open ? ' open' : '')}>
        <h3>{t('menu')}</h3>
        <NavLink to="/" end>{t('nav_home')}</NavLink>
        <details><summary>{t('nav_brands')} <Icon n="chevron" size={16} /></summary>
          {phoneBrands.map(c => <Link key={c.id} to={`/c/${c.slug}`}>{BRAND_LABEL[c.slug] || c.name}</Link>)}
          <Link to="/brands">{t('all_brands')}</Link>
        </details>
        <NavLink to="/offers">{t('nav_offers')}</NavLink><NavLink to="/repair">{t('nav_repair')}</NavLink><NavLink to="/warranty">{t('nav_warranty')}</NavLink><NavLink to="/cart">{t('cart')} ({cart.count})</NavLink><NavLink to="/account">{ar ? 'حسابي' : 'My account'}</NavLink><NavLink to="/contact">{t('nav_contact')}</NavLink><NavLink to="/chat">{ar ? 'المحادثة' : 'Chat'}</NavLink>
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
  const fb = settings.facebook, wa = waLink(settings, t('wa_hi'));
  return (
    <footer className="site"><div className="container">
      <div className="brand"><Logo light /></div>
      <p className="tl">{tr(settings.footer_text || settings.tagline)}</p>
      <div className="cols">
        <div><h4>{t('quick_links')}</h4><Link to="/">{t('nav_home')}</Link><Link to="/offers">{t('nav_offers')}</Link><Link to="/repair">{t('nav_repair')}</Link><Link to="/warranty">{t('warranty_title')}</Link><Link to="/contact">{t('nav_contact')}</Link>{pages.map(p => <PageLink key={p.slug} p={p} />)}</div>
        <div><h4>{t('sections')}</h4>{cats.map(c => <Link key={c.id} to={`/c/${c.slug}`}>{pcat(c)}</Link>)}</div>
        <div className="contact"><h4>{t('nav_contact')}</h4>{settings.phone && <div>📞 <bdi>{settings.phone}</bdi></div>}{settings.address && <div>📍 {tr(settings.address)}</div>}{settings.hours && <div>🕒 {tr(settings.hours)}</div>}</div>
      </div>
      <h4 style={{ margin: '4px 0' }}>{t('follow_us')}</h4>
      <div className="social">{wa && <a className="wa" href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp"><Icon n="whatsapp" size={18} /></a>}{fb && <a className="fb" href={fb} target="_blank" rel="noreferrer" aria-label="Facebook"><Icon n="facebook" size={18} /></a>}</div>
      <div className="foot-bottom">
        <p className="copy">© {new Date().getFullYear()} Z.STORE · {t('rights')}</p>
        <p className="credit"><span className="credit-by">{t('credit_by')}</span><bdi className="credit-names">{t('credit')}</bdi></p>
        <p className="copy demo-note">{t('demo_note')}</p>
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
  return <img src={src} alt={alt || ''} className={className} onClick={onClick} loading={eager ? 'eager' : 'lazy'} decoding="async" fetchPriority={eager ? 'high' : 'auto'} />;
}
// Only the video that is actually on screen loads and plays: one heavy clip at a time, poster first.
function LazyVideo({ src, poster, className, label }) {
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
  return <video ref={ref} className={className} poster={poster} muted loop playsInline preload="none" aria-label={label} />;
}
function Img({ src, alt, eager }) { return src ? <Picture src={src} alt={alt} eager={eager} /> : <span className="ph"><Icon n="phone" size={44} /></span>; }

function ProductCard({ p }) {
  const { t } = useLang();
  const { money, pname } = useShop();
  const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  return (
    <Link to={`/product/${p.id}`} className="pcard">
      <div className="tags">{!p.in_stock && <span className="tag out">{t('out_of_stock')}</span>}{off > 0 && <span className="tag sale">-{off}%</span>}</div>
      <div className={"img" + (p.real_photo ? " real" : "")}><Img src={p.image} alt={pname(p)} /></div>
      <div className="body">
        <h3 dir="auto">{pname(p)}</h3>
        <div className="price">{off > 0 && <s>{money(p.old_price)}</s>}{money(p.price)}</div>
        <span className="btn sm">{t('order_now')}</span>
      </div>
    </Link>
  );
}

function PanelItem({ p }) {
  const { t } = useLang();
  const { money, pname } = useShop();
  const off = p.old_price > p.price;
  return (
    <Link to={`/product/${p.id}`} className="pitem">
      <div className={"box" + (p.real_photo ? " real" : "")}><Img src={p.image} alt={pname(p)} /></div>
      <h4 dir="auto">{pname(p)}</h4>
      {p.category_name && p.brand && <p>{p.brand} · {p.condition === 'new' ? t('new_warranty') : t('cond_used')}{p.warranty_months > 0 ? ` · ${t('warranty_m', { n: p.warranty_months })}` : ''}</p>}
      <div className="pr">{off && <s>{money(p.old_price)}</s>}{money(p.price)}</div>
      <span className="btn green sm">{p.in_stock ? t('shop_now') : t('out_of_stock')}</span>
    </Link>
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
  const { settings } = useShop();
  const picks = (products || []).filter(p => p.image).slice(0, 3);
  const wa = waLink(settings, ar ? 'مرحباً، عايز أستفسر عن منتج' : 'Hello, I have a question about a product');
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
        </div>
        <div className="hero2-art" aria-hidden="true">
          {picks.map((p, k) => <Link key={p.id} to={'/product/' + p.id} className={'hp hp' + k} tabIndex={-1}><img src={p.image} alt="" loading="eager" /></Link>)}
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
      <div className="b"><h3>{tr(b.title)}</h3><p>{tr(b.subtitle)}</p><Link className="btn sm" to={b.link || '/products?offers=1'}>{tr(b.button_text) || t('see_offer')}</Link></div>
    </div>))}</div>;
}

function ContactForm() {
  const { t } = useLang();
  const { notify } = useShop();
  const [f, setF] = useState({ name: '', email: '', body: '' });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async e => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/contact', { method: 'POST', body: { name: f.name, body: f.body + (f.email ? `\nEmail: ${f.email}` : '') } }); setSent(true); notify(t('msg_sent')); } catch (x) { setErr(x.message); notify(x.message, 'err'); } finally { setBusy(false); } };
  if (sent) return <div className="contactbox" style={{ textAlign: 'center' }}><div style={{ color: '#10c785' }}><Icon n="check" size={44} /></div><b>{t('msg_sent')}</b><span className="muted">{t('msg_sent_sub')}</span></div>;
  return (
    <form className="contactbox" onSubmit={send}>
      <div><label>{t('contact_name')}</label><input className="input" required maxLength={100} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
      <div><label>{t('contact_email')}</label><input className="input" type="email" maxLength={120} dir="ltr" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
      <div><label>{t('contact_msg')}</label><textarea className="input" rows={4} required maxLength={1500} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></div>
      {err && <div className="err">{err}</div>}
      <button className="btn block" disabled={busy}>{busy ? '...' : t('send_msg')}</button>
    </form>
  );
}

function LocationMap({ settings }) {
  const place = settings.address || 'Delgemoun, Menoufia, Egypt';
  return <iframe title="map" loading="lazy" src={`https://www.google.com/maps?q=${encodeURIComponent('Z store ' + place)}&output=embed`} />;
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
  const [about] = useFetch('/pages/about');
  const loc = useLocation();
  useEffect(() => { if (loc.hash && d && d !== 'error') setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 100); }, [loc.hash, d]);
  const aboutPage = about && about !== 'error' ? (ar ? (PAGES_AR.about || about) : (PAGES_EN.about || about)) : null;
  return (
    <Loader s={d} retry={retry} skel>{d && d !== 'error' && <>
      <Hero products={d.newest} />
      <TrustStrip />
      <BrandRow />
      <section className="sec" id="about"><div className="container">
        <div className="about2">
          <div><h2 className="title start">{ar ? 'ليه Z.STORE' : 'Why Z.STORE'}</h2><p>{aboutPage ? aboutPage.content.split('\n')[0] : settings.tagline}</p><Link className="btn" to="/page/about">{t('about_more')}</Link></div>
          <ul className="why">{(ar ? ['فاتورة وضمان على كل جهاز', 'فحص ضمان برقم IMEI من الموقع', 'فريق صيانة داخل الفرع', 'أسعار واضحة بالجنيه المصري'] : ['An invoice and warranty with every device', 'Warranty check by IMEI on the site', 'An in-branch repair team', 'Clear prices in Egyptian pounds']).map(x => <li key={x}><span className="tick"><Icon n="check" size={16} /></span>{x}</li>)}</ul>
        </div></div></section>
      {d.offers.length > 0 && <section className="sec alt" id="offers"><div className="container"><h2 className="title">{t('offers')}</h2><OfferCards offers={d.offers} /></div></section>}
      {d.newest.length > 0 && <section className="sec" id="newest"><div className="container"><h2 className="title">{t('latest')}</h2>
        <Carousel label={t('latest')}>{d.newest.map(p => <ProductCard key={p.id} p={p} />)}</Carousel></div></section>}
      <section className="sec alt" id="products"><div className="container"><h2 className="title">{t('all_products')}</h2>
        {all && all !== 'error' ? <Carousel label={t('all_products')}>{all.items.slice(0, 30).map(p => <ProductCard key={p.id} p={p} />)}</Carousel> : <div className="spinner" />}
        <div style={{ textAlign: 'center', marginTop: 28 }}><Link className="btn" to="/products">{t('view_all')}</Link></div>
      </div></section>
      <section className="sec loc" id="location"><div className="container"><h2 className="title">{t('location_title')}</h2><LocationMap settings={settings} /></div></section>
      <section className="sec alt" id="contact"><div className="container"><h2 className="title">{t('contact_title')}</h2><ContactForm /></div></section>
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
  return <Loader s={d} retry={retry} skel>{d && d !== 'error' && <>
    <div className="container page-head"><h1 className="title" style={{ marginTop: 20 }}>{t('offers')}</h1></div>
    <div className="container" style={{ paddingBottom: 30 }}><OfferCards offers={d.offers} /></div>
    <div className="container sx"><h2 className="title">{t('deals')}</h2>{deals && deals !== 'error' ? <Carousel label={t('deals')}>{deals.items.map(p => <ProductCard key={p.id} p={p} />)}</Carousel> : <div className="spinner" />}</div>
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
  const [d, retry] = useFetch('/products?limit=60&category=' + encodeURIComponent(slug));
  const loc = useLocation();
  const series = useMemo(() => d && d !== 'error' ? groupSeries(d.items, slug) : [], [d, slug]);
  const blocks = useMemo(() => {
    const big = series.filter(x => x.list.length >= 5);
    const used = new Set();
    big.forEach(x => x.list.forEach(p => used.add(p.id)));
    const rest = (d && d !== 'error' ? d.items : []).filter(p => !used.has(p.id));
    // one "more models" block only, so the page never shows the same section title twice
    const chunks = rest.length >= 5 ? [{ name: ar ? 'موديلات تانية' : 'More models', list: rest, key: 'more' }] : [];
    return [...big, ...chunks];
  }, [series, d, ar]);
  useEffect(() => { if (loc.hash && d && d !== 'error') setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 120); }, [loc.hash, d]);
  if (!cat) return <div className="container sx"><h2>{t('cat_not_found')}</h2><Link className="btn" to="/products">{t('all_products')}</Link></div>;
  return (
    <>
      <BrandHero slug={slug} title={heroOf(slug, cat, t, ar).title} subtitle={heroOf(slug, cat, t, ar).sub} />
      {blocks.length > 0 && <div className="chips container">{[...new Map(blocks.map(s => [pseries(s.name), s])).values()].map(s => <a key={s.key} href={`#${s.key}`} onClick={e => { e.preventDefault(); document.getElementById(s.key)?.scrollIntoView({ behavior: 'smooth' }); }}>{pseries(s.name)}</a>)}</div>}
      <Loader s={d} retry={retry} skel>{d && d !== 'error' && <>
        <div className="container">
          <div className="series-head"><h2>{t('all_products')}</h2></div>
          {d.items.length ? <Carousel label={t('all_products')}>{d.items.map(p => <ProductCard key={p.id} p={p} />)}</Carousel> : <div className="card" style={{ padding: 40, textAlign: 'center' }}>{t('no_products_cat')}</div>}
          {blocks.map(s => (
            <div key={s.key} id={s.key} className="series-block">
              <div className="series-head"><h2 dir="auto">{pseries(s.name)}</h2></div>
              <div className="panel"><h3 dir="auto">{pseries(s.name)}</h3><Carousel label={pseries(s.name)}>{s.list.map(p => <PanelItem key={p.id} p={p} />)}</Carousel></div>
            </div>))}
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
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 14 }}>
        {phoneBrands.map(c => (
          <Link key={c.id} to={`/c/${c.slug}`} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '18px 14px', borderRadius: 16, background: 'var(--card)', border: '1px solid var(--line)', textDecoration: 'none', boxShadow: '0 4px 14px rgba(16,24,40,.05)' }}>
            <strong style={{ fontSize: 18, color: 'var(--text)' }}>{BRAND_LABEL[c.slug] || c.name}</strong>
            <span className="muted" style={{ fontSize: 13 }}>{ar ? `${c.count || 0} منتج` : `${c.count || 0} ${(c.count || 0) === 1 ? 'product' : 'products'}`}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Products() {
  const { cats, pcat } = useShop();
  const { t, ar } = useLang();
  useSeo({
    path: '/products',
    title: ar ? 'كل المنتجات | Z.STORE' : 'All products | Z.STORE',
    description: ar ? 'تصفح كل الموبايلات والإكسسوارات المتاحة في Z.STORE مع الأسعار والمواصفات والضمان. فلتر بالبراند أو الحالة أو السعر.' : 'Browse every phone and accessory at Z.STORE with prices, specs and warranty. Filter by brand, condition and price.',
  });
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState(null);
  const get = k => sp.get(k) || '';
  const set = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); n.delete('offset'); setSp(n); };
  const qs = sp.toString();
  useEffect(() => { setData(null); api('/products?limit=24&' + qs).then(setData).catch(() => setData({ items: [], total: 0, brands: [] })); }, [qs]);
  const offset = Number(get('offset') || 0);
  return (
    <div className="container shop-layout">
      <h1 className="sr-only">{ar ? 'كل المنتجات' : 'All products'}</h1>
      <aside className="card filters">
        <div><label>{t('f_search')}</label><input className="input" defaultValue={get('q')} key={get('q')} onKeyDown={e => e.key === 'Enter' && set('q', e.target.value)} placeholder={t('f_search_ph')} /></div>
        <div><label>{t('f_cat')}</label><select className="input" value={get('category')} onChange={e => set('category', e.target.value)}><option value="">{t('all')}</option>{cats.map(c => <option key={c.id} value={c.slug}>{pcat(c)}</option>)}</select></div>
        <div><label>{t('f_brand')}</label><select className="input" value={get('brand')} onChange={e => set('brand', e.target.value)}><option value="">{t('all')}</option>{(data?.brands || []).map(b => <option key={b}>{b}</option>)}</select></div>
        <div><label>{t('f_cond')}</label><select className="input" value={get('condition')} onChange={e => set('condition', e.target.value)}><option value="">{t('all')}</option><option value="new">{t('cond_new')}</option><option value="used">{t('cond_used')}</option><option value="refurbished">{t('cond_refurbished')}</option></select></div>
        <div><label>{t('f_price')}</label><div style={{ display: 'flex', gap: 8 }}><input className="input" type="number" min="0" defaultValue={get('min')} key={'a' + get('min')} onBlur={e => set('min', e.target.value)} /><input className="input" type="number" min="0" defaultValue={get('max')} key={'b' + get('max')} onBlur={e => set('max', e.target.value)} /></div></div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!get('in_stock')} onChange={e => set('in_stock', e.target.checked ? '1' : '')} /> {t('f_in_stock')}</label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!get('offers')} onChange={e => set('offers', e.target.checked ? '1' : '')} /> {t('f_offers')}</label>
        <button className="btn ghost sm" onClick={() => setSp({})}>{t('f_clear')}</button>
      </aside>
      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10, flexWrap: 'wrap' }}>
          <span className="muted">{data ? t('n_products', { n: data.total }) : '...'}</span>
          <select className="input" style={{ width: 200 }} value={get('sort')} onChange={e => set('sort', e.target.value)}><option value="">{t('sort_featured')}</option><option value="newest">{t('sort_newest')}</option><option value="price_asc">{t('sort_price_asc')}</option><option value="price_desc">{t('sort_price_desc')}</option></select>
        </div>
        <Loader s={data} skel>{data && (data.items.length ? <div className="grid">{data.items.map(p => <ProductCard key={p.id} p={p} />)}</div> : <div className="card" style={{ padding: 40, textAlign: 'center' }}>{t('no_results')}</div>)}</Loader>
        {data && data.total > 24 && <div className="pager"><button className="btn ghost" disabled={offset === 0} onClick={() => { const n = new URLSearchParams(sp); n.set('offset', Math.max(offset - 24, 0)); setSp(n); }}>{t('prev')}</button><button className="btn ghost" disabled={offset + 24 >= data.total} onClick={() => { const n = new URLSearchParams(sp); n.set('offset', offset + 24); setSp(n); }}>{t('next')}</button></div>}
      </section>
    </div>
  );
}

function Product() {
  const { id } = useParams();
  const { settings, cart, notify, money, pname, pcat, pcolor, pdesc } = useShop();
  const { t, ar } = useLang();
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const [color, setColor] = useState('');
  const [storage, setStorage] = useState('');
  const [qty, setQty] = useState(1);
  const [img, setImg] = useState(0);
  const [reel, setReel] = useState(false);
  const nav = useNavigate();
  useEffect(() => { setP(null); setErr(''); setReel(false); api('/products/' + id).then(x => {
    setP(x);
    const withImg = (x.colors || []).filter(c => (x.color_images || {})[c]);
    setColor(withImg[0] || ''); setStorage((x.storages || [])[0] || ''); setImg(0);
  }).catch(e => setErr(e.message)); }, [id]);
  const cimgs = p?.color_images || {};
  // only colours we can actually show are selectable, so the picture always matches the chosen colour
  const colorList = useMemo(() => (p ? (p.colors || []).filter(c => cimgs[c]) : []), [p]);
  const colorKey = colorList.join('|');
  useEffect(() => {
    if (!reel || colorList.length < 2) return;
    const tm = setInterval(() => setColor(c => { const i = colorList.indexOf(c); return colorList[(i + 1) % colorList.length]; }), 1500);
    return () => clearInterval(tm);
  }, [reel, colorKey]);
  useEffect(() => { setImg(0); }, [color]);
  const pTitle = p ? (ar ? p.name : (NAME_EN[p.name] || p.name)) : '';
  useSeo({
    path: '/product/' + id,
    title: p ? `${pTitle} — ${money(p.price)} | Z.STORE` : (ar ? 'منتج | Z.STORE' : 'Product | Z.STORE'),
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
  const imgs = [...new Set([cimgs[color] || p.image, p.image, ...(p.gallery || []), ...Object.values(cimgs)])].filter(Boolean);
  const cur = img === 0 ? (cimgs[color] || p.image) : imgs[img];
  const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const feats = p.features ? (ar ? p.features.ar : p.features.en) : null;
  const usage = p.usage ? (ar ? p.usage.ar : p.usage.en) : null;
  const msg = `${t('wa_order_product')}: ${p.name}${color ? ' - ' + color : ''}${storage ? ' - ' + storage : ''} (${qty}) - ${money(p.price * qty)}`;
  return (
    <>
      <div className="container pd">
        <div className={"gal" + (p.real_photo ? " real" : "")} onMouseEnter={() => setReel(false)}>
          <div className="main">
            {video && img === 'v' ? <video src={video} autoPlay muted loop playsInline className="pvid" /> : <Img src={cur} alt={pname(p)} eager />}
          </div>
          <div className="thumbs">
            {video && <button className={'vthumb' + (img === 'v' ? ' on' : '')} onClick={() => setImg('v')} aria-label="video">▶</button>}
            {imgs.map((s, k) => <Picture key={k} src={s} className={k === img ? 'on' : ''} onClick={() => setImg(k)} alt="" eager={k === 0} />)}
          </div>
          {colorList.length > 1 && <button className="btn ghost sm reel" onClick={() => setReel(r => !r)}>{reel ? '⏸ ' + t('pause') : '▶ ' + t('play_colors')}</button>}
        </div>
        <div className="pdinfo">
          <span className="muted">{pcat({ slug: '', name: p.category_name })}{p.brand && p.brand !== p.category_name ? ' · ' + p.brand : ''}</span>
          <h1 style={{ margin: '6px 0 12px' }} dir="auto">{pname(p)}</h1>
          <div className="price" style={{ fontSize: '1.8rem' }}>{money(p.price)}{off > 0 && <><s>{money(p.old_price)}</s> <span className="tag sale">-{off}%</span></>}</div>
          <p><span className={'badge ' + (p.in_stock ? 'ok' : 'bad')}>{p.in_stock ? (p.stock <= 3 ? t('only_left', { n: p.stock }) : t('in_stock')) : t('out_of_stock')}</span> {p.warranty_months > 0 && <span className="badge ok">{t('warranty_m', { n: p.warranty_months })}</span>} <span className="badge">{p.condition === 'new' ? t('cond_new') : p.condition === 'used' ? t('cond_used') : t('cond_refurbished')}</span></p>
          {(p.tags || []).length > 0 && <div className="tagrow">{p.tags.map(tg => <span key={tg} className="badge">{tg}</span>)}</div>}
          {pdesc(p) && <Desc text={pdesc(p)} />}
          {colorList.length > 0 && <><b>{t('color')}</b><div className="opt">{colorList.map(c => <button key={c} className={c === color ? 'on' : ''} onClick={() => setColor(c)} dir="auto">{pcolor(c)}</button>)}</div></>}
          {colorList.length === 0 && (p.colors || []).length > 0 && <p className="muted" style={{ fontSize: '.9rem' }}>{t('colors_available')}: {(p.colors || []).map(c => pcolor(c)).join(' · ')}</p>}
          {p.storages.length > 0 && <><b>{t('storage')}</b><div className="opt">{p.storages.map(c => <button key={c} className={c === storage ? 'on' : ''} onClick={() => setStorage(c)}>{c}</button>)}</div></>}
          <div className="pactions">
            <div className="qty"><button onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span>{qty}</span><button onClick={() => setQty(Math.min(Math.max(p.stock, 1), qty + 1))}>+</button></div>
            <button className="btn" disabled={!p.in_stock} onClick={() => { cart.add(p, qty, color, storage, cimgs[color] || p.image); }}>{t('add_to_cart')}</button>
            <button className="btn ghost" disabled={!p.in_stock} onClick={() => { cart.add(p, qty, color, storage, cimgs[color] || p.image); nav('/cart'); }}>{t('buy_now')}</button>
            {waLink(settings, msg) && <a className="btn ghost" href={waLink(settings, msg)} target="_blank" rel="noreferrer">{t('order_wa')}</a>}
          </div>
        </div>
      </div>
      {p.specs.length > 0 && <section className="container sx pdsection"><h2 className="title">{t('specs_title')}</h2>
        <div className="card"><table className="specs"><tbody>{p.specs.map((s, k) => <tr key={k}><td>{ar ? (s.k_ar || s.k) : specKeyEn(s.k)}</td><td dir="auto">{ar ? s.v : specValEn(s.v)}</td></tr>)}</tbody></table></div></section>}
      {feats && feats.length > 0 && <section className="container sx pdsection"><h2 className="title">{t('features_title')}</h2>
        <div className="featgrid">{feats.map((f, k) => <div className="card feat" key={k}><span className="tick">✓</span><span>{f}</span></div>)}</div></section>}
      {usage && <section className="container sx pdsection"><h2 className="title">{t('usage_title')}</h2>
        <div className="card" style={{ padding: 24 }}><p className="prose" style={{ margin: 0 }}>{usage}</p></div></section>}
      {p.related.length > 0 && <section className="container sx"><h2>{t('related')}</h2><div className="grid">{p.related.map(r => <ProductCard key={r.id} p={r} />)}</div></section>}
    </>
  );
}

function Cart() {
  const { settings, cart, money, pname, pcolor, account } = useShop();
  const { t, ar } = useLang();
  useSeo({ path: '/cart', title: ar ? 'السلة | Z.STORE' : 'Cart | Z.STORE', description: ar ? 'سلة مشترياتك في Z.STORE.' : 'Your Z.STORE cart.', noindex: true });
  const [f, setF] = useState({ name: '', phone: '', address: '', note: '', payment_method: '', delivery: 'home', branch: '' });
  const acct = account.acct;
  useEffect(() => { if (acct) setF(x => ({ ...x, name: x.name || acct.name, phone: x.phone || acct.phone, address: x.address || acct.address || '' })); }, [acct]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const o = await api('/orders', { method: 'POST', body: { ...f, items: cart.items.map(i => ({ product_id: i.id, qty: i.qty, color: i.color, storage: i.storage })) } });
      const where = f.delivery === 'pickup' ? ((ar ? 'الاستلام: من الفرع ' : 'Pickup: ') + f.branch) : ((ar ? 'التوصيل إلى: ' : 'Delivery to: ') + f.address);
      setDone({ ...o, text: `${t('order_received')} ${o.code}\n${t('name')}: ${f.name}\n${t('phone')}: ${f.phone}\n${where}\n` + o.items.map(i => `- ${i.name}${i.color ? ' ' + i.color : ''}${i.storage ? ' ' + i.storage : ''} × ${i.qty}`).join('\n') + `\n${t('total')}: ${money(o.total)}` });
      cart.clear(); account.refresh(); notify(ar ? 'تم إرسال طلبك بنجاح' : 'Order placed successfully');
    } catch (x) { setErr(x.message); notify(x.message, 'err'); if (/401|سجّل الدخول/.test(x.message)) account.refresh(); } finally { setBusy(false); }
  };
  if (done) return (
    <div className="container sx card" style={{ padding: 30, textAlign: 'center' }}>
      <div style={{ color: 'var(--mint)' }}><Icon n="check" size={56} /></div><h2 style={{ justifyContent: 'center' }}>{t('order_received')}</h2>
      <p>{t('order_no')}: <b className="mint"><bdi>{done.code}</bdi></b> · {t('total')} {money(done.total)}</p>
      <p className="muted">{t('order_confirm_note')}</p>
      <p className="muted demo-note">{t('demo_note')}</p>
      {waLink(settings, done.text) && <a className="btn" href={waLink(settings, done.text)} target="_blank" rel="noreferrer">{t('send_wa')}</a>} <Link className="btn ghost" to="/account">{ar ? 'طلباتي' : 'My orders'}</Link> <Link className="btn ghost" to="/">{t('continue_shopping')}</Link>
    </div>
  );
  if (!cart.items.length) return <div className="container sx card" style={{ padding: 40, textAlign: 'center' }}><div style={{ opacity: .6 }}><Icon n="cart" size={56} /></div><h2 style={{ justifyContent: 'center' }}>{t('cart_empty')}</h2><Link className="btn" to="/products">{t('browse')}</Link></div>;
  return (
    <div className="container cart">
      <div className="card">
        {cart.items.map(i => (
          <div className="row" key={`${i.id}${i.color}${i.storage}`}>
            <Img src={i.image} />
            <div style={{ flex: 1 }}><Link to={`/product/${i.id}`}><b dir="auto">{pname(i)}</b></Link><div className="muted">{[i.color && pcolor(i.color), i.storage].filter(Boolean).join(' · ')}</div><div className="price">{money(i.price)}</div></div>
            <div className="qty"><button onClick={() => cart.setQty(i, i.qty - 1)}>−</button><span>{i.qty}</span><button onClick={() => cart.setQty(i, i.qty + 1)}>+</button></div>
            <button className="btn ghost sm" onClick={() => cart.setQty(i, 0)}><Icon n="x" size={14} /></button>
          </div>
        ))}
        <div className="row"><b style={{ flex: 1 }}>{t('total')}</b><span className="price" style={{ fontSize: '1.4rem' }}>{money(cart.total)}</span></div>
      </div>
      {acct === undefined ? <div className="card form" style={{ alignItems: 'center' }}><div className="spinner" /></div> : acct === null ? <AuthBox intro={ar ? 'سجّل الدخول أو أنشئ حساباً لإتمام الطلب. سلتك محفوظة.' : 'Sign in or create an account to place your order. Your cart is saved.'} /> :
      <form className="card form" onSubmit={submit}>
        <h3 style={{ margin: 0 }}>{t('order_data')}</h3>
        {acct && <div className="muted" style={{ fontSize: '.85rem' }}>{ar ? 'مسجّل باسم ' : 'Signed in as '}<b dir="auto">{acct.name}</b> · <Link to="/account">{ar ? 'حسابي' : 'My account'}</Link></div>}
        <div><label>{t('name')}</label><input className="input" required maxLength={100} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div><label>{t('phone')}</label><input className="input" required inputMode="tel" dir="ltr" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
        <div><label>{ar ? 'طريقة الاستلام' : 'Delivery'}</label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ flex: 1, display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px', border: '1px solid ' + (f.delivery === 'home' ? 'var(--blue, #2563eb)' : '#e7e9ef'), borderRadius: 12, cursor: 'pointer' }}>
              <input type="radio" name="delivery" checked={f.delivery === 'home'} onChange={() => setF({ ...f, delivery: 'home' })} /> {ar ? 'توصيل للعنوان' : 'Home delivery'}
            </label>
            <label style={{ flex: 1, display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px', border: '1px solid ' + (f.delivery === 'pickup' ? 'var(--blue, #2563eb)' : '#e7e9ef'), borderRadius: 12, cursor: 'pointer' }}>
              <input type="radio" name="delivery" checked={f.delivery === 'pickup'} onChange={() => setF({ ...f, delivery: 'pickup' })} /> {ar ? 'استلام من الفرع' : 'Pickup from shop'}
            </label>
          </div>
        </div>
        {f.delivery === 'home'
          ? <div><label>{t('address')}</label><input className="input" required maxLength={300} value={f.address} onChange={e => setF({ ...f, address: e.target.value })} placeholder={ar ? 'المدينة، الشارع، رقم المبنى' : 'City, street, building'} /></div>
          : <div><label>{ar ? 'الفرع' : 'Branch'}</label><select className="input" required value={f.branch} onChange={e => setF({ ...f, branch: e.target.value })}><option value="">{ar ? 'اختر الفرع' : 'Choose a branch'}</option>{(settings.branches || []).map(b => <option key={b.id} value={b.name}>{b.name}{b.address ? ' — ' + b.address : ''}</option>)}</select></div>}
        <div><label>{t('payment')}</label><select className="input" value={f.payment_method} onChange={e => setF({ ...f, payment_method: e.target.value })}><option value="">{t('choose')}</option>{(settings.payment_methods || []).map(m => <option key={m} value={m}>{ar ? m : (STR_EN[m] || m)}</option>)}</select></div>
        <div><label>{t('notes')}</label><textarea className="input" rows={2} maxLength={500} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
        {err && <div className="err">{err}</div>}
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
      {reg && <div><label>{ar ? 'الاسم' : 'Name'}</label><input className="input" required maxLength={100} autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>}
      <div><label>{ar ? 'رقم الهاتف' : 'Phone number'}</label><input className="input" required inputMode="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
      <div><label>{ar ? 'كلمة المرور' : 'Password'}{reg && <span className="muted"> {ar ? '(8 أحرف على الأقل)' : '(8+ characters)'}</span>}</label><input className="input" type="password" required minLength={reg ? 8 : 1} maxLength={100} dir="ltr" autoComplete={reg ? 'new-password' : 'current-password'} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></div>
      {reg && <div><label>{ar ? 'العنوان (اختياري)' : 'Address (optional)'}</label><input className="input" maxLength={300} autoComplete="street-address" value={f.address} onChange={e => setF({ ...f, address: e.target.value })} placeholder={ar ? 'المدينة، الشارع، رقم المبنى' : 'City, street, building'} /></div>}
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn block" disabled={busy}>{busy ? '...' : reg ? (ar ? 'إنشاء الحساب' : 'Create account') : (ar ? 'دخول' : 'Sign in')}</button>
      <button type="button" className="btn ghost block" onClick={() => { setMode(reg ? 'login' : 'register'); setErr(''); }}>{reg ? (ar ? 'عندي حساب بالفعل' : 'I already have an account') : (ar ? 'إنشاء حساب جديد' : 'Create a new account')}</button>
    </form>
  );
}

function AccountPage() {
  const { account, money, notify } = useShop();
  const { ar } = useLang();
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
  const cmsPage = p && p.title ? p : null;
  useSeo({
    path: '/page/' + slug,
    title: (cmsPage ? cmsPage.title : metaPage.title) ? ((cmsPage ? cmsPage.title : metaPage.title) + ' | Z.STORE') : 'Z.STORE',
    description: cmsPage ? cmsPage.content : metaPage.content,
  });
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { setP(null); setErr(''); api('/pages/' + slug).then(setP).catch(e => setErr(e.message)); }, [slug]);
  if (err) return <div className="container sx"><h2>{err}</h2></div>;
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
          <input className="input" placeholder={ar ? 'رقم الخدمة (SVC-000123) أو IMEI' : 'Service number (SVC-000123) or IMEI'} dir="ltr" value={tq.code} onChange={e => setTq({ ...tq, code: e.target.value })} required />
          <input className="input" placeholder={t('phone_ph')} dir="ltr" value={tq.phone} onChange={e => setTq({ ...tq, phone: e.target.value })} required />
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
      <form className="card form" onSubmit={check}><input className="input" dir="ltr" inputMode="numeric" maxLength={17} placeholder={t('imei_ph')} value={imei} onChange={e => setImei(e.target.value.replace(/\D/g, '').slice(0, 17))} required /><button className="btn">{t('check')}</button>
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

