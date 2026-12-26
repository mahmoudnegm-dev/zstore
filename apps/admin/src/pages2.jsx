import React, { useEffect, useMemo, useState } from 'react';
import Icon from './icons.jsx';
import { api, money, dt } from './api.js';
import { useLoad, useDebounced, Table, Modal, Field, CrudPage, useToast, useConfirm, ImageInput, EmptyState, DateField } from './ui.jsx';

/* ---------------- Products ---------------- */
const CONDITIONS = [['new', 'جديد'], ['used', 'مستعمل'], ['refurbished', 'مجدد']];
export function Products({ me }) {
  const toast = useToast();
  const [cats] = useLoad('/categories');
  const [fc, setFc] = useState('');
  const [low, setLow] = useState(false);
  const canEdit = me.perms.includes('*') || me.perms.includes('products');
  const cost = me.perms.includes('*') || me.perms.includes('view_cost');
  const [specsFor, setSpecs] = useState(null);
  const catOpts = [['', '— بدون —'], ...((cats || []).map(c => [c.id, c.name]))];
  return <>
    <CrudPage path="products" title="منتج" canEdit={canEdit} defaults={{ condition: 'new', active: 1, warranty_months: 12, min_stock: 2, specs: '', ram: '' }}
      rowActions={(r, reload) => <button className="btn ghost sm" title="نسخ المنتج" onClick={async () => { try { await api(`/products/${r.id}/duplicate`, { method: 'POST', body: {} }); reload(); toast('تم نسخ المنتج'); } catch (e) { toast(e.message, true); } }}><Icon n="copy" size={14} /> نسخ</button>}
      transform={rows => (rows || []).filter(r => (!fc || String(r.category_id) === String(fc)) && (!low || Number(r.stock) <= Number(r.min_stock)))}
      extraTools={<>
        <select className="input" style={{ maxWidth: 220 }} value={fc} onChange={e => setFc(e.target.value)}>
          <option value="">كل الأقسام</option>
          {catOpts.slice(1).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '.9rem' }}>
          <input type="checkbox" checked={low} onChange={e => setLow(e.target.checked)} /> نقص المخزون فقط
        </label>
      </>}
      toForm={r => { let sp = []; try { sp = JSON.parse(r.specs || '[]'); } catch (_) {} let g = []; try { g = JSON.parse(r.gallery || '[]'); } catch (_) {} const cimg = {}; g.forEach(x => { const m = /^@c:([^=]+)=(.+)$/.exec(String(x)); if (m) cimg[m[1]] = m[2]; }); return { ...r, cimg, gal: g.filter(x => !String(x).startsWith('@c:')), specs: sp.map(x => `${x.k}: ${x.v}`).join('\n') }; }}
      columns={[{ h: '', r: r => r.image ? <img className="thumb" src={r.image} alt="" /> : <Icon n="phone" /> }, { h: 'المنتج', r: r => <div><b>{r.name}</b><div className="muted" style={{ fontSize: '.78rem' }}>{[r.brand, r.category_name, r.ram ? 'RAM ' + r.ram : null].filter(Boolean).join(' · ')}{r.barcode && <> · <bdi>{r.barcode}</bdi></>}</div></div> }, { h: 'السعر', num: true, r: r => money(r.price) }, ...(cost ? [{ h: 'التكلفة', num: true, r: r => (Number(r.cost) > 0 ? money(r.cost) : '—') }] : []), { h: 'المخزون', num: true, r: r => <span className={'badge ' + (r.stock <= r.min_stock ? 'bad' : 'ok')}>{r.stock}</span> }, { h: 'IMEI', r: r => r.track_imei ? '✓' : '' }, { h: 'الحالة', r: r => r.active ? <span className="badge ok">ظاهر</span> : <span className="badge">مخفي</span> }]}
      beforeSave={f => { const { gallery, category_name, created_at, updated_at, cimg, gal, ...rest } = f; const cols = String(f.colors || '').split(',').map(x => x.trim()); const ce = Object.entries(cimg || {}).filter(([k, v]) => v && cols.includes(k)).map(([k, v]) => `@c:${k}=${v}`); return { ...rest, gallery: [...(gal || []), ...ce], specs: safe(f.specs) }; }}
      fields={[
        { k: 'name', l: 'اسم المنتج', full: true }, { k: 'brand', l: 'الماركة' }, { k: 'category_id', l: 'القسم', t: 'select', opts: catOpts },
        { k: 'price', l: 'سعر البيع', t: 'number' }, { k: 'old_price', l: 'السعر قبل الخصم', t: 'number' }, ...(cost ? [{ k: 'cost', l: 'سعر التكلفة', t: 'number' }] : []),
        { k: 'stock', l: 'الكمية المتاحة', t: 'number', hide: f => !!f.track_imei }, { k: 'min_stock', l: 'حد التنبيه', t: 'number' }, { k: 'warranty_months', l: 'الضمان (شهر)', t: 'number' },
        { k: 'condition', l: 'الحالة', t: 'select', opts: CONDITIONS }, { k: 'colors', l: 'الألوان (مفصولة بفاصلة)' }, { k: 'storages', l: 'السعات (مفصولة بفاصلة)' },
        { k: 'ram', l: 'الرام RAM (للفلترة في الموقع)', t: 'select', opts: [['', '— غير محددة —'], ...['2GB', '3GB', '4GB', '6GB', '8GB', '12GB', '16GB', '18GB', '24GB'].map(v => [v, v])] },
        { k: 'cimg', l: 'صور الألوان (صورة لكل لون، اكتب الألوان أولاً)', t: 'colorimgs', full: true }, { k: 'barcode', l: 'الباركود', ltr: true }, { k: 'sku', l: 'SKU', ltr: true }, { k: 'image', l: 'الصورة الرئيسية (رفع / كاميرا / رابط)', t: 'image', full: true }, { k: 'gal', l: 'صور إضافية للمنتج', t: 'gallery', full: true },
        { k: 'description', l: 'الوصف', t: 'textarea', rows: 4 },
        { k: 'description_en', l: 'الوصف بالإنجليزي (English description)', t: 'textarea', rows: 4, ltr: true },
        { k: 'tags', l: 'الوسوم (مفصولة بفاصلة)', full: true },
        { k: 'specs', l: 'المواصفات (سطر لكل مواصفة بصيغة: الاسم: القيمة)', t: 'textarea', rows: 5, full: true },
        { k: 'track_imei', l: 'تتبع IMEI', t: 'check', text: 'جهاز بأرقام IMEI/Serial' }, { k: 'featured', l: 'مميز', t: 'check', text: 'يظهر في المميزة' }, { k: 'is_new', l: 'جديد', t: 'check', text: 'وصل حديثاً' }, { k: 'active', l: 'الحالة', t: 'check', text: 'ظاهر في الموقع' },
      ].map(f => f.k === 'specs' ? { ...f } : f)}
      />
    <p className="muted">ملاحظة: المواصفات تُدخل كسطور "الاسم: القيمة". خانة الرام هي اللي بتغذّي فلتر الرام في الموقع، وبتظهر كمان في جدول المواصفات.</p>
  </>;
}
const safe = s => String(s || '').split('\n').map(l => { const i = l.indexOf(':'); return i > 0 ? { k: l.slice(0, i).trim(), v: l.slice(i + 1).trim() } : null; }).filter(Boolean);

/* ---------------- POS ---------------- */
export function POS({ me }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [prods, , err] = useLoad(`/products?active=1&q=${encodeURIComponent(dq)}`);
  const [customers] = useLoad('/customers');
  const [settings] = useLoad('/settings');
  const [cart, setCart] = useState(() => { try { const p = JSON.parse(sessionStorage.getItem('zs_pos') || 'null'); sessionStorage.removeItem('zs_pos'); return p && Array.isArray(p.items) ? p.items.filter(i => i && i.product_id != null && Number.isFinite(Number(i.price)) && Number(i.qty) > 0).map(i => ({ ...i, price: Number(i.price), qty: Math.trunc(Number(i.qty)) })) : []; } catch { return []; } });
  const [orderId] = useState(() => { try { return JSON.parse(sessionStorage.getItem('zs_pos_order') || 'null'); } catch { return null; } });
  const [f, setF] = useState({ customer_id: (() => { try { const c = sessionStorage.getItem('zs_pos_customer'); sessionStorage.removeItem('zs_pos_customer'); return c || ''; } catch { return ''; } })(), discount: 0, paid: '', method: 'cash', note: '' });
  const [pick, setPick] = useState(null);
  const [inv, setInv] = useState(null);
  const [busy, setBusy] = useState(false);
  const [branches] = useLoad('/branches');
  const [branch, setBranch] = useState(() => (me && me.branch_id ? String(me.branch_id) : ''));
  const [editPrice, setEditPrice] = useState(-1);
  const [brandF, setBrandF] = useState(''); const [modelF, setModelF] = useState('');
  const modelOf = p => { const n = String(p.name || '');
    const m = n.match(/iPhone\s*(Air|\d{1,2})/i) || n.match(/Galaxy\s*(Z\s*(?:Fold|Flip)\s*\d*|[SANM]\d{1,3})/i) || n.match(/(Redmi\s*Note\s*\d+|Redmi\s*\d+|POCO\s*[A-Z]\d+|Xiaomi\s*\d+|Reno\s*\d+|Honor\s*(?:Magic\s*)?\d+|Realme\s*[A-Z]?\d+|Vivo\s*[A-Z]\d+|Infinix\s*[A-Z]+\s*\d*)/i);
    if (m) return m[0].replace(/\s+/g, ' ').trim();
    const t = n.replace(new RegExp('^' + String(p.brand || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim().match(/([A-Za-z]+\s?\d+[A-Za-z]?|\d+[A-Za-z]?)/);
    return t ? t[1].trim() : 'أخرى'; };
  const allProds = prods || [];
  const brands = [...new Set(allProds.map(p => p.brand).filter(Boolean))].sort();
  const models = [...new Map(allProds.filter(p => !brandF || p.brand === brandF).map(p => [modelOf(p), (allProds.filter(x => (!brandF || x.brand === brandF) && modelOf(x) === modelOf(p)).length)])).entries()].sort((a, b) => b[1] - a[1]);
  const shown = allProds.filter(p => (!brandF || p.brand === brandF) && (!modelF || modelOf(p) === modelF));
  const sub = cart.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);
  const discount = Math.min(Math.max(Number(f.discount) || 0, 0), sub);
  const total = Math.max(sub - discount, 0);
  const paid = f.paid === '' ? total : Math.max(Number(f.paid) || 0, 0);
  useEffect(() => { if (!branch && branches && branches.length) setBranch(String((branches.find(b => b.active) || branches[0]).id)); }, [branches, branch]);
  const addProd = async p => {
    if (p.track_imei) { try { const d = await api(`/devices?product_id=${p.id}&status=in_stock`); setPick({ p, devices: Array.isArray(d) ? d : [] }); } catch (e) { toast(e.message, true); } return; }
    if (p.stock <= 0) return toast('نفدت الكمية', true);
    setCart(c => { const ex = c.find(x => x.product_id === p.id && !x.imei); return ex ? c.map(x => x === ex ? { ...x, qty: Math.min(x.qty + 1, p.stock) } : x) : [...c, { product_id: p.id, name: p.name, price: p.price, qty: 1, max: p.stock }]; });
    toast('أضيف للفاتورة: ' + p.name);
  };
  const addDevice = (p, d) => { if (cart.find(x => x.imei === d.imei)) return toast('الجهاز مضاف', true); setCart(c => [...c, { product_id: p.id, name: p.name, price: p.price, qty: 1, imei: d.imei, max: 1 }]); setPick(null); toast('أضيف للفاتورة: ' + p.name + ' · IMEI ' + d.imei); };
  const barcode = async e => {
    if (e.key !== 'Enter' || !q.trim()) return;
    const d = await api(`/devices?q=${encodeURIComponent(q.trim())}&status=in_stock`).catch(() => []);
    const exact = (Array.isArray(d) ? d : []).find(x => x.imei === q.trim());
    if (exact) { try { const p = (prods || []).find(x => x.id === exact.product_id) || (await api('/products/' + exact.product_id)); addDevice(p, exact); setQ(''); } catch (e) { toast(e.message, true); } return; }
    const byCode = (prods || []).filter(x => x.barcode === q.trim());
    if (byCode.length === 1) { addProd(byCode[0]); setQ(''); }
  };
  const submit = async () => {
    if (busy || !cart.length) return;
    setBusy(true);
    try {
      const r = await api('/sales', { method: 'POST', body: { items: cart.map(i => ({ product_id: i.product_id, qty: i.qty, price: i.price, imei: i.imei })), customer_id: f.customer_id || null, discount, paid: f.paid === '' ? undefined : paid, method: f.method, note: f.note, order_id: orderId || undefined, branch_id: branch || undefined } });
      sessionStorage.removeItem('zs_pos_order');
      setInv(await api('/sales/' + r.id)); setCart([]); setF({ customer_id: '', discount: 0, paid: '', method: 'cash', note: '' }); toast('تم البيع ' + r.invoice_no);
    } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };
  return <>
    {orderId && <div className="card" style={{ padding: 12 }}>يتم تحويل طلب من الموقع إلى فاتورة. عدّل البنود ثم أكمل البيع (للأجهزة المتتبعة اختر IMEI).</div>}
    <div className="pos">
      <div className="card" style={{ padding: 14 }}>
        <input className="input" autoFocus aria-label="بحث المنتجات" placeholder="بحث بالاسم أو الباركود أو IMEI ثم Enter" value={q} onChange={e => setQ(e.target.value)} onKeyDown={barcode} />
        <div className="pos-selects">
          <label className="pos-sel"><span>البراند ▾</span>
            <select className="input" aria-label="اختر البراند" value={brandF} onChange={e => { setBrandF(e.target.value); setModelF(''); }}>
              <option value="">كل البراندات</option>
              {brands.map(b => <option key={b} value={b}>{b} ({allProds.filter(p => p.brand === b).length})</option>)}
            </select></label>
          <label className="pos-sel"><span>الموديل ▾</span>
            <select className="input" aria-label="اختر الموديل" value={modelF} disabled={!brandF} onChange={e => setModelF(e.target.value)}>
              <option value="">{brandF ? 'كل موديلات ' + brandF : 'اختر البراند أولاً'}</option>
              {models.map(([m, n]) => <option key={m} value={m}>{m} ({n})</option>)}
            </select></label>
          {(brandF || modelF) && <button type="button" className="btn ghost sm pos-clear" onClick={() => { setBrandF(''); setModelF(''); }}>مسح الفلتر ✕</button>}
        </div>
        {err && <div className="err">{err}</div>}
        <div className="pos-items" style={{ marginTop: 12 }}>{prods && !shown.length && <EmptyState icon="phone" title="لا توجد منتجات مطابقة" hint="جرّب اسماً أو باركوداً آخر" />}{shown.map(p => <button key={p.id} className={'pos-item' + (p.stock <= 0 ? ' out' : '')} onClick={() => addProd(p)}><b style={{ display: 'block', fontSize: '.88rem' }}>{p.name}</b><span className="gold">{money(p.price)}</span><div className="muted" style={{ fontSize: '.75rem' }}>مخزون: {p.stock}{p.track_imei ? ' · IMEI' : ''}</div></button>)}</div>
      </div>
      <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ margin: 0 }}>الفاتورة</h3>
        <div style={{ maxHeight: '28vh', overflow: 'auto' }}>{cart.map((i, k) => <div className="line" key={k}>
          <div><b style={{ fontSize: '.88rem' }}>{i.name}</b>{i.imei && <div className="muted" style={{ fontSize: '.72rem' }}><bdi>{i.imei}</bdi></div>}</div>
          {editPrice === k
            ? <input className="input" style={{ width: 92 }} type="number" min="0" step="any" autoFocus aria-label="سعر البند" value={i.price} onChange={e => setCart(c => c.map((x, j) => j === k ? { ...x, price: Math.max(Number(e.target.value) || 0, 0) } : x))} onBlur={() => setEditPrice(-1)} />
            : <button type="button" className="price-auto" title="السعر محسوب تلقائياً من المنتج — اضغط لتعديله" onClick={() => setEditPrice(k)}>{money(i.price)}</button>}
          <input className="input" style={{ width: 62 }} type="number" min="1" max={i.max || undefined} disabled={!!i.imei} aria-label="الكمية" value={i.qty} onChange={e => setCart(c => c.map((x, j) => j === k ? { ...x, qty: Math.min(Math.max(Math.trunc(Number(e.target.value)) || 1, 1), x.max || Number.MAX_SAFE_INTEGER) } : x))} />
          <button className="btn ghost sm" aria-label="حذف البند" onClick={() => setCart(c => c.filter((_, j) => j !== k))}><Icon n="x" size={14} /></button></div>)}{!cart.length && <div className="empty">أضف منتجات للفاتورة</div>}</div>
        <div className="fgrid">
          <Field label="الفرع"><select className="input" value={branch} onChange={e => setBranch(e.target.value)}><option value="">— اختر الفرع —</option>{(branches || []).filter(b => b.active !== 0).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
          <Field label="العميل" full><select className="input" value={f.customer_id} onChange={e => setF({ ...f, customer_id: e.target.value })}><option value="">عميل نقدي</option>{(customers || []).map(c => <option key={c.id} value={c.id}>{c.name} {c.phone}</option>)}</select></Field>
          <Field label="الخصم"><input className="input" type="number" min="0" value={f.discount} onChange={e => setF({ ...f, discount: e.target.value })} /></Field>
          <Field label="المدفوع (فارغ = كامل)"><input className="input" type="number" min="0" placeholder={String(total)} value={f.paid} onChange={e => setF({ ...f, paid: e.target.value })} /></Field>
          <Field label="طريقة الدفع"><select className="input" value={f.method} onChange={e => setF({ ...f, method: e.target.value })}>{['cash', ...((settings && settings.payment_methods) || []).filter(m => m !== 'كاش')].map(m => <option key={m} value={m}>{m === 'cash' ? 'كاش' : m}</option>
)}</select></Field>
        </div>
        <div><div className="sum"><span>المجموع</span><span>{money(sub)}</span></div><div className="sum"><span>الخصم</span><span>{money(discount)}</span></div><div className="sum big"><span>الإجمالي</span><span>{money(total)}</span></div>{paid < total && <div className="sum err"><span>المتبقي (آجل)</span><span>{money(total - paid)}</span></div>}</div>
        <button className="btn block" disabled={busy || !cart.length} onClick={submit}>إتمام البيع</button>
      </div>
    </div>
    {pick && <Modal title={`اختر جهاز: ${pick.p.name}`} onClose={() => setPick(null)}>{pick.devices.length ? <Table rows={pick.devices} cols={[{ h: 'IMEI', r: r => <bdi>{r.imei}</bdi> }, { h: 'اللون', k: 'color' }, { h: 'السعة', k: 'storage' }, { h: '', r: r => <button className="btn sm" onClick={() => addDevice(pick.p, r)}>إضافة</button> }]} /> : <div className="empty">لا توجد أجهزة متاحة</div>}</Modal>}
    {inv && <Invoice inv={inv} onClose={() => setInv(null)} />}
  </>;
}

export function Invoice({ inv, onClose }) {
  const shop = inv.shop || {};
  const cur = shop.currency || 'ج.م';
  const m = n => money(n) + ' ' + cur;
  const total = Number(inv.total || 0), paid = Number(inv.paid || 0);
  const due = Math.max(total - paid, 0), returned = Number(inv.returned_total || 0);
  const branch = inv.branch_name ? { name: inv.branch_name, address: inv.branch_address, phone: inv.branch_phone } : null;
  const state = inv.status === 'void' ? ['ملغاة', 'bad'] : due > 0 ? ['آجل — غير مسددة', 'warn'] : ['مدفوعة', 'ok'];
  return <Modal wide title={`فاتورة ${inv.invoice_no}`} onClose={onClose} footer={<div className="row2"><button className="btn noprint" onClick={() => window.print()}><Icon n="printer" size={15} /> طباعة / حفظ PDF</button><button className="btn ghost noprint" onClick={onClose}>إغلاق</button></div>}>
    <div className="inv" dir="rtl">
      <div className="inv-head">
        <div className="inv-brand">
          <div className="inv-logo"><span className="wordmark"><b>Z</b>.STORE</span></div>
          <div className="inv-tag">{shop.tagline || 'متجر الموبايلات والإلكترونيات'}</div>
          {branch
            ? <div className="inv-branch"><b>فرع {branch.name}</b>{branch.address ? <span>{branch.address}</span> : null}{branch.phone ? <span dir="ltr">{branch.phone}</span> : null}</div>
            : (shop.address ? <div className="inv-branch"><span>{shop.address}</span>{shop.phone ? <span dir="ltr">{shop.phone}</span> : null}</div> : null)}
        </div>
        <div className="inv-no">
          <span className="inv-kind">فاتورة بيع</span>
          <b dir="ltr">{inv.invoice_no}</b>
          <span>{dt(inv.created_at)}</span>
          <span className={'badge ' + state[1]}>{state[0]}</span>
        </div>
      </div>
      <div className="inv-parties">
        <div><span>العميل</span><b>{inv.customer_name || 'عميل نقدي'}</b>{inv.customer_phone ? <span dir="ltr">{inv.customer_phone}</span> : null}</div>
        <div><span>طريقة الدفع</span><b>{!inv.method || inv.method === 'cash' ? 'كاش' : inv.method}</b></div>
        <div><span>الكاشير</span><b>{inv.user_name || '—'}</b></div>
      </div>
      <table className="inv-tbl">
        <thead><tr><th>الصنف</th><th className="num">الكمية</th><th className="num">السعر</th><th className="num">الإجمالي</th></tr></thead>
        <tbody>{(inv.items || []).map((r, i) => <tr key={i}>
          <td><b>{r.name}</b>{r.imei ? <small dir="ltr">IMEI {r.imei}</small> : null}{r.warranty_months ? <small>ضمان {r.warranty_months} شهر</small> : null}</td>
          <td className="num">{r.qty}</td>
          <td className="num">{m(r.price)}</td>
          <td className="num">{m(Number(r.price) * Number(r.qty))}</td>
        </tr>)}</tbody>
      </table>
      <div className="inv-sum">
        <div><span>المجموع</span><b>{m(inv.subtotal)}</b></div>
        {Number(inv.discount) > 0 ? <div><span>الخصم</span><b>-{m(inv.discount)}</b></div> : null}
        <div className="big"><span>الإجمالي</span><b>{m(total)}</b></div>
        <div className="paid"><span>المدفوع</span><b>{m(paid)}</b></div>
        {due > 0 ? <div className="due"><span>المتبقي (آجل)</span><b>{m(due)}</b></div> : null}
        {returned > 0 ? <div><span>مرتجعات على الفاتورة</span><b>{m(returned)}</b></div> : null}
        {returned > 0 ? <div><span>الصافي بعد المرتجعات</span><b>{m(total - returned)}</b></div> : null}
      </div>
      {returned > 0 && inv.returns && inv.returns.length > 0 ? <div className="inv-rets">{(inv.returns || []).map(r => `${r.invoice_no} · ${dt(r.created_at)}${r.reason ? ' · ' + r.reason : ''}`).join(' | ')}</div> : null}
      <div className="inv-foot">
        <p>{shop.invoice_footer || 'شكراً لتعاملكم معنا'}</p>
        {shop.warranty_policy ? <small>{shop.warranty_policy}</small> : null}
        <small className="inv-sign">الفاتورة صادرة من نظام Z.STORE — {dt(inv.created_at)}</small>
      </div>
    </div>
  </Modal>;
}

/* ---------------- Sales list ---------------- */
export function Sales({ me }) {
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const dq = useDebounced(q);
  const [rows, reload, err] = useLoad(`/sales?q=${encodeURIComponent(dq)}&from=${from}&to=${to}`);
  const [inv, setInv] = useState(null);
  const toast = useToast();
  const [ask, el] = useConfirm();
  const canVoid = me.perms.includes('*') || me.perms.includes('sales_void');
  const reasonRef = React.useRef('');
  const setReason = v => { reasonRef.current = v; };
  const view = async r => { try { setInv(await api('/sales/' + r.id)); } catch (e) { toast(e.message, true); } };
  const doVoid = r => { setReason(''); ask(<div>إلغاء الفاتورة {r.invoice_no} وإرجاع المخزون؟<input className="input" style={{ marginTop: 10 }} placeholder="سبب الإلغاء" aria-label="سبب الإلغاء" onChange={e => setReason(e.target.value)} /></div>, async () => { try { await api(`/sales/${r.id}/void`, { method: 'POST', body: { reason: reasonRef.current } }); toast('تم الإلغاء'); reload(); } catch (e) { toast(e.message, true); } }); };
  return <>
    <div className="tools"><input className="input" placeholder="رقم فاتورة / عميل" value={q} onChange={e => setQ(e.target.value)} /><DateField type="date" value={from} onChange={v => setFrom(v)} /><DateField type="date" value={to} onChange={v => setTo(v)} /></div>
    {err && <div className="err">{err}</div>}
    <Table rows={rows} empty="لا توجد فواتير مطابقة — جرّب تغيير البحث أو الفترة" cols={[{ h: 'الفاتورة', k: 'invoice_no' }, { h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'العميل', r: r => r.customer_name || 'نقدي' }, { h: 'الإجمالي', num: true, r: r => money(r.total) }, { h: 'المتبقي', num: true, r: r => r.total > r.paid && r.status === 'completed' ? <span className="badge bad">{money(r.total - r.paid)}</span> : '—' }, { h: 'الحالة', r: r => r.status === 'void' ? <span className="badge bad">ملغاة</span> : <span className="badge ok">مكتملة</span> }, { h: '', r: r => <div className="row2"><button className="btn ghost sm" onClick={() => view(r)}>عرض</button>{canVoid && r.status === 'completed' && <button className="btn ghost sm" onClick={() => doVoid(r)}>إلغاء</button>}</div> }]} />
    {inv && <Invoice inv={inv} onClose={() => setInv(null)} />}{el}
  </>;
}

/* ---------------- Inventory ---------------- */
export function Inventory() {
  const [tab, setTab] = useState('stock');
  const [rows, reload, err] = useLoad('/inventory');
  const [adj, setAdj] = useState(null);
  const [setStock, setSetStock] = useState(null);
  const [dev, setDev] = useState(null);
  const [devs, reloadDevs] = useLoad(dev ? `/devices?product_id=${dev.id}` : '/devices?limit=1');
  const [add, setAdd] = useState('');
  const [onlyLow, setLow] = useState(false);
  const [q, setQ] = useState('');
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  const save = async () => { try { await api('/inventory/adjust', { method: 'POST', body: adj }); setAdj(null); reload(); toast('تم التعديل'); } catch (e) { toast(e.message, true); } };
  const saveSet = async () => { try { const r = await api('/inventory/set', { method: 'POST', body: setStock }); setSetStock(null); reload(); toast('الرصيد الآن ' + r.stock); } catch (e) { toast(e.message, true); } };
  const movers = [...(rows || [])].sort((a, b) => (b.sold30 || 0) - (a.sold30 || 0)).slice(0, 8);
  const addDevices = async () => { try { const r = await api('/devices', { method: 'POST', body: { product_id: dev.id, imeis: add } }); toast(`تمت إضافة ${r.added}`); setAdd(''); reloadDevs(); reload(); } catch (e) { toast(e.message, true); } };
  const delDev = d => ask(`حذف الجهاز ${d.imei} من المخزون نهائياً؟`, async () => { try { await api('/devices/' + d.id, { method: 'DELETE' }); reloadDevs(); reload(); toast('تم حذف الجهاز'); } catch (e) { toast(e.message, true); } });
  const list = (rows || []).filter(r => (!onlyLow || r.low) && (!q || String(r.name || '').toLowerCase().includes(q.toLowerCase())));
  return <>
    <div className="tools"><input className="input" placeholder="بحث" aria-label="بحث المخزون" value={q} onChange={e => setQ(e.target.value)} /><label style={{ display: 'flex', gap: 6 }}><input type="checkbox" checked={onlyLow} onChange={e => setLow(e.target.checked)} /> النقص فقط</label></div>
    {err && <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>}
    {movers.length > 0 && <div className="card" style={{ padding: 14, marginBottom: 14 }}><b>الأكثر حركة (آخر 30 يوم):</b> {movers.filter(m => m.sold30 > 0).map(m => <span key={m.id} className="badge ok" style={{ marginInlineEnd: 8 }}>{m.name} · {m.sold30}</span>)}{!movers.some(m => m.sold30 > 0) && <span className="muted">لا توجد مبيعات بعد</span>}</div>}
    <Table rows={rows && list} empty="لا توجد منتجات مطابقة" cols={[{ h: 'المنتج', k: 'name' }, { h: 'القسم', k: 'category_name' }, { h: 'المتاح', num: true, r: r => <span className={'badge ' + (r.low ? 'bad' : 'ok')}>{r.stock}</span> }, { h: 'مُباع', num: true, r: r => r.sold || 0 }, { h: 'آخر 30 يوم', num: true, r: r => r.sold30 || 0 }, { h: 'الحد الأدنى', num: true, k: 'min_stock' }, { h: '', r: r => r.track_imei ? <button className="btn sm" onClick={() => setDev(r)}>الأجهزة / IMEI</button> : <div className="row2"><button className="btn sm" onClick={() => setSetStock({ product_id: r.id, name: r.name, stock: r.stock, note: '' })}>تعيين الكمية</button><button className="btn ghost sm" onClick={() => setAdj({ product_id: r.id, name: r.name, qty: 0, note: '' })}>تسوية</button></div> }]} />
    {setStock && <Modal title={`رصيد المخزون: ${setStock.name}`} onClose={() => setSetStock(null)} footer={<button className="btn" onClick={saveSet}>حفظ</button>}><div className="fgrid"><Field label="الكمية المتاحة الآن"><input className="input" type="number" min="0" value={setStock.stock} onChange={e => setSetStock({ ...setStock, stock: e.target.value })} /></Field><Field label="ملاحظة (اختياري)"><input className="input" value={setStock.note} onChange={e => setSetStock({ ...setStock, note: e.target.value })} /></Field></div></Modal>}
    {adj && <Modal title={`تسوية مخزون: ${adj.name}`} onClose={() => setAdj(null)} footer={<button className="btn" onClick={save}>حفظ</button>}><div className="fgrid"><Field label="الكمية (+ وارد / - صادر)"><input className="input" type="number" value={adj.qty} onChange={e => setAdj({ ...adj, qty: e.target.value })} /></Field><Field label="السبب"><input className="input" value={adj.note} onChange={e => setAdj({ ...adj, note: e.target.value })} /></Field></div></Modal>}
    {dev && <Modal title={`أجهزة ${dev.name}`} wide onClose={() => setDev(null)}>
      <Field label="إضافة أرقام IMEI (واحد في كل سطر أو مفصولة بمسافة)"><textarea className="input" rows={3} dir="ltr" value={add} onChange={e => setAdd(e.target.value)} /></Field><div style={{ margin: '10px 0' }}><button className="btn" onClick={addDevices} disabled={!add.trim()}>إضافة للمخزون</button></div>
      <Table rows={devs} cols={[{ h: 'IMEI', r: r => <bdi>{r.imei}</bdi> }, { h: 'الحالة', r: r => r.status === 'in_stock' ? <span class
Name="badge ok">بالمخزون</span> : <span className="badge">مباع</span> }, { h: 'التكلفة', num: true, r: r => (Number(r.cost) > 0 ? money(r.cost) : '—') }, { h: '', r: r => r.status === 'in_stock' && <button className="btn ghost sm" onClick={() => delDev(r)}>حذف</button> }]} /></Modal>}
    {confirmEl}
  </>;
}

/* ---------------- Purchases ---------------- */
export function Purchases() {
  const [rows, reload] = useLoad('/purchases');
  const [prods] = useLoad('/products');
  const [sups] = useLoad('/suppliers');
  const [form, setForm] = useState(null);
  const toast = useToast();
  const [det, setDet] = useState(null);
  const total = form ? form.items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.cost || 0), 0) : 0;
  const prodOf = id => (prods || []).find(p => String(p.id) === String(id));
  const save = async () => {
    if (form.items.some(i => !i.product_id || !(Number(i.qty) > 0) || Number(i.cost) < 0)) return toast('اختر منتجاً وكمية صحيحة لكل بند', true);
    try {
      const body = { supplier_id: form.supplier_id || null, paid: form.paid === '' ? undefined : form.paid, note: form.note, items: form.items.map(i => ({ product_id: i.product_id, qty: i.qty, cost: i.cost, imeis: i.imeis })) };
      const r = await api('/purchases', { method: 'POST', body }); toast('تم تسجيل ' + r.ref_no); setForm(null); reload();
    } catch (e) { toast(e.message, true); }
  };
  return <>
    <div className="tools"><button className="btn" onClick={() => setForm({ supplier_id: '', paid: '', note: '', items: [{ product_id: '', qty: 1, cost: 0, imeis: '' }] })}>+ فاتورة شراء</button></div>
    <Table rows={rows} empty="لا توجد فواتير شراء بعد — سجّل أول فاتورة شراء" onRow={async r => { try { setDet(await api('/purchases/' + r.id)); } catch (e) { toast(e.message, true); } }} cols={[{ h: 'المرجع', k: 'ref_no' }, { h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'المورد', r: r => r.supplier_name || '—' }, { h: 'الإجمالي', num: true, r: r => money(r.total) }, { h: 'المتبقي', num: true, r: r => r.total > r.paid ? <span className="badge warn">{money(r.total - r.paid)}</span> : '—' }]} />
    {det && <Modal title={det.ref_no} onClose={() => setDet(null)}><Table rows={det.items || []} cols={[{ h: 'المنتج', k: 'product_name' }, { h: 'الكمية', num: true, k: 'qty' }, { h: 'التكلفة', num: true, r: r => (Number(r.cost) > 0 ? money(r.cost) : '—') }]} /></Modal>}
    {form && <Modal title="فاتورة شراء" wide onClose={() => setForm(null)} footer={<><b style={{ flex: 1 }}>الإجمالي: {money(total)}</b><button className="btn" onClick={save}>حفظ</button></>}>
      <div className="fgrid"><Field label="المورد"><select className="input" value={form.supplier_id} onChange={e => setForm({ ...form, supplier_id: e.target.value })}><option value="">بدون</option>{(sups || []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field><Field label="المدفوع (فارغ = كامل)"><input className="input" type="number" value={form.paid} onChange={e => setForm({ ...form, paid: e.target.value })} /></Field><Field label="ملاحظة"><input className="input" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></Field></div>
      <h4>البنود</h4>
      {form.items.map((it, k) => { const p = prodOf(it.product_id); const set = patch => setForm({ ...form, items: form.items.map((x, j) => j === k ? { ...x, ...patch } : x) }); return <div key={k} className="card" style={{ padding: 10, marginBottom: 8 }}>
        <div className="fgrid"><Field label="المنتج"><select className="input" value={it.product_id} onChange={e => { const pp = prodOf(e.target.value); set({ product_id: e.target.value, cost: pp && pp.cost !== undefined ? pp.cost : it.cost }); }}><option value="">اختر</option>{(prods || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="الكمية"><input className="input" type="number" min="1" value={it.qty} onChange={e => set({ qty: e.target.value })} /></Field><Field label="تكلفة الوحدة"><input className="input" type="number" min="0" value={it.cost} onChange={e => set({ cost: e.target.value })} /></Field>
          {p && p.track_imei ? <Field label={`أرقام IMEI (${String(it.imeis).split(/[\s,;]+/).filter(Boolean).length}/${it.qty})`} full><textarea className="input" rows={2} dir="ltr" value={it.imeis} onChange={e => set({ imeis: e.target.value })} /></Field> : null}</div>
        {form.items.length > 1 && <button className="btn ghost sm" onClick={() => setForm({ ...form, items: form.items.filter((_, j) => j !== k) })}>حذف البند</button>}</div>; })}
      <button className="btn ghost" onClick={() => setForm({ ...form, items: [...form.items, { product_id: '', qty: 1, cost: 0, imeis: '' }] })}>+ بند</button>
    </Modal>}
  </>;
}

/* ---------------- Repairs ---------------- */
const RS = { received: 'تم الاستلام', diagnosing: 'قيد الفحص', waiting_parts: 'بانتظار قطع', repairing: 'جاري الإصلاح', ready: 'جاهز', delivered: 'تم التسليم', cancelled: 'ملغي' };
const RC = { ready: 'ok', delivered: 'ok', cancelled: 'bad' };
export function Repairs() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [rows, reload, err] = useLoad(`/repairs?status=${status}&q=${encodeURIComponent(dq)}`);
  const [form, setForm] = useState(null);
  const [det, setDet] = useState(null);
  const [part, setPart] = useState({ name: '', qty: 1, cost: 0, product_id: '' });
  const [spares] = useLoad('/products?q=');
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  const open = async r => { try { setDet(await api('/repairs/' + r.id)); } catch (e) { toast(e.message, true); } };
  const refresh = async id => { try { setDet(await api('/repairs/' + id)); } catch (e) { toast(e.message, true); } reload(); };
  const create = async () => { if (!form.customer_name.trim() || !form.device.trim()) return toast('اكتب اسم العميل والجهاز', true); try { const r = await api('/repairs', { method: 'POST', body: form }); toast('رقم الخدمة ' + r.code); setForm(null); reload(); } catch (e) { toast(e.message, true); } };
  const upd = async patch => { try { await api('/repairs/' + det.id, { method: 'PUT', body: patch }); await refresh(det.id); toast('تم التحديث'); } catch (e) { toast(e.message, true); } };
  const addPart = async () => { try { await api(`/repairs/${det.id}/parts`, { method: 'POST', body: { ...part, product_id: part.product_id || undefined } }); setPart({ name: '', qty: 1, cost: 0, product_id: '' }); await refresh(det.id); } catch (e) { toast(e.message, true); } };
  const delPart = p => ask(`حذف قطعة "${p.name}" من تذكرة الصيانة؟`, async () => { try { await api(`/repairs/${det.id}/parts/${p.id}`, { method: 'DELETE' }); refresh(det.id); } catch (e) { toast(e.message, true); } });
  return <>
    <div className="tools"><button className="btn" onClick={() => setForm({ customer_name: '', phone: '', device: '', imei: '', issue: '', price: 0 })}>+ استلام جهاز</button><input className="input" placeholder="بحث (رقم الخدمة SVC، اسم، هاتف، IMEI)" value={q} onChange={e => setQ(e.target.value)} /><select className="input" value={status} onChange={e => setStatus(e.target.value)}><option value="">كل الحالات</option>{Object.entries(RS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    {err && <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>}
    <Table rows={rows} empty="لا توجد تذاكر صيانة مطابقة" onRow={open} cols={[{ h: 'رقم الخدمة', r: r => <bdi>{r.code}</bdi> }, { h: 'العميل', r: r => <>{r.customer_name}<div className="muted" style={{ fontSize: '.75rem' }}><bdi>{r.phone}</bdi></div></> }, { h: 'الجهاز', k: 'device' }, { h: 'العطل', k: 'issue' }, { h: 'السعر', num: true, r: r => money(r.price) }, { h: 'الحالة', r: r => <span className={'badge ' + (RC[r.status] || 'warn')}>{RS[r.status]}</span> }]} />
    {form && <Modal title="استلام جهاز للصيانة" onClose={() => setForm(null)} footer={<button className="btn" onClick={create}>حفظ</button>}><div className="fgrid">
      <Field label="اسم العميل"><input className="input" value={form.customer_name} onChange={e => setForm({ ...form, customer_name: e.target.value })} /></Field><Field label="الهاتف"><input className="input" dir="ltr" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></Field>
      <Field label="الجهاز"><input className="input" value={form.device} onChange={e => setForm({ ...form, device: e.target.value })} /></Field><Field label="IMEI (اختياري، 15 رقم)"><input className="input" dir="ltr" inputMode="numeric" maxLength={15} placeholder="اتركه فارغاً لو غير متاح" value={form.imei} onChange={e => setForm({ ...form, imei: e.target.value })} /></Field>
      <Field label="العطل" full><textarea className="input" rows={2} value={form.issue} onChange={e => setForm({ ...form, issue: e.target.value })} /></Field><Field label="السعر المتوقع"><input className="input" type="number" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></Field><Field label="الفني"><input className="input" value={form.technician || ''} onChange={e => setForm({ ...form, technician: e.target.value })} /></Field></div></Modal>}
    {det && <Modal title={`${det.code} · ${det.device}`} wide onClose={() => setDet(null)}>
      <div className="fgrid"><Field label="الحالة"><select className="input" value={det.status} onChange={e => upd({ status: e.target.value })}>{Object.entries(RS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="السعر"><input className="input" type="number" defaultValue={det.price} onBlur={e => Number(e.target.value) !== det.price && upd({ price: e.target.value })} /></Field><Field label="المدفوع"><input className="input" type="number" defaultValue={det.paid} onBlur={e => Number(e.target.value) !== det.paid && upd({ paid: e.target.value })} /></Field>
        <Field label="الفني"><input className="input" defaultValue={det.technician || ''} onBlur={e => upd({ technician: e.target.value })} /></Field><Field label="ملاحظات" full><textarea className="input" rows={2} defaultValue={det.notes || ''} onBlur={e => upd({ notes: e.target.value })} /></Field></div>
      <p>العميل: <b>{det.customer_name}</b> <bdi>{det.phone}</bdi> · العطل: {det.issue}</p>
      <h4>قطع الغيار (التكلفة {money(det.parts_cost)} · الربح {money(det.price - det.parts_cost)})</h4>
      <Table rows={det.parts || []} cols={[{ h: 'القطعة', k: 'name' }, { h: 'الكمية', num: true, k: 'qty' }, { h: 'التكلفة', num: true, r: r => (Number(r.cost) > 0 ? money(r.cost) : '—') }, { h: '', r: r => <button className="btn ghost sm" onClick={() => delPart(r)}>حذف</button> }]} />
      <div className="fgrid" style={{ marginTop: 10 }}><Field label="من المخزون (اختياري)"><select className="input" value={part.product_id} onChange={e => { const p = (spares || []).find(x => String(x.id) === e.target.value); setPart({ ...part, product_id: e.target.value, name: 
p ? p.name : part.name, cost: p && p.cost !== undefined ? p.cost : part.cost }); }}><option value="">قطعة خارجية</option>{(spares || []).filter(p => !p.track_imei).map(p => <option key={p.id} value={p.id}>{p.name} ({p.stock})</option>)}</select></Field>
        <Field label="الاسم"><input className="input" value={part.name} onChange={e => setPart({ ...part, name: e.target.value })} /></Field><Field label="الكمية"><input className="input" type="number" min="1" value={part.qty} onChange={e => setPart({ ...part, qty: e.target.value })} /></Field><Field label="التكلفة"><input className="input" type="number" value={part.cost} onChange={e => setPart({ ...part, cost: e.target.value })} /></Field></div>
      <div style={{ marginTop: 10 }}><button className="btn" onClick={addPart}>إضافة قطعة</button> <button className="btn ghost noprint" onClick={() => window.print()}><Icon n="printer" size={15} /> طباعة / حفظ PDF</button></div>
    </Modal>}
    {confirmEl}
  </>;
}

/* ---------------- Orders & messages ---------------- */
const OS = { pending: 'جديد', confirmed: 'مؤكد', completed: 'مكتمل', cancelled: 'ملغي' };
export function Orders() {
  const [rows, reload, err] = useLoad('/orders');
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  const set = async (o, status) => { try { const r = await api('/orders/' + o.id, { method: 'PUT', body: { status } }); reload(); toast(r && r.stock_warning ? r.stock_warning : 'تم تحديث حالة الطلب', !!(r && r.stock_warning)); } catch (e) { toast(e.message, true); } };
  const setStatus = (o, status) => (status === 'cancelled'
    ? ask(`إلغاء الطلب ${o.code} نهائياً؟ لن يمكن تحويله لفاتورة بعدها.`, () => set(o, status))
    : set(o, status));
  const toPos = async o => {
    const items = []; for (const it of (o.items || [])) { const p = await api('/products/' + it.product_id).catch(() => null); if (!p || p.track_imei) continue; items.push({ product_id: it.product_id, name: it.name, price: it.price, qty: it.qty, max: p.stock }); }
    sessionStorage.setItem('zs_pos', JSON.stringify({ items })); sessionStorage.setItem('zs_pos_order', String(o.id)); if (o.customer_id) sessionStorage.setItem('zs_pos_customer', String(o.customer_id)); else sessionStorage.removeItem('zs_pos_customer'); window.location.href = '/admin/pos';
  };
  return <>{err && <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>}<Table rows={rows} empty="لا توجد طلبات من الموقع بعد" cols={[{ h: 'الكود', r: r => <bdi>{r.code}</bdi> }, { h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'العميل', r: r => <>{r.name}{r.account_id ? <span className="badge ok" style={{ marginInlineStart: 6 }} title={'حساب مسجّل: ' + (r.account_name || '') + ' ' + (r.account_phone || '')}>حساب #{r.account_id}</span> : <span className="badge" style={{ marginInlineStart: 6 }}>زائر</span>}<div className="muted" style={{ fontSize: '.75rem' }}><bdi>{r.phone}</bdi> {r.address}</div></> }, { h: 'البنود', r: r => (r.items || []).map((i, k) => <div key={k} style={{ fontSize: '.82rem' }}>{i.name}{[i.color, i.storage].filter(Boolean).length ? ' · ' + [i.color, i.storage].filter(Boolean).join(' / ') : ''}{i.variant_sku ? <> · <bdi>{i.variant_sku}</bdi></> : i.variant_id ? ' · متغير #' + i.variant_id : ''} × {i.qty} — {money(i.price)}</div>) },
    { h: 'الإجمالي', num: true, r: r => <>{money(r.total)}{Number(r.loyalty_points) > 0 && <div className="muted" style={{ fontSize: '.75rem' }}>نقاط ولاء: -{r.loyalty_points} نقطة (-{money(r.loyalty_discount)})</div>}{Number(r.offer_discount) > 0 && <div className="muted" style={{ fontSize: '.75rem' }}>عرض: -{money(r.offer_discount)}</div>}{Number(r.coupon_discount) > 0 && <div className="muted" style={{ fontSize: '.75rem' }}>كوبون {r.coupon_code}: -{money(r.coupon_discount)}</div>}</> }, { h: 'الحالة', r: r => <select className="input" value={r.status} onChange={e => setStatus(r, e.target.value)}>{Object.entries(OS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> }, { h: '', r: r => r.status !== 'completed' && r.status !== 'cancelled' && <button className="btn sm" onClick={() => toPos(r)}>تحويل لفاتورة</button> }]} />{confirmEl}</>;
}
export function Messages() {
  const [tab, setTab] = useState('new');
  const [rows, reload, err] = useLoad('/messages');
  const toast = useToast();
  const mark = async m => { try { await api('/messages/' + m.id, { method: 'PUT', body: { status: m.status === 'new' ? 'done' : 'new' } }); reload(); } catch (e) { toast(e.message, true); } };
  const markAll = async () => { const list = (rows || []).filter(r => r.status === 'new'); for (const m of list) { try { await api('/messages/' + m.id, { method: 'PUT', body: { status: 'done' } }); } catch (_) {} } reload(); toast('تم تعليم الكل كمقروء'); };
  const all = rows || [], fresh = all.filter(r => r.status === 'new');
  const list = tab === 'new' ? fresh : all;
  const wa = m => m.phone ? `https://wa.me/${String(m.phone).replace(/\D/g, '')}` : null;
  return <>
    <div className="tools">
      <button className={'btn ' + (tab === 'new' ? '' : 'ghost')} onClick={() => setTab('new')}>غير مقروءة ({fresh.length})</button>
      <button className={'btn ' + (tab === 'all' ? '' : 'ghost')} onClick={() => setTab('all')}>كل الرسائل ({all.length})</button>
      {fresh.length > 0 && <button className="btn ghost" onClick={markAll}>تعليم الكل كمقروء</button>}
    </div>
    {err && <div className="err" role="alert">{err} <button className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>}
    <Table rows={rows ? list : null} empty="لا توجد رسائل" cols={[
      { h: 'التاريخ', r: r => dt(r.created_at) },
      { h: 'النوع', r: r => <span className="badge">{({ contact: 'تواصل', repair: 'صيانة', warranty: 'ضمان' })[r.kind] || r.kind}</span> },
      { h: 'الاسم', r: r => <>{r.name}{r.status === 'new' && <span className="badge warn" style={{ marginInlineStart: 6 }}>جديدة</span>}</> },
      { h: 'الهاتف', r: r => r.phone ? <a href={wa(r)} target="_blank" rel="noreferrer"><bdi>{r.phone}</bdi></a> : '—' },
      { h: 'الرسالة', r: r => <div style={{ maxWidth: 460, whiteSpace: 'pre-line' }}>{r.body}</div> },
      { h: '', r: r => <div className="row2">{r.phone && <a className="btn ghost sm" href={wa(r)} target="_blank" rel="noreferrer">رد واتساب</a>}<button className={'btn sm ' + (r.status === 'new' ? '' : 'ghost')} onClick={() => mark(r)}>{r.status === 'new' ? 'تمت المعالجة' : 'إعادة فتح'}</button></div> },
    ]} />
  </>;
}

/* ---------------- Returns (مرتجعات) ---------------- */
export function Returns({ me }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [rows] = useLoad(`/sales?q=${encodeURIComponent(dq)}`);
  const [pick, setPick] = useState(null);
  const [qtys, setQtys] = useState({});
  const [f, setF] = useState({ reason: '', refund_method: 'cash' });
  const [settings] = useLoad('/settings');
  const [list, reload] = useLoad('/returns');
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ask, confirmEl] = useConfirm();
  const can = me.perms.includes('*') || me.perms.includes('sales_void');
  const open = async r => {
    try { const d = await api(`/sales/${r.id}/returnable`); setPick(d); setQtys({}); setDone(null); }
    catch (e) { toast(e.message, true); }
  };
  const total = pick ? pick.items.reduce((s, it) => s + (Number(qtys[it.id] || 0) * it.price), 0) : 0;
  const submit = async () => {
    const items = Object.entries(qtys).filter(([, v]) => Number(v) > 0).map(([k, v]) => ({ sale_item_id: Number(k), qty: Number(v) }));
    if (!items.length) return toast('حدد الكميات المرتجعة', true);
    setBusy(true);
    try {
      const r = await api('/returns', { method: 'POST', body: { sale_id: pick.sale.id, items, reason: f.reason, refund_method: f.refund_method } });
      setDone({ ...r, sale: pick.sale, items: pick.items.filter(it => Number(qtys[it.id] || 0) > 0).map(it => ({ ...it, qty: Number(qtys[it.id]) })) });
      setPick(null); setQtys({}); reload(); toast('تم تسجيل المرتجع ' + r.return_no);
    } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };
  return <>
    {!pick && <div className="tools"><input className="input" placeholder="رقم الفاتورة أو اسم العميل أو الهاتف" value={q} onChange={e => setQ(e.target.value)} /></div>}
    {!pick && <Table rows={rows ? rows.filter(r => r.status !== 'void') : null} empty="لا توجد فواتير مطابقة" cols={[
      { h: 'الفاتورة', k: 'invoice_no' }, { h: 'التاريخ', r: r => dt(r.created_at) }, { h: 'العميل', r: r => r.customer_name || 'نقدي' },
      { h: 'الإجمالي', num: true, r: r => money(r.total) },
      { h: 'الحالة', r: r => r.status === 'returned' ? <span className="badge">مرتجعة بالكامل</span> : <span className="badge ok">مكتملة</span> },
      { h: '', r: r => <button className="btn ghost sm" disabled={!can} onClick={() => open(r)}>إرجاع</button> }]} />}
    {pick && <div className="card" style={{ padding: 14 }}>
      <div className="row2" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>مرتجع من الفاتورة {pick.sale.invoice_no} · {pick.sale.customer_name || 'عميل نقدي'}</h3>
        <button className="btn ghost sm" onClick={() => { setPick(null); setQtys({}); }}>رجوع</button>
      </div>
      <Table rows={pick.items} cols={[
        { h: 'المنتج', r: r => <>{r.name}{r.imei && <div className="muted" style={{ fontSize: '.72rem' }}><bdi>{r.imei}</bdi></div>}</> },
        { h: 'السعر', num: true, r: r => money(r.price) },
        { h: 'مباع', num: true, k: 'qty' },
        { h: 'مرتجع سابقاً', num: true, k: 'returned' },
        { h: 'المتاح', num: true, k: 'remaining' },
        { h: 'كمية الإرجاع', r: r => <input className="input" style={{ width: 80 }} type="number" min="0" max={r.remaining} value={qtys[r.id] ?? ''} onChange={e => setQtys({ ...qtys, [r.id]: Math.max(0, Math.min(Number(e.target.value || 0), r.remaining)) })} /> },
      ]} />
      {(pick.previous || []).length > 0 && <p className="muted">مرتجعات سابقة على هذه الفاتورة: {pick.previous.map(p => `${p.invoice_no} (${money(p.total)})`).join(' · ')}</p>}
      <div className="fgrid">
        <Field label="سبب الإرجاع"><input className="input" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="مثال: عيب مصنع / العميل غيّر رأيه" /></Field>
        <Field label="طريقة رد المبلغ"><select className="input" value={f.refund_method} onChange={e => setF({ ...f, refund_method: e.target.value })}>
          <option value="cash">كاش</option>
          {((settings && settings.payment_methods) || []).filter(m => m !== 'كاش').map(m => <option key={m} value={m}>{m}</option>)}
          <option value="credit">رصيد للعميل</option>
        </select></Field>
      </div>
      <div className="sum big"><span>إجمالي المرتجع</span><span>{money(total)}</span></div>
      <button className="btn" disabled={busy || total <= 0} onClick={() => ask(`تسجيل مرتجع بقيمة ${money(total)} من الفاتورة ${pick.sale.invoice_no} وإرجاع الكميات إلى المخزون؟`, submit)}>تسجيل المرتجع وإرجاع المخزون</button>
    </div>}
    {done && <div className="card" style={{ padding: 14 }}>
      <h3 style={{ margin: 0 }}>تم تسجيل المرتجع {done.return_no}</h3>
      <p className="muted">الفاتورة الأصلية {done.sale.invoice_no} · المبلغ {money(done.total)} · أُعيدت الكميات إلى المخزون{can ? '' : ''}.</p>
      <div className="row2"><button className="btn ghost sm noprint" onClick={() => window.print()}><Icon n="printer" size={14} /> طباعة / حفظ PDF</button><button className="btn ghost sm" onClick={() => setDone(null)}>تم</button></div>
      <div className="print-only">
        <h2>Z.STORE</h2>
        <p>إيصال مرتجع {done.return_no}</p>
        <p>الفاتورة الأصلية: {done.sale.invoice_no} · العميل: {done.sale.customer_name || 'نقدي'}</p>
        <table><tbody>{done.items.map(i => <tr key={i.id}><td>{i.name}</td><td>{i.qty}</td><td>{money(i.price * i.qty)}</td></tr>)}</tbody></table>
        <p>الإجمالي: {money(done.total)}</p>
      </div>
    </div>}
    <h3>المرتجعات المسجلة</h3>
    <Table rows={list} empty="لا توجد مرتجعات بعد" cols={[
      { h: 'المرتجع', k: 'invoice_no' }, { h: 'الفاتورة', r: r => <bdi>{r.sale_invoice}</bdi> }, { h: 'التاريخ', r: r => dt(r.created_at) },
      { h: 'العميل', r: r => r.customer_name || 'نقدي' }, { h: 'البنود', num: true, k: 'line_count' }, { h: 'المبلغ', num: true, r: r => money(r.total) },
      { h: 'السبب', r: r => r.reason || '—' }, { h: 'بواسطة', r: r => r.user_name || '—' }]} />
    {confirmEl}
  </>;
}

