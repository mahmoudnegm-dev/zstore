import React, { useEffect, useState, useCallback } from 'react';
import Icon from './icons.jsx';
import { Routes, Route, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, setUnauthorizedHandler } from './api.js';
import { Toast, useToast } from './ui.jsx';
import { Dashboard, Customers, Suppliers, Expenses, Reports, Users, Settings, Backup, Logs, Content, Analytics, Warranty } from './pages.jsx';
import { POS, Sales, Products, Inventory, Purchases, Repairs, Orders, Messages, Returns } from './pages2.jsx';
import { Chats } from './chat.jsx';
import { OffersCoupons, Reviews, HomepageSections, StockAlerts, BulkProducts, Variants, Warehouses, Loyalty } from './pages3.jsx';

const NAV = [
  ['', 'الرئيسية', 'home', null, 'main'],
  ['pos', 'نقطة البيع', 'receipt', 'sales', 'المبيعات'],
  ['sales', 'الفواتير', 'file', 'sales', 'المبيعات'],
  ['orders', 'طلبات الموقع', 'cart', 'orders', 'المبيعات'],
  ['customers', 'العملاء', 'users', 'customers', 'المبيعات'],
  ['loyalty', 'نقاط الولاء', 'star', ['customers', 'orders'], 'المبيعات'],
  ['products', 'المنتجات', 'phone', ['products', 'products_view'], 'المخزون'],
  ['bulk-products', 'إضافة منتجات بالجملة', 'inbox', 'products', 'المخزون'],
  ['stock-alerts', 'تنبيهات التوفر', 'bell', ['products', 'content'], 'المخزون'],
  ['inventory', 'المخزون و IMEI', 'box', 'inventory', 'المخزون'],
  ['variants', 'متغيرات المنتجات', 'layout', ['products', 'products_view', 'inventory'], 'المخزون'],
  ['warehouses', 'المخازن', 'database', 'inventory', 'المخزون'],
  ['suppliers', 'الموردون', 'truck', 'suppliers', 'المخزون'],
  ['purchases', 'المشتريات', 'inbox', 'purchases', 'المخزون'],
  ['repairs', 'الصيانة', 'wrench', 'repairs', 'الخدمات'],
  ['warranty', 'الضمان', 'file', ['repairs', 'reports'], 'الخدمات'],
  ['returns', 'المرتجعات', 'receipt', ['sales', 'reports'], 'المبيعات'],
  ['expenses', 'المصروفات', 'wallet', 'expenses', 'المالية'],
  ['reports', 'التقارير', 'chart', 'reports', 'المالية'],
  ['analytics', 'تحليلات الموقع', 'chart', 'reports', 'المالية'],
  ['content', 'محتوى الموقع', 'image', 'content', 'الإدارة'],
  ['offers', 'العروض والكوبونات', 'tag', 'content', 'الإدارة'],
  ['homepage', 'تخصيص الرئيسية', 'layout', 'content', 'الإدارة'],
  ['reviews', 'تقييمات العملاء', 'star', 'content', 'الإدارة'],
  ['chats', 'المحادثات', 'chat', ['orders', 'content'], 'الإدارة'],
  ['messages', 'الرسائل', 'mail', ['orders', 'content'], 'الإدارة'],
  ['users', 'المستخدمون', 'lock', 'users', 'الإدارة'],
  ['settings', 'الإعدادات والفروع', 'settings', 'settings', 'الإدارة'],
  ['backup', 'النسخ الاحتياطي', 'database', 'backup', 'الإدارة'],
  ['logs', 'سجل العمليات', 'clock', 'logs', 'الإدارة'],
];

export default function App() {
  const [me, setMe] = useState(undefined);
  const [toast, setToast] = useState(null);
  const toastT = React.useRef(null);
  const notify = useCallback((m, err) => { clearTimeout(toastT.current); setToast({ m, err }); toastT.current = setTimeout(() => setToast(null), 2600); }, []);
  useEffect(() => { setUnauthorizedHandler(() => setMe(null)); api('/auth/me').then(setMe).catch(() => setMe(null)); }, []);
  if (me === undefined) return <div className="spinner" />;
  return <Toast.Provider value={notify}>{me ? <Shell me={me} onLogout={() => setMe(null)} /> : <Login onLogin={setMe} />}{toast && <div className={'toast' + (toast.err ? ' err' : '')} role={toast.err ? 'alert' : 'status'}><Icon n={toast.err ? 'x' : 'check'} size={15} />{toast.m}</div>}</Toast.Provider>;
}

function Login({ onLogin }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => { e.preventDefault(); setBusy(true); setErr(''); try { onLogin(await api('/auth/login', { method: 'POST', body: f })); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <div className="login"><form className="card login-card" onSubmit={submit}>
      <div className="logo" style={{ justifyContent: 'center' }}><span className="wordmark"><b>Z</b>.STORE</span></div>
      <p className="muted login-sub" style={{ textAlign: 'center', margin: 0 }}>لوحة تحكم الإدارة</p>
      <label className="sr-only" htmlFor="login-user">اسم المستخدم</label>
      <input id="login-user" className="input" placeholder="اسم المستخدم" autoComplete="username" dir="ltr" value={f.username} onChange={e => setF({ ...f, username: e.target.value })} required autoFocus />
      <label className="sr-only" htmlFor="login-pass">كلمة المرور</label>
      <input id="login-pass" className="input" type="password" placeholder="كلمة المرور" autoComplete="current-password" dir="ltr" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} required />
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn block" disabled={busy}>{busy ? '...' : 'تسجيل الدخول'}</button>
    </form></div>
  );
}

const allowed = (me, p) => !p || me.perms.includes('*') || (Array.isArray(p) ? p : [p]).some(x => me.perms.includes(x));

function Shell({ me, onLogout }) {
  const [open, setOpen] = useState(false);
  const [badges, setBadges] = useState({});
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const k = e => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', k);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k); };
  }, [open]);
  useEffect(() => { let on = true; const load = () => api('/notifications').then(d => on && setBadges(d.counts || {})).catch(() => {}); load(); const t = setInterval(load, 45000); return () => { on = false; clearInterval(t); }; }, [pathname]);
  const items = NAV.filter(n => allowed(me, n[3]));
  const groups = [...new Set(items.map(n => n[4]))];
  const cur = items.find(n => (n[0] === '' ? pathname === '/' : pathname.startsWith('/' + n[0])));
  const logout = async () => { try { await api('/auth/logout', { method: 'POST' }); } catch (_) {} onLogout(); };
  const R = (p, el, perm) => <Route path={p} element={allowed(me, perm) ? el : <Navigate to="/" />} />;
  return (
    <div className="shell">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={'side' + (open ? ' open' : '')} aria-hidden={false}>
        <div className="logo side-head"><span className="wordmark"><b>Z</b>.STORE</span><button type="button" className="btn ghost sm side-close" onClick={() => setOpen(false)} aria-label="إغلاق القائمة"><Icon n="x" size={17} /></button></div>
        {groups.map(g => <React.Fragment key={g}>{g !== 'main' && <div className="grp">{g}</div>}{items.filter(n => n[4] === g).map(n => <NavLink key={n[0]} to={'/' + n[0]} end={n[0] === ''}><span><Icon n={n[2]} /></span>{n[1]}{n[0] === 'chats' && badges.chats > 0 && <b className="navbadge">{badges.chats}</b>}{n[0] === 'messages' && badges.messages > 0 && <b className="navbadge">{badges.messages}</b>}{n[0] === 'orders' && badges.orders > 0 && <b className="navbadge">{badges.orders}</b>}{n[0] === 'inventory' && badges.low_stock > 0 && <b className="navbadge">{badges.low_stock}</b>}{n[0] === 'reviews' && badges.reviews > 0 && <b className="navbadge">{badges.reviews}</b>}{n[0] === 'stock-alerts' && badges.stock_alerts > 0 && <b className="navbadge">{badges.stock_alerts}</b>}</NavLink>)}</React.Fragment>)}
      </aside>
      <div className="main">
        <div className="bar">
          <button className="btn ghost sm menu-btn" onClick={() => setOpen(o => !o)} aria-label="القائمة" aria-expanded={open}><Icon n="menu" /></button>
          <h1>{cur ? cur[1] : 'Z.STORE'}</h1>
          <JumpSearch me={me} items={items} />
          <span className="muted" style={{ fontSize: '.85rem' }}>{me.name} · <span className="badge ok">{me.role_label}</span></span>
          <Notify />
          <PasswordBtn />
          <button className="btn ghost sm" onClick={logout}>خروج</button>
        </div>
        <div className="page">
          <Routes>
            <Route index element={<Dashboard me={me} />} />
            {R('pos', <POS me={me} />, 'sales')}{R('sales', <Sales me={me} />, 'sales')}{R('orders', <Orders />, 'orders')}
            {R('customers', <Customers me={me} />, 'customers')}{R('products', <Products me={me} />, ['products', 'products_view'])}
            {R('inventory', <Inventory />, 'inventory')}{R('variants', <Variants />, ['products', 'products_view', 'inventory'])}{R('warehouses', <Warehouses />, 'inventory')}{R('loyalty', <Loyalty me={me} />, ['customers', 'orders'])}{R('suppliers', <Suppliers />, 'suppliers')}{R('purchases', <Purchases />, 'purchases')}
            {R('repairs', <Repairs />, 'repairs')}{R('warranty', <Warranty />, ['repairs', 'reports'])}{R('returns', <Returns me={me} />, ['sales', 'reports'])}{R('expenses', <Expenses />, 'expenses')}{R('reports', <Reports />, 'reports')}{R('analytics', <Analytics />, 'reports')}
            {R('bulk-products', <BulkProducts />, 'products')}{R('stock-alerts', <StockAlerts />, ['products', 'content'])}
            {R('content', <Content />, 'content')}{R('offers', <OffersCoupons />, 'content')}{R('homepage', <HomepageSections />, 'content')}{R('reviews', <Reviews />, 'content')}
            {R('chats', <Chats />, ['orders', 'content'])}{R('messages', <Messages />, ['orders', 'content'])}{R('users', <Users me={me} />, 'users')}
            {R('settings', <Settings />, 'settings')}{R('backup', <Backup />, 'backup')}{R('logs', <Logs />, 'logs')}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </div>
        <footer className="admin-foot">
          <span className="af-brand">Z.STORE</span>
          <span className="af-sep" aria-hidden="true">·</span>
          <span>© {new Date().getFullYear()}</span>
          <span className="af-sep" aria-hidden="true">·</span>
          <span className="af-credit">تصميم وتطوير <bdi>Mahmoud Negm</bdi> و<bdi>Mahmoud Abo Gazia</bdi></span>
        </footer>
      </div>
    </div>
  );
}

function Notify() {
  const [d, setD] = useState(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => Number(localStorage.getItem('zs_notif_seen') || 0));
  const box = React.useRef(null);
  useEffect(() => {
    let on = true;
    const load = () => api('/notifications').then(x => on && setD(x)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => { on = false; clearInterval(t); };
  }, []);
  useEffect(() => {
    const h = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);
  const total = d && d.counts ? (d.counts.messages || 0) + (d.counts.orders || 0) + (d.counts.chats || 0) + (d.counts.low_stock || 0) + (d.counts.reviews || 0) + (d.counts.stock_alerts || 0) : 0;
  useEffect(() => { if (open && total > seen) { setSeen(total); try { localStorage.setItem('zs_notif_seen', String(total)); } catch (_) {} } }, [open, total, seen]);
  const fresh = total - seen;
  return (
    <div className="notify" ref={box}>
      <button className="btn ghost sm bell" onClick={() => setOpen(o => !o)} aria-label="الإشعارات" aria-expanded={open}>
        <Icon n="mail" size={16} />{total > 0 && <span className={'nbadge' + (fresh > 0 ? ' hot' : '')}>{total}</span>}
      </button>
      {open && <div className="notifpanel">
        <div className="nphead">الإشعارات <span className="muted">{total}</span></div>
        {!d && <div className="empty">...</div>}
        {d && (d.orders || []).map(o => <NavLink key={'o' + o.id} to="/orders" className="npitem" onClick={() => setOpen(false)}>
          <b>طلب جديد {o.code}</b><span>{o.name} · {o.phone}</span><span className="muted">{Number(o.total).toLocaleString('en-US')} ج.م</span></NavLink>).slice(0, 4)}
        {d && (d.chats || []).map(c => <NavLink key={'c' + c.id} to="/chats" className="npitem" onClick={() => setOpen(false)}>
          <b>محادثة · {c.name}{c.admin_unread ? ` (${c.admin_unread})` : ''}</b><span>{(c.last_body || 'رسالة جديدة').slice(0, 70)}</span><span className="muted">{c.phone || ''}</span></NavLink>).slice(0, 4)}
        {d && (d.messages || []).map(m => <NavLink key={'m' + m.id} to="/messages" className="npitem" onClick={() => setOpen(false)}>
          <b>رسالة جديدة · {m.name}</b><span>{(m.body || '').slice(0, 70)}</span><span className="muted">{m.phone || ''}</span></NavLink>).slice(0, 4)}
        {d && (d.low_stock || []).map(x => <NavLink key={'ls' + x.id} to="/inventory" className="npitem" onClick={() => setOpen(false)}>
          <b>{x.stock <= 0 ? '⛔ خلص من المخزون' : '⚠️ مخزون بيقل'} · {x.name}</b><span>المتاح {x.stock} · حد التنبيه {x.min_stock}</span></NavLink>)}
        {d && (d.reviews || []).map(r => <NavLink key={'rv' + r.id} to="/reviews" className="npitem" onClick={() => setOpen(false)}>
          <b>تقييم جديد {r.rating}★ · {r.product_name || ''}</b><span>{String(r.body || '').slice(0, 70)}</span></NavLink>)}
        {d && (d.stock_alerts || []).map(a => <NavLink key={'sa' + a.id} to="/stock-alerts" className="npitem" onClick={() => setOpen(false)}>
          <b>عميل مستني توفر · {a.product_name || ''}</b><span>{a.phone}</span></NavLink>)}
        {d && !total && <div className="empty">لا توجد إشعارات جديدة — كل حاجة تمام ✅</div>}
        <div className="npfoot"><NavLink to="/chats" onClick={() => setOpen(false)}>المحادثات</NavLink><NavLink to="/messages" onClick={() => setOpen(false)}>الرسائل</NavLink><NavLink to="/orders" onClick={() => setOpen(false)}>الطلبات</NavLink></div>
      </div>}
    </div>
  );
}

function PasswordBtn() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: '', next: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    if (!f.current || f.next.length < 8) { setErr('اكتب كلمة المرور الحالية والجديدة (8 أحرف على الأقل)'); return; }
    setBusy(true);
    try { await api('/auth/password', { method: 'POST', body: f }); setOpen(false); setF({ current: '', next: '' }); toast('تم تغيير كلمة المرور'); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return <>
    <button className="btn ghost sm" onClick={() => { setErr(''); setOpen(true); }} aria-label="تغيير كلمة المرور" title="تغيير كلمة المرور"><Icon n="key" /></button>
    {open && <div className="modal-bg"><div className="modal" style={{ width: 'min(420px,100%)' }}><header><h3>تغيير كلمة المرور</h3><button className="btn ghost sm" onClick={() => setOpen(false)} aria-label="إغلاق"><Icon n="x" size={14} /></button></header>
      <div className="mb" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label className="sr-only" htmlFor="pw-current">كلمة المرور الحالية</label>
        <input id="pw-current" className="input" type="password" placeholder="كلمة المرور الحالية" autoComplete="current-password" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} />
        <label className="sr-only" htmlFor="pw-next">كلمة المرور الجديدة</label>
        <input id="pw-next" className="input" type="password" placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)" autoComplete="new-password" minLength={8} value={f.next} onChange={e => setF({ ...f, next: e.target.value })} />
        {err && <div className="err" role="alert">{err}</div>}</div>
      <footer><button className="btn" disabled={busy} onClick={save}>{busy ? '...' : 'حفظ'}</button></footer></div></div>}
  </>;
}


/* Global jump-to search: type a section/action name (or Ctrl+K) and Enter.
   Only lists destinations the current role may open. */
const JUMP_ACTIONS = [
  ['/products?new=1', 'منتج جديد', 'plus', 'إجراء سريع', 'products', 'اضافة منتج'],
  ['/offers?new=1', 'عرض جديد', 'tag', 'إجراء سريع', 'content', 'خصم عرض'],
  ['/offers?tab=coupons', 'الكوبونات', 'tag', 'إجراء سريع', 'content', 'كوبون خصم'],
  ['/offers?tab=ticker', 'شريط العروض المتحرك', 'zap', 'إجراء سريع', 'content', 'تيكر شريط متحرك اعلان'],
  ['/bulk-products', 'إضافة منتجات بالجملة', 'inbox', 'إجراء سريع', 'products', 'استيراد csv'],
  ['/analytics', 'تحليلات الموقع والزيارات', 'chart', 'إجراء سريع', 'reports', 'زيارات تحويل مبيعات'],
  ['/inventory', 'تنبيهات نقص المخزون', 'box', 'إجراء سريع', 'inventory', 'نواقص خلص مخزون'],
  ['/content', 'رفع فيديو عرض', 'image', 'إجراء سريع', 'content', 'فيديو بانر عرض'],
  ['/pos', 'نقطة البيع — فلترة براند وموديل', 'receipt', 'إجراء سريع', 'sales', 'بيع كاشير'], 
];
function JumpSearch({ me, items }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const box = React.useRef(null);
  const input = React.useRef(null);
  const navigate = useNavigate();
  const entries = [
    ...items.map(n => ({ to: '/' + n[0], label: n[1], icon: n[2], group: n[4] === 'main' ? 'الرئيسية' : n[4], kw: '' })),
    ...JUMP_ACTIONS.filter(a => allowed(me, a[4])).map(a => ({ to: a[0], label: a[1], icon: a[2], group: a[3], kw: a[5] })),
  ];
  const needle = q.trim();
  const hits = (needle ? entries.filter(e => (e.label + ' ' + e.kw + ' ' + e.group).includes(needle)) : entries).slice(0, 8);
  useEffect(() => { setSel(0); }, [q, open]);
  useEffect(() => {
    const h = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current && input.current.focus(); setOpen(true); }
    };
    const out = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    window.addEventListener('keydown', h);
    document.addEventListener('mousedown', out);
    return () => { window.removeEventListener('keydown', h); document.removeEventListener('mousedown', out); };
  }, []);
  const go = e => { if (!e) return; setOpen(false); setQ(''); navigate(e.to); };
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(x => Math.min(x + 1, hits.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(x => Math.max(x - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(hits[sel]); }
    else if (e.key === 'Escape') { setOpen(false); input.current && input.current.blur(); }
  };
  return (
    <div className="jump" ref={box}>
      <Icon n="search" size={15} />
      <input ref={input} className="jump-input" value={q} placeholder="انتقل إلى… (Ctrl+K)" aria-label="بحث سريع عن قسم" role="combobox" aria-expanded={open} aria-controls="jump-panel" aria-activedescendant={open && hits[sel] ? 'jump-' + sel : undefined}
        onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey} />
      {open && (
        <div className="jump-panel" id="jump-panel" role="listbox">
          {hits.length ? hits.map((e, i) => (
            <button key={e.to + e.label} id={'jump-' + i} type="button" role="option" aria-selected={i === sel}
              className={'jump-item' + (i === sel ? ' sel' : '')}
              onMouseEnter={() => setSel(i)} onClick={() => go(e)}>
              <span className="jump-icon"><Icon n={e.icon} size={16} /></span>
              <span className="jump-label">{e.label}</span>
              <span className="muted jump-group">{e.group}</span>
            </button>
          )) : <div className="empty" style={{ padding: 16 }}>لا توجد أقسام مطابقة لـ "{needle}"</div>}
        </div>
      )}
    </div>
  );
}
