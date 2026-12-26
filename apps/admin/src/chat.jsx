import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from './icons.jsx';
import { api, dt } from './api.js';
import { useToast, Modal } from './ui.jsx';

const two = n => String(n).padStart(2, '0');
const clock = s => { const d = s ? new Date(String(s).replace(' ', 'T')) : new Date(); if (isNaN(d)) return ''; let h = d.getHours(); const m = two(d.getMinutes()); const p = h < 12 ? 'ص' : 'م'; h = h % 12 || 12; return `${h}:${m} ${p}`; };
const dayKey = s => String(s || '').slice(0, 10);
const localDay = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dayLabel = s => { const d = new Date(String(s).replace(' ', 'T')); if (isNaN(d)) return ''; const t = new Date(); const y = new Date(Date.now() - 864e5);
  if (localDay(d) === localDay(t)) return 'اليوم'; if (localDay(d) === localDay(y)) return 'أمس';
  try { return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }); } catch (_) { return dayKey(s); } };
const size = n => (n > 1048576 ? (n / 1048576).toFixed(1) + ' م.ب' : Math.max(1, Math.round(n / 1024)) + ' ك.ب');
const preview = m => (m.kind === 'image' ? '📷 صورة' : m.kind === 'file' ? '📎 ملف' : String(m.body || ''));

const EMOJI = [
  '😀','😁','😂','🤣','😊','😍','🥰','😘','😎','🤩','🥳','😇','🙂','🙃','😉','😌',
  '😔','😢','😭','😤','😡','🤬','🤯','😱','😳','🥺','😴','🤔','🤨','😐','😬','🙄',
  '👍','👎','👌','🙏','👏','💪','🤝','✌️','🤞','👋','🫶','❤️','🧡','💛','💚','💙',
  '💜','🖤','🤍','💔','💯','🔥','✨','⭐','🎉','🎊','🎁','💰','💳','📱','📦','🚚',
  '✅','❌','⚠️','❓','❗','🕐','📅','📍','🔧','🛠️','🔋','🔌','🎧','⌚','🖥️','🛡️',
];

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

// reaction chips under a bubble: one reaction per side, tap your own to remove it
function Reactions({ r, mine, onPick }) {
  const list = r || {};
  const groups = {};
  Object.keys(list).forEach(side => {
    const e = list[side];
    if (!e) return;
    if (!groups[e]) groups[e] = { n: 0, own: false };
    groups[e].n += 1;
    if (side === mine) groups[e].own = true;
  });
  const entries = Object.keys(groups);
  if (!entries.length) return null;
  return (
    <div className="bubble-reacts">
      {entries.map(e => (
        <button type="button" key={e} className={'rx' + (groups[e].own ? ' own' : '')} onClick={ev => { ev.stopPropagation(); onPick(e); }} title={groups[e].own ? 'إزالة التفاعل' : 'تفاعل'}>
          <span>{e}</span>{groups[e].n > 1 && <b>{groups[e].n}</b>}
        </button>
      ))}
    </div>
  );
}

function Ticks({ m }) {
  if (m.pending) return <span className="tk wait">◌</span>;
  if (m.read_at) return <span className="tk read" title="قرأها العميل">✓✓</span>;
  if (m.delivered_at) return <span className="tk" title="وصلت">✓✓</span>;
  return <span className="tk" title="تم الإرسال">✓</span>;
}

export function Chats() {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [listErr, setListErr] = useState('');
  const [q, setQ] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [chat, setChat] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pollMs, setPollMs] = useState(3000);
  const [emoji, setEmoji] = useState(false);
  const [sel, setSel] = useState(null);
  const [att, setAtt] = useState(null);
  const [upBusy, setUpBusy] = useState(false);
  const [fwd, setFwd] = useState(null);   // message being forwarded
  const idle = useRef(0);
  const bump = useCallback(() => { idle.current = 0; setPollMs(3000); }, []);
  const lastId = useRef(0);
  const boxRef = useRef(null);
  const stick = useRef(true);
  const typT = useRef(0);
  const inputRef = useRef(null);
  const fileRef = useRef(null);

  const loadList = useCallback(async () => {
    try { const d = await api(`/chats?q=${encodeURIComponent(q)}${onlyUnread ? '&unread=1' : ''}`); setList(Array.isArray(d) ? d : []); setListErr(''); } catch (e) { setListErr(e.message); }
  }, [q, onlyUnread]);

  const openRef = useRef(null);
  const loadChat = useCallback(async (cid, after) => {
    try {
      const d = await api(`/chats/${cid}${after ? '?after=' + after : ''}`);
      if (openRef.current !== cid) return; // switched chats while loading
      setChat(d.chat);
      setMsgs(cur => {
        if (!after) return d.messages;
        const seen = new Set(cur.map(m => String(m.id)));
        const add = d.messages.filter(m => !seen.has(String(m.id)));
        const next = cur.map(m => { const upd = d.messages.find(x => String(x.id) === String(m.id)); return upd ? { ...m, ...upd } : m; });
        return add.length ? [...next.filter(m => !String(m.id).startsWith('tmp')), ...add] : next;
      });
      d.messages = Array.isArray(d.messages) ? d.messages : [];
      if (d.messages.length) {
        lastId.current = Math.max(lastId.current, ...d.messages.map(m => m.id));
        setTimeout(() => { const el = boxRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, 40);
        idle.current = 0; setPollMs(3000);
      } else {
        idle.current += 1;
        if (idle.current > 20) setPollMs(20000);
        else if (idle.current > 8) setPollMs(8000);
      }
      // reactions on older messages come on every poll, they are not new messages
      if (d.reactions && d.reactions.length) {
        setMsgs(cur => cur.map(m => {
          const upd = d.reactions.find(x => String(x.id) === String(m.id));
          return upd ? { ...m, reactions: upd.reactions } : m;
        }));
      }
    } catch (e) { toast(e.message, true); }
  }, [toast]);

  useEffect(() => { const t = setTimeout(loadList, q ? 300 : 0); return () => clearTimeout(t); }, [loadList]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { openRef.current = openId; if (openId) { lastId.current = 0; setMsgs([]); setSel(null); stick.current = true; loadChat(openId, 0); } }, [openId, loadChat]);

  // polling: one request per 3s while the tab is visible; paused when hidden
  useEffect(() => {
    let stop = false, t;
    const tick = async () => {
      if (stop) return;
      if (!document.hidden) {
        if (openId) {
          await loadChat(openId, lastId.current);
          await api(`/chats/${openId}/read`, { method: 'POST', body: {} }).catch(() => {});
        }
        await loadList();
      }
      t = setTimeout(tick, pollMs);
    };
    t = setTimeout(tick, 400);
    const onVis = () => { if (!document.hidden) { clearTimeout(t); tick(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop = true; clearTimeout(t); document.removeEventListener('visibilitychange', onVis); };
  }, [openId, loadChat, loadList, pollMs]);

  const send = async (e, override) => {
    e && e.preventDefault();
    const body = (override && override.body !== undefined ? override.body : text).trim();
    const file = (override && override.att !== undefined ? override.att : att);
    if ((!body && !file) || !openId || busy) return;
    setBusy(true);
    const tmpId = 'tmp' + Date.now();
    const optimistic = { id: tmpId, author: 'admin', body, reply_to: reply ? reply.id : null, created_at: new Date().toISOString(), pending: true, kind: file ? file.kind : 'text', attach_url: file ? file.url : null, attach_name: file ? file.name : null, forwarded: !!(override && override.forwarded) };
    setMsgs(cur => [...cur, optimistic]);
    setText(''); setAtt(null); setEmoji(false);
    const rep = reply; setReply(null); setSel(null); stick.current = true; bump();
    setTimeout(() => { const el = boxRef.current; if (el) el.scrollTop = el.scrollHeight; }, 30);
    try {
      const r = await api(`/chats/${openId}/messages`, { method: 'POST', body: { body, reply_to: rep ? rep.id : null, kind: optimistic.kind, attach_url: optimistic.attach_url, attach_name: optimistic.attach_name, attach_mime: file ? file.mime : null, forwarded: optimistic.forwarded } });
      if (r && r.id) {
        lastId.current = Math.max(lastId.current, r.id);
        setMsgs(cur => cur.map(m => (m.id === tmpId ? { ...m, id: r.id, pending: false } : m)));
      }
      stopTyping();
    } catch (x) {
      setMsgs(cur => cur.filter(m => m.id !== tmpId));
      setText(body); if (file) setAtt(file); setReply(rep);
      toast(x.message, true);
    } finally { setBusy(false); }
  };

  const stopTyping = () => { typT.current = 0; if (openId) api(`/chats/${openId}/typing/stop`, { method: 'POST', body: {} }).catch(() => {}); };

  const onType = v => {
    setText(v);
    const now = Date.now();
    if (openId && now - typT.current > 3500) { typT.current = now; bump(); api(`/chats/${openId}/typing`, { method: 'POST', body: {} }).catch(() => {}); }
  };

  const pickFile = async e => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    e.target.value = ''; setUpBusy(true);
    try {
      const isImg = /^image\//.test(file.type);
      if (!isImg && file.size > 5 * 1024 * 1024) throw new Error('الملف أكبر من 5MB');
      if (isImg && file.size > 6 * 1024 * 1024) throw new Error('الصورة أكبر من 6MB');
      const data = isImg ? await shrink(file) : await readAsDataURL(file);
      const r = await api('/upload', { method: 'POST', body: { data } });
      setAtt({ url: r.url, mime: file.type, kind: isImg ? 'image' : 'file', name: file.name, size: file.size });
      setTimeout(() => inputRef.current && inputRef.current.focus(), 40);
    } catch (x) { toast(x.message, true); } finally { setUpBusy(false); }
  };

  const react = async (m, emoji) => {
    if (!openId || String(m.id).startsWith('tmp')) return;
    setSel(null);
    const cur = (m.reactions || {}).admin || '';
    const next = cur === emoji ? '' : emoji;
    setMsgs(list => list.map(x => (String(x.id) === String(m.id) ? { ...x, reactions: { ...(x.reactions || {}), admin: next } } : x)));
    try {
      const r = await api(`/chats/${openId}/messages/${m.id}/react`, { method: 'POST', body: { emoji: next } });
      if (r && r.reactions) setMsgs(list => list.map(x => (String(x.id) === String(m.id) ? { ...x, reactions: r.reactions } : x)));
    } catch (x) {
      toast(x.message, true);
      setMsgs(list => list.map(v => (String(v.id) === String(m.id) ? { ...v, reactions: { ...(v.reactions || {}), admin: cur } } : v)));
    }
  };

  const act = async (kind, m) => {
    setSel(null);
    if (kind === 'reply') { setReply({ id: m.id, body: m.body, author: m.author, kind: m.kind }); inputRef.current && inputRef.current.focus(); return; }
    if (kind === 'copy') { try { await navigator.clipboard.writeText(m.body || m.attach_url || ''); toast('تم نسخ الرسالة'); } catch (_) { toast('المتصفح منع النسخ', true); } return; }
    if (kind === 'forward') { setFwd(m); return; }
    if (kind === 'delete') {
      if (!window.confirm('حذف الرسالة للطرفين؟')) return;
      try { await api(`/chats/${openId}/messages/${m.id}`, { method: 'DELETE' }); setMsgs(cur => cur.map(x => (String(x.id) === String(m.id) ? { ...x, deleted_at: new Date().toISOString(), body: '' } : x))); toast('تم حذف الرسالة'); }
      catch (x) { toast(x.message, true); }
    }
  };

  const doForward = async target => {
    try {
      const r = await api(`/chats/${openId}/forward`, { method: 'POST', body: { message_id: fwd.id, target_id: target } });
      toast('تم التحويل إلى ' + (r.chat || 'المحادثة'));
      setFwd(null);
    } catch (e) { toast(e.message, true); }
  };

  const addEmoji = em => {
    const el = inputRef.current;
    const at = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length;
    setText((text.slice(0, at) + em + text.slice(at)).slice(0, 2000));
    setTimeout(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = at + em.length; } }, 0);
  };

  const setStatus = async st => { try { await api(`/chats/${openId}/status`, { method: 'POST', body: { status: st } }); await loadChat(openId, 0); await loadList(); toast(st === 'closed' ? 'تم إغلاق المحادثة' : 'تم فتح المحادثة'); } catch (e) { toast(e.message, true); } };
  const del = async () => { if (!window.confirm('حذف المحادثة نهائياً؟')) return; try { await api(`/chats/${openId}`, { method: 'DELETE' }); setOpenId(null); setChat(null); setMsgs([]); await loadList(); toast('تم الحذف'); } catch (e) { toast(e.message, true); } };
  const byId = useMemo(() => Object.fromEntries(msgs.map(m => [String(m.id), m])), [msgs]);
  const unread = (list || []).reduce((s, c) => s + Number(c.admin_unread || 0), 0);
  const canSend = !!(text.trim() || att) && !busy && !upBusy;

  return (
    <div className="chatx">
      <aside className="chatx-list card">
        <div className="chatx-search">
          <input className="input" aria-label="بحث المحادثات" placeholder="بحث بالاسم أو الهاتف" value={q} onChange={e => setQ(e.target.value)} />
          <button className={'btn sm ' + (onlyUnread ? '' : 'ghost')} onClick={() => setOnlyUnread(v => !v)} title="غير المقروءة">غير مقروءة{unread ? ` (${unread})` : ''}</button>
        </div>
        {listErr && <div className="err" role="alert" style={{ margin: 12 }}>{listErr} <button className="btn ghost sm" onClick={loadList}>إعادة المحاولة</button></div>}
        {!list ? <div className="spinner" /> : list.length === 0 ? <p className="muted" style={{ padding: 16 }}>لا توجد محادثات بعد. أول رسالة من الموقع هتظهر هنا.</p> : (
          <div className="chatx-items">
            {list.map(c => (
              <button key={c.id} className={'chatx-item' + (c.id === openId ? ' on' : '')} onClick={() => setOpenId(c.id)}>
                <span className="av">{(c.name || '?').slice(0, 1)}</span>
                <span className="mid">
                  <b>{c.name}{c.status === 'closed' && <span className="badge" style={{ marginInlineStart: 6 }}>مغلقة</span>}</b>
                  <span className="last">{c.typing ? <em className="typingline">بيكتب...</em> : (c.last_author === 'admin' ? 'أنت: ' : '') + preview({ kind: c.last_kind, body: c.last_body }).slice(0, 42)}</span>
                </span>
                <span className="end">
                  <span className="t">{c.last_msg_at ? clock(c.last_msg_at) : ''}</span>
                  {c.admin_unread > 0 && <span className="dot">{c.admin_unread}</span>}
                </span>
              </button>
            ))}
          </div>
        )}
      </aside>

      <section className="chatx-thread card">
        {!openId ? <div className="chatx-empty"><Icon n="chat" size={40} /><p>اختار محادثة من القائمة عشان ترد على العميل.</p></div> : (
          <>
            <header className="chatx-head">
              <span className="av lg">{(chat && chat.name ? chat.name : '?').slice(0, 1)}</span>
              <div className="hinfo"><b>{chat ? chat.name : '...'}</b><span className="muted">{chat && chat.typing ? <em className="typingline">بيكتب...</em> : (chat && chat.phone ? <bdi>{chat.phone}</bdi> : 'بدون رقم')}{chat ? ' · ' + dt(chat.created_at) : ''}</span></div>
              <div className="row2">
                {chat && chat.status === 'closed'
                  ? <button className="btn sm" onClick={() => setStatus('open')}>إعادة فتح</button>
                  : <button className="btn ghost sm" onClick={() => setStatus('closed')}>إغلاق</button>}
                <button className="btn ghost sm" onClick={del}>حذف</button>
              </div>
            </header>
            <div className="chatx-body" ref={boxRef} onClick={() => { if (sel) setSel(null); }} onScroll={() => { const el = boxRef.current; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; }}>
              {msgs.map((m, i) => {
                const prev = msgs[i - 1];
                const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
                const mine = m.author === 'admin';
                const qm = m.reply_to ? byId[String(m.reply_to)] : null;
                const del2 = !!m.deleted_at;
                return (
                  <React.Fragment key={m.id}>
                    {newDay && <div className="chatx-day">{dayLabel(m.created_at)}</div>}
                    <div className={'chatx-row ' + (mine ? 'me' : 'them')}>
                      <div className={'bubble' + (m.pending ? ' pending' : '') + (del2 ? ' deleted' : '') + (String(sel) === String(m.id) ? ' sel' : '')} onClick={() => !del2 && !m.pending && setSel(String(sel) === String(m.id) ? null : m.id)}>
                        {qm && <div className="quote"><b>{qm.author === 'admin' ? 'أنت' : 'العميل'}</b><span>{String(qm.deleted_at ? 'رسالة محذوفة' : qm.body || (qm.kind === 'image' ? 'صورة' : 'ملف')).slice(0, 120)}</span></div>}
                        {!!m.forwarded && !del2 && <div className="fwd-tag"><Icon n="arrowr" size={11} /> تمت إعادة توجيهها</div>}
                        {del2 ? <div className="txt deleted-txt"><Icon n="x" size={12} /> تم حذف هذه الرسالة</div> : <>
                          {m.kind === 'image' && m.attach_url && <a className="chat-img" href={m.attach_url} target="_blank" rel="noreferrer"><img src={m.attach_url} alt={m.attach_name || 'photo'} loading="lazy" /></a>}
                          {m.kind === 'file' && m.attach_url && <a className="chat-file" href={m.attach_url} target="_blank" rel="noreferrer" download><Icon n="file" size={16} /><span><b>{m.attach_name || 'ملف'}</b><i>اضغط للتحميل</i></span></a>}
                          {!!m.body && <div className="txt">{m.body}</div>}
                        </>}
                        <div className="meta"><span className="t">{clock(m.created_at)}</span>{mine && <Ticks m={m} />}{!del2 && !m.pending && <button type="button" className="bubble-more" aria-label="خيارات الرسالة" aria-expanded={String(sel) === String(m.id)} onClick={e => { e.stopPropagation(); setSel(String(sel) === String(m.id) ? null : m.id); }}>⋯</button>}</div>
                        {!del2 && <Reactions r={m.reactions} mine="admin" onPick={e => react(m, e)} />}
                        {String(sel) === String(m.id) && <div className="bubble-actions" onClick={e => e.stopPropagation()}>
                          <div className="react-row">{QUICK_REACTIONS.map(e => <button type="button" key={e} className={'react-pick' + (((m.reactions || {}).admin) === e ? ' on' : '')} onClick={() => react(m, e)}>{e}</button>)}</div>
                          <button type="button" onClick={() => act('reply', m)}>رد</button>
                          <button type="button" onClick={() => act('copy', m)}>نسخ</button>
                          <button type="button" onClick={() => act('forward', m)}>تحويل</button>
                          <button type="button" className="danger" onClick={() => act('delete', m)}>حذف</button>
                        </div>}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
              {chat && chat.typing && <div className="chatx-row them"><div className="bubble typing"><i /><i /><i /></div></div>}
            </div>
            {reply && (
              <div className="chatx-replying">
                <div className="q"><b>{reply.author === 'admin' ? 'أنت' : 'العميل'}</b><span>{String(reply.body || (reply.kind === 'image' ? 'صورة' : 'ملف')).slice(0, 80)}</span></div>
                <button className="btn ghost sm" onClick={() => setReply(null)}>إلغاء</button>
              </div>
            )}
            {att && (
              <div className="chat-att">
                {att.kind === 'image' ? <img src={att.url} alt="" /> : <span className="ico"><Icon n="file" size={18} /></span>}
                <div className="info"><b>{att.name}</b><i>{size(att.size || 0)}</i></div>
                <button className="btn ghost sm" aria-label="إزالة المرفق" onClick={() => setAtt(null)}><Icon n="x" size={13} /></button>
              </div>
            )}
            {emoji && <div className="emoji-pad"><div className="emoji-grid">{EMOJI.map(e => <button type="button" key={e} onClick={() => addEmoji(e)}>{e}</button>)}</div></div>}
            <form className="chatx-compose" onSubmit={send}>
              <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,application/zip,text/plain,text/csv,.doc,.docx,.xls,.xlsx" onChange={pickFile} />
              <button type="button" className="chat-tool" onClick={() => fileRef.current && fileRef.current.click()} disabled={upBusy} title="إرفاق صورة أو ملف" aria-label="إرفاق صورة أو ملف">{upBusy ? '…' : <Icon n="file" size={18} />}</button>
              <button type="button" className={'chat-tool' + (emoji ? ' on' : '')} onClick={() => setEmoji(v => !v)} title="إيموجي" aria-label="إيموجي" aria-expanded={emoji}>🙂</button>
              <input ref={inputRef} className="input" value={text} onChange={e => onType(e.target.value)} onBlur={stopTyping} placeholder="اكتب ردك..." maxLength={2000} aria-label="رسالة" />
              <button className="btn chatx-send" disabled={!canSend} aria-label="إرسال" title="إرسال"><Icon n="send" size={18} /></button>
            </form>
          </>
        )}
      </section>
      {fwd && <Modal title="إعادة توجيه الرسالة" onClose={() => setFwd(null)}>
        <p className="muted" style={{ marginTop: 0 }}>{String(fwd.body || (fwd.kind === 'image' ? 'صورة' : 'ملف')).slice(0, 120)}</p>
        <div className="fwd-list">
          {(list || []).filter(c => c.id !== openId).map(c => <button key={c.id} type="button" className="fwd-item" onClick={() => doForward(c.id)}>
            <span className="av">{(c.name || '?').slice(0, 1)}</span><b>{c.name}</b><span className="muted">{c.phone || ''}</span>
          </button>)}
          {(!list || list.filter(c => c.id !== openId).length === 0) && <p className="muted">مفيش محادثة تانية تتحول لها.</p>}
        </div>
      </Modal>}
    </div>
  );
}

function readAsDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('تعذر قراءة الملف')); r.readAsDataURL(file); });
}
function shrink(file, max = 1600) {
  return new Promise((res, rej) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => {
      let s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      const draw = () => { c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85); };
      let out = draw();
      while (out.length > 3 * 1024 * 1024 * 1.37 && s > 0.25) { s *= 0.8; out = draw(); }
      URL.revokeObjectURL(u); res(out);
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('تعذر قراءة الصورة')); };
    img.src = u;
  });
}
