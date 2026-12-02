import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import Icon from './icons.jsx';
import { Routes, Route, Link, NavLink, useNavigate, useParams, useSearchParams, useLocation } from 'react-router-dom';
import { api, money } from './api.js';

const Ctx = createContext(null);
const useShop = () => useContext(Ctx);

function useCart() {
  const [items, setItems] = useState(() => { try { return JSON.parse(localStorage.getItem('zs_cart') || '[]'); } catch { return []; } });
  useEffect(() => localStorage.setItem('zs_cart', JSON.stringify(items)), [items]);
  const key = i => `${i.id}|${i.color || ''}|${i.storage || ''}`;
  return {
    items,
    add: (p, qty = 1, color, storage) => setItems(cur => {
      const it = { id: p.id, name: p.name, price: p.price, image: p.image, qty, color, storage };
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
const BRAND_LABEL = { iphone: 'iPhone', samsung: 'Samsung', xiaomi: 'Xiaomi', accessories: 'Accessories', parts: 'Parts' };
const BRAND_HERO = { iphone: ['hero2.jpg', 'iPhone', 'أحدث أجهزة آبل بضمان رسمي'], samsung: ['hero3.jpg', 'اكتشف عالم سامسونج', 'تسوق الآن من Z.STORE أفضل أجهزة سامسونج'], xiaomi: ['hero1.jpg', 'عالم شاومي', 'أقوى المواصفات بأفضل الأسعار'], accessories: ['hero1.jpg', 'الإكسسوارات', 'جرابات وشواحن وسماعات وساعات ذكية'], parts: ['hero1.jpg', 'قطع الغيار', 'قطع غيار أصلية للصيانة'] };

// split products of one category into display series (e.g. "iPhone 15", "Galaxy Z Flip", "POCO M", "جرابات الموبايلات")
function seriesOf(p, slug) {
  const n = p.name;
  if (slug === 'iphone') { const m = n.match(/iPhone\s+(\d+)/i); return m ? `iPhone ${m[1]}` : 'iPhone'; }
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

export default function App() {
  const [settings, setSettings] = useState(null);
  const [cats, setCats] = useState([]);
  const [toast, setToast] = useState('');
  const [boot, setBoot] = useState('loading');
  const cart = useCart();
  const load = useCallback(() => { setBoot('loading'); Promise.all([api('/settings'), api('/categories')]).then(([s, c]) => { setSettings(s); setCats(c); setBoot('ok'); }).catch(() => setBoot('error')); }, []);
  useEffect(load, [load]);
  const notify = useCallback(m => { setToast(m); setTimeout(() => setToast(''), 2200); }, []);
  const { pathname } = useLocation();
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => { document.title = 'Z.STORE | ' + (settings?.tagline || 'Mobiles & Electronics'); }, [settings]);
  const value = useMemo(() => ({ settings: settings || {}, cats, cart, notify }), [settings, cats, cart, notify]);
  if (boot !== 'ok') return boot === 'loading' ? <div className="spinner" /> : <div className="retry"><p>تعذّر تحميل المتجر. تحقق من الاتصال ثم حاول مرة أخرى.</p><button className="btn" onClick={load}>إعادة المحاولة</button></div>;
  const wa = waLink(settings, 'مرحباً، أريد الاستفسار');
  return (
    <Ctx.Provider value={value}>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:slug" element={<Category />} />
          <Route path="/products" element={<Products />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/repair" element={<Repair />} />
          <Route path="/warranty" element={<Warranty />} />
          <Route path="/offers" element={<OffersPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/page/:slug" element={<Page />} />
          <Route path="*" element={<div className="container sx rtl"><h2>الصفحة غير موجودة</h2><Link className="btn" to="/">الرئيسية</Link></div>} />
        </Routes>
      </main>
      <Footer />
      {wa && <a className="wa-fab" href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp"><Icon n="whatsapp" size={26} /></a>}
      {toast && <div className="toast">{toast}</div>}
    </Ctx.Provider>
  );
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
  const { settings, cart, cats } = useShop();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const { pathname } = useLocation();
  const menus = useSeriesMenu(cats);
  useEffect(() => setOpen(false), [pathname]);
  const brands = BRAND_ORDER.map(s => cats.find(c => c.slug === s)).filter(Boolean);
  const wa = waLink(settings, 'مرحباً، أريد طلب منتج من Z.STORE');
  return (
    <header className="site">
      <div className="container">
        <button className="btn ghost sm burger" onClick={() => setOpen(!open)} aria-label="Menu"><Icon n={open ? 'x' : 'menu'} /></button>
        <Link to="/" className="logo"><span className="mark">Z</span><span>Z.STORE</span></Link>
        <nav className="main">
          <NavLink to="/" end>Home</NavLink>
          {brands.map(c => (
            <div className="dd" key={c.id}>
              <NavLink to={`/c/${c.slug}`}>{BRAND_LABEL[c.slug] || c.name} ▾</NavLink>
              {(menus[c.slug] || []).length > 0 && <div className="menu">{menus[c.slug].map(s => <Link key={s.key} to={`/c/${c.slug}#${s.key}`}>{s.name}</Link>)}</div>}
            </div>
          ))}
          <NavLink to="/offers">Offers</NavLink>
          <NavLink to="/repair">Repair</NavLink>
          <NavLink to="/warranty">Warranty</NavLink>
          <NavLink to="/contact">Contact</NavLink>
        </nav>
        <div className="hactions">
          <form className="search" onSubmit={e => { e.preventDefault(); nav(`/products?q=${encodeURIComponent(q)}`); }}>
            <input className="input" placeholder="Search..." value={q} onChange={e => setQ(e.target.value)} aria-label="Search" />
          </form>
          <Link to="/cart" className="btn ghost cart-btn" aria-label="Cart"><Icon n="cart" />{cart.count > 0 && <span className="count">{cart.count}</span>}</Link>
          {wa && <a className="btn sm" href={wa} target="_blank" rel="noreferrer">Order Now</a>}
        </div>
      </div>
      <div className={'mnav' + (open ? ' open' : '')}>
        <h3>القائمة</h3>
        <NavLink to="/" end>Home</NavLink>
        {brands.map(c => (
          <details key={c.id}><summary>{BRAND_LABEL[c.slug] || c.name} <Icon n="chevron" size={16} /></summary>
            <Link to={`/c/${c.slug}`}>All {BRAND_LABEL[c.slug]}</Link>
            {(menus[c.slug] || []).map(s => <Link key={s.key} to={`/c/${c.slug}#${s.key}`}>{s.name}</Link>)}
          </details>
        ))}
        <NavLink to="/offers">Offers</NavLink><NavLink to="/repair">Repair</NavLink><NavLink to="/warranty">Warranty</NavLink><NavLink to="/cart">Cart ({cart.count})</NavLink><NavLink to="/contact">Contact</NavLink>
      </div>
    </header>
  );
}

function Footer() {
  const { settings, cats } = useShop();
  const [pages, setPages] = useState([]);
  useEffect(() => { api('/pages').then(setPages).catch(() => {}); }, []);
  const fb = settings.facebook, wa = waLink(settings, 'مرحباً');
  return (
    <footer className="site"><div className="container">
      <div className="brand">Z.STORE</div>
      <p className="tl">{settings.footer_text || settings.tagline}</p>
      <div className="cols rtl">
        <div><h4>روابط سريعة</h4><Link to="/">الرئيسية</Link><Link to="/offers">العروض</Link><Link to="/repair">الصيانة</Link><Link to="/warranty">فحص الضمان</Link><Link to="/contact">تواصل معنا</Link>{pages.map(p => <Link key={p.slug} to={`/page/${p.slug}`}>{p.title}</Link>)}</div>
        <div><h4>الأقسام</h4>{cats.map(c => <Link key={c.id} to={`/c/${c.slug}`}>{c.name}</Link>)}</div>
        <div className="contact"><h4>تواصل معنا</h4>{settings.phone && <div>📞 <bdi>{settings.phone}</bdi></div>}{settings.address && <div>📍 {settings.address}</div>}{settings.hours && <div>🕒 {settings.hours}</div>}</div>
      </div>
      <h4 style={{ margin: '4px 0' }}>تابعنا على وسائل التواصل</h4>
      <div className="social">{wa && <a className="wa" href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp"><Icon n="whatsapp" size={18} /></a>}{fb && <a className="fb" href={fb} target="_blank" rel="noreferrer" aria-label="Facebook"><Icon n="facebook" size={18} /></a>}</div>
      <p className="copy">© {new Date().getFullYear()} Z.STORE. جميع الحقوق محفوظة.</p>
    </div></footer>
  );
}

function Img({ src, alt }) { return src ? <img src={src} alt={alt || ''} loading="lazy" /> : <span className="ph"><Icon n="phone" size={44} /></span>; }

function ProductCard({ p, label = 'Order Now' }) {
  const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  return (
    <Link to={`/product/${p.id}`} className="pcard">
      <div className="tags">{!p.in_stock && <span className="tag out">نفدت الكمية</span>}{off > 0 && <span className="tag sale">-{off}%</span>}</div>
      <div className="img"><Img src={p.image} alt={p.name} /></div>
      <div className="body">
        <h3 dir="auto">{p.name}</h3>
        <div className="price">{off > 0 && <s>{money(p.old_price)}</s>}{money(p.price)}</div>
        <span className="btn sm">{label}</span>
      </div>
    </Link>
  );
}

function PanelItem({ p }) {
  const off = p.old_price > p.price;
  return (
    <Link to={`/product/${p.id}`} className="pitem">
      <div className="box"><Img src={p.image} alt={p.name} /></div>
      <h4 dir="auto">{p.name}</h4>
      {p.category_name && p.brand && <p>{p.brand} · {p.condition === 'new' ? 'جديد بضمان' : 'مستعمل'}{p.warranty_months > 0 ? ` · ضمان ${p.warranty_months} شهر` : ''}</p>}
      <div className="pr">{off && <s>{money(p.old_price)}</s>}{money(p.price)}</div>
      <span className="btn green sm">{p.in_stock ? 'تسوق الآن' : 'نفدت الكمية'}</span>
    </Link>
  );
}

function Loader({ s, children, retry }) { return s === null ? <div className="spinner" /> : s === 'error' ? <div className="retry rtl"><p>حدث خطأ أثناء التحميل.</p>{retry && <button className="btn" onClick={retry}>إعادة المحاولة</button>}</div> : children; }

function useFetch(path, deps = []) {
  const [d, setD] = useState(null);
  const [n, setN] = useState(0);
  useEffect(() => { let off = false; setD(null); api(path).then(x => { if (!off) setD(x); }).catch(() => { if (!off) setD('error'); }); return () => { off = true; }; }, [path, n, ...deps]);
  return [d, () => setN(x => x + 1)];
}

function Hero({ slides, brand }) {
  const [i, setI] = useState(0);
  const nav = useNavigate();
  const count = slides.length;
  useEffect(() => { if (count < 2) return; const t = setInterval(() => setI(x => (x + 1) % count), 5500); return () => clearInterval(t); }, [count]);
  if (!count) return null;
  return (
    <section className={'hero' + (brand ? ' brand' : '')}>
      {slides.map((h, k) => <div key={k} className={'slide' + (k === i ? ' on' : '')} style={{ backgroundImage: `url(${h.image})` }} />)}
      <div className="txt">
        <h1 dir="auto">{slides[i].title}</h1><p dir="auto">{slides[i].subtitle}</p>
        {slides[i].link && <button className="btn" onClick={() => nav(slides[i].link)}>{slides[i].button_text || 'Shop Now'}</button>}
      </div>
      {count > 1 && <><button className="arr l" onClick={() => setI((i + count - 1) % count)} aria-label="Previous"><Icon n="arrowl" /></button><button className="arr r" onClick={() => setI((i + 1) % count)} aria-label="Next"><Icon n="arrowr" /></button>
        <div className="dots">{slides.map((_, k) => <i key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)} />)}</div></>}
    </section>
  );
}

function OfferCards({ offers }) {
  return <div className="offers">{offers.map(b => (
    <div className="offer" key={b.id}>
      <div className="pic" style={b.image ? { backgroundImage: `url(${b.image})` } : undefined} />
      <div className="b rtl"><h3>{b.title}</h3><p>{b.subtitle}</p><Link className="btn sm" to={b.link || '/products?offers=1'}>{b.button_text || 'شاهد العرض'}</Link></div>
    </div>))}</div>;
}

function ContactForm() {
  const [f, setF] = useState({ name: '', email: '', body: '' });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async e => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/contact', { method: 'POST', body: { name: f.name, body: f.body + (f.email ? `\nEmail: ${f.email}` : '') } }); setSent(true); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  if (sent) return <div className="contactbox" style={{ textAlign: 'center' }}><div style={{ color: '#10c785' }}><Icon n="check" size={44} /></div><b>Message sent. Thank you!</b><span className="muted">تم إرسال رسالتك وسنتواصل معك قريباً.</span></div>;
  return (
    <form className="contactbox" onSubmit={send}>
      <div><label>Name</label><input className="input" required maxLength={100} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
      <div><label>Email</label><input className="input" type="email" maxLength={120} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
      <div><label>Feedback</label><textarea className="input" rows={4} required maxLength={1500} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></div>
      {err && <div className="err">{err}</div>}
      <button className="btn block" disabled={busy}>{busy ? '...' : 'Send Message'}</button>
    </form>
  );
}

function LocationMap({ settings }) {
  const place = settings.address || 'Delgemoun, Menoufia, Egypt';
  return <iframe title="map" loading="lazy" src={`https://www.google.com/maps?q=${encodeURIComponent('Z store ' + place)}&output=embed`} />;
}

function Home() {
  const { settings } = useShop();
  const [d, retry] = useFetch('/home');
  const [all] = useFetch('/products?limit=60');
  const [about] = useFetch('/pages/about');
  const loc = useLocation();
  useEffect(() => { if (loc.hash && d && d !== 'error') setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 100); }, [loc.hash, d]);
  return (
    <Loader s={d} retry={retry}>{d && d !== 'error' && <>
      <Hero slides={d.hero} />
      <section className="sec" id="about"><div className="container">
        <h2 className="title">Z.STORE</h2>
        <div className="about">
          <div><p>{about && about !== 'error' ? about.content : settings.tagline}</p><Link className="btn" to="/page/about">اكتشف المزيد</Link></div>
          <div className="pic" style={{ backgroundImage: `url(${d.hero[0]?.image || ''})` }} />
        </div></div></section>
      {d.offers.length > 0 && <section className="sec alt" id="offers"><div className="container"><h2 className="title">Offer</h2><OfferCards offers={d.offers} /></div></section>}
      <section className="sec" id="products"><div className="container"><h2 className="title">All Products</h2>
        {all && all !== 'error' ? <div className="grid">{all.items.slice(0, 24).map(p => <ProductCard key={p.id} p={p} />)}</div> : <div className="spinner" />}
        <div style={{ textAlign: 'center', marginTop: 28 }}><Link className="btn" to="/products">عرض كل المنتجات</Link></div>
      </div></section>
      <section className="sec alt loc" id="location"><div className="container"><h2 className="title">Our location is in Delgemoun</h2><LocationMap settings={settings} /></div></section>
      <section className="sec" id="contact"><div className="container"><h2 className="title">Contact</h2><ContactForm /></div></section>
    </>}</Loader>
  );
}

function OffersPage() {
  const [d, retry] = useFetch('/home');
  const [deals] = useFetch('/products?limit=60&offers=1');
  return <Loader s={d} retry={retry}>{d && d !== 'error' && <>
    <div className="container page-head"><h2 className="title" style={{ marginTop: 20 }}>Offer</h2></div>
    <div className="container" style={{ paddingBottom: 30 }}><OfferCards offers={d.offers} /></div>
    <div className="container sx"><h2 className="title">Deals</h2>{deals && deals !== 'error' ? <div className="grid">{deals.items.map(p => <ProductCard key={p.id} p={p} />)}</div> : <div className="spinner" />}</div>
  </>}</Loader>;
}

function ContactPage() {
  const { settings } = useShop();
  const wa = waLink(settings, 'مرحباً');
  return <div className="container sx">
    <h2 className="title">Contact</h2>
    <ContactForm />
    <div className="rtl" style={{ textAlign: 'center', marginTop: 28, display: 'flex', gap: 18, justifyContent: 'center', flexWrap: 'wrap' }}>
      {settings.phone && <span><Icon n="call" size={15} /> <bdi>{settings.phone}</bdi></span>}{settings.address && <span><Icon n="pin" size={15} /> {settings.address}</span>}{settings.hours && <span><Icon n="clock" size={15} /> {settings.hours}</span>}
      {wa && <a className="btn sm" href={wa} target="_blank" rel="noreferrer">واتساب</a>}
    </div>
    <div className="loc" style={{ marginTop: 30 }}><LocationMap settings={settings} /></div>
  </div>;
}

function Category() {
  const { slug } = useParams();
  const { cats } = useShop();
  const cat = cats.find(c => c.slug === slug);
  const [d, retry] = useFetch('/products?limit=60&category=' + encodeURIComponent(slug));
  const loc = useLocation();
  const series = useMemo(() => d && d !== 'error' ? groupSeries(d.items, slug) : [], [d, slug]);
  useEffect(() => { if (loc.hash && d && d !== 'error') setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 120); }, [loc.hash, d]);
  if (!cat) return <div className="container sx rtl"><h2>القسم غير موجود</h2><Link className="btn" to="/products">كل المنتجات</Link></div>;
  const [img, title, sub] = BRAND_HERO[slug] || BRAND_HERO.accessories;
  return (
    <>
      <Hero brand slides={[{ image: `/banners/${img}`, title, subtitle: sub }]} />
      <Loader s={d} retry={retry}>{d && d !== 'error' && <>
        {series.length > 1 && <div className="subnav"><div className="container">{series.map(s => <a key={s.key} href={`#${s.key}`} onClick={e => { e.preventDefault(); document.getElementById(s.key)?.scrollIntoView({ behavior: 'smooth' }); }}>{s.name}</a>)}</div></div>}
        <div className="container">
          <div className="series-head"><h2>All Products</h2></div>
          {d.items.length ? <div className="row-scroll">{d.items.map(p => <ProductCard key={p.id} p={p} />)}</div> : <div className="card rtl" style={{ padding: 40, textAlign: 'center' }}>لا توجد منتجات في هذا القسم حالياً.</div>}
          {series.map(s => (
            <div key={s.key} id={s.key} className="series-block">
              <div className="series-head"><h2 dir="auto">{s.name}</h2></div>
              <div className="panel"><h3 dir="auto">{s.name}</h3><div className="pgrid">{s.list.map(p => <PanelItem key={p.id} p={p} />)}</div></div>
            </div>))}
        </div>
        <div style={{ height: 40 }} />
      </>}</Loader>
    </>
  );
}

function Products() {
  const { cats } = useShop();
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState(null);
  const get = k => sp.get(k) || '';
  const set = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); n.delete('offset'); setSp(n); };
  const qs = sp.toString();
  useEffect(() => { setData(null); api('/products?limit=24&' + qs).then(setData).catch(() => setData({ items: [], total: 0, brands: [] })); }, [qs]);
  const offset = Number(get('offset') || 0);
  return (
    <div className="container shop-layout rtl">
      <aside className="card filters">
        <div><label>بحث</label><input className="input" defaultValue={get('q')} key={get('q')} onKeyDown={e => e.key === 'Enter' && set('q', e.target.value)} placeholder="اسم المنتج" /></div>
        <div><label>التصنيف</label><select className="input" value={get('category')} onChange={e => set('category', e.target.value)}><option value="">الكل</option>{cats.map(c => <option key={c.id} value={c.slug}>{c.name}</option>)}</select></div>
        <div><label>الماركة</label><select className="input" value={get('brand')} onChange={e => set('brand', e.target.value)}><option value="">الكل</option>{(data?.brands || []).map(b => <option key={b}>{b}</option>)}</select></div>
        <div><label>الحالة</label><select className="input" value={get('condition')} onChange={e => set('condition', e.target.value)}><option value="">الكل</option><option value="new">جديد</option><option value="used">مستعمل</option><option value="refurbished">مجدد</option></select></div>
        <div><label>السعر (من - إلى)</label><div style={{ display: 'flex', gap: 8 }}><input className="input" type="number" min="0" defaultValue={get('min')} key={'a' + get('min')} onBlur={e => set('min', e.target.value)} /><input className="input" type="number" min="0" defaultValue={get('max')} key={'b' + get('max')} onBlur={e => set('max', e.target.value)} /></div></div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!get('in_stock')} onChange={e => set('in_stock', e.target.checked ? '1' : '')} /> المتوفر فقط</label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!get('offers')} onChange={e => set('offers', e.target.checked ? '1' : '')} /> العروض فقط</label>
        <button className="btn ghost sm" onClick={() => setSp({})}>مسح الفلاتر</button>
      </aside>
      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10, flexWrap: 'wrap' }}>
          <span className="muted">{data ? `${data.total} منتج` : '...'}</span>
          <select className="input" style={{ width: 200 }} value={get('sort')} onChange={e => set('sort', e.target.value)}><option value="">الأكثر تميزاً</option><option value="newest">الأحدث</option><option value="price_asc">السعر: الأقل</option><option value="price_desc">السعر: الأعلى</option></select>
        </div>
        <Loader s={data}>{data && (data.items.length ? <div className="grid">{data.items.map(p => <ProductCard key={p.id} p={p} />)}</div> : <div className="card" style={{ padding: 40, textAlign: 'center' }}>لا توجد منتجات مطابقة.</div>)}</Loader>
        {data && data.total > 24 && <div className="pager"><button className="btn ghost" disabled={offset === 0} onClick={() => { const n = new URLSearchParams(sp); n.set('offset', Math.max(offset - 24, 0)); setSp(n); }}>السابق</button><button className="btn ghost" disabled={offset + 24 >= data.total} onClick={() => { const n = new URLSearchParams(sp); n.set('offset', offset + 24); setSp(n); }}>التالي</button></div>}
      </section>
    </div>
  );
}

function Product() {
  const { id } = useParams();
  const { settings, cart, notify } = useShop();
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const [color, setColor] = useState('');
  const [storage, setStorage] = useState('');
  const [qty, setQty] = useState(1);
  const [img, setImg] = useState(0);
  const nav = useNavigate();
  useEffect(() => { setP(null); setErr(''); api('/products/' + id).then(x => { setP(x); setColor(x.colors[0] || ''); setStorage(x.storages[0] || ''); setImg(0); }).catch(e => setErr(e.message)); }, [id]);
  if (err) return <div className="container sx rtl"><h2>{err}</h2><Link className="btn" to="/products">تصفح المنتجات</Link></div>;
  if (!p) return <div className="spinner" />;
  const imgs = [p.image, ...p.gallery].filter(Boolean);
  const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const msg = `مرحباً، أريد طلب: ${p.name}${color ? ' - ' + color : ''}${storage ? ' - ' + storage : ''} (${qty}) بسعر ${money(p.price * qty)}`;
  return (
    <>
      <div className="container pd rtl">
        <div className="gal"><div className="main"><Img src={imgs[img]} alt={p.name} /></div>{imgs.length > 1 && <div className="thumbs">{imgs.map((s, k) => <img key={k} src={s} className={k === img ? 'on' : ''} onClick={() => setImg(k)} alt="" />)}</div>}</div>
        <div>
          <span className="muted">{p.category_name}{p.brand && p.brand !== p.category_name ? " · " + p.brand : ""}</span>
          <h1 style={{ margin: '6px 0 12px' }}>{p.name}</h1>
          <div className="price" style={{ fontSize: '1.8rem' }}>{money(p.price)}{off > 0 && <><s>{money(p.old_price)}</s> <span className="tag sale">-{off}%</span></>}</div>
          <p><span className={'badge ' + (p.in_stock ? 'ok' : 'bad')}>{p.in_stock ? (p.stock <= 3 ? `متبقي ${p.stock} فقط` : 'متوفر') : 'نفدت الكمية'}</span> {p.warranty_months > 0 && <span className="badge ok">ضمان {p.warranty_months} شهر</span>} <span className="badge">{p.condition === 'new' ? 'جديد' : p.condition === 'used' ? 'مستعمل' : 'مجدد'}</span></p>
          {p.description && <p className="prose">{p.description}</p>}
          {p.colors.length > 0 && <><b>اللون</b><div className="opt">{p.colors.map(c => <button key={c} className={c === color ? 'on' : ''} onClick={() => setColor(c)}>{c}</button>)}</div></>}
          {p.storages.length > 0 && <><b>السعة</b><div className="opt">{p.storages.map(c => <button key={c} className={c === storage ? 'on' : ''} onClick={() => setStorage(c)}>{c}</button>)}</div></>}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', margin: '18px 0' }}>
            <div className="qty"><button onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span>{qty}</span><button onClick={() => setQty(Math.min(Math.max(p.stock, 1), qty + 1))}>+</button></div>
            <button className="btn" disabled={!p.in_stock} onClick={() => { cart.add(p, qty, color, storage); notify('تمت الإضافة إلى السلة'); }}>أضف إلى السلة</button>
            <button className="btn ghost" disabled={!p.in_stock} onClick={() => { cart.add(p, qty, color, storage); nav('/cart'); }}>اشتري الآن</button>
            {waLink(settings, msg) && <a className="btn ghost" href={waLink(settings, msg)} target="_blank" rel="noreferrer">اطلب عبر واتساب</a>}
          </div>
          {p.specs.length > 0 && <div className="card" style={{ marginTop: 10 }}><table className="specs"><tbody>{p.specs.map((s, k) => <tr key={k}><td>{s.k}</td><td>{s.v}</td></tr>)}</tbody></table></div>}
        </div>
      </div>
      {p.related.length > 0 && <section className="container sx rtl"><h2>منتجات مشابهة</h2><div className="grid">{p.related.map(r => <ProductCard key={r.id} p={r} />)}</div></section>}
    </>
  );
}

function Cart() {
  const { settings, cart, notify } = useShop();
  const [f, setF] = useState({ name: '', phone: '', address: '', note: '', payment_method: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const o = await api('/orders', { method: 'POST', body: { ...f, items: cart.items.map(i => ({ product_id: i.id, qty: i.qty, color: i.color, storage: i.storage })) } });
      setDone({ ...o, text: `طلب جديد ${o.code}\nالاسم: ${f.name}\nالهاتف: ${f.phone}\n` + o.items.map(i => `- ${i.name}${i.color ? ' ' + i.color : ''}${i.storage ? ' ' + i.storage : ''} × ${i.qty}`).join('\n') + `\nالإجمالي: ${money(o.total)}` });
      cart.clear();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  if (done) return (
    <div className="container sx rtl card" style={{ padding: 30, textAlign: 'center' }}>
      <div style={{ color: 'var(--mint)' }}><Icon n="check" size={56} /></div><h2 style={{ justifyContent: 'center' }}>تم استلام طلبك</h2>
      <p>رقم الطلب: <b className="mint"><bdi>{done.code}</bdi></b> · الإجمالي {money(done.total)}</p>
      <p className="muted">سنتواصل معك لتأكيد الطلب. يمكنك أيضاً إرساله عبر واتساب لتسريع التأكيد.</p>
      {waLink(settings, done.text) && <a className="btn" href={waLink(settings, done.text)} target="_blank" rel="noreferrer">إرسال عبر واتساب</a>} <Link className="btn ghost" to="/">متابعة التسوق</Link>
    </div>
  );
  if (!cart.items.length) return <div className="container sx rtl card" style={{ padding: 40, textAlign: 'center' }}><div style={{ opacity: .6 }}><Icon n="cart" size={56} /></div><h2 style={{ justifyContent: 'center' }}>السلة فارغة</h2><Link className="btn" to="/products">تصفح المنتجات</Link></div>;
  return (
    <div className="container cart rtl">
      <div className="card">
        {cart.items.map(i => (
          <div className="row" key={`${i.id}${i.color}${i.storage}`}>
            <Img src={i.image} />
            <div style={{ flex: 1 }}><Link to={`/product/${i.id}`}><b>{i.name}</b></Link><div className="muted">{[i.color, i.storage].filter(Boolean).join(' · ')}</div><div className="price">{money(i.price)}</div></div>
            <div className="qty"><button onClick={() => cart.setQty(i, i.qty - 1)}>−</button><span>{i.qty}</span><button onClick={() => cart.setQty(i, i.qty + 1)}>+</button></div>
            <button className="btn ghost sm" onClick={() => cart.setQty(i, 0)}><Icon n="x" size={14} /></button>
          </div>
        ))}
        <div className="row"><b style={{ flex: 1 }}>الإجمالي</b><span className="price" style={{ fontSize: '1.4rem' }}>{money(cart.total)}</span></div>
      </div>
      <form className="card form" onSubmit={submit}>
        <h3 style={{ margin: 0 }}>بيانات الطلب</h3>
        <div><label>الاسم</label><input className="input" required maxLength={100} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div><label>رقم الهاتف</label><input className="input" required inputMode="tel" dir="ltr" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
        <div><label>العنوان</label><input className="input" maxLength={300} value={f.address} onChange={e => setF({ ...f, address: e.target.value })} /></div>
        <div><label>طريقة الدفع</label><select className="input" value={f.payment_method} onChange={e => setF({ ...f, payment_method: e.target.value })}><option value="">اختر</option>{(settings.payment_methods || []).map(m => <option key={m}>{m}</option>)}</select></div>
        <div><label>ملاحظات</label><textarea className="input" rows={2} maxLength={500} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
        {err && <div className="err">{err}</div>}
        <button className="btn block" disabled={busy}>{busy ? '...' : 'تأكيد الطلب'}</button>
        <span className="muted" style={{ fontSize: '.8rem' }}>الدفع عند الاستلام أو حسب الاتفاق. لا يتم خصم أي مبلغ أونلاين.</span>
      </form>
    </div>
  );
}

function Page() {
  const { slug } = useParams();
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { setP(null); setErr(''); api('/pages/' + slug).then(setP).catch(e => setErr(e.message)); }, [slug]);
  if (err) return <div className="container sx rtl"><h2>{err}</h2></div>;
  return <Loader s={p}>{p && <article className="container sx rtl card" style={{ padding: 28 }}><h1 style={{ marginTop: 0 }}>{p.title}</h1><div className="prose">{p.content}</div></article>}</Loader>;
}

const RSTATUS = { received: 'تم الاستلام', diagnosing: 'قيد الفحص', waiting_parts: 'بانتظار قطع الغيار', repairing: 'جاري الإصلاح', ready: 'جاهز للتسليم', delivered: 'تم التسليم', cancelled: 'ملغي' };
function Repair() {
  const { settings } = useShop();
  const [t, setT] = useState({ code: '', phone: '' });
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ name: '', phone: '', body: '' });
  const [sent, setSent] = useState(false);
  const track = async e => { e.preventDefault(); setErr(''); setRes(null); try { setRes(await api('/repairs/track', { method: 'POST', body: t })); } catch (x) { setErr(x.message); } };
  const send = async e => { e.preventDefault(); setErr(''); try { await api('/contact', { method: 'POST', body: { ...f, kind: 'repair' } }); setSent(true); } catch (x) { setErr(x.message); } };
  return (
    <div className="container sx rtl">
      <h2>خدمة الصيانة</h2><p className="muted">{settings.repair_info}</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
        <form className="card form" onSubmit={track}><h3 style={{ margin: 0 }}>تتبع حالة جهازك</h3>
          <input className="input" placeholder="كود الصيانة (REP-00001-123)" dir="ltr" value={t.code} onChange={e => setT({ ...t, code: e.target.value })} required />
          <input className="input" placeholder="رقم الهاتف المسجل" dir="ltr" value={t.phone} onChange={e => setT({ ...t, phone: e.target.value })} required />
          <button className="btn">تتبع</button>
          {res && <div className="card" style={{ padding: 14 }}><b>{res.device}</b><br /><span className={'badge ' + (res.status === 'ready' || res.status === 'delivered' ? 'ok' : 'warn')}>{RSTATUS[res.status] || res.status}</span><div className="muted" style={{ marginTop: 6 }}>آخر تحديث: {res.updated_at}</div>{res.price > 0 && <div>التكلفة: {money(res.price)} · المدفوع: {money(res.paid)}</div>}</div>}
        </form>
        <form className="card form" onSubmit={send}><h3 style={{ margin: 0 }}>اطلب صيانة</h3>
          {sent ? <div className="badge ok">تم إرسال طلبك وسنتواصل معك قريباً</div> : <>
            <input className="input" placeholder="الاسم" required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
            <input className="input" placeholder="رقم الهاتف" dir="ltr" required value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
            <textarea className="input" rows={3} placeholder="نوع الجهاز والعطل" required value={f.body} onChange={e => setF({ ...f, body: e.target.value })} />
            <button className="btn">إرسال الطلب</button></>}
        </form>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function Warranty() {
  const { settings } = useShop();
  const [imei, setImei] = useState('');
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  const check = async e => { e.preventDefault(); setErr(''); setR(null); try { setR(await api('/warranty/check', { method: 'POST', body: { imei } })); } catch (x) { setErr(x.message); } };
  return (
    <div className="container sx rtl" style={{ maxWidth: 640 }}>
      <h2>فحص الضمان</h2><p className="prose muted">{settings.warranty_policy}</p>
      <form className="card form" onSubmit={check}><input className="input" dir="ltr" placeholder="رقم IMEI" value={imei} onChange={e => setImei(e.target.value)} required /><button className="btn">فحص</button>
        {err && <div className="err">{err}</div>}
        {r && <div className="card" style={{ padding: 14 }}><b>{r.name}</b><div>تاريخ البيع: {r.sold_at}</div><div>ينتهي الضمان: {r.ends_at}</div><span className={'badge ' + (r.active ? 'ok' : 'bad')}>{r.active ? 'الضمان ساري' : 'انتهى الضمان'}</span></div>}
      </form>
    </div>
  );
}

