import React, { useEffect, useState, useCallback } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import { api, setUnauthorizedHandler } from './api.js';
import { Toast } from './ui.jsx';
import { Dashboard, Customers, Suppliers, Expenses, Reports, Users, Settings, Backup, Logs, Content } from './pages.jsx';
import { POS, Sales, Products, Inventory, Purchases, Repairs, Orders, Messages } from './pages2.jsx';

const NAV = [
  ['', 'الرئيسية', '▦', null, 'main'],
  ['pos', 'نقطة البيع', '🧾', 'sales', 'المبيعات'],
  ['sales', 'الفواتير', '📄', 'sales', 'المبيعات'],
  ['orders', 'طلبات الموقع', '🛒', 'orders', 'المبيعات'],
  ['customers', 'العملاء', '👥', 'customers', 'المبيعات'],
  ['products', 'المنتجات', '📱', ['products', 'products_view'], 'المخزون'],
  ['inventory', 'المخزون و IMEI', '📦', 'inventory', 'المخزون'],
  ['suppliers', 'الموردون', '🚚', 'suppliers', 'المخزون'],
  ['purchases', 'المشتريات', '📥', 'purchases', 'المخزون'],
  ['repairs', 'الصيانة', '🔧', 'repairs', 'الخدمات'],
  ['expenses', 'المصروفات', '💸', 'expenses', 'المالية'],
  ['reports', 'التقارير', '📊', 'reports', 'المالية'],
  ['content', 'محتوى الموقع', '🖼️', 'content', 'الإدارة'],
  ['messages', 'الرسائل', '✉️', ['orders', 'content'], 'الإدارة'],
  ['users', 'المستخدمون', '🔐', 'users', 'الإدارة'],
  ['settings', 'الإعدادات والفروع', '⚙️', 'settings', 'الإدارة'],
  ['backup', 'النسخ الاحتياطي', '💾', 'backup', 'الإدارة'],
  ['logs', 'سجل العمليات', '🕘', 'logs', 'الإدارة'],
];

export default function App() {
  const [me, setMe] = useState(undefined);
  const [toast, setToast] = useState(null);
  const notify = useCallback((m, err) => { setToast({ m, err }); setTimeout(() => setToast(null), 2600); }, []);
  useEffect(() => { setUnauthorizedHandler(() => setMe(null)); api('/auth/me').then(setMe).catch(() => setMe(null)); }, []);
  if (me === undefined) return <div className="spinner" />;
  return <Toast.Provider value={notify}>{me ? <Shell me={me} onLogout={() => setMe(null)} /> : <Login onLogin={setMe} />}{toast && <div className={'toast' + (toast.err ? ' err' : '')}>{toast.m}</div>}</Toast.Provider>;
}

function Login({ onLogin }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => { e.preventDefault(); setBusy(true); setErr(''); try { onLogin(await api('/auth/login', { method: 'POST', body: f })); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <div className="login"><form className="card" onSubmit={submit}>
      <div className="logo" style={{ justifyContent: 'center' }}><span className="mark">Z</span><span><b>Z</b>.STORE</span></div>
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
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const items = NAV.filter(n => allowed(me, n[3]));
  const groups = [...new Set(items.map(n => n[4]))];
  const cur = items.find(n => (n[0] === '' ? pathname === '/' : pathname.startsWith('/' + n[0])));
  const logout = async () => { try { await api('/auth/logout', { method: 'POST' }); } catch (_) {} onLogout(); };
  const R = (p, el, perm) => <Route path={p} element={allowed(me, perm) ? el : <Navigate to="/" />} />;
  return (
    <div className="shell">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={'side' + (open ? ' open' : '')}>
        <div className="logo"><span className="mark">Z</span><span><b>Z</b>.STORE</span></div>
        {groups.map(g => <React.Fragment key={g}>{g !== 'main' && <div className="grp">{g}</div>}{items.filter(n => n[4] === g).map(n => <NavLink key={n[0]} to={'/' + n[0]} end={n[0] === ''}><span>{n[2]}</span>{n[1]}</NavLink>)}</React.Fragment>)}
      </aside>
      <div className="main">
        <div className="bar">
          <button className="btn ghost sm menu-btn" onClick={() => setOpen(true)} aria-label="القائمة">☰</button>
          <h1>{cur ? cur[1] : 'Z.STORE'}</h1>
          <span className="muted" style={{ fontSize: '.85rem' }}>{me.name} · <span className="badge ok">{me.role_label}</span></span>
          <PasswordBtn />
          <button className="btn ghost sm" onClick={logout}>خروج</button>
        </div>
        <div className="page">
          <Routes>
            <Route index element={<Dashboard me={me} />} />
            {R('pos', <POS me={me} />, 'sales')}{R('sales', <Sales me={me} />, 'sales')}{R('orders', <Orders />, 'orders')}
            {R('customers', <Customers me={me} />, 'customers')}{R('products', <Products me={me} />, ['products', 'products_view'])}
            {R('inventory', <Inventory />, 'inventory')}{R('suppliers', <Suppliers />, 'suppliers')}{R('purchases', <Purchases />, 'purchases')}
            {R('repairs', <Repairs />, 'repairs')}{R('expenses', <Expenses />, 'expenses')}{R('reports', <Reports />, 'reports')}
            {R('content', <Content />, 'content')}{R('messages', <Messages />, ['orders', 'content'])}{R('users', <Users me={me} />, 'users')}
            {R('settings', <Settings />, 'settings')}{R('backup', <Backup />, 'backup')}{R('logs', <Logs />, 'logs')}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </div>
      </div>
    </div>
  );
}

function PasswordBtn() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: '', next: '' });
  const [err, setErr] = useState('');
  const save = async () => { try { await api('/auth/password', { method: 'POST', body: f }); setOpen(false); setF({ current: '', next: '' }); alert('تم تغيير كلمة المرور'); } catch (e) { setErr(e.message); } };
  return <>
    <button className="btn ghost sm" onClick={() => { setErr(''); setOpen(true); }}>🔑</button>
    {open && <div className="modal-bg"><div className="modal" style={{ width: 'min(420px,100%)' }}><header><h3>تغيير كلمة المرور</h3><button className="btn ghost sm" onClick={() => setOpen(false)}>✕</button></header>
      <div className="mb" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input className="input" type="password" placeholder="كلمة المرور الحالية" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} />
        <input className="input" type="password" placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)" value={f.next} onChange={e => setF({ ...f, next: e.target.value })} />
        {err && <div className="err">{err}</div>}</div>
      <footer><button className="btn" onClick={save}>حفظ</button></footer></div></div>}
  </>;
}
