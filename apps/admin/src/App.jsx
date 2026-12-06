import React, { useEffect, useState, useCallback } from 'react';
import Icon from './icons.jsx';
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import { api, setUnauthorizedHandler } from './api.js';
import { Toast } from './ui.jsx';
import { Dashboard, Customers, Suppliers, Expenses, Reports, Users, Settings, Backup, Logs, Content, Analytics, Warranty } from './pages.jsx';
import { POS, Sales, Products, Inventory, Purchases, Repairs, Orders, Messages, Returns } from './pages2.jsx';
import { Chats } from './chat.jsx';

const NAV = [
  ['', 'الرئيسية', 'home', null, 'main'],
  ['pos', 'نقطة البيع', 'receipt', 'sales', 'المبيعات'],
  ['sales', 'الفواتير', 'file', 'sales', 'المبيعات'],
  ['orders', 'طلبات الموقع', 'cart', 'orders', 'المبيعات'],
  ['customers', 'العملاء', 'users', 'customers', 'المبيعات'],
  ['products', 'المنتجات', 'phone', ['products', 'products_view'], 'المخزون'],
  ['inventory', 'المخزون و IMEI', 'box', 'inventory', 'المخزون'],
  ['suppliers', 'الموردون', 'truck', 'suppliers', 'المخزون'],
  ['purchases', 'المشتريات', 'inbox', 'purchases', 'المخزون'],
  ['repairs', 'الصيانة', 'wrench', 'repairs', 'الخدمات'],
  ['warranty', 'الضمان', 'file', ['repairs', 'reports'], 'الخدمات'],
  ['returns', 'المرتجعات', 'receipt', ['sales', 'reports'], 'المبيعات'],
  ['expenses', 'المصروفات', 'wallet', 'expenses', 'المالية'],
  ['reports', 'التقارير', 'chart', 'reports', 'المالية'],
  ['analytics', 'تحليلات الموقع', 'chart', 'reports', 'المالية'],
  ['content', 'محتوى الموقع', 'image', 'content', 'الإدارة'],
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
  const notify = useCallback((m, err) => { setToast({ m, err }); setTimeout(() => setToast(null), 2600); }, []);
  useEffect(() => { setUnauthorizedHandler(() => setMe(null)); api('/auth/me').then(setMe).catch(() => setMe(null)); }, []);
  if (me === undefined) return <div className="spinner" />;
  return <Toast.Provider value={notify}>{me ? <Shell me={me} onLogout={() => setMe(null)} /> : <Login onLogin={setMe} />}{toast && <div className={'toast' + (toast.err ? ' err' : '')} role="status"><Icon n={toast.err ? 'x' : 'check'} size={15} />{toast.m}</div>}</Toast.Provider>;
}

function Login({ onLogin }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => { e.preventDefault(); setBusy(true); setErr(''); try { onLogin(await api('/auth/login', { method: 'POST', body: f })); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <div className="login"><form className="card" onSubmit={submit}>
      <div className="logo" style={{ justifyContent: 'center' }}><span className="wordmark"><b>Z</b>.STORE</span></div>
      <p className="muted" style={{ textAlign: 'center', margin: 0 }}>لوحة تحكم الإدارة</p>
      <input className="input" placeholder="اسم المستخدم" autoComplete="username" dir="ltr" value={f.username} onChange={e => setF({ ...f, username: e.target.value })} required autoFocus />
      <input className="input" type="password" placeholder="كلمة المرور" autoComplete="current-password" dir="ltr" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} required />
      {err && <div className="err">{err}</div>}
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
  useEffect(() => { let on = true; const load = () => api('/notifications').then(d => on && setBadges(d.counts || {})).catch(() => {}); load(); const t = setInterval(load, 45000); return () => { on = false; clearInterval(t); }; }, [pathname]);
  const items = NAV.filter(n => allowed(me, n[3]));
  const groups = [...new Set(items.map(n => n[4]))];
  const cur = items.find(n => (n[0] === '' ? pathname === '/' : pathname.startsWith('/' + n[0])));
  const logout = async () => { try { await api('/auth/logout', { method: 'POST' }); } catch (_) {} onLogout(); };
  const R = (p, el, perm) => <Route path={p} element={allowed(me, perm) ? el : <Navigate to="/" />} />;
  return (
    <div className="shell">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={'side' + (open ? ' open' : '')}>
        <div className="logo"><span className="wordmark"><b>Z</b>.STORE</span></div>
        {groups.map(g => <React.Fragment key={g}>{g !== 'main' && <div className="grp">{g}</div>}{items.filter(n => n[4] === g).map(n => <NavLink key={n[0]} to={'/' + n[0]} end={n[0] === ''}><span><Icon n={n[2]} /></span>{n[1]}{n[0] === 'chats' && badges.chats > 0 && <b className="navbadge">{badges.chats}</b>}{n[0] === 'messages' && badges.messages > 0 && <b className="navbadge">{badges.messages}</b>}</NavLink>)}</React.Fragment>)}
      </aside>
      <div className="main">
        <div className="bar">
          <button className="btn ghost sm menu-btn" onClick={() => setOpen(true)} aria-label="القائمة"><Icon n="menu" /></button>
          <h1>{cur ? cur[1] : 'Z.STORE'}</h1>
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
            {R('inventory', <Inventory />, 'inventory')}{R('suppliers', <Suppliers />, 'suppliers')}{R('purchases', <Purchases />, 'purchases')}
            {R('repairs', <Repairs />, 'repairs')}{R('warranty', <Warranty />, ['repairs', 'reports'])}{R('returns', <Returns me={me} />, ['sales', 'reports'])}{R('expenses', <Expenses />, 'expenses')}{R('reports', <Reports />, 'reports')}{R('analytics', <Analytics />, 'reports')}
            {R('content', <Content />, 'content')}{R('chats', <Chats />, ['orders', 'content'])}{R('messages', <Messages />, ['orders', 'content'])}{R('users', <Users me={me} />, 'users')}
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
  const total = d ? d.counts.messages + d.counts.orders + (d.counts.chats || 0) : 0;
  useEffect(() => { if (total > seen) { try { localStorage.setItem('zs_notif_seen', String(total)); } catch (_) {} } }, [total]);
  const fresh = total - seen;
  return (
    <div className="notify" ref={box}>
      <button className="btn ghost sm bell" onClick={() => setOpen(o => !o)} aria-label="الإشعارات">
        <Icon n="mail" size={16} />{total > 0 && <span className={'nbadge' + (fresh > 0 ? ' hot' : '')}>{total}</span>}
      </button>
      {open && <div className="notifpanel">
        <div className="nphead">الإشعارات <span className="muted">{total}</span></div>
        {!d && <div className="empty">...</div>}
        {d && d.orders.map(o => <NavLink key={'o' + o.id} to="/orders" className="npitem" onClick={() => setOpen(false)}>
          <b>طلب جديد {o.code}</b><span>{o.name} · {o.phone}</span><span className="muted">{Number(o.total).toLocaleString('en-US')} ج.م</span></NavLink>).slice(0, 4)}
        {d && (d.chats || []).map(c => <NavLink key={'c' + c.id} to="/chats" className="npitem" onClick={() => setOpen(false)}>
          <b>محادثة · {c.name}{c.admin_unread ? ` (${c.admin_unread})` : ''}</b><span>{(c.last_body || 'رسالة جديدة').slice(0, 70)}</span><span className="muted">{c.phone || ''}</span></NavLink>).slice(0, 4)}
        {d && d.messages.map(m => <NavLink key={'m' + m.id} to="/messages" className="npitem" onClick={() => setOpen(false)}>
          <b>رسالة جديدة · {m.name}</b><span>{(m.body || '').slice(0, 70)}</span><span className="muted">{m.phone || ''}</span></NavLink>).slice(0, 4)}
        {d && !total && <div className="empty">لا توجد إشعارات جديدة</div>}
        <div className="npfoot"><NavLink to="/chats" onClick={() => setOpen(false)}>المحادثات</NavLink><NavLink to="/messages" onClick={() => setOpen(false)}>الرسائل</NavLink><NavLink to="/orders" onClick={() => setOpen(false)}>الطلبات</NavLink></div>
      </div>}
    </div>
  );
}

function PasswordBtn() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: '', next: '' });
  const [err, setErr] = useState('');
  const save = async () => { try { await api('/auth/password', { method: 'POST', body: f }); setOpen(false); setF({ current: '', next: '' }); alert('تم تغيير كلمة المرور'); } catch (e) { setErr(e.message); } };
  return <>
    <button className="btn ghost sm" onClick={() => { setErr(''); setOpen(true); }}><Icon n="key" /></button>
    {open && <div className="modal-bg"><div className="modal" style={{ width: 'min(420px,100%)' }}><header><h3>تغيير كلمة المرور</h3><button className="btn ghost sm" onClick={() => setOpen(false)}><Icon n="x" size={14} /></button></header>
      <div className="mb" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input className="input" type="password" placeholder="كلمة المرور الحالية" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} />
        <input className="input" type="password" placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)" value={f.next} onChange={e => setF({ ...f, next: e.target.value })} />
        {err && <div className="err">{err}</div>}</div>
      <footer><button className="btn" onClick={save}>حفظ</button></footer></div></div>}
  </>;
}

