import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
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

export default function App() {
  const [settings, setSettings] = useState(null);
  const [cats, setCats] = useState([]);
  const [toast, setToast] = useState('');
  const cart = useCart();
  useEffect(() => { api('/settings').then(setSettings).catch(() => setSettings({})); api('/categories').then(setCats).catch(() => {}); }, []);
  const notify = useCallback(m => { setToast(m); setTimeout(() => setToast(''), 2200); }, []);
  const { pathname } = useLocation();
  useEffect(() => window.scrollTo(0, 0), [pathname]);
  useEffect(() => { if (settings?.shop_name) document.title = `${settings.shop_name} | ${settings.tagline || ''}`; }, [settings]);
  const value = useMemo(() => ({ settings: settings || {}, cats, cart, notify }), [settings, cats, cart, notify]);
  if (!settings) return <div className="spinner" />;
  return (
    <Ctx.Provider value={value}>
      <Header />
      <main className="container">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/products" element={<Products />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/repair" element={<Repair />} />
          <Route path="/warranty" element={<Warranty />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/page/:slug" element={<Page />} />
          <Route path="*" element={<div className="section"><h2>الصفحة غير موجودة</h2><Link className="btn" to="/">الرئيسية</Link></div>} />
        </Routes>
      </main>
      <Footer />
      {waLink(settings, 'مرحباً، أريد الاستفسار') && <a className="wa-fab" href={waLink(settings, 'مرحباً، أريد الاستفسار')} target="_blank" rel="noreferrer" aria-label="WhatsApp"><Icon n="whatsapp" size={26} /></a>}
      {toast && <div className="toast">{toast}</div>}
    </Ctx.Provider>
  );
}

function Header() {
  const { settings, cart, cats } = useShop();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <>
      <div className="topbar"><div className="container"><span>{settings.hours}</span><span>{settings.phone && <>اتصل بنا: <bdi>{settings.phone}</bdi></>}</span></div></div>
      <header className="site">
        <div className="container">
          <button className="btn ghost sm burger" onClick={() => setOpen(!open)} aria-label="القائمة"><Icon n="menu" /></button>
          <Link to="/" className="logo"><span className="mark">Z</span><span><b>Z</b>.STORE</span></Link>
          <nav className={'main' + (open ? ' open' : '')}>
            <NavLink to="/" end>الرئيسية</NavLink>
            {cats.map(c => <NavLink key={c.id} to={`/products?category=${c.slug}`}>{c.name}</NavLink>)}
            <NavLink to="/repair">الصيانة</NavLink>
            <NavLink to="/warranty">الضمان</NavLink>
            <NavLink to="/contact">تواصل معنا</NavLink>
          </nav>
          <form className="search" onSubmit={e => { e.preventDefault(); nav(`/products?q=${encodeURIComponent(q)}`); }}>
            <input className="input" placeholder="ابحث عن منتج..." value={q} onChange={e => setQ(e.target.value)} />
          </form>
          <Link to="/cart" className="btn ghost cart-btn" aria-label="السلة"><Icon n="cart" />{cart.count > 0 && <span className="count">{cart.count}</span>}</Link>
        </div>
      </header>
    </>
  );
}

function Footer() {
  const { settings } = useShop();
  const [pages, setPages] = useState([]);
  const [branches, setBranches] = useState([]);
  useEffect(() => { api('/pages').then(setPages).catch(() => {}); api('/settings').then(s => setBranches(s.branches || [])).catch(() => {}); }, []);
  return (
    <footer className="site"><div className="container">
      <div className="cols">
        <div><div className="logo"><span className="mark">Z</span><span><b>Z</b>.STORE</span></div><p className="muted">{settings.tagline}</p><p className="muted">{settings.footer_text}</p></div>
        <div><h4>روابط</h4><Link to="/products">كل المنتجات</Link><Link to="/repair">الصيانة</Link><Link to="/warranty">فحص الضمان</Link><Link to="/contact">تواصل معنا</Link></div>
        <div><h4>صفحات</h4>{pages.map(p => <Link key={p.slug} to={`/page/${p.slug}`}>{p.title}</Link>)}</div>
        <div><h4>الفروع</h4>
          {branches.length ? branches.map(b => <div key={b.id} className="muted" style={{ marginBottom: 8 }}>{b.name}<br />{b.address}{b.phone && <><br /><bdi>{b.phone}</bdi></>}</div>) : <span className="muted">{settings.address}</span>}
          <div style={{ marginTop: 8 }}>{(settings.payment_methods || []).map(m => <span key={m} className="badge" style={{ margin: 2 }}>{m}</span>)}</div>
        </div>
      </div>
      <p className="muted" style={{ textAlign: 'center', marginTop: 24 }}>© {new Date().getFullYear()} Z.STORE. جميع الحقوق محفوظة.</p>
    </div></footer>
  );
}

function Img({ src, alt }) { return src ? <img src={src} alt={alt || ''} loading="lazy" /> : <span className="ph"><Icon n="phone" size={44} /></span>; }

function ProductCard({ p }) {
  const { settings } = useShop();
  const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  return (
    <Link to={`/product/${p.id}`} className="pcard">
      <div className="tags">{!p.in_stock && <span className="tag out">نفدت الكمية</span>}{off > 0 && <span className="tag sale">-{off}%</span>}{p.is_new === 1 && <span className="tag">جديد</span>}</div>
      <div className="img"><Img src={p.image} alt={p.name} /></div>
      <div className="body">
        <span className="brand">{p.brand}{p.condition !== 'new' && ` · ${p.condition === 'used' ? 'مستعمل' : 'مجدد'}`}</span>
        <h3>{p.name}</h3>
        <div className="price">{money(p.price, settings.currency)}{off > 0 && <s>{money(p.old_price, settings.currency)}</s>}</div>
      </div>
    </Link>
  );
}

function Loader({ s, children }) { return s === null ? <div className="spinner" /> : children; }

function Home() {
  const { cats } = useShop();
  const [d, setD] = useState(null);
  const [i, setI] = useState(0);
  useEffect(() => { api('/home').then(setD).catch(() => setD({ hero: [], offers: [], promos: [], featured: [], newest: [], deals: [] })); }, []);
  useEffect(() => { if (!d || d.hero.length < 2) return; const t = setInterval(() => setI(x => (x + 1) % d.hero.length), 5000); return () => clearInterval(t); }, [d]);
  return (
    <Loader s={d}>{d && <>
      {(() => {
        const h = d.hero[i % Math.max(d.hero.length, 1)] || { title: 'أحدث الموبايلات بأفضل الأسعار', subtitle: 'أجهزة أصلية بضمان حقيقي وخدمة صيانة متكاملة', button_text: 'تسوق الآن', link: '/products' };
        return (
          <section className="hero">
            <div className="txt"><h1>{h.title}</h1><p>{h.subtitle}</p>{h.link && <Link className="btn" to={h.link}>{h.button_text || 'تسوق الآن'}</Link>}</div>
            <div className="pic" style={h.image ? { backgroundImage: `url(${h.image})` } : { display: 'grid', placeItems: 'center', fontSize: '7rem', opacity: .6 }}>{!h.image && <Icon n="phone" size={110} />}</div>
            {d.hero.length > 1 && <div className="dots">{d.hero.map((_, k) => <i key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)} />)}</div>}
          </section>
        );
      })()}
      {d.promos.length > 0 && <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>{d.promos.map(b => <Link key={b.id} to={b.link || '/products'} className="promo"><h3>{b.title}</h3><span className="muted">{b.subtitle}</span></Link>)}</div>}
      <section className="section"><h2>التصنيفات</h2><div className="cats">{cats.map(c => <Link key={c.id} className="cat" to={`/products?category=${c.slug}`}>{c.name}<small>{c.count} منتج</small></Link>)}</div></section>
      {d.offers.length > 0 && <section className="section"><h2>العروض</h2><div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>{d.offers.map(b => <Link key={b.id} to={b.link || '/products?offers=1'} className="promo"><h3 className="gold">{b.title}</h3><span>{b.subtitle}</span></Link>)}</div></section>}
      {d.deals.length > 0 && <section className="section"><h2>خصومات<Link to="/products?offers=1">عرض الكل</Link></h2><div className="grid">{d.deals.slice(0, 4).map(p => <ProductCard key={p.id} p={p} />)}</div></section>}
      {d.featured.length > 0 && <section className="section"><h2>منتجات مميزة<Link to="/products">عرض الكل</Link></h2><div className="grid">{d.featured.slice(0, 8).map(p => <ProductCard key={p.id} p={p} />)}</div></section>}
      {d.newest.length > 0 && <section className="section"><h2>وصل حديثاً</h2><div className="grid">{d.newest.slice(0, 8).map(p => <ProductCard key={p.id} p={p} />)}</div></section>}
      <section className="section"><div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))' }}>
        {[['shield', 'ضمان حقيقي', 'ضمان على كل جهاز مع فحص برقم IMEI'], ['wrench', 'صيانة متخصصة', 'تابع حالة جهازك أونلاين'], ['chat', 'اطلب عبر واتساب', 'تواصل مباشر وسريع'], ['card', 'دفع مرن', 'كاش، محافظ إلكترونية أو تقسيط']].map(([ic, t, s]) => <div key={t} className="card" style={{ padding: 20 }}><div style={{ fontSize: '1.8rem' }}><span style={{ color: 'var(--mint)' }}><Icon n={ic} size={30} /></span></div><h3 style={{ margin: '8px 0 4px' }}>{t}</h3><span className="muted">{s}</span></div>)}
      </div></section>
    </>}</Loader>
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
    <div className="shop-layout">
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
  if (err) return <div className="section"><h2>{err}</h2><Link className="btn" to="/products">تصفح المنتجات</Link></div>;
  if (!p) return <div className="spinner" />;
  const imgs = [p.image, ...p.gallery].filter(Boolean);
  const off = p.old_price > p.price ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const msg = `مرحباً، أريد طلب: ${p.name}${color ? ' - ' + color : ''}${storage ? ' - ' + storage : ''} (${qty}) بسعر ${money(p.price * qty, settings.currency)}`;
  return (
    <>
      <div className="pd">
        <div className="gal"><div className="main"><Img src={imgs[img]} alt={p.name} /></div>{imgs.length > 1 && <div className="thumbs">{imgs.map((s, k) => <img key={k} src={s} className={k === img ? 'on' : ''} onClick={() => setImg(k)} alt="" />)}</div>}</div>
        <div>
          <span className="muted">{p.category_name} · {p.brand}</span>
          <h1 style={{ margin: '6px 0 12px' }}>{p.name}</h1>
          <div className="price" style={{ fontSize: '1.8rem' }}>{money(p.price, settings.currency)}{off > 0 && <><s>{money(p.old_price, settings.currency)}</s> <span className="tag sale">-{off}%</span></>}</div>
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
      {p.related.length > 0 && <section className="section"><h2>منتجات مشابهة</h2><div className="grid">{p.related.map(r => <ProductCard key={r.id} p={r} />)}</div></section>}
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
      setDone({ ...o, text: `طلب جديد ${o.code}\nالاسم: ${f.name}\nالهاتف: ${f.phone}\n` + o.items.map(i => `- ${i.name}${i.color ? ' ' + i.color : ''}${i.storage ? ' ' + i.storage : ''} × ${i.qty}`).join('\n') + `\nالإجمالي: ${money(o.total, settings.currency)}` });
      cart.clear();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  if (done) return (
    <div className="section card" style={{ padding: 30, textAlign: 'center' }}>
      <div style={{ color: 'var(--mint)' }}><Icon n="check" size={56} /></div><h2 style={{ justifyContent: 'center' }}>تم استلام طلبك</h2>
      <p>رقم الطلب: <b className="mint"><bdi>{done.code}</bdi></b> · الإجمالي {money(done.total, settings.currency)}</p>
      <p className="muted">سنتواصل معك لتأكيد الطلب. يمكنك أيضاً إرساله عبر واتساب لتسريع التأكيد.</p>
      {waLink(settings, done.text) && <a className="btn" href={waLink(settings, done.text)} target="_blank" rel="noreferrer">إرسال عبر واتساب</a>} <Link className="btn ghost" to="/">متابعة التسوق</Link>
    </div>
  );
  if (!cart.items.length) return <div className="section card" style={{ padding: 40, textAlign: 'center' }}><div style={{ opacity: .6 }}><Icon n="cart" size={56} /></div><h2 style={{ justifyContent: 'center' }}>السلة فارغة</h2><Link className="btn" to="/products">تصفح المنتجات</Link></div>;
  return (
    <div className="cart">
      <div className="card">
        {cart.items.map(i => (
          <div className="row" key={`${i.id}${i.color}${i.storage}`}>
            <Img src={i.image} />
            <div style={{ flex: 1 }}><Link to={`/product/${i.id}`}><b>{i.name}</b></Link><div className="muted">{[i.color, i.storage].filter(Boolean).join(' · ')}</div><div className="price">{money(i.price, settings.currency)}</div></div>
            <div className="qty"><button onClick={() => cart.setQty(i, i.qty - 1)}>−</button><span>{i.qty}</span><button onClick={() => cart.setQty(i, i.qty + 1)}>+</button></div>
            <button className="btn ghost sm" onClick={() => cart.setQty(i, 0)}><Icon n="x" size={14} /></button>
          </div>
        ))}
        <div className="row"><b style={{ flex: 1 }}>الإجمالي</b><span className="price" style={{ fontSize: '1.4rem' }}>{money(cart.total, settings.currency)}</span></div>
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
  if (err) return <div className="section"><h2>{err}</h2></div>;
  return <Loader s={p}>{p && <article className="section card" style={{ padding: 28 }}><h1 style={{ marginTop: 0 }}>{p.title}</h1><div className="prose">{p.content}</div></article>}</Loader>;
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
    <div className="section">
      <h2>خدمة الصيانة</h2><p className="muted">{settings.repair_info}</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
        <form className="card form" onSubmit={track}><h3 style={{ margin: 0 }}>تتبع حالة جهازك</h3>
          <input className="input" placeholder="كود الصيانة (REP-00001-123)" dir="ltr" value={t.code} onChange={e => setT({ ...t, code: e.target.value })} required />
          <input className="input" placeholder="رقم الهاتف المسجل" dir="ltr" value={t.phone} onChange={e => setT({ ...t, phone: e.target.value })} required />
          <button className="btn">تتبع</button>
          {res && <div className="card" style={{ padding: 14 }}><b>{res.device}</b><br /><span className={'badge ' + (res.status === 'ready' || res.status === 'delivered' ? 'ok' : 'warn')}>{RSTATUS[res.status] || res.status}</span><div className="muted" style={{ marginTop: 6 }}>آخر تحديث: {res.updated_at}</div>{res.price > 0 && <div>التكلفة: {money(res.price, settings.currency)} · المدفوع: {money(res.paid, settings.currency)}</div>}</div>}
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
    <div className="section" style={{ maxWidth: 640 }}>
      <h2>فحص الضمان</h2><p className="prose muted">{settings.warranty_policy}</p>
      <form className="card form" onSubmit={check}><input className="input" dir="ltr" placeholder="رقم IMEI" value={imei} onChange={e => setImei(e.target.value)} required /><button className="btn">فحص</button>
        {err && <div className="err">{err}</div>}
        {r && <div className="card" style={{ padding: 14 }}><b>{r.name}</b><div>تاريخ البيع: {r.sold_at}</div><div>ينتهي الضمان: {r.ends_at}</div><span className={'badge ' + (r.active ? 'ok' : 'bad')}>{r.active ? 'الضمان ساري' : 'انتهى الضمان'}</span></div>}
      </form>
    </div>
  );
}

function Contact() {
  const { settings } = useShop();
  const [f, setF] = useState({ name: '', phone: '', body: '' });
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [branches, setBranches] = useState([]);
  useEffect(() => { api('/settings').then(s => setBranches(s.branches || [])).catch(() => {}); }, []);
  const send = async e => { e.preventDefault(); setErr(''); try { await api('/contact', { method: 'POST', body: f }); setSent(true); } catch (x) { setErr(x.message); } };
  return (
    <div className="section"><h2>تواصل معنا</h2>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
        <form className="card form" onSubmit={send}>{sent ? <div className="badge ok">تم إرسال رسالتك، شكراً لك</div> : <>
          <input className="input" placeholder="الاسم" required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
          <input className="input" placeholder="رقم الهاتف" dir="ltr" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
          <textarea className="input" rows={4} placeholder="رسالتك" required value={f.body} onChange={e => setF({ ...f, body: e.target.value })} />
          {err && <div className="err">{err}</div>}<button className="btn">إرسال</button></>}</form>
        <div className="card form"><h3 style={{ margin: 0 }}>معلومات التواصل</h3>
          {settings.phone && <div><Icon n="call" size={15} /> <bdi>{settings.phone}</bdi></div>}{settings.address && <div><Icon n="pin" size={15} /> {settings.address}</div>}{settings.hours && <div><Icon n="clock" size={15} /> {settings.hours}</div>}
          {branches.map(b => <div key={b.id} className="card" style={{ padding: 12 }}><b>{b.name}</b><br />{b.address}<br />{b.hours}{b.map_url && <><br /><a className="mint" href={b.map_url} target="_blank" rel="noreferrer">الخريطة</a></>}</div>)}
          {waLink(settings, 'مرحباً') && <a className="btn" href={waLink(settings, 'مرحباً')} target="_blank" rel="noreferrer">واتساب</a>}
        </div>
      </div>
    </div>
  );
}
