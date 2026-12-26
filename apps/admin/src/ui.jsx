import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useId } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from './icons.jsx';
import { api } from './api.js';

export const Toast = createContext(() => {});
export const useToast = () => useContext(Toast);

export function useLoad(path, deps = []) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [n, setN] = useState(0);
  // Clear on path change (not on reload): showing the previous query's rows
  // (e.g. another product's devices) is worse than a brief spinner.
  const prevPath = useRef(path);
  useEffect(() => { let on = true; setErr(''); if (prevPath.current !== path) { prevPath.current = path; setData(null); } api(path).then(d => on && setData(d)).catch(e => on && (setErr(e.message), setData(null))); return () => { on = false; }; }, [path, n, ...deps]);
  return [data, () => setN(x => x + 1), err];
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function Modal({ title, onClose, children, footer, wide }) {
  const titleId = useId();
  const boxRef = useRef(null);
  useEffect(() => { const h = e => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  useEffect(() => { const el = boxRef.current; if (el && !el.contains(document.activeElement)) el.focus(); }, []);
  return (
    <div className="modal-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={boxRef} tabIndex={-1} className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header><h3 id={titleId}>{title}</h3><button className="btn ghost sm" onClick={onClose} aria-label="إغلاق"><Icon n="x" size={14} /></button></header>
        <div className="mb">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

/* Date/datetime with an explicit calendar button (day/month/year picker)
 * so the admin never types a date by hand. */
export function DateField({ value, onChange, type = 'date', label }) {
  const ref = useRef(null);
  const open = () => { const el = ref.current; if (!el) return; try { el.showPicker ? el.showPicker() : el.focus(); } catch (_) { el.focus(); } };
  return <span className="date-field">
    <input ref={ref} className="input" type={type} lang="ar-EG" aria-label={label || 'اختر التاريخ'} value={value ?? ''} onChange={e => onChange(e.target.value)} onClick={open} />
    <button type="button" className="btn ghost sm date-btn" aria-label="فتح التقويم لاختيار اليوم والشهر والسنة" title="اختر من التقويم 📅" onClick={open}>📅</button>
  </span>;
}

export function Field({ label, children, full }) {
  const id = useId();
  const child = React.isValidElement(children) && ['input', 'select', 'textarea'].includes(children.type) && !children.props.id
    ? React.cloneElement(children, { id }) : children;
  const linked = child !== children;
  return <div className={'field' + (full ? ' full' : '')}><label htmlFor={linked ? id : undefined}>{label}</label>{child}</div>;
}

/* Clear empty state: icon + title + optional hint/action, used where a bare
   "لا توجد بيانات" gives the admin nothing to do next. */
export function EmptyState({ icon = 'inbox', title, hint, action }) {
  return (
    <div className="empty-state">
      <span className="es-icon"><Icon n={icon} size={26} /></span>
      <b>{title}</b>
      {hint && <span className="muted">{hint}</span>}
      {action}
    </div>
  );
}

export function Table({ cols, rows, empty = 'لا توجد بيانات', onRow }) {
  if (!rows) return <div className="spinner" aria-busy="true" />;
  if (!Array.isArray(rows)) rows = [];
  return (
    <div className="tbl-wrap"><table className="t"><thead><tr>{cols.map((c, i) => <th key={i} className={c.num ? 'num' : ''}>{c.h}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((r, i) => <tr key={r.id ?? i} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRow(r); } } : undefined} style={onRow ? { cursor: 'pointer' } : undefined}>{cols.map((c, j) => <td key={j} className={c.num ? 'num' : ''}>{c.r ? c.r(r) : r[c.k]}</td>)}</tr>) : <tr><td colSpan={cols.length} className="empty">{empty}</td></tr>}</tbody></table></div>
  );
}

export function useConfirm() {
  const [st, setSt] = useState(null);
  const ask = (msg, fn) => setSt({ msg, fn });
  const el = st && (
    <Modal title="تأكيد" onClose={() => setSt(null)} footer={<><button className="btn ghost" onClick={() => setSt(null)}>إلغاء</button><button className="btn danger" onClick={() => { const f = st.fn; setSt(null); f(); }}>تأكيد</button></>}>{st.msg}</Modal>
  );
  return [ask, el];
}

export function ImageInput({ value, onChange }) {
  const toast = useToast();
  const ref = useRef(); const camRef = useRef();
  const pick = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('الصورة لازم تكون PNG أو JPEG أو WebP');
      if (file.size > 12 * 1024 * 1024) throw new Error('الصورة أكبر من 12MB');
      const data = await resize(file);
      const r = await api('/upload', { method: 'POST', body: { data } });
      onChange(r.url); toast('تم رفع الصورة بنجاح');
    } catch (x) { toast(x.message, true); }
    e.target.value = '';
  };
  return (
    <div className="row2" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
      {value && <img className="thumb" src={value} alt="" />}
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <button type="button" className="btn ghost sm" onClick={() => ref.current.click()}>{value ? 'تغيير الصورة' : 'رفع صورة'}</button>
      <button type="button" className="btn sm" onClick={() => camRef.current.click()}>📷 تصوير بالكاميرا</button>
      <input className="input" dir="ltr" placeholder="أو الصق رابط صورة https://..." value={/^https?:/.test(value || '') ? value : ''} onChange={e => onChange(e.target.value.trim())} style={{ minWidth: 180 }} />
      {value && <button type="button" className="btn ghost sm" onClick={() => onChange('')}>حذف</button>}
    </div>
  );
}
export function GalleryInput({ value, onChange }) {
  const list = Array.isArray(value) ? value : [];
  return <div style={{ display: 'grid', gap: 8 }}>
    {list.map((u, i) => <div key={i} className="row2" style={{ alignItems: 'center' }}><img className="thumb" src={u} alt="" />
      <span className="muted" style={{ fontSize: '.8rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>{String(u).slice(0, 60)}</span>
      <button type="button" className="btn ghost sm" onClick={() => onChange(list.filter((_, j) => j !== i))}>حذف</button></div>)}
    <ImageInput value="" onChange={u => u && onChange([...list, u])} />
    <span className="muted" style={{ fontSize: '.8rem' }}>صور إضافية للمنتج: ارفع أو صوّر بالكاميرا أو الصق رابطاً، واحدة واحدة.</span>
  </div>;
}
export function VideoInput({ value, onChange }) {
  const toast = useToast();
  const ref = useRef();
  const pick = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('الفيديو أكبر من 5MB، اضغطه أولاً (MP4/H.264) أو الصق رابط فيديو مباشر');
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('تعذر قراءة الملف')); r.readAsDataURL(file); });
      const r = await api('/upload', { method: 'POST', body: { data } });
      onChange(r.url);
    } catch (x) { toast(x.message, true); }
    e.target.value = '';
  };
  return (
    <div className="row2" style={{ alignItems: 'center' }}>
      {value && <video className="thumb" src={value} muted playsInline preload="metadata" style={{ width: 84, height: 84, objectFit: 'cover' }} />}
      <input ref={ref} type="file" accept="video/mp4,video/webm" hidden onChange={pick} />
      <button type="button" className="btn ghost sm" onClick={() => ref.current.click()}>{value ? 'تغيير الفيديو' : 'رفع فيديو'}</button>
      {value && <button type="button" className="btn ghost sm" onClick={() => onChange('')}>حذف</button>}
      <input className="input" dir="ltr" placeholder="أو الصق رابط فيديو مباشر https://.../offer.mp4" value={/^https:/.test(value || '') ? value : ''} onChange={e => onChange(e.target.value.trim())} />
    </div>
  );
}
function resize(file, max = 900) {
  return new Promise((res, rej) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', .85)); };
    img.onerror = () => rej(new Error('تعذر قراءة الصورة')); img.src = u;
  });
}

// Generic CRUD page driven by a field config.
export function CrudPage({ path, title, columns, fields, defaults = {}, search = true, canEdit = true, canDelete = true, extraTools, rowActions, beforeSave, transform, toForm }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [rows, reload, err] = useLoad(`/${path}${search && dq ? `?q=${encodeURIComponent(dq)}` : ''}`);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [ask, confirmEl] = useConfirm();
  /* Dashboard quick actions / global jump link here with ?new=1 to open the
     add form immediately (once — closing it must not reopen). */
  const [params] = useSearchParams();
  const autoNew = useRef(false);
  useEffect(() => {
    if (!autoNew.current && canEdit && params.get('new') === '1') { autoNew.current = true; setForm({ ...defaults }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try { const body = beforeSave ? beforeSave(form) : form; if (form.id) await api(`/${path}/${form.id}`, { method: 'PUT', body }); else await api(`/${path}`, { method: 'POST', body }); setForm(null); reload(); toast(form.id ? `تم تعديل ${title} بنجاح — ظهر في الموقع فوراً` : `تمت إضافة ${title} بنجاح — ظهر في الموقع فوراً`); }
    catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };
  const del = r => ask(`حذف "${r.name || r.title || r.category || r.id}"؟`, async () => { try { await api(`/${path}/${r.id}`, { method: 'DELETE' }); reload(); toast('تم الحذف'); } catch (e) { toast(e.message, true); } });
  const cols = [...columns, ...(canEdit ? [{ h: '', r: r => <div className="row2" onClick={e => e.stopPropagation()}>{rowActions && rowActions(r, reload)}<button className="btn ghost sm" onClick={() => setForm(toForm ? toForm({ ...r }) : { ...r })}>تعديل</button>{canDelete && <button className="btn ghost sm" onClick={() => del(r)}>حذف</button>}</div> }] : [])];
  return (
    <>
      <div className="tools">
        {search && <input className="input" placeholder="بحث..." aria-label="بحث" value={q} onChange={e => setQ(e.target.value)} />}
        {canEdit && <button className="btn" onClick={() => setForm({ ...defaults })}>+ إضافة</button>}
        {extraTools}
      </div>
      {err && <div className="err" role="alert">{err} <button type="button" className="btn ghost sm" onClick={reload}>إعادة المحاولة</button></div>}
      <Table cols={cols} rows={err ? [] : rows && (transform ? transform(rows) : rows)}
        empty={q ? `لا نتائج مطابقة لـ "${q}"` : canEdit ? 'لا توجد بيانات بعد — اضغط «+ إضافة» للبدء' : 'لا توجد بيانات بعد'} />
      {form && (
        <Modal title={(form.id ? 'تعديل ' : 'إضافة ') + title} onClose={() => setForm(null)} footer={<><button className="btn ghost" onClick={() => setForm(null)}>إلغاء</button><button className="btn" disabled={busy} onClick={save}>حفظ</button></>}>
          <div className="fgrid">{fields.filter(f => !f.hide || !f.hide(form)).map(f => (
            <Field key={f.k} label={f.l} full={f.full || f.t === 'textarea'}>
              {f.t === 'textarea' ? <textarea className="input" rows={f.rows || 3} value={form[f.k] ?? ''} onChange={e => setForm({ ...form, [f.k]: e.target.value })} />
                : f.t === 'select' ? <select className="input" value={form[f.k] ?? ''} onChange={e => setForm({ ...form, [f.k]: e.target.value })}>{f.opts.map(o => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select>
                : f.t === 'check' ? <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!form[f.k]} onChange={e => setForm({ ...form, [f.k]: e.target.checked ? 1 : 0 })} /> {f.text || 'نعم'}</label>
                : f.t === 'colorimgs' ? <div style={{ display: 'grid', gap: 10 }}>{String(form.colors || '').split(',').map(x => x.trim()).filter(Boolean).map(c => <div key={c} style={{ display: 'flex', gap: 10, alignItems: 'center' }}><b style={{ minWidth: 90 }}>{c}</b><ImageInput value={(form.cimg || {})[c]} onChange={v => setForm({ ...form, cimg: { ...(form.cimg || {}), [c]: v } })} /></div>)}{!String(form.colors || '').trim() && <span className="muted">اكتب الألوان أولاً في خانة الألوان</span>}</div>
                : f.t === 'image' ? <ImageInput value={form[f.k]} onChange={v => setForm({ ...form, [f.k]: v })} />
                : f.t === 'gallery' ? <GalleryInput value={form[f.k]} onChange={v => setForm({ ...form, [f.k]: v })} />
                : f.t === 'video' ? <VideoInput value={form[f.k]} onChange={v => setForm({ ...form, [f.k]: v })} />
                : (f.t === 'date' || f.t === 'datetime-local') ? <DateField type={f.t} label={f.l} value={form[f.k] ?? ''} onChange={v => setForm({ ...form, [f.k]: v })} />
                : <input className="input" type={f.t || 'text'} step={f.t === 'number' ? 'any' : undefined} value={form[f.k] ?? ''} onChange={e => setForm({ ...form, [f.k]: e.target.value })} dir={f.ltr ? 'ltr' : undefined} />}
            </Field>))}</div>
        </Modal>
      )}
      {confirmEl}
    </>
  );
}

