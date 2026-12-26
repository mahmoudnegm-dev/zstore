import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from './icons.jsx';
import { api, money, dt, today, monthStart } from './api.js';
import { useLoad, useDebounced, Table, Modal, Field, CrudPage, useToast, useConfirm, EmptyState, DateField } from './ui.jsx';
import { TickerSettings } from './pages3.jsx';

const Stat = ({ l, v, c, sub }) => <div className="card stat"><div className="l">{l}</div><div className="v" style={c ? { color: `var(--${c})` } : undefined}>{v}</div>{sub && <div className="muted" style={{ fontSize: '.8rem' }}>{sub}</div>}</div>;

const canDo = (me, p) => !!me && (me.perms.includes('*') || (Array.isArray(p) ? p : [p]).some(x => me.perms.includes(x)));

export function Dashboard({ me }) {
  const [d, reload, err] = useLoad('/dashboard');
  const navigate = useNavigate();
  if (err) return <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>;
  if (!d) return <div className="spinner" />;
  const full = !!d.month;
  const week = d.week || []; // dashboard blocks are permission-scoped server-side
  const max = Math.max(1, ...week.map(w => w.revenue));
  /* One-tap shortcuts to the daily jobs; ?new=1 opens the add form directly. */
  const quick = [
    ['/pos', 'receipt', 'نقطة البيع', 'بيع جديد', 'sales'],
    ['/products?new=1', 'plus', 'منتج جديد', 'إضافة منتج', 'products'],
    ['/bulk-products', 'inbox', 'إضافة بالجملة', 'استيراد منتجات', 'products'],
    ['/offers?new=1', 'tag', 'عرض جديد', 'خصم أو كوبون', 'content'],
    ['/orders', 'cart', 'طلبات الموقع', d.pending_orders ? `${d.pending_orders} طلب جديد` : 'لا طلبات جديدة', 'orders'],
    ['/offers?tab=ticker', 'zap', 'شريط العروض', 'الشريط المتحرك', 'content'],
    ['/analytics', 'chart', 'تحليلات الموقع', 'زيارات وتحويل حقيقي', 'reports'],
    ['/content', 'image', 'فيديو / بانر عرض', 'محتوى الموقع', 'content'],
    ['/inventory', 'box', 'تنبيهات المخزون', d.low_stock ? `${d.low_stock} منتج بيقل` : 'المخزون تمام', 'inventory'],
    ['/settings', 'settings', 'إعدادات الموقع', 'تواصل وتوصيل ودفع', 'settings'],
  ].filter(a => canDo(me, a[4]));
  return <>
    {quick.length > 0 && (
      <div className="quick-actions" aria-label="إجراءات سريعة">
        {quick.map(([to, icon, label, sub]) => (
          <Link key={to + label} to={to} className="quick-action">
            <span className="qa-icon"><Icon n={icon} size={20} /></span>
            <span className="qa-text"><b>{label}</b><span className="muted">{sub}</span></span>
          </Link>
        ))}
      </div>
    )}
    <div className="stats">
      {d.today && <Stat l="مبيعات اليوم" v={money(d.today.sales_revenue)} c="gold" sub={`${d.today.sales_count} فاتورة`} />}
      {full && d.today && <Stat l="ربح اليوم" v={d.today.profit_incomplete ? '—' : money(d.today.net_profit)} sub={d.today.profit_incomplete ? `${d.today.items_without_cost} بند من غير تكلفة` : undefined} />}
      {full && <Stat l="مبيعات الشهر" v={money(d.month.sales_revenue)} sub={`${d.month.sales_count} فاتورة`} />}
      {full && <Stat l="صافي ربح الشهر" v={d.month.profit_incomplete ? '—' : money(d.month.net_profit)} c="gold" sub={d.month.profit_incomplete ? `${d.month.items_without_cost} بند من غير تكلفة` : `مصروفات ${money(d.month.expenses)}`} />}
      {d.pending_orders !== undefined && <Stat l="طلبات جديدة" v={d.pending_orders} c={d.pending_orders ? 'warn' : undefined} />}
      {d.open_repairs !== undefined && <Stat l="صيانة مفتوحة" v={d.open_repairs} />}
      {d.low_stock !== undefined && <Stat l="نقص مخزون" v={d.low_stock} c={d.low_stock ? 'danger' : undefined} />}
      {d.customer_debts !== undefined && <Stat l="مديونيات العملاء" v={money(d.customer_debts)} />}
      {d.supplier_dues !== undefined && <Stat l="مستحقات الموردين" v={money(d.supplier_dues)} />}
      {d.stock_value != null && <Stat l="قيمة المخزون (تكلفة)" v={money(d.stock_value)} />}
    </div>
    {d.repair_open && <div className="card" style={{ padding: 16, marginBottom: 16 }}>
      <h4 style={{ margin: '0 0 10px' }}>الصيانة الآن</h4>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        {[['received', 'تم الاستلام'], ['diagnosing', 'قيد الفحص'], ['waiting_parts', 'بانتظار قطع'], ['repairing', 'جاري الإصلاح'], ['ready', 'جاهز للتسليم']].map(([k, l]) => <span key={k} className={'badge ' + (k === 'ready' ? 'ok' : '')}>{l}: {((d.repair_board || []).find(x => x.status === k) || { n: 0 }).n}</span>)}
      </div>
      {d.repair_open.length === 0 ? <div className="muted">لا توجد أجهزة في الصيانة الآن</div> : <Table rows={d.repair_open} cols={[{ h: 'رقم الخدمة', r: r => <bdi>{r.code}</bdi> }, { h: 'العميل', k: 'customer_name' }, { h: 'الجهاز', k: 'device' }, { h: 'الحالة', r: r => ({ received: 'تم الاستلام', diagnosing: 'قيد الفحص', waiting_parts: 'بانتظار قطع', repairing: 'جاري الإصلاح', ready: 'جاهز للتسليم' })[r.status] || r.status }]} onRow={() => navigate('/repairs')} />}
    </div>}
    <div className="grid2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 16 }}>
      {d.week && <div className="card"><h3 style={{ margin: '14px 16px 0' }}>مبيعات آخر 7 أيام</h3>
        <div className="chart" style={{ paddingBottom: 30 }}>{week.length ? week.map(w => <div key={w.day} className="b" title={money(w.revenue)} style={{ height: (w.revenue / max * 100) + '%' }}><span>{w.day.slice(5)}</span></div>) : <EmptyState icon="chart" title="لا توجد مبيعات في آخر 7 أيام" hint="ابدأ أول عملية بيع من نقطة البيع" />}</div></div>}
      {d.low_items && <div className="card" style={{ padding: 16 }}><h3 style={{ marginTop: 0 }}>نقص المخزون</h3>{(d.low_items || []).length ? d.low_items.map(i => <div key={i.id} className="sum"><span>{i.name}</span><span className="badge bad">{i.stock} / {i.min_stock}</span></div>) : <EmptyState icon="box" title="كل شيء متوفر" hint="لا منتجات تحت حد التنبيه" />}</div>}
      {d.recent_sales && <div className="card" style={{ padding: 16 }}><h3 style={{ marginTop: 0 }}>آخر الفواتير</h3>{(d.recent_sales || []).map(s => <div key={s.id} className="sum"><span>{s.invoice_no} <span className="muted">{s.customer_name || 'عميل نقدي'}</span></span><b>{money(s.total)}</b></div>)}{!(d.recent_sales || []).length && <EmptyState icon="receipt" title="لا توجد فواتير بعد" hint="ستظهر هنا آخر عمليات البيع" />}</div>}
    </div>
  </>;
}

export function Customers({ me }) {
  const [hist, setHist] = useState(null);
  const [pay, setPay] = useState(null);
  const toast = useToast();
  const open = async c => { try { setHist({ c, ...(await api(`/customers/${c.id}/history`)) }); } catch (e) { toast(e.message, true); } };
  const doPay = async reload => { const amt = Number(pay.amount); if (!(amt > 0)) return toast('اكتب مبلغاً أكبر من صفر', true); try { const r = await api(`/customers/${pay.id}/payment`, { method: 'POST', body: { amount: amt } }); toast('تم تسجيل ' + money(r.applied)); setPay(null); reload && reload(); } catch (e) { toast(e.message, true); } };
  return <>
    <CrudPage path="customers" title="عميل" defaults={{}} columns={[{ h: 'الاسم', k: 'name' }, { h: 'الهاتف', r: r => <bdi>{r.phone}</bdi> }, { h: 'العنوان', k: 'address' }, { h: 'المديونية', num: true, r: r => r.balance > 0 ? <span className="badge bad">{money(r.balance)}</span> : '—' }]}
      fields={[{ k: 'name', l: 'الاسم' }, { k: 'phone', l: 'الهاتف', ltr: true }, { k: 'address', l: 'العنوان', full: true }, { k: 'notes', l: 'ملاحظات', t: 'textarea' }]}
      rowActions={(r, reload) => <><button className="btn ghost sm" onClick={() => open(r)}>السجل</button>{r.balance > 0 && <button className="btn sm" onClick={() => setPay({ id: r.id, name: r.name, amount: r.balance, reload })}>تحصيل</button>}</>} />
    {hist && <Modal title={`سجل ${hist.c.name}`} wide onClose={() => setHist(null)}>
      <h4>المشتريات</h4><Table cols={[{ h: 'الفاتورة', k: 'invoice_no' }, { h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'الإجمالي', num: true, r: r => money(r.total) }, { h: 'المدفوع', num: true, r: r => money(r.paid) }, { h: 'الحالة', r: r => r.status === 'void' ? <span className="badge bad">ملغاة</span> : <span className="badge ok">مكتملة</span> }]} rows={hist.sales || []} />
      <h4>الدفعات</h4><Table cols={[{ h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'المبلغ', num: true, r: r => money(r.amount) }, { h: 'الطريقة', k: 'method' }]} rows={hist.payments || []} />
      <h4>طلبات الموقع</h4><Table cols={[{ h: 'الكود', k: 'code' }, { h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'الإجمالي', num: true, r: r => money(r.total) }, { h: 'الحالة', k: 'status' }]} rows={hist.orders || []} />
      <h4>الصيانة</h4><Table cols={[{ h: 'الكود', k: 'code' }, { h: 'الجهاز', k: 'device' }, { h: 'الحالة', k: 'status' }]} rows={hist.repairs || []} />
    </Modal>}
    {pay && <Modal title={`تحصيل من ${pay.name}`} onClose={() => setPay(null)} footer={<button className="btn" onClick={() => doPay(pay.reload)}>تأكيد</button>}><Field label="المبلغ"><input className="input" type="number" min="0" step="any" value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} /></Field></Modal>}
  </>;
}

export function Suppliers() {
  const [pay, setPay] = useState(null);
  const toast = useToast();
  const doPay = async () => { const amt = Number(pay.amount); if (!(amt > 0)) return toast('اكتب مبلغاً أكبر من صفر', true); try { const r = await api(`/suppliers/${pay.id}/payment`, { method: 'POST', body: { amount: amt } }); toast('تم تسجيل ' + money(r.applied)); const rl = pay.reload; setPay(null); rl && rl(); } catch (e) { toast(e.message, true); } };
  return <>
    <CrudPage path="suppliers" title="مورد" columns={[{ h: 'الاسم', k: 'name' }, { h: 'الهاتف', r: r => <bdi>{r.phone}</bdi> }, { h: 'المستحق له', num: true, r: r => r.balance > 0 ? <span className="badge warn">{money(r.balance)}</span> : '—' }]}
      fields={[{ k: 'name', l: 'الاسم' }, { k: 'phone', l: 'الهاتف', ltr: true }, { k: 'address', l: 'العنوان', full: true }, { k: 'notes', l: 'ملاحظات', t: 'textarea' }]}
      rowActions={(r, reload) => r.balance > 0 && <button className="btn sm" onClick={() => setPay({ id: r.id, name: r.name, amount: r.balance, reload })}>سداد</button>} />
    {pay && <Modal title={`سداد للمورد ${pay.name}`} onClose={() => setPay(null)} footer={<button className="btn" onClick={doPay}>تأكيد</button>}><Field label="المبلغ"><input className="input" type="number" min="0" step="any" value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} /></Field></Modal>}
  </>;
}

export function Expenses() {
  return <CrudPage path="expenses" title="مصروف" search defaults={{ date: today() }}
    columns={[{ h: 'التاريخ', k: 'date' }, { h: 'التصنيف', k: 'category' }, { h: 'المبلغ', num: true, r: r => money(r.amount) }, { h: 'ملاحظة', k: 'note' }]}
    fields={[{ k: 'date', l: 'التاريخ', t: 'date' }, { k: 'category', l: 'التصنيف (إيجار، كهرباء، رواتب...)' }, { k: 'amount', l: 'المبلغ', t: 'number' }, { k: 'note', l: 'ملاحظة', t: 'textarea' }]} />;
}

export function Reports() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [group, setGroup] = useState('day');
  const qs = `from=${from}&to=${to}`;
  const [s, reloadS, errS] = useLoad(`/reports/summary?${qs}`);
  const [series, , errSeries] = useLoad(`/reports/series?${qs}&group=${group}`);
  const [top] = useLoad(`/reports/top-products?${qs}`);
  const [exp] = useLoad(`/reports/expenses?${qs}`);
  const [debts] = useLoad('/reports/debts');
  const [moves] = useLoad(`/inventory/moves?${qs}`);
  const max = Math.max(1, ...(series || []).map(x => x.revenue));
  return <>
    {/* Print/PDF: window.print with the print stylesheet in admin.css —
        choose "Save as PDF" in the print dialog. CSV export stays below. */}
    <div className="print-only print-head">
      <h2>Z.STORE — تقرير المبيعات والأرباح</h2>
      <p>الفترة: من {from} إلى {to} · التجميع: {group === 'day' ? 'يومي' : 'شهري'} · أُنشئ في {new Date().toLocaleString('ar-EG')}</p>
    </div>
    <div className="tools noprint"><Field label="من"><DateField type="date" value={from} onChange={v => setFrom(v)} /></Field><Field label="إلى"><DateField type="date" value={to} onChange={v => setTo(v)} /></Field>
      <Field label="التجميع"><select className="input" value={group} onChange={e => setGroup(e.target.value)}><option value="day">يومي</option><option value="month">شهري</option></select></Field>
      <button className="btn noprint" onClick={() => window.print()}><Icon n="printer" size={16} /> طباعة / حفظ PDF</button></div>
    <div className="tools noprint" style={{ alignItems: 'center' }}>
      <span className="muted" style={{ fontWeight: 700 }}>تصدير CSV:</span>
      {[['sales', 'المبيعات'], ['products', 'المنتجات'], ['orders', 'الطلبات'], ['customers', 'العملاء']].map(([t, l]) =>
        <a key={t} className="btn ghost sm" href={`/api/reports/export.csv?type=${t}`} download={`zstore-${t}.csv`}>{l}</a>)}
    </div>
    {(errS || errSeries) && <div className="err" role="alert">{errS || errSeries} <button className="btn ghost sm" onClick={reloadS}>إعادة المحاولة</button></div>}
    {from && to && from > to && <div className="err" role="alert">تاريخ البداية بعد تاريخ النهاية</div>}
    {s && <div className="stats"><Stat l="إيراد المبيعات" v={money(s.sales_revenue)} c="gold" sub={`${s.sales_count} فاتورة`} /><Stat l="تكلفة البضاعة" v={s.profit_incomplete ? '—' : money(s.sales_cogs)} /><Stat l="ربح المبيعات" v={s.profit_incomplete ? '—' : money(s.sales_profit)} /><Stat l="ربح الصيانة" v={money(s.repairs_profit)} sub={`${s.repairs_count} جهاز`} /><Stat l="المصروفات" v={money(s.expenses)} c="danger" /><Stat l="صافي الربح" v={s.profit_incomplete ? '—' : money(s.net_profit)} c="gold" /></div>}
    {s && s.profit_incomplete && <p className="muted" style={{ margin: '10px 0 0' }}>{s.items_without_cost} بند بيع من غير تكلفة مسجلة — الأرباح مش بتتحسب لحد ما تدخل سعر التكلفة من صفحة المنتجات.</p>}
    <div className="card"><h3 style={{ margin: '14px 16px 0' }}>المبيعات</h3><div className="chart" style={{ paddingBottom: 30, overflowX: 'auto' }}>{(series || []).map(x => <div key={x.period} className="b" title={`${x.period}: ${money(x.revenue)}`} style={{ height: (x.revenue / max * 100) + '%', minWidth: 22 }}><span>{x.period.slice(group === 'day' ? 5 : 2)}</span></div>)}{series && !series.length && <span className="muted">لا توجد بيانات</span>}</div></div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16 }}>
      <div><h3>الأكثر مبيعاً</h3><Table rows={top} cols={[{ h: 'المنتج', k: 'name' }, { h: 'الكمية', num: true, k: 'qty' }, { h: 'الإيراد', num: true, r: r => money(r.revenue) }, { h: 'الربح', num: true, r: r => money(r.profit) }]} /></div>
      <div><h3>المصروفات حسب التصنيف</h3><Table rows={exp} cols={[{ h: 'التصنيف', k: 'category' }, { h: 'العدد', num: true, k: 'n' }, { h: 'الإجمالي', num: true, r: r => money(r.total) }]} /></div>
      <div><h3>مديونيات العملاء</h3><Table rows={debts ? (debts.customers || []) : null} cols={[{ h: 'العميل', k: 'name' }, { h: 'الهاتف', r: r => <bdi>{r.phone}</bdi> }, { h: 'المتبقي', num: true, r: r => money(r.balance) }]} /></div>
      <div><h3>مستحقات الموردين</h3><Table rows={debts ? (debts.suppliers || []) : null} cols={[{ h: 'المورد', k: 'name' }, { h: 'المتبقي', num: true, r: r => money(r.balance) }]} /></div>
    </div>
    <div><h3>حركة المخزون</h3><Table rows={moves} cols={[{ h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'المنتج', k: 'product_name' }, { h: 'النوع', k: 'type' }, { h: 'الكمية', num: true, k: 'qty' }, { h: 'المرجع', k: 'ref' }, { h: 'بواسطة', k: 'user_name' }]} /></div>
  </>;
}

const ROLES = [['admin', 'مدير النظام'], ['manager', 'مدير المحل'], ['cashier', 'كاشير'], ['technician', 'فني صيانة']];
export function Users({ me }) {
  return <>
    <div className="card" style={{ padding: 14 }}><b>الصلاحيات:</b> <span className="muted">مدير النظام: كل شيء · مدير المحل: كل العمليات والتقارير والتكلفة ما عدا المستخدمين والإعدادات والنسخ · كاشير: البيع والعملاء والطلبات · فني: الصيانة فقط.</span></div>
    <CrudPage path="users" title="مستخدم" search={false} defaults={{ role: 'cashier', active: 1 }}
      columns={[{ h: 'المستخدم', r: r => <bdi>{r.username}</bdi> }, { h: 'الاسم', k: 'name' }, { h: 'الدور', r: r => (ROLES.find(x => x[0] === r.role) || [])[1] }, { h: 'الحالة', r: r => r.active ? <span className="badge ok">نشط</span> : <span className="badge bad">موقوف</span> }]}
      fields={[{ k: 'username', l: 'اسم المستخدم', ltr: true, hide: f => !!f.id }, { k: 'name', l: 'الاسم' }, { k: 'role', l: 'الدور', t: 'select', opts: ROLES }, { k: 'password', l: 'كلمة المرور (8+ أحرف)، اتركها فارغة بدون تغيير', t: 'password' }, { k: 'active', l: 'الحالة', t: 'check', text: 'نشط' }]}
      canEdit canDelete={false} />
  </>;
}

export function Settings() {
  const [s, reload, err] = useLoad('/settings');
  const [form, setForm] = useState(null);
  const toast = useToast();
  React.useEffect(() => { if (s) setForm({ ...s, payment_methods: Array.isArray(s.payment_methods) ? s.payment_methods.join('\n') : String(s.payment_methods || '') }); }, [s]);
  if (err) return <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>;
  if (!form) return <div className="spinner" />;
  /* Ticker keys have their own card/save below — strip them here so a stale
     form copy can never overwrite a just-saved ticker. */
  const save = async () => { const cap = form.pos_cashier_max_discount_percent === '' || form.pos_cashier_max_discount_percent == null ? NaN : Number(form.pos_cashier_max_discount_percent); if (!Number.isFinite(cap) || cap < 0 || cap > 100) return toast('حد خصم الكاشير نسبة بين 0 و100', true); try { const { ticker_enabled, ticker_items, ticker_speed, ticker, loyalty, branches, ...rest } = form; await api('/settings', { method: 'PUT', body: { ...rest, payment_methods: form.payment_methods.split('\n').map(x => x.trim()).filter(Boolean) } }); toast('تم حفظ الإعدادات بنجاح — ظهرت في الموقع فوراً'); reload(); } catch (e) { toast(e.message, true); } };
  const F = (k, l, t) => <Field label={l} full={t === 'textarea'}>{t === 'textarea' ? <textarea className="input" rows={3} value={form[k] || ''} onChange={e => setForm({ ...form, [k]: e.target.value })} /> : <input className="input" value={form[k] || ''} onChange={e => setForm({ ...form, [k]: e.target.value })} />}</Field>;
  return <>
    <div className="card" style={{ padding: 18 }}><h3 style={{ marginTop: 0 }}>إعدادات المحل</h3>
      <div className="fgrid">{F('shop_name', 'اسم المحل')}{F('tagline', 'الشعار النصي')}{F('phone', 'الهاتف')}{F('whatsapp', 'واتساب (بصيغة دولية 2010...)')}{F('address', 'العنوان')}{F('hours', 'ساعات العمل')}{F('currency', 'العملة')}{F('facebook', 'فيسبوك')}{F('instagram', 'انستجرام')}{F('tiktok', 'تيك توك')}
        <Field label="طرق الدفع (واحدة في كل سطر)" full><textarea className="input" rows={4} value={form.payment_methods} onChange={e => setForm({ ...form, payment_methods: e.target.value })} /></Field>
        {F('seo_title', 'عنوان الموقع في جوجل (SEO)')}{F('seo_description', 'وصف الموقع في جوجل', 'textarea')}<Field label="حد تنبيه نقص المخزون (تنبيه عند الوصول لهذا العدد أو أقل)"><input className="input" type="number" min="0" max="100" dir="ltr" value={form.low_stock_threshold ?? '2'} onChange={e => setForm({ ...form, low_stock_threshold: e.target.value })} /></Field><Field label="رسوم التوصيل (ج.م)"><input className="input" type="number" step="any" min="0" dir="ltr" value={form.delivery_fee ?? '0'} onChange={e => setForm({ ...form, delivery_fee: e.target.value })} /></Field><Field label="توصيل مجاني فوق (ج.م، 0 = إيقاف)"><input className="input" type="number" step="any" min="0" dir="ltr" value={form.free_delivery_over ?? '0'} onChange={e => setForm({ ...form, free_delivery_over: e.target.value })} /></Field>{F('warranty_policy', 'سياسة الضمان', 'textarea')}{F('repair_info', 'نص صفحة الصيانة', 'textarea')}{F('footer_text', 'نص الفوتر')}{F('invoice_footer', 'تذييل الفاتورة')}
        <Field label="استبدال نقاط الولاء عند الشراء"><select className="input" value={form.loyalty_redeem_enabled ?? '1'} onChange={e => setForm({ ...form, loyalty_redeem_enabled: e.target.value })}><option value="1">مفعّل</option><option value="0">موقوف</option></select></Field>
        <Field label="قيمة النقطة عند الاستبدال (ج.م)"><input className="input" type="number" step="any" min="0" dir="ltr" value={form.loyalty_point_value ?? '1'} onChange={e => setForm({ ...form, loyalty_point_value: e.target.value })} /></Field>
        <Field label="الحد الأقصى للاستبدال (% من قيمة الطلب بعد العروض)"><input className="input" type="number" step="any" min="0" max="100" dir="ltr" value={form.loyalty_max_redeem_percent ?? '20'} onChange={e => setForm({ ...form, loyalty_max_redeem_percent: e.target.value })} /></Field>
        <Field label="أقصى خصم للكاشير في نقطة البيع (% من إجمالي الأسعار)"><input className="input" type="number" step="any" min="0" max="100" dir="ltr" value={form.pos_cashier_max_discount_percent ?? 10} onChange={e => setForm({ ...form, pos_cashier_max_discount_percent: e.target.value })} /></Field>
      </div>
      <p className="muted" style={{ fontSize: '.85rem' }}>حد خصم الكاشير: أقصى خصم فعلي (خصم الفاتورة + أي تخفيض عن سعر القائمة) يقدر الكاشير يعمله في نقطة البيع، والمدير/مدير المحل من غير حد. 100 تعني إلغاء الحد، و0 تعني ممنوع أي خصم من الكاشير. الإعداد ده للمدير فقط.</p>
      <p className="muted" style={{ fontSize: '.85rem' }}>نقاط الولاء: العميل المسجّل يكسب نقطة لكل 100 ج.م من إجمالي طلبه، ويقدر يستبدل نقاطه خصماً عند الشراء بالقيمة والحد الأقصى اللي فوق.</p>
      <div style={{ marginTop: 14 }}><button className="btn" onClick={save}>حفظ الإعدادات</button></div></div>
    <TickerSettings />
    <h3>الفروع</h3>
    <CrudPage path="branches" title="فرع" search={false} defaults={{ active: 1 }} columns={[{ h: 'الاسم', k: 'name' }, { h: 'العنوان', k: 'address' }, { h: 'الهاتف', r: r => <bdi>{r.phone}</bdi> }, { h: 'الحالة', r: r => r.active ? <span className="badge ok">نشط</span> : <span className="badge">موقوف</span> }]}
      fields={[{ k: 'name', l: 'اسم الفرع' }, { k: 'address', l: 'العنوان' }, { k: 'phone', l: 'الهاتف', ltr: true }, { k: 'hours', l: 'المواعيد' }, { k: 'map_url', l: 'رابط الخريطة', ltr: true, full: true }, { k: 'active', l: 'الحالة', t: 'check', text: 'نشط' }]} />
  </>;
}

export function Content() {
  const [tab, setTab] = useState('banners');
  return <>
    <div className="tools">{[['banners', 'البنرات والعروض'], ['pages', 'الصفحات'], ['categories', 'الأقسام']].map(([k, l]) => <button key={k} className={'btn ' + (tab === k ? '' : 'ghost')} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'banners' && <CrudPage key="b" path="banners" title="بنر" search={false} defaults={{ kind: 'hero', active: 1, sort: 0 }}
      columns={[{ h: 'النوع / مكان الظهور', r: r => ({ hero: 'سلايدر رئيسي', offer: 'عرض', promo: 'بانر صغير', 'home-video': 'فيديو عرض — الرئيسية', 'offers-video': 'فيديو عرض — صفحة العروض', 'about-video': 'فيديو — قسم صاحب المحل' })[r.kind] || r.kind }, { h: 'فيديو', r: r => r.video ? '🎬' : '—' }, { h: 'العنوان', k: 'title' }, { h: 'الرابط', r: r => <bdi>{r.link}</bdi> }, { h: 'ترتيب', k: 'sort' }, { h: 'الحالة', r: r => r.active ? <span className="badge ok">ظاهر</span> : <span className="badge">مخفي</span> }]}
      fields={[{ k: 'kind', l: 'النوع / مكان الظهور', t: 'select', opts: [['hero', 'سلايدر رئيسي'], ['offer', 'عرض'], ['promo', 'بانر صغير'], ['home-video', 'فيديو عرض — الصفحة الرئيسية'], ['offers-video', 'فيديو عرض — صفحة العروض'], ['about-video', 'فيديو — قسم صاحب المحل']] }, { k: 'title', l: 'العنوان' }, { k: 'subtitle', l: 'نص فرعي', full: true }, { k: 'button_text', l: 'نص الزر' }, { k: 'link', l: 'الرابط (مثال: /products?offers=1)', ltr: true }, { k: 'sort', l: 'الترتيب', t: 'number' }, { k: 'image', l: 'الصورة / الغلاف (poster)', t: 'image' }, { k: 'video', l: 'فيديو العرض: ارفع MP4/WebM حتى 5MB أو الصق رابط فيديو مباشر', t: 'video', full: true }, { k: 'active', l: 'الحالة', t: 'check', text: 'ظاهر' }]} />}
    {tab === 'pages' && <CrudPage key="p" path="pages" title="صفحة" search={false} defaults={{ active: 1 }}
      columns={[{ h: 'العنوان', k: 'title' }, { h: 'الرابط', r: r => <bdi>/page/{r.slug}</bdi> }, { h: 'الحالة', r: r => r.active ? <span className="badge ok">ظاهرة</span> : <span className="badge">مخفية</span> }]}
      fields={[{ k: 'title', l: 'العنوان' }, { k: 'slug', l: 'الرابط (إنجليزي)', ltr: true }, { k: 'content', l: 'المحتوى', t: 'textarea', rows: 10 }, { k: 'active', l: 'الحالة', t: 'check', text: 'ظاهرة' }]} />}
    {tab === 'categories' && <CrudPage key="c" path="categories" title="قسم" search={false} defaults={{ active: 1, sort: 0 }}
      columns={[{ h: 'الاسم', k: 'name' }, { h: 'الرابط', r: r => <bdi>{r.slug}</bdi> }, { h: 'ترتيب', k: 'sort' }, { h: 'الحالة', r: r => r.active ? <span className="badge ok">ظاهر</span> : <span className="badge">مخفي</span> }]}
      fields={[{ k: 'name', l: 'الاسم' }, { k: 'slug', l: 'الرابط', ltr: true }, { k: 'sort', l: 'الترتيب', t: 'number' }, { k: 'active', l: 'الحالة', t: 'check', text: 'ظاهر' }]} />}
  </>;
}

export function Backup() { /* daily auto-backup, latest 5 kept */
  const [list, reload, err] = useLoad('/backups');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [ask, el] = useConfirm();
  const create = async () => { if (busy) return; setBusy(true); try { await api('/backups', { method: 'POST', body: {} }); toast('تم إنشاء النسخة'); reload(); } catch (e) { toast(e.message, true); } finally { setBusy(false); } };
  const restore = b => ask(`استعادة النسخة ${b.name}؟ سيتم استبدال كل البيانات الحالية (يُنشأ نسخة تلقائية قبل الاستعادة).`, async () => { try { const r = await api(`/backups/${encodeURIComponent(b.name)}/restore`, { method: 'POST', body: { confirm: true } }); toast('تمت الاستعادة. نسخة ما قبل الاستعادة: ' + r.pre_restore); reload(); } catch (e) { toast(e.message, true); } });
  const del = b => ask(`حذف ${b.name}؟`, async () => { try { await api(`/backups/${encodeURIComponent(b.name)}`, { method: 'DELETE' }); toast('تم حذف النسخة'); reload(); } catch (e) { toast(e.message, true); } });
  const upload = async e => { const f = e.target.files[0]; if (!f) return; try { await api('/backups/upload', { method: 'POST', body: await f.arrayBuffer(), raw: true }); toast('تم رفع النسخة'); reload(); } catch (x) { toast(x.message, true); } e.target.value = ''; };
  return <>
    <div className="card" style={{ padding: 14 }} >نسخة احتياطية تلقائية يومياً (آخر 14). النسخ تُحفظ داخل قاعدة البيانات، وننصح بتنزيل نسخة دورياً وحفظها خارج النظام.</div>
    {err && <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>}
    <div className="tools"><button className="btn" disabled={busy} onClick={create}>{busy ? '...' : '+ نسخة احتياطية الآن'}</button><label className="btn ghost">رفع نسخة<input type="file" hidden accept=".gz" onChange={upload} /></label></div>
    <p className="muted">نسخة تلقائية كل يوم، ويُحتفظ بآخر ٥ نسخ تلقائية فقط والأقدم يُحذف تلقائياً توفيراً للمساحة. النسخ اليدوية لا تُحذف.</p>
    <Table rows={list} cols={[{ h: 'الاسم', r: r => <bdi>{r.name}</bdi> }, { h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'الحجم', r: r => (r.size / 1024).toFixed(1) + ' KB' }, { h: '', r: r => <div className="row2"><a className="btn ghost sm" href={`/api/backups/${encodeURIComponent(r.name)}/download`}>تنزيل</a><button className="btn sm" onClick={() => restore(r)}>استعادة</button><button className="btn ghost sm" onClick={() => del(r)}>حذف</button></div> }]} />
    {el}
  </>;
}

export function Logs() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [act, setAct] = useState('');
  const [rows, reload, err] = useLoad(`/logs?limit=300&q=${encodeURIComponent(dq)}${act ? '&action=' + encodeURIComponent(act) : ''}`);
  return <>
    <div className="tools"><select className="input" style={{ maxWidth: 220 }} aria-label="فلترة بنوع العملية" value={act} onChange={e => setAct(e.target.value)}><option value="">كل العمليات</option>{[['login','تسجيل دخول'],['create','إنشاء'],['update','تعديل'],['delete','حذف'],['backup','نسخ احتياطي'],['auto_backup','نسخ تلقائي'],['restore','استعادة'],['settings','إعدادات'],['sale','بيع'],['order','طلبات']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select><input className="input" placeholder="بحث (مستخدم، عملية، تفاصيل)" aria-label="بحث في السجل" value={q} onChange={e => setQ(e.target.value)} /></div>
    {err && <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>}
    <Table rows={rows} cols={[{ h: 'الوقت', r: r => dt(r.created_at) }, { h: 'المستخدم', r: r => <bdi>{r.username}</bdi> }, { h: 'العملية', r: r => <span className="badge">{r.action}</span> }, { h: 'الكيان', r: r => `${r.entity || ''} ${r.entity_id || ''}` }, { h: 'تفاصيل', r: r => <span className="muted" style={{ fontSize: '.8rem' }}>{r.detail}</span> }, { h: 'IP', r: r => <bdi>{r.ip}</bdi> }]} />
  </>;
}

export function Analytics() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [d, reload, err] = useLoad(`/analytics?from=${from}&to=${to}`);
  const max = Math.max(1, ...((d && d.daily) || []).map(x => x.views));
  if (err) return <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>;
  if (!d) return <div className="spinner" />;
  d.by_device = d.by_device || []; d.top_products = d.top_products || []; d.best_sellers = d.best_sellers || []; d.most_requested = d.most_requested || []; d.daily = d.daily || [];
  const perVisit = d.visitors ? (d.views / d.visitors).toFixed(1) : '0';
  return <>
    <div className="tools">
      <Field label="من"><DateField type="date" value={from} onChange={v => setFrom(v)} /></Field>
      <Field label="إلى"><DateField type="date" value={to} onChange={v => setTo(v)} /></Field>
      <button className="btn ghost" onClick={reload}>تحديث</button>
    </div>
    <div className="stats">
      <Stat l="زوار الموقع" v={d.visitors} c="gold" sub="جلسات فريدة" />
      <Stat l="مشاهدات الصفحات" v={d.views} sub={`${perVisit} صفحة لكل زائر`} />
      <Stat l="من الموبايل" v={(d.by_device.find(x => x.device === 'mobile') || {}).views || 0} sub={`ديسكتوب ${(d.by_device.find(x => x.device === 'desktop') || {}).views || 0}`} />
      <Stat l="أكثر منتج مشاهدة" v={<span className="name">{d.top_products[0] ? d.top_products[0].name : '—'}</span>} sub={d.top_products[0] ? `${d.top_products[0].views} مشاهدة` : ''} />
      <Stat l="الأكثر مبيعاً" v={<span className="name">{d.best_sellers[0] ? d.best_sellers[0].name : '—'}</span>} sub={d.best_sellers[0] ? `${d.best_sellers[0].qty} قطعة` : ''} />
      <Stat l="الأكثر طلباً من الموقع" v={<span className="name">{d.most_requested[0] ? d.most_requested[0].name : '—'}</span>} sub={d.most_requested[0] ? `${d.most_requested[0].qty} طلب` : ''} />
    </div>
    {d.funnel && <><h3 style={{ marginTop: 22 }}>رحلة العميل في الموقع (أحداث حقيقية)</h3>
    <div className="stats">
      <Stat l="مشاهدات منتجات" v={d.funnel.product_views} />
      <Stat l="عمليات بحث" v={d.funnel.searches} />
      <Stat l="أضيف للسلة" v={d.funnel.add_to_cart} sub={`${d.funnel.view_to_cart_pct}% من مشاهدات المنتجات`} />
      <Stat l="بدأ إتمام الشراء" v={d.funnel.checkout_start} sub={`${d.funnel.cart_to_checkout_pct}% من السلة`} />
      <Stat l="طلبات الموقع" v={d.orders_count ?? d.funnel.orders} c="gold" sub={money(d.orders_revenue || 0)} />
      <Stat l="نسبة التحويل" v={`${d.funnel.visitor_conversion_pct}%`} c="gold" sub="طلبات ÷ زوار" />
    </div>
    <div className="grid2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 16, marginTop: 16 }}>
      <div><h3>البراندات الأكثر زيارة</h3><Table rows={d.top_brands || []} empty="لا توجد زيارات براندات بعد" cols={[{ h: 'البراند', k: 'brand' }, { h: 'مشاهدات', num: true, k: 'views' }, { h: 'زوار', num: true, k: 'visitors' }]} /></div>
      <div><h3>الموديلات الأكثر زيارة</h3><Table rows={d.top_models || []} empty="لا توجد زيارات موديلات بعد" cols={[{ h: 'الموديل', k: 'model' }, { h: 'البراند', k: 'brand' }, { h: 'مشاهدات', num: true, k: 'views' }]} /></div>
      <div><h3>الأكثر إضافة للسلة</h3><Table rows={d.cart_products || []} empty="لا إضافات للسلة بعد" cols={[{ h: 'المنتج', k: 'name' }, { h: 'مرات الإضافة', num: true, k: 'adds' }]} /></div>
    </div></>}
    <div className="card"><h3 style={{ margin: '14px 16px 0' }}>المشاهدات يومياً</h3>
      <div className="chart" style={{ paddingBottom: 30 }}>{d.daily.length ? d.daily.map(x => <div key={x.day} className="b" title={`${x.day}: ${x.views} مشاهدة · ${x.visitors} زائر`} style={{ height: (x.views / max * 100) + '%' }}><span>{x.day.slice(5)}</span></div>) : <span className="muted">لا توجد بيانات بعد</span>}</div></div>
    <div className="grid2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 16, marginTop: 16 }}>
      <div><h3>الصفحات الأكثر استخداماً</h3><Table rows={d.top_pages} cols={[{ h: 'الصفحة', r: r => <bdi>{r.path}</bdi> }, { h: 'مشاهدات', num: true, k: 'views' }, { h: 'زوار', num: true, k: 'visitors' }]} /></div>
      <div><h3>الأقسام الأكثر تصفحاً</h3><Table rows={d.sections} cols={[{ h: 'القسم', r: r => <bdi>{r.section}</bdi> }, { h: 'مشاهدات', num: true, k: 'views' }, { h: 'زوار', num: true, k: 'visitors' }]} /></div>
      <div><h3>المنتجات الأكثر مشاهدة</h3><Table rows={d.top_products} cols={[{ h: 'المنتج', k: 'name' }, { h: 'مشاهدات', num: true, k: 'views' }, { h: 'زوار', num: true, k: 'visitors' }]} /></div>
      <div><h3>الأكثر مبيعاً</h3><Table rows={d.best_sellers} cols={[{ h: 'المنتج', k: 'name' }, { h: 'الكمية', num: true, k: 'qty' }, { h: 'الإيراد', num: true, r: r => money(r.revenue) }]} /></div>
      <div><h3>الأكثر طلباً من الموقع</h3><Table rows={d.most_requested} cols={[{ h: 'المنتج', k: 'name' }, { h: 'الكمية', num: true, k: 'qty' }, { h: 'عدد الطلبات', num: true, k: 'orders' }]} /></div>
      <div><h3>أكثر كلمات البحث</h3><Table rows={d.searches} cols={[{ h: 'الكلمة', k: 'term' }, { h: 'العدد', num: true, k: 'n' }]} /></div>
    </div>
    <h3 style={{ marginTop: 26 }}>المساعد في الموقع (الشات)</h3>
    <div className="stats">
      <Stat l="محادثات بدأت" v={(d.assistant && d.assistant.chats) || 0} c="gold" sub={`${(d.assistant && d.assistant.visitors_chatted) || 0} زائر`} />
      <Stat l="أسئلة العملاء" v={(d.assistant && d.assistant.questions) || 0} sub="رسالة من الزوار" />
      <Stat l="ردود الفريق" v={(d.assistant && d.assistant.replies) || 0} sub="من لوحة الأدمن" />
      <Stat l="محادثات مفتوحة" v={(d.assistant && d.assistant.open) || 0} sub="مستنية رد" />
    </div>
    <div><h3>آخر المحادثات</h3><Table rows={(d.assistant && d.assistant.recent) || []} empty="لا توجد محادثات بعد"
      cols={[{ h: 'العميل', k: 'name' }, { h: 'الهاتف', r: r => r.phone ? <bdi>{r.phone}</bdi> : '—' }, { h: 'أسئلة', num: true, k: 'asked' },
        { h: 'آخر رسالة', r: r => <span className="muted">{String(r.last_body || '').slice(0, 60)}</span> },
        { h: 'الحالة', r: r => <span className={'badge ' + (r.status === 'open' ? 'warn' : 'ok')}>{r.status === 'open' ? 'مفتوحة' : 'مغلقة'}</span> },
        { h: 'آخر نشاط', r: r => dt(r.last_msg_at || '') }]} /></div>
    <p className="muted" style={{ marginTop: 14 }}>الأرقام حقيقية من الموقع نفسه: الزوار جلسات مجهولة (هاش بدون بيانات شخصية)، البوتات مستبعدة، وتحديث الصفحة خلال 30 ثانية لا يتكرر. أحداث السلة وإتمام الشراء تبدأ من نشر هذا التحديث.</p>
  </>;
}

export function Warranty() {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('all');
  const dq = useDebounced(q);
  const [rows, reload, err] = useLoad(`/warranty?q=${encodeURIComponent(dq)}`);
  const [tk] = useLoad(dq.trim().length >= 3 ? `/repairs?q=${encodeURIComponent(dq.trim())}` : '/repairs?q=__none__');
  const all = rows || [];
  const list = tab === 'active' ? all.filter(r => r.active) : tab === 'expired' ? all.filter(r => !r.active) : all;
  return <>
    <div className="tools">
      <input className="input" aria-label="بحث الضمان" placeholder="بحث: IMEI أو رقم الخدمة SVC أو منتج أو فاتورة أو عميل" value={q} onChange={e => setQ(e.target.value)} />
      <button className={'btn ' + (tab === 'all' ? '' : 'ghost')} onClick={() => setTab('all')}>الكل ({all.length})</button>
      <button className={'btn ' + (tab === 'active' ? '' : 'ghost')} onClick={() => setTab('active')}>ساري ({all.filter(r => r.active).length})</button>
      <button className={'btn ' + (tab === 'expired' ? '' : 'ghost')} onClick={() => setTab('expired')}>منتهي ({all.filter(r => !r.active).length})</button>
    </div>
    {err && <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>}
    <Table rows={rows ? list : null} empty="لا توجد أجهزة مسجلة بضمان" cols={[
      { h: 'المنتج', k: 'name' },
      { h: 'IMEI', r: r => <bdi>{r.imei}</bdi> },
      { h: 'الفاتورة', r: r => <bdi>{r.invoice_no}</bdi> },
      { h: 'العميل', r: r => <>{r.customer_name || 'نقدي'}<div className="muted" style={{ fontSize: '.75rem' }}><bdi>{r.customer_phone || ''}</bdi></div></> },
      { h: 'تاريخ البيع', r: r => (r.sold_at || '').slice(0, 10) },
      { h: 'الضمان', num: true, r: r => `${r.warranty_months} شهر` },
      { h: 'ينتهي', r: r => r.ends_at },
      { h: 'الحالة', r: r => r.active ? <span className="badge ok">ساري · {r.days_left} يوم</span> : <span className="badge bad">منتهي</span> },
    ]} />
    {dq.trim().length >= 3 && tk && tk.length > 0 && <><h4>تذاكر صيانة مطابقة</h4><Table rows={tk} cols={[{ h: 'رقم الخدمة', r: r => <bdi>{r.code}</bdi> }, { h: 'IMEI', r: r => r.imei ? <bdi>{r.imei}</bdi> : '—' }, { h: 'العميل', k: 'customer_name' }, { h: 'الجهاز', k: 'device' }, { h: 'الحالة', k: 'status' }]} /></>}
    <p className="muted">تُبنى هذه القائمة تلقائياً من الفواتير المكتملة: كل جهاز له IMEI ومدة ضمان مسجلة. العميل يتحقق من ضمانه بنفسه من صفحة الضمان في الموقع.</p>
  </>;
}

