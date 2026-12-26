import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from './icons.jsx';
import { api, money, dt } from './api.js';
import { useLoad, Table, Modal, Field, CrudPage, useToast, useConfirm, DateField } from './ui.jsx';

/* Enterprise admin sections: offers/coupons, reviews moderation, homepage
   sections, stock alerts, bulk product import. Backend contract:
   CRUD /offers, CRUD /coupons, GET/PUT/DELETE /reviews,
   GET/PUT /sections + POST /sections/publish,
   GET/PUT /stock-alerts, POST /products/bulk.
   Moving offers ticker: settings keys ticker_enabled ('1'/'0'),
   ticker_items (one offer per line, optional "text::/path" link),
   ticker_speed (seconds per loop) — saved via PUT /settings. */

const arr = d => (Array.isArray(d) ? d : d && (d.items || d.data || d.sections || d.reviews || d.offers || d.coupons || d.alerts)) || null;
const numOrNull = v => (v === '' || v == null ? null : Number(v));
const dtIn = v => (v ? String(v).slice(0, 16) : '');
const dtOut = v => (v ? v : null);
const activeBadge = v => (v ? <span className="badge ok">نشط</span> : <span className="badge">موقوف</span>);

/* ---------------- العروض والكوبونات ---------------- */

const OFFER_TYPES = [
  ['daily', 'عرض اليوم'], ['flash', 'فلاش سيل'], ['weekend', 'عرض الويك إند'], ['seasonal', 'موسمي'],
  ['percent', 'خصم نسبة'], ['fixed', 'خصم مبلغ ثابت'], ['bundle', 'باقة (Bundle)'], ['bogo', 'اشتري واحد وخد التاني'],
  ['brand', 'على ماركة'], ['category', 'على قسم'], ['clearance', 'تصفية'],
];
const OFFER_TEMPLATES = [
  ['black-gold', 'أسود × ذهبي'], ['flash', 'فلاش'], ['apple-minimal', 'مينيمال فاتح'], ['featured', 'مميز'],
  ['full-banner', 'بانر كامل'], ['weekend', 'ويك إند'], ['bundle', 'باقة'], ['countdown', 'عدّاد تنازلي'],
];
const typeLabel = t => (OFFER_TYPES.find(x => x[0] === t) || [t, t])[1];
const tplLabel = t => (OFFER_TEMPLATES.find(x => x[0] === t) || [t, t])[1];
const discountText = o => (o.discount_type === 'fixed' ? `${money(o.discount_value)} ج.م` : `${money(o.discount_value)}%`);

function OfferPreview({ f }) {
  const tpl = f.template || 'black-gold';
  return (
    <div className={'offer-preview tpl-' + tpl} aria-label="معاينة العرض">
      <div className="op-badge">{typeLabel(f.type || 'daily')}</div>
      <div className="op-title">{f.title || 'عنوان العرض'}</div>
      <div className="op-discount">{f.discount_type === 'bogo' || f.type === 'bogo' ? '1 + 1' : 'خصم ' + discountText(f)}</div>
      <div className="op-meta">
        {f.brand && <span>على منتجات {f.brand}</span>}
        {Number(f.min_subtotal) > 0 && <span>لطلبات من {money(f.min_subtotal)} ج.م</span>}
        {(f.starts_at || f.ends_at) && <span>{dt(f.starts_at) || 'الآن'} ← {dt(f.ends_at) || 'بدون نهاية'}</span>}
        {tpl === 'countdown' && <span className="op-count" dir="ltr">23 : 59 : 59</span>}
      </div>
      <div className="op-cta">تسوّق العرض</div>
    </div>
  );
}

const OFFER_DEFAULTS = { type: 'daily', template: 'black-gold', title: '', discount_type: 'percent', discount_value: '', product_ids: [], brand: '', category_id: '', starts_at: '', ends_at: '', priority: 0, usage_limit: '', min_subtotal: '', active: 1 };

function Offers() {
  const [data, reload, err] = useLoad('/offers');
  const [cats] = useLoad('/categories');
  const [prods] = useLoad('/products');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  const rows = arr(data);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  /* Quick action / global jump: /offers?new=1 opens the new-offer form once. */
  const [params] = useSearchParams();
  const autoNew = useRef(false);
  useEffect(() => {
    if (!autoNew.current && params.get('new') === '1') { autoNew.current = true; setForm({ ...OFFER_DEFAULTS }); }
  }, [params]);

  const openEdit = r => setForm({
    ...OFFER_DEFAULTS, ...r,
    product_ids: Array.isArray(r.product_ids) ? r.product_ids.map(Number) : String(r.product_ids || '').split(',').map(x => Number(x.trim())).filter(Boolean),
    category_id: r.category_id ?? '', starts_at: dtIn(r.starts_at), ends_at: dtIn(r.ends_at),
    usage_limit: r.usage_limit ?? '', min_subtotal: r.min_subtotal ?? '', brand: r.brand || '',
  });

  const save = async () => {
    if (!String(form.title || '').trim()) return toast('اكتب عنوان العرض', true);
    const dv = Number(form.discount_value);
    if (!(dv > 0) || (form.discount_type === 'percent' && dv > 100)) return toast(form.discount_type === 'percent' ? 'نسبة الخصم لازم تكون بين 1 و100' : 'اكتب قيمة خصم أكبر من صفر', true);
    if (form.starts_at && form.ends_at && form.ends_at <= form.starts_at) return toast('تاريخ النهاية لازم يكون بعد البداية', true);
    setBusy(true);
    const body = {
      type: form.type, template: form.template, title: form.title.trim(),
      discount_type: form.discount_type, discount_value: Number(form.discount_value) || 0,
      product_ids: (form.product_ids || []).map(Number).filter(Boolean),
      brand: form.brand?.trim() || null, category_id: numOrNull(form.category_id),
      starts_at: dtOut(form.starts_at), ends_at: dtOut(form.ends_at),
      priority: Number(form.priority) || 0, usage_limit: numOrNull(form.usage_limit),
      min_subtotal: numOrNull(form.min_subtotal), active: form.active ? 1 : 0,
    };
    try {
      if (form.id) await api(`/offers/${form.id}`, { method: 'PUT', body });
      else await api('/offers', { method: 'POST', body });
      setForm(null); reload(); toast('تم حفظ العرض');
    } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };
  const del = r => ask(`حذف العرض "${r.title}"؟`, async () => {
    try { await api(`/offers/${r.id}`, { method: 'DELETE' }); reload(); toast('تم حذف العرض'); }
    catch (e) { toast(e.message, true); }
  });

  return <>
    <div className="tools"><button className="btn" onClick={() => setForm({ ...OFFER_DEFAULTS })}>+ عرض جديد</button></div>
    {err && <div className="err">{err}</div>}
    <Table empty="لا توجد عروض بعد — أنشئ أول عرض" rows={err ? [] : rows} cols={[
      { h: 'العرض', r: r => <div><b>{r.title}</b><div className="muted" style={{ fontSize: '.78rem' }}>{typeLabel(r.type)} · قالب {tplLabel(r.template)}{r.brand ? ` · ${r.brand}` : ''}</div></div> },
      { h: 'الخصم', num: true, r: r => <span className="badge gold">{discountText(r)}</span> },
      { h: 'الفترة', r: r => <span className="muted" style={{ fontSize: '.85rem' }}>{dt(r.starts_at) || '—'} ← {dt(r.ends_at) || 'بدون نهاية'}</span> },
      { h: 'الأولوية', num: true, k: 'priority' },
      { h: 'الحالة', r: r => activeBadge(r.active) },
      { h: '', r: r => <div className="row2"><button className="btn ghost sm" onClick={() => openEdit(r)}>تعديل</button><button className="btn ghost sm" onClick={() => del(r)}>حذف</button></div> },
    ]} />
    {form && (
      <Modal wide title={form.id ? 'تعديل عرض' : 'عرض جديد'} onClose={() => setForm(null)}
        footer={<><button className="btn ghost" onClick={() => setForm(null)}>إلغاء</button><button className="btn" disabled={busy} onClick={save}>{busy ? '...' : 'حفظ العرض'}</button></>}>
        <div className="offer-form">
          <div className="fgrid">
            <Field label="عنوان العرض" full><input className="input" value={form.title} onChange={e => set('title', e.target.value)} placeholder="مثال: خصم الويك إند على سامسونج" /></Field>
            <Field label="نوع العرض"><select className="input" value={form.type} onChange={e => set('type', e.target.value)}>{OFFER_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="نوع الخصم"><select className="input" value={form.discount_type} onChange={e => set('discount_type', e.target.value)}><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت (ج.م)</option></select></Field>
            <Field label={form.discount_type === 'fixed' ? 'قيمة الخصم (ج.م)' : 'نسبة الخصم %'}><input className="input" type="number" min="0" step="any" value={form.discount_value} onChange={e => set('discount_value', e.target.value)} /></Field>
            <Field label="الأولوية (الأعلى يظهر أولاً)"><input className="input" type="number" value={form.priority} onChange={e => set('priority', e.target.value)} /></Field>
            <Field label="يبدأ في"><DateField type="datetime-local" value={form.starts_at} onChange={v => set('starts_at', v)} /></Field>
            <Field label="ينتهي في"><DateField type="datetime-local" value={form.ends_at} onChange={v => set('ends_at', v)} /></Field>
            <Field label="الماركة (اختياري)"><input className="input" value={form.brand} onChange={e => set('brand', e.target.value)} placeholder="مثال: Samsung" /></Field>
            <Field label="القسم (اختياري)"><select className="input" value={form.category_id} onChange={e => set('category_id', e.target.value)}><option value="">— كل الأقسام —</option>{(arr(cats) || []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="المنتجات المشمولة (اختياري — Ctrl للتحديد المتعدد)" full>
              <select className="input" multiple size={5} value={(form.product_ids || []).map(String)}
                onChange={e => set('product_ids', [...e.target.selectedOptions].map(o => Number(o.value)))}>
                {(arr(prods) || []).map(p => <option key={p.id} value={p.id}>{p.name}{p.brand ? ` — ${p.brand}` : ''}</option>)}
              </select>
              <span className="muted" style={{ fontSize: '.8rem' }}>{(form.product_ids || []).length ? `تم اختيار ${(form.product_ids || []).length} منتج` : 'بدون تحديد = العرض على الماركة/القسم أو الكل'}</span>
            </Field>
            <Field label="حد الاستخدام (مرات)"><input className="input" type="number" min="0" value={form.usage_limit} onChange={e => set('usage_limit', e.target.value)} placeholder="بدون حد" /></Field>
            <Field label="أقل قيمة طلب (ج.م)"><input className="input" type="number" min="0" step="any" value={form.min_subtotal} onChange={e => set('min_subtotal', e.target.value)} placeholder="بدون حد" /></Field>
            <Field label="الحالة"><label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!form.active} onChange={e => set('active', e.target.checked ? 1 : 0)} /> نشط ويظهر في الموقع</label></Field>
          </div>
          <div className="offer-side">
            <Field label="قالب العرض">
              <div className="tpl-picker">
                {OFFER_TEMPLATES.map(([v, l]) => (
                  <button key={v} type="button" className={'tpl-opt tpl-' + v + (form.template === v ? ' sel' : '')} onClick={() => set('template', v)} aria-pressed={form.template === v}>
                    <span className="tpl-swatch" /><span>{l}</span>
                  </button>
                ))}
              </div>
            </Field>
            <div className="muted" style={{ fontSize: '.82rem', margin: '12px 0 6px' }}>معاينة حية</div>
            <OfferPreview f={form} />
          </div>
        </div>
      </Modal>
    )}
    {confirmEl}
  </>;
}

function Coupons() {
  return <CrudPage path="coupons" title="كوبون" search={false}
    defaults={{ code: '', type: 'percent', value: '', min_subtotal: '', max_discount: '', starts_at: '', ends_at: '', usage_limit: '', per_phone_limit: '', active: 1 }}
    toForm={r => ({ ...r, starts_at: dtIn(r.starts_at), ends_at: dtIn(r.ends_at), min_subtotal: r.min_subtotal ?? '', max_discount: r.max_discount ?? '', usage_limit: r.usage_limit ?? '', per_phone_limit: r.per_phone_limit ?? '' })}
    beforeSave={f => {
      if (!String(f.code || '').trim()) throw new Error('اكتب كود الكوبون');
      if (!(Number(f.value) > 0) || (f.type === 'percent' && Number(f.value) > 100)) throw new Error(f.type === 'percent' ? 'نسبة الخصم لازم تكون بين 1 و100' : 'اكتب قيمة خصم أكبر من صفر');
      if (f.starts_at && f.ends_at && f.ends_at <= f.starts_at) throw new Error('تاريخ النهاية لازم يكون بعد البداية');
      return {
      code: String(f.code || '').trim().toUpperCase(), type: f.type, value: Number(f.value) || 0,
      min_subtotal: numOrNull(f.min_subtotal), max_discount: numOrNull(f.max_discount),
      starts_at: dtOut(f.starts_at), ends_at: dtOut(f.ends_at),
      usage_limit: numOrNull(f.usage_limit), per_phone_limit: numOrNull(f.per_phone_limit),
      active: f.active ? 1 : 0,
      };
    }}
    columns={[
      { h: 'الكود', r: r => <bdi><b>{r.code}</b></bdi> },
      { h: 'الخصم', num: true, r: r => <span className="badge gold">{r.type === 'fixed' ? `${money(r.value)} ج.م` : `${money(r.value)}%`}</span> },
      { h: 'أقل طلب', num: true, r: r => (r.min_subtotal ? money(r.min_subtotal) : '—') },
      { h: 'الحد الأقصى للخصم', num: true, r: r => (r.max_discount ? money(r.max_discount) : '—') },
      { h: 'الفترة', r: r => <span className="muted" style={{ fontSize: '.85rem' }}>{dt(r.starts_at) || '—'} ← {dt(r.ends_at) || 'بدون نهاية'}</span> },
      { h: 'حد الاستخدام', num: true, r: r => r.usage_limit ?? '∞' },
      { h: 'لكل رقم', num: true, r: r => r.per_phone_limit ?? '∞' },
      { h: 'الحالة', r: r => activeBadge(r.active) },
    ]}
    fields={[
      { k: 'code', l: 'كود الكوبون', ltr: true }, { k: 'type', l: 'النوع', t: 'select', opts: [['percent', 'نسبة %'], ['fixed', 'مبلغ ثابت (ج.م)']] },
      { k: 'value', l: 'القيمة', t: 'number' }, { k: 'min_subtotal', l: 'أقل قيمة طلب (ج.م)', t: 'number' },
      { k: 'max_discount', l: 'الحد الأقصى للخصم (ج.م)', t: 'number' },
      { k: 'starts_at', l: 'يبدأ في', t: 'datetime-local' }, { k: 'ends_at', l: 'ينتهي في', t: 'datetime-local' },
      { k: 'usage_limit', l: 'حد الاستخدام الكلي (مرات)', t: 'number' }, { k: 'per_phone_limit', l: 'حد الاستخدام لكل رقم هاتف', t: 'number' },
      { k: 'active', l: 'الحالة', t: 'check', text: 'نشط' },
    ]} />;
}

/* ---------------- شريط العروض المتحرك (Ticker) ---------------- */

const clampSpeed = v => Math.min(120, Math.max(5, Math.round(Number(v) || 30)));
/* One offer per line; optional link after "::" — e.g. خصم 20% على سامسونج::/products?offers=1 */
export const parseTicker = text => String(text || '').split('\n').map(l => l.trim()).filter(Boolean)
  .map(l => { const i = l.indexOf('::'); return i > 0 ? { text: l.slice(0, i).trim(), link: l.slice(i + 2).trim() } : { text: l, link: '' }; })
  .filter(x => x.text);

function TickerPreview({ items, speed, enabled }) {
  if (!items.length) return <div className="ticker-preview empty-ticker"><span>اكتب عرضاً واحداً على الأقل لتظهر المعاينة هنا</span></div>;
  /* Two identical halves so the -50% loop is seamless, however few offers. */
  const half = Array.from({ length: Math.max(1, Math.ceil(6 / items.length)) }, () => items).flat();
  const seq = [...half, ...half];
  return (
    <div className={'ticker-preview' + (enabled ? '' : ' off')} dir="ltr" aria-label="معاينة شريط العروض">
      <div className="ticker-track" style={{ animationDuration: `${clampSpeed(speed)}s` }}>
        {seq.map((it, i) => (
          <span className="ticker-item" key={i} dir="auto">
            <span className="ticker-dot" aria-hidden="true" />
            {it.link ? <span className="ticker-link">{it.text}</span> : it.text}
          </span>
        ))}
      </div>
    </div>
  );
}

export function TickerSettings() {
  const [s, reload, err] = useLoad('/settings');
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (s && !f) setF({ enabled: String(s.ticker_enabled ?? '0') === '1', items: s.ticker_items || '', speed: clampSpeed(s.ticker_speed) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);
  if (err) return <div className="err">{err}</div>;
  if (!f) return <div className="spinner" />;
  const items = parseTicker(f.items);
  const dirty = !!s && (f.enabled !== (String(s.ticker_enabled ?? '0') === '1') || f.items !== (s.ticker_items || '') || f.speed !== clampSpeed(s.ticker_speed));
  const save = async () => {
    if (f.enabled && !items.length) return toast('اكتب عرضاً واحداً على الأقل أو عطّل الشريط', true);
    if (items.length > 20) return toast('الشريط يعرض 20 عرضاً كحد أقصى — قلّل الأسطر', true);
    const badLink = items.find(i => i.link && !/^\/(?!\/)/.test(i.link));
    if (badLink) return toast('رابط العرض لازم يكون مساراً داخل الموقع يبدأ بـ / — راجع: ' + badLink.text, true);
    const body = {
      ticker_enabled: f.enabled ? '1' : '0',
      ticker_items: f.items.split('\n').map(x => x.trim()).filter(Boolean).join('\n'),
      ticker_speed: String(clampSpeed(f.speed)),
    };
    setBusy(true);
    try {
      await api('/settings', { method: 'PUT', body });
      /* The settings endpoint only persists whitelisted keys; verify the
         ticker keys actually stuck instead of claiming success blindly. */
      const chk = await api('/settings').catch(() => null);
      if (!chk || String(chk.ticker_enabled ?? '') !== body.ticker_enabled)
        toast('أُرسلت الإعدادات لكن الخادم لم يحفظ مفاتيح الشريط بعد — تأكد من تحديث الخادم', true);
      else toast('تم حفظ شريط العروض');
      reload();
    } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };
  return (
    <div className="card ticker-card">
      <div className="ticker-head">
        <div>
          <h3 style={{ margin: 0 }}>شريط العروض المتحرك</h3>
          <div className="muted" style={{ fontSize: '.88rem' }}>شريط أسود × ذهبي أعلى الموقع يعرض عروضك بشكل متحرك. مرّر الماوس فوق المعاينة لإيقاف الحركة.</div>
        </div>
        <label className="switch" title={f.enabled ? 'الشريط ظاهر في الموقع' : 'الشريط مخفي'}>
          <input type="checkbox" checked={f.enabled} onChange={e => setF({ ...f, enabled: e.target.checked })} />
          <span className="switch-ui" aria-hidden="true" />
          <b>{f.enabled ? 'مفعّل' : 'معطّل'}</b>
        </label>
      </div>
      <TickerPreview items={items} speed={f.speed} enabled={f.enabled} />
      {!f.enabled && <div className="muted" style={{ fontSize: '.85rem' }}>الشريط معطّل حالياً — لن يظهر في الموقع حتى تفعّله وتحفظ.</div>}
      <Field label={`العروض — عرض واحد في كل سطر (${items.length})`} full>
        <textarea className="input" rows={5} value={f.items} onChange={e => setF({ ...f, items: e.target.value })}
          placeholder={'خصم حتى 30% على الإكسسوارات\nشحن مجاني للطلبات فوق 2000 ج.م::/products?offers=1\nتقسيط بدون فوائد'} />
        <span className="muted" style={{ fontSize: '.82rem' }}>
          لربط العرض بصفحة في الموقع اكتب بعده <bdi>::</bdi> ثم المسار — مثال: <bdi>خصم الويك إند::/products?offers=1</bdi>
        </span>
      </Field>
      <div className="ticker-speed">
        <Field label={`سرعة الحركة — دورة كاملة كل ${clampSpeed(f.speed)} ثانية (الأقل = أسرع)`}>
          <div className="speed-row">
            <input type="range" min="5" max="120" step="1" value={clampSpeed(f.speed)} aria-label="سرعة الشريط بالثواني"
              onChange={e => setF({ ...f, speed: Number(e.target.value) })} />
            <input className="input speed-num" type="number" min="5" max="120" value={f.speed} aria-label="السرعة بالثواني"
              onChange={e => setF({ ...f, speed: e.target.value })} onBlur={() => setF({ ...f, speed: clampSpeed(f.speed) })} />
            <span className="muted">ثانية</span>
          </div>
        </Field>
      </div>
      <div className="tools">
        <button className="btn" disabled={busy || !dirty} onClick={save}>{busy ? '...' : 'حفظ الشريط'}</button>
        {dirty && <span className="badge warn">تعديلات غير محفوظة</span>}
      </div>
    </div>
  );
}

export function OffersCoupons() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState(() => (['offers', 'coupons', 'ticker'].includes(params.get('tab')) ? params.get('tab') : 'offers'));
  useEffect(() => { const t = params.get('tab'); if (['offers', 'coupons', 'ticker'].includes(t)) setTab(t); }, [params]);
  return <>
    <div className="tools">{[['offers', 'العروض'], ['coupons', 'الكوبونات'], ['ticker', 'شريط العروض المتحرك']].map(([k, l]) => <button key={k} className={'btn ' + (tab === k ? '' : 'ghost')} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'offers' ? <Offers /> : tab === 'coupons' ? <Coupons /> : <TickerSettings />}
  </>;
}

/* ---------------- تقييمات العملاء ---------------- */

const REVIEW_STATUS = { pending: ['بانتظار المراجعة', 'warn'], approved: ['معتمدة', 'ok'], rejected: ['مرفوضة', 'bad'] };
const Stars = ({ n }) => <span className="stars" dir="ltr" aria-label={`${n || 0} من 5`}>{'★★★★★'.slice(0, Math.max(0, Math.min(5, Math.round(Number(n) || 0))))}<span className="stars-off">{'★★★★★'.slice(Math.max(0, Math.min(5, Math.round(Number(n) || 0))))}</span></span>;

export function Reviews() {
  const [filter, setFilter] = useState('pending');
  const [data, reload, err] = useLoad(`/reviews${filter ? `?status=${filter}` : ''}`);
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  const rows = arr(data);
  const act = async (r, status, msg) => {
    try { await api(`/reviews/${r.id}`, { method: 'PUT', body: { status } }); reload(); toast(msg); }
    catch (e) { toast(e.message, true); }
  };
  const feat = async r => { try { await api(`/reviews/${r.id}`, { method: 'PUT', body: { featured: r.featured ? 0 : 1 } }); reload(); toast(r.featured ? 'تم إلغاء تمييز التقييم' : 'تم تمييز التقييم — هيظهر أولاً في الرئيسية'); } catch (e) { toast(e.message, true); } };
  const del = r => ask('حذف هذا التقييم نهائياً؟', async () => {
    try { await api(`/reviews/${r.id}`, { method: 'DELETE' }); reload(); toast('تم حذف التقييم'); }
    catch (e) { toast(e.message, true); }
  });
  return <>
    <p className="muted">العميل بيكتب تقييمه من صفحة المنتج في الموقع (نجوم + اسم + تعليق)، وبيوصلك هنا بانتظار المراجعة. الاعتماد ينشره على صفحة المنتج وقسم تقييمات العملاء في الرئيسية، و«تمييز» يخليه يظهر أولاً. ترتيب وإظهار قسم الرئيسية من تخصيص الرئيسية.</p>
    <div className="tools">
      {[['pending', 'بانتظار المراجعة'], ['approved', 'معتمدة'], ['rejected', 'مرفوضة'], ['', 'الكل']].map(([k, l]) =>
        <button key={k || 'all'} className={'btn ' + (filter === k ? '' : 'ghost')} onClick={() => setFilter(k)}>{l}</button>)}
    </div>
    {err && <div className="err">{err}</div>}
    <Table empty="لا توجد تقييمات في هذا التصنيف" rows={err ? [] : rows} cols={[
      { h: 'العميل', r: r => <div><b>{r.customer_name || r.name || r.author || '—'}</b>{r.phone && <div className="muted" style={{ fontSize: '.78rem' }}><bdi>{r.phone}</bdi></div>}</div> },
      { h: 'المنتج', r: r => r.product_name || (r.product_id ? `#${r.product_id}` : '—') },
      { h: 'التقييم', r: r => <Stars n={r.rating ?? r.stars} /> },
      { h: 'التعليق', r: r => <span style={{ whiteSpace: 'pre-wrap' }}>{r.comment || r.body || r.text || '—'}</span> },
      { h: 'التاريخ', r: r => <span className="muted">{dt(r.created_at)}</span> },
      { h: 'الحالة', r: r => { const s = REVIEW_STATUS[r.status] || [r.status || '—', '']; return <span className={'badge ' + s[1]}>{s[0]}</span>; } },
      { h: '', r: r => <div className="row2">
        {r.status !== 'approved' && <button className="btn sm" onClick={() => act(r, 'approved', 'تم اعتماد التقييم')}>اعتماد</button>}
        {r.status !== 'rejected' && <button className="btn ghost sm" onClick={() => act(r, 'rejected', 'تم رفض التقييم')}>رفض</button>}
        {r.status === 'approved' && <button className="btn ghost sm" onClick={() => feat(r)}>{r.featured ? '★ مميز في الرئيسية' : 'تمييز في الرئيسية'}</button>}
        <button className="btn ghost sm" onClick={() => del(r)}>حذف</button>
      </div> },
    ]} />
    {confirmEl}
  </>;
}

/* ---------------- تخصيص الرئيسية ---------------- */

export function HomepageSections() {
  const [data, reload, err] = useLoad('/sections');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState('');
  const [draftSaved, setDraftSaved] = useState(false);
  const [dragIdx, setDragIdx] = useState(null);
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  const rows = draft ?? arr(data);
  const touch = next => { setDraftSaved(false); setDraft(next.map((s, i) => ({ ...s, sort: i }))); };
  const move = (i, d) => {
    const next = [...rows]; const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]]; touch(next);
  };
  /* HTML5 drag-and-drop via the grip handle (so title editing/selection in
     the row still works); rows reorder live as the dragged row passes over
     them. Up/down buttons remain as the touch/keyboard fallback. */
  const onDragStart = (e, i) => {
    setDragIdx(i);
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', rows[i].key); } catch (_) {}
    const row = e.currentTarget.closest('.section-row');
    if (row && e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(row, 24, 24);
  };
  const onDragOver = (e, i) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragIdx === null || dragIdx === i) return;
    const next = [...rows];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(i, 0, moved);
    setDragIdx(i);
    touch(next);
  };
  const endDrag = () => setDragIdx(null);
  const payload = () => rows.map((s, i) => ({ key: s.key, title: s.title, enabled: s.enabled ? 1 : 0, sort: i }));
  const saveDraft = async () => {
    setBusy('draft');
    try { await api('/sections', { method: 'PUT', body: payload() }); setDraftSaved(true); toast('تم حفظ المسودة'); reload(); }
    catch (e) { toast(e.message, true); } finally { setBusy(''); }
  };
  const doPublish = async () => {
    setBusy('publish');
    try {
      await api('/sections', { method: 'PUT', body: payload() });
      await api('/sections/publish', { method: 'POST', body: {} });
      setDraft(null); reload(); toast('تم نشر الصفحة الرئيسية');
    } catch (e) { toast(e.message, true); } finally { setBusy(''); }
  };
  const publish = () => ask('نشر ترتيب الأقسام الحالي على الموقع الآن؟ سيظهر للزوار فوراً.', doPublish);
  if (err) return <div className="err">{err}</div>;
  if (!rows) return <div className="spinner" />;
  return <>
    <div className="card" style={{ padding: 14 }}>
      <b>ترتيب أقسام الصفحة الرئيسية</b>
      <div className="muted" style={{ fontSize: '.88rem' }}>اسحب القسم من مقبض السحب لإعادة ترتيبه (أو استخدم الأسهم)، وفعّل أو عطّل كل قسم، ثم «حفظ المسودة» للاحتفاظ بالتعديلات، و«نشر» لتطبيقها على الموقع. المعاينة الفعلية تكون على واجهة المتجر بعد النشر.</div>
    </div>
    {rows.length === 0 ? <div className="empty card">لا توجد أقسام مُعرّفة بعد</div> : (
      <div className="sections-list">
        {rows.map((s, i) => (
          <div key={s.key}
            className={'section-row card' + (s.enabled ? '' : ' off') + (dragIdx === i ? ' dragging' : '')}
            onDragOver={e => onDragOver(e, i)} onDrop={e => { e.preventDefault(); endDrag(); }}>
            <span className="sec-grip" draggable title="اسحب لإعادة الترتيب" aria-label={`اسحب قسم ${s.title || s.key} لإعادة ترتيبه`}
              onDragStart={e => onDragStart(e, i)} onDragEnd={endDrag}><Icon n="grip" size={18} /></span>
            <span className="sec-num">{i + 1}</span>
            <div className="sec-main">
              <input className="input sec-title" value={s.title || ''} aria-label="عنوان القسم"
                onChange={e => touch(rows.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
              <span className="muted" style={{ fontSize: '.78rem' }}><bdi>{s.key}</bdi></span>
            </div>
            <label className="sec-toggle">
              <input type="checkbox" checked={!!s.enabled} onChange={e => touch(rows.map((x, j) => (j === i ? { ...x, enabled: e.target.checked ? 1 : 0 } : x)))} />
              {s.enabled ? 'ظاهر' : 'مخفي'}
            </label>
            <div className="row2">
              <button className="btn ghost sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="نقل لأعلى"><Icon n="chevup" size={15} /></button>
              <button className="btn ghost sm" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="نقل لأسفل"><Icon n="chevdown" size={15} /></button>
            </div>
          </div>
        ))}
      </div>
    )}
    <div className="tools">
      <button className="btn ghost" disabled={!!busy || !rows.length} onClick={saveDraft}>{busy === 'draft' ? '...' : 'حفظ المسودة'}</button>
      <button className="btn" disabled={!!busy || !rows.length} onClick={publish}>{busy === 'publish' ? '...' : 'نشر على الموقع'}</button>
      {draft && <span className="badge warn">{draftSaved ? 'مسودة محفوظة — غير منشورة بعد' : 'تعديلات غير محفوظة'}</span>}
    </div>
    {confirmEl}
  </>;
}

/* ---------------- تنبيهات التوفر ---------------- */

export function StockAlerts() {
  const [data, reload, err] = useLoad('/stock-alerts');
  const [filter, setFilter] = useState('pending');
  const toast = useToast();
  const all = arr(data);
  const isDone = r => ['done', 'notified', 'closed'].includes(r.status);
  const rows = all && all.filter(r => filter === '' || (filter === 'done' ? isDone(r) : !isDone(r)));
  const done = async r => {
    try { await api(`/stock-alerts/${r.id}`, { method: 'PUT', body: { status: 'done' } }); reload(); toast('تم تعليم التنبيه كمنجز'); }
    catch (e) { toast(e.message, true); }
  };
  return <>
    <div className="tools">
      {[['pending', 'بانتظار التوفر'], ['done', 'تم إنجازها'], ['', 'الكل']].map(([k, l]) =>
        <button key={k || 'all'} className={'btn ' + (filter === k ? '' : 'ghost')} onClick={() => setFilter(k)}>{l}</button>)}
      {all && <span className="badge gold">{all.filter(r => !isDone(r)).length} تنبيه مفتوح</span>}
    </div>
    {err && <div className="err">{err}</div>}
    <Table empty="لا توجد تنبيهات توفر هنا" rows={err ? [] : rows} cols={[
      { h: 'المنتج', r: r => <b>{r.product_name || r.name || (r.product_id ? `#${r.product_id}` : '—')}</b> },
      { h: 'العميل', r: r => r.customer_name || r.name_customer || '—' },
      { h: 'الهاتف', r: r => (r.phone ? <bdi>{r.phone}</bdi> : '—') },
      { h: 'البريد', r: r => (r.email ? <bdi>{r.email}</bdi> : '—') },
      { h: 'التاريخ', r: r => <span className="muted">{dt(r.created_at)}</span> },
      { h: 'الحالة', r: r => (isDone(r) ? <span className="badge ok">تم</span> : <span className="badge warn">بانتظار التوفر</span>) },
      { h: '', r: r => !isDone(r) && <button className="btn sm" onClick={() => done(r)}>تعليم كمنجز</button> },
    ]} />
  </>;
}

/* ---------------- إضافة منتجات بالجملة ---------------- */

const BULK_COLS = ['name', 'brand', 'category_id', 'price', 'old_price', 'cost', 'stock', 'min_stock', 'image', 'description', 'barcode', 'sku', 'colors', 'storages', 'condition', 'warranty_months', 'ram'];
const BULK_ALIASES = {
  'الاسم': 'name', 'اسم المنتج': 'name', 'الماركة': 'brand', 'البراند': 'brand', 'القسم': 'category_id', 'category': 'category_id',
  'السعر': 'price', 'سعر البيع': 'price', 'السعر قبل الخصم': 'old_price', 'التكلفة': 'cost', 'سعر التكلفة': 'cost',
  'الكمية': 'stock', 'المخزون': 'stock', 'حد التنبيه': 'min_stock', 'الصورة': 'image', 'رابط الصورة': 'image', 'image_url': 'image',
  'الوصف': 'description', 'الباركود': 'barcode', 'الألوان': 'colors', 'السعات': 'storages', 'الحالة': 'condition', 'الضمان': 'warranty_months', 'الرام': 'ram', 'RAM': 'ram',
};
const BULK_NUM = new Set(['category_id', 'price', 'old_price', 'cost', 'stock', 'min_stock', 'warranty_months', 'active', 'featured', 'is_new', 'track_imei']);
const BULK_EXAMPLE = [
  BULK_COLS.join(','),
  'iPhone 15 Pro,Apple,,52000,56000,47000,10,2,https://example.com/iphone15.jpg,وصف المنتج,123456789,IP15P-256,"أسود,أبيض","128GB,256GB",new,12,8GB',
  'Samsung Galaxy A55,Samsung,,18500,,16000,25,3,https://example.com/a55.jpg,,987654321,SM-A55,"أزرق","128GB,256GB",new,12,8GB',
].join('\n');

function parseDelimited(text) {
  const first = text.split('\n').find(l => l.trim()) || '';
  const delim = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ',';
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(x => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(x => x.trim())) rows.push(row);
  if (rows.length < 2) throw new Error('الصق صف العناوين وصف منتج واحد على الأقل');
  const head = rows[0].map(h => BULK_ALIASES[h.trim()] || h.trim());
  if (!head.includes('name')) throw new Error('لازم عمود name (أو الاسم) في صف العناوين');
  return rows.slice(1).map(cells => {
    const o = {};
    head.forEach((k, i) => { const v = (cells[i] ?? '').trim(); if (k && v !== '') { if (BULK_NUM.has(k) && !Number.isFinite(Number(v.replace(/,/g, '')))) throw new Error(`قيمة رقمية غير صحيحة في عمود ${k}: ${v}`); o[k] = BULK_NUM.has(k) ? Number(v.replace(/,/g, '')) : v; } });
    return o;
  });
}

function parseBulk(text) {
  const t = text.trim();
  if (!t) throw new Error('الصق بيانات المنتجات أولاً');
  if (t.startsWith('[') || t.startsWith('{')) {
    const j = JSON.parse(t);
    const list = Array.isArray(j) ? j : j.products;
    if (!Array.isArray(list) || !list.length) throw new Error('صيغة JSON غير صحيحة — المتوقع مصفوفة منتجات');
    return list.map(o => { if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('كل منتج في JSON لازم يكون كائناً فيه name على الأقل'); const { image_url, ...rest } = o; return image_url && !rest.image ? { ...rest, image: image_url } : rest; });
  }
  return parseDelimited(t);
}

export function BulkProducts() {
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    try { return { list: parseBulk(text) }; } catch (e) { return { error: e.message }; }
  }, [text]);

  const downloadTemplate = () => {
    const blob = new Blob(['\ufeff' + BULK_EXAMPLE], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'zstore-products-template.csv'; a.click();
    URL.revokeObjectURL(a.href);
  };
  const submit = async () => {
    if (!parsed?.list) return;
    setBusy(true); setResult(null);
    try {
      const r = await api('/products/bulk', { method: 'POST', body: { products: parsed.list } });
      const created = Array.isArray(r.created) ? r.created.length : Number(r.created) || 0;
      setResult({ created, errors: r.errors || [] });
      toast(`تم إنشاء ${created} منتج${(r.errors || []).length ? ` و${r.errors.length} صف فيه أخطاء` : ''}`, !(created > 0));
    } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };

  return <>
    <div className="card" style={{ padding: 16 }}>
      <h3 style={{ marginTop: 0 }}>إضافة منتجات بالجملة</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        ارفع ملف CSV أو الصق بيانات CSV أو TSV (من إكسل مباشرة) مع صف عناوين، أو JSON كمصفوفة منتجات. الأعمدة المدعومة:
        {' '}<bdi>{BULK_COLS.join(', ')}</bdi> — وعمود <bdi>image</bdi> (أو <bdi>image_url</bdi>) يقبل رابط صورة مباشر لكل منتج، وعمود <bdi>ram</bdi> (الرام) بيغذّي فلتر الرام في الموقع (مثال: <bdi>8GB</bdi>). العناوين العربية مدعومة أيضاً (الاسم، الماركة، السعر، الرام...).
      </p>
      <div className="tools" style={{ marginBottom: 12 }}>
        <button className="btn ghost" onClick={downloadTemplate}><Icon n="download" size={15} /> تنزيل قالب CSV</button>
        <button className="btn ghost" onClick={() => setText(BULK_EXAMPLE)}>تعبئة مثال</button>
        <label className="btn ghost" style={{ cursor: 'pointer' }}>📂 رفع ملف CSV<input type="file" accept=".csv,.tsv,.txt,.json,text/csv,application/json" hidden aria-label="رفع ملف منتجات CSV" onChange={async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 2 * 1024 * 1024) return toast('الملف أكبر من 2MB', true); setText(await f.text()); setResult(null); toast('تم تحميل الملف: ' + f.name); }} /></label>
        {text && <button className="btn ghost" onClick={() => { setText(''); setResult(null); }}>مسح</button>}
      </div>
      <textarea className="input bulk-input" dir="ltr" rows={10} aria-label="بيانات المنتجات بالجملة" value={text} onChange={e => setText(e.target.value)}
        placeholder={'name,brand,price,stock,image\niPhone 15,Apple,52000,10,https://…'} />
      {parsed?.error && <div className="err" style={{ marginTop: 10 }}>{parsed.error}</div>}
      {parsed?.list && <>
        <div className="tools" style={{ marginTop: 12 }}>
          <span className="badge gold">جاهز للإرسال: {parsed.list.length} منتج</span>
          <button className="btn" disabled={busy} onClick={submit}>{busy ? 'جاري الإضافة...' : `إضافة ${parsed.list.length} منتج`}</button>
        </div>
        <div style={{ marginTop: 12 }}>
          <Table rows={parsed.list.slice(0, 8).map((p, i) => ({ id: i, ...p }))} cols={[
            { h: '#', num: true, r: r => r.id + 1 },
            { h: '', r: r => (r.image ? <img className="thumb" src={r.image} alt="" /> : <Icon n="phone" />) },
            { h: 'الاسم', k: 'name' }, { h: 'الماركة', k: 'brand' },
            { h: 'السعر', num: true, r: r => (r.price != null ? money(r.price) : '—') },
            { h: 'الكمية', num: true, r: r => r.stock ?? '—' },
          ]} />
          {parsed.list.length > 8 && <p className="muted">معاينة أول 8 صفوف فقط من {parsed.list.length}.</p>}
        </div>
      </>}
    </div>
    {result && (
      <div className="card" style={{ padding: 16 }}>
        <h3 style={{ marginTop: 0 }}>نتيجة الإضافة</h3>
        <div className="row2">
          <span className="badge ok">تم إنشاء {result.created} منتج</span>
          {result.errors.length > 0 && <span className="badge bad">{result.errors.length} صف فشل</span>}
        </div>
        {result.errors.length > 0 && <div style={{ marginTop: 12 }}>
          <Table rows={result.errors.map((e, i) => ({ id: i, ...e }))} cols={[
            { h: 'الصف', num: true, r: r => r.row ?? r.id + 1 },
            { h: 'الخطأ', r: r => <span className="err">{r.error || r.message || 'خطأ غير معروف'}</span> },
          ]} />
        </div>}
      </div>
    )}
  </>;
}

/* ---------------- متغيرات المنتجات (Variants) ----------------
   API: GET/POST /variants, PUT/DELETE /variants/:id (write: products perm).
   Variant price null = falls back to the product price. */

const VARIANT_DEFAULTS = { product_id: '', color: '', storage: '', sku: '', barcode: '', price: '', stock: 0, active: 1 };

export function Variants() {
  const [filterProduct, setFilterProduct] = useState('');
  const [data, reload, err] = useLoad(`/variants${filterProduct ? `?product_id=${filterProduct}` : ''}`);
  const [prods] = useLoad('/products');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  const rows = arr(data);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const prodName = id => ((arr(prods) || []).find(p => String(p.id) === String(id)) || {}).name || '';

  const save = async () => {
    if (!form.product_id) return toast('اختر المنتج', true);
    if (!String(form.color || '').trim() && !String(form.storage || '').trim()) return toast('اكتب اللون أو السعة على الأقل', true);
    if (form.price !== '' && form.price != null && !(Number(form.price) >= 0)) return toast('السعر لازم يكون صفراً أو أكبر', true);
    setBusy(true);
    const body = {
      product_id: Number(form.product_id), color: form.color?.trim() || null, storage: form.storage?.trim() || null,
      sku: form.sku?.trim() || null, barcode: form.barcode?.trim() || null,
      price: form.price === '' || form.price == null ? null : Number(form.price),
      stock: Math.max(0, Number(form.stock) || 0), active: form.active ? 1 : 0,
    };
    try {
      if (form.id) await api(`/variants/${form.id}`, { method: 'PUT', body });
      else await api('/variants', { method: 'POST', body });
      setForm(null); reload(); toast('تم حفظ المتغير');
    } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };
  const del = r => ask(`حذف متغير "${r.product_name} — ${[r.color, r.storage].filter(Boolean).join(' / ')}"؟`, async () => {
    try { await api(`/variants/${r.id}`, { method: 'DELETE' }); reload(); toast('تم حذف المتغير'); }
    catch (e) { toast(e.message, true); }
  });

  return <>
    <div className="tools">
      <select className="input" style={{ maxWidth: 280 }} value={filterProduct} onChange={e => setFilterProduct(e.target.value)} aria-label="تصفية حسب المنتج">
        <option value="">كل المنتجات</option>
        {(arr(prods) || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button className="btn" onClick={() => setForm({ ...VARIANT_DEFAULTS, product_id: filterProduct })}>+ متغير جديد</button>
    </div>
    {err && <div className="err">{err}</div>}
    <Table empty="لا توجد متغيرات بعد — أضف لوناً/سعة لمنتج" rows={err ? [] : rows} cols={[
      { h: 'المنتج', r: r => <b>{r.product_name || prodName(r.product_id) || `#${r.product_id}`}</b> },
      { h: 'اللون', r: r => r.color || '—' },
      { h: 'السعة', r: r => r.storage || '—' },
      { h: 'SKU', r: r => (r.sku ? <bdi>{r.sku}</bdi> : '—') },
      { h: 'السعر', num: true, r: r => <>{money(r.price)}{Number(r.price) === Number(r.product_price) && <span className="muted" style={{ fontSize: '.75rem' }}> (سعر المنتج)</span>}</> },
      { h: 'المخزون', num: true, r: r => <span className={'badge ' + (Number(r.stock) > 0 ? 'ok' : 'bad')}>{r.stock}</span> },
      { h: 'الحالة', r: r => activeBadge(r.active) },
      { h: '', r: r => <div className="row2">
        <button className="btn ghost sm" onClick={() => setForm({ ...VARIANT_DEFAULTS, ...r, color: r.color || '', storage: r.storage || '', sku: r.sku || '', barcode: r.barcode || '', price: r.price ?? '' })}>تعديل</button>
        <button className="btn ghost sm" onClick={() => del(r)}>حذف</button>
      </div> },
    ]} />
    {form && (
      <Modal title={form.id ? 'تعديل متغير' : 'متغير جديد'} onClose={() => setForm(null)}
        footer={<><button className="btn ghost" onClick={() => setForm(null)}>إلغاء</button><button className="btn" disabled={busy} onClick={save}>{busy ? '...' : 'حفظ'}</button></>}>
        <div className="fgrid">
          <Field label="المنتج" full>
            <select className="input" value={form.product_id} onChange={e => set('product_id', e.target.value)}>
              <option value="">— اختر المنتج —</option>
              {(arr(prods) || []).map(p => <option key={p.id} value={p.id}>{p.name}{p.brand ? ` — ${p.brand}` : ''}</option>)}
            </select>
          </Field>
          <Field label="اللون"><input className="input" value={form.color} onChange={e => set('color', e.target.value)} placeholder="مثال: أسود" /></Field>
          <Field label="السعة"><input className="input" value={form.storage} onChange={e => set('storage', e.target.value)} placeholder="مثال: 256GB" /></Field>
          <Field label="السعر (فارغ = سعر المنتج)"><input className="input" type="number" min="0" step="any" value={form.price} onChange={e => set('price', e.target.value)} /></Field>
          <Field label="المخزون"><input className="input" type="number" min="0" value={form.stock} onChange={e => set('stock', e.target.value)} /></Field>
          <Field label="SKU"><input className="input" dir="ltr" value={form.sku} onChange={e => set('sku', e.target.value)} /></Field>
          <Field label="الباركود"><input className="input" dir="ltr" value={form.barcode} onChange={e => set('barcode', e.target.value)} /></Field>
          <Field label="الحالة"><label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!form.active} onChange={e => set('active', e.target.checked ? 1 : 0)} /> ظاهر في الموقع</label></Field>
        </div>
      </Modal>
    )}
    {confirmEl}
  </>;
}

/* ---------------- المخازن وكمياتها (Warehouses) ----------------
   API: CRUD /warehouses, GET/PUT /warehouses/:id/stock (inventory perm).
   Warehouse quantities are per-location bookkeeping; they do not change
   the sellable product stock. */

function WarehouseStock({ warehouse, onClose }) {
  const [data, reload, err] = useLoad(`/warehouses/${warehouse.id}/stock`);
  const [prods] = useLoad('/products');
  const [add, setAdd] = useState({ product_id: '', variant_id: '', qty: 0 });
  const [variants, setVariants] = useState([]);
  const [qtys, setQtys] = useState({});
  const toast = useToast();
  const rows = arr(data);
  const pickProduct = async pid => {
    setAdd({ product_id: pid, variant_id: '', qty: add.qty });
    setVariants(pid ? (arr(await api(`/variants?product_id=${pid}`).catch(() => [])) || []) : []);
  };
  const put = async (product_id, variant_id, qty) => {
    try {
      await api(`/warehouses/${warehouse.id}/stock`, { method: 'PUT', body: { product_id: Number(product_id), variant_id: variant_id ? Number(variant_id) : 0, qty: Math.max(0, Number(qty) || 0) } });
      reload(); toast('تم حفظ الكمية');
    } catch (e) { toast(e.message, true); }
  };
  return (
    <Modal wide title={`كميات مخزن: ${warehouse.name}`} onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>كميات المخزن سجل تنظيمي لكل موقع، ولا تغيّر كمية البيع الأساسية للمنتج.</p>
      {err && <div className="err">{err}</div>}
      <Table empty="لا توجد كميات مسجلة في هذا المخزن بعد" rows={err ? [] : rows} cols={[
        { h: 'المنتج', r: r => <b>{r.product_name}</b> },
        { h: 'المتغير', r: r => [r.variant_color, r.variant_storage].filter(Boolean).join(' / ') || '—' },
        { h: 'كمية البيع الكلية', num: true, r: r => r.product_stock },
        { h: 'كمية المخزن', r: r => <input className="input" style={{ width: 90 }} type="number" min="0"
            value={qtys[r.id] ?? r.qty} onChange={e => setQtys({ ...qtys, [r.id]: e.target.value })} aria-label="كمية المخزن" /> },
        { h: '', r: r => <button className="btn sm" disabled={String(qtys[r.id] ?? r.qty) === String(r.qty)}
            onClick={() => put(r.product_id, r.variant_id, qtys[r.id])}>حفظ</button> },
      ]} />
      <h4>تسجيل كمية لمنتج</h4>
      <div className="fgrid">
        <Field label="المنتج">
          <select className="input" value={add.product_id} onChange={e => pickProduct(e.target.value)}>
            <option value="">— اختر المنتج —</option>
            {(arr(prods) || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="المتغير (اختياري)">
          <select className="input" value={add.variant_id} onChange={e => setAdd({ ...add, variant_id: e.target.value })} disabled={!variants.length}>
            <option value="">بدون متغير</option>
            {variants.map(v => <option key={v.id} value={v.id}>{[v.color, v.storage].filter(Boolean).join(' / ') || `#${v.id}`}</option>)}
          </select>
        </Field>
        <Field label="الكمية في المخزن"><input className="input" type="number" min="0" value={add.qty} onChange={e => setAdd({ ...add, qty: e.target.value })} /></Field>
      </div>
      <div style={{ marginTop: 12 }}>
        <button className="btn" disabled={!add.product_id} onClick={() => put(add.product_id, add.variant_id, add.qty)}>حفظ الكمية</button>
      </div>
    </Modal>
  );
}

export function Warehouses() {
  const [stockFor, setStockFor] = useState(null);
  const [branches] = useLoad('/branches');
  return <>
    <div className="card" style={{ padding: 14 }}>
      <b>المخازن ومواقع التخزين</b>
      <div className="muted" style={{ fontSize: '.88rem' }}>سجّل كمية كل منتج في كل مخزن من زر «الكميات». هذه الكميات تنظيمية ولا تغيّر كمية البيع الأساسية.</div>
    </div>
    <CrudPage path="warehouses" title="مخزن" search={false} defaults={{ name: '', address: '', phone: '', branch_id: '', active: 1 }}
      toForm={r => ({ ...r, address: r.address || '', phone: r.phone || '', branch_id: r.branch_id ?? '' })}
      beforeSave={f => ({ name: String(f.name || '').trim(), address: f.address?.trim() || null, phone: f.phone?.trim() || null, branch_id: f.branch_id ? Number(f.branch_id) : null, active: f.active ? 1 : 0 })}
      columns={[
        { h: 'المخزن', r: r => <b>{r.name}</b> },
        { h: 'الفرع', r: r => r.branch_name || '—' },
        { h: 'العنوان', r: r => r.address || '—' },
        { h: 'الهاتف', r: r => (r.phone ? <bdi>{r.phone}</bdi> : '—') },
        { h: 'إجمالي الكميات', num: true, r: r => r.total_qty ?? 0 },
        { h: 'الحالة', r: r => activeBadge(r.active) },
      ]}
      fields={[
        { k: 'name', l: 'اسم المخزن' }, { k: 'phone', l: 'الهاتف', ltr: true },
        { k: 'address', l: 'العنوان', full: true },
        { k: 'branch_id', l: 'الفرع المرتبط (اختياري)', t: 'select', opts: [['', '— بدون —'], ...(arr(branches) || []).map(b => [b.id, b.name])] },
        { k: 'active', l: 'الحالة', t: 'check', text: 'نشط' },
      ]}
      rowActions={r => <button className="btn sm" onClick={() => setStockFor(r)}>الكميات</button>} />
    {stockFor && <WarehouseStock warehouse={stockFor} onClose={() => setStockFor(null)} />}
  </>;
}

/* ---------------- نقاط الولاء (Loyalty) ----------------
   API: GET /loyalty?phone=|customer_id= (customers/orders perm),
   POST /loyalty/adjust (admin/manager only, reason required). */

export function Loyalty({ me }) {
  const [phone, setPhone] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customers] = useLoad('/customers');
  const [result, setResult] = useState(null);
  const [adj, setAdj] = useState({ points: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  const canAdjust = !!me && ['admin', 'manager'].includes(me.role);

  const lookup = async (sel = {}) => {
    const qs = sel.customer_id ? `customer_id=${sel.customer_id}` : `phone=${encodeURIComponent(sel.phone ?? phone)}`;
    if (!sel.customer_id && !(sel.phone ?? phone).trim()) return toast('اكتب رقم الهاتف أو اختر عميلاً', true);
    setBusy(true);
    try { setResult({ sel: sel.customer_id ? { customer_id: sel.customer_id } : { phone: (sel.phone ?? phone).trim() }, ...(await api(`/loyalty?${qs}`)) }); }
    catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };
  const adjust = () => {
    const points = Number(adj.points);
    if (!points || !Number.isInteger(points)) return toast('اكتب عدد نقاط صحيحاً (موجب للإضافة، سالب للخصم)', true);
    if (!adj.reason.trim()) return toast('سبب التعديل مطلوب', true);
    ask(`${points > 0 ? 'إضافة' : 'خصم'} ${Math.abs(points)} نقطة؟ السبب: ${adj.reason.trim()}`, async () => {
      setBusy(true);
      try {
        const r = await api('/loyalty/adjust', { method: 'POST', body: { ...result.sel, points, reason: adj.reason.trim() } });
        toast(`تم التعديل — الرصيد الآن ${r.balance} نقطة`);
        setAdj({ points: '', reason: '' });
        await lookup(result.sel);
      } catch (e) { toast(e.message, true); } finally { setBusy(false); }
    });
  };

  return <>
    <div className="card" style={{ padding: 16, display: 'grid', gap: 12 }}>
      <div>
        <h3 style={{ margin: 0 }}>نقاط الولاء</h3>
        <div className="muted" style={{ fontSize: '.88rem' }}>ابحث برقم هاتف العميل أو اختره من العملاء لعرض رصيد نقاطه وسجلها{canAdjust ? ' وتعديلها عند الحاجة' : ''}.</div>
      </div>
      <div className="tools">
        <input className="input" dir="ltr" placeholder="رقم الهاتف" value={phone}
          onChange={e => { setPhone(e.target.value); setCustomerId(''); }}
          onKeyDown={e => e.key === 'Enter' && lookup()} />
        <select className="input" style={{ maxWidth: 260 }} value={customerId} aria-label="اختر عميلاً"
          onChange={e => { setCustomerId(e.target.value); setPhone(''); if (e.target.value) lookup({ customer_id: e.target.value }); }}>
          <option value="">— أو اختر عميلاً —</option>
          {(arr(customers) || []).map(c => <option key={c.id} value={c.id}>{c.name} {c.phone || ''}</option>)}
        </select>
        <button className="btn" disabled={busy} onClick={() => lookup()}>بحث</button>
      </div>
    </div>
    {result && <>
      <div className="stats">
        <div className="card stat"><div className="l">رصيد النقاط</div><div className="v" style={{ color: 'var(--gold)' }}>{result.balance}</div>
          <div className="muted" style={{ fontSize: '.8rem' }}>نقطة لكل {result.points_per_100_egp ? 100 / result.points_per_100_egp : 100} ج.م من الطلبات{result.redeem ? (result.redeem.enabled ? ` · الاستبدال مفعّل: النقطة بـ ${result.redeem.point_value} ج.م وبحد أقصى ${result.redeem.max_percent}% من الطلب` : ' · استبدال النقاط موقوف حالياً من الإعدادات') : ''}</div></div>
      </div>
      {canAdjust && (
        <div className="card" style={{ padding: 16 }}>
          <h4 style={{ marginTop: 0 }}>تعديل النقاط يدوياً</h4>
          <div className="fgrid">
            <Field label="النقاط (موجب إضافة / سالب خصم)"><input className="input" type="number" value={adj.points} onChange={e => setAdj({ ...adj, points: e.target.value })} placeholder="مثال: 50 أو -20" /></Field>
            <Field label="السبب (مطلوب)"><input className="input" value={adj.reason} onChange={e => setAdj({ ...adj, reason: e.target.value })} placeholder="مثال: تعويض عن تأخير طلب" /></Field>
          </div>
          <div style={{ marginTop: 12 }}><button className="btn" disabled={busy} onClick={adjust}>تنفيذ التعديل</button></div>
        </div>
      )}
      <div>
        <h3>سجل النقاط</h3>
        <Table empty="لا توجد حركات نقاط لهذا العميل بعد" rows={result.history || []} cols={[
          { h: 'التاريخ', r: r => <span className="muted">{dt(r.created_at)}</span> },
          { h: 'النقاط', num: true, r: r => <span className={'badge ' + (Number(r.points) >= 0 ? 'ok' : 'bad')}>{Number(r.points) > 0 ? '+' : ''}{r.points}</span> },
          { h: 'السبب', r: r => r.reason || '—' },
          { h: 'الطلب', r: r => (r.order_id ? `#${r.order_id}` : '—') },
        ]} />
      </div>
    </>}
    {confirmEl}
  </>;
}
