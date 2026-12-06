import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from './icons.jsx';
import { api, dt } from './api.js';
import { useToast } from './ui.jsx';

const two = n => String(n).padStart(2, '0');
const clock = s => { const d = s ? new Date(String(s).replace(' ', 'T')) : new Date(); if (isNaN(d)) return ''; let h = d.getHours(); const m = two(d.getMinutes()); const p = h < 12 ? 'ص' : 'م'; h = h % 12 || 12; return `${h}:${m} ${p}`; };
const dayKey = s => String(s || '').slice(0, 10);
const dayLabel = s => { const d = new Date(String(s).replace(' ', 'T')); if (isNaN(d)) return ''; const t = new Date(); const y = new Date(Date.now() - 864e5);
  if (dayKey(s) === dayKey(t.toISOString())) return 'اليوم'; if (dayKey(s) === dayKey(y.toISOString())) return 'أمس';
  try { return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }); } catch (_) { return dayKey(s); } };

function Ticks({ m }) {
  if (m.pending) return <span className="tk wait">◌</span>;
  if (m.read_at) return <span className="tk read" title="قرأها العميل">✓✓</span>;
  if (m.delivered_at) return <span className="tk" title="وصلت">✓✓</span>;
  return <span className="tk" title="تم الإرسال">✓</span>;
}

export function Chats() {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [chat, setChat] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pollMs, setPollMs] = useState(3000);
  const idle = useRef(0);
  const bump = useCallback(() => { idle.current = 0; setPollMs(3000); }, []);
  const lastId = useRef(0);
  const boxRef = useRef(null);
  const stick = useRef(true);
  const typT = useRef(0);

  const loadList = useCallback(async () => {
    try { setList(await api(`/chats?q=${encodeURIComponent(q)}${onlyUnread ? '&unread=1' : ''}`)); } catch (e) { /* keep the last list */ }
  }, [q, onlyUnread]);

  const loadChat = useCallback(async (cid, after) => {
    try {
      const d = await api(`/chats/${cid}${after ? '?after=' + after : ''}`);
      setChat(d.chat);
      setMsgs(cur => {
        if (!after) return d.messages;
        const seen = new Set(cur.map(m => String(m.id)));
        const add = d.messages.filter(m => !seen.has(String(m.id)));
        return add.length ? [...cur.filter(m => !String(m.id).startsWith('tmp')), ...add] : cur;
      });
      if (d.messages.length) {
        lastId.current = Math.max(lastId.current, ...d.messages.map(m => m.id));
        setTimeout(() => { const el = boxRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, 40);
        idle.current = 0; setPollMs(3000);
      } else {
        idle.current += 1;
        if (idle.current > 20) setPollMs(20000);
        else if (idle.current > 8) setPollMs(8000);
      }
    } catch (e) { toast(e.message, true); }
  }, [toast]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { if (openId) { lastId.current = 0; setMsgs([]); stick.current = true; loadChat(openId, 0); } }, [openId, loadChat]);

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

  const send = async e => {
    e && e.preventDefault();
    const body = text.trim(); if (!body || !openId || busy) return;
    setBusy(true);
    const tmpId = 'tmp' + Date.now();
    const optimistic = { id: tmpId, author: 'admin', body, reply_to: reply ? reply.id : null, created_at: new Date().toISOString(), pending: true };
    setMsgs(cur => [...cur, optimistic]);
    setText(''); const rep = reply; setReply(null); stick.current = true; bump();
    setTimeout(() => { const el = boxRef.current; if (el) el.scrollTop = el.scrollHeight; }, 30);
    try {
      const r = await api(`/chats/${openId}/messages`, { method: 'POST', body: { body, reply_to: rep ? rep.id : null } });
      if (r && r.id) {
        lastId.current = Math.max(lastId.current, r.id);
        setMsgs(cur => cur.map(m => (m.id === tmpId ? { ...m, id: r.id, pending: false } : m)));
      }
    } catch (x) {
      setMsgs(cur => cur.filter(m => m.id !== tmpId));
      setText(body); setReply(rep);
      toast(x.message, true);
    } finally { setBusy(false); }
  };

  const setStatus = async st => { try { await api(`/chats/${openId}/status`, { method: 'POST', body: { status: st } }); await loadChat(openId, 0); await loadList(); toast(st === 'closed' ? 'تم إغلاق المحادثة' : 'تم فتح المحادثة'); } catch (e) { toast(e.message, true); } };
  const del = async () => { if (!window.confirm('حذف المحادثة نهائياً؟')) return; try { await api(`/chats/${openId}`, { method: 'DELETE' }); setOpenId(null); setChat(null); setMsgs([]); await loadList(); toast('تم الحذف'); } catch (e) { toast(e.message, true); } };

  const onType = v => {
    setText(v);
    const now = Date.now();
    if (openId && now - typT.current > 4000) { typT.current = now; bump(); api(`/chats/${openId}/typing`, { method: 'POST', body: {} }).catch(() => {}); }
  };
  const byId = useMemo(() => Object.fromEntries(msgs.map(m => [String(m.id), m])), [msgs]);
  const unread = (list || []).reduce((s, c) => s + Number(c.admin_unread || 0), 0);

  return (
    <div className="chatx">
      <aside className="chatx-list card">
        <div className="chatx-search">
          <input className="input" placeholder="بحث بالاسم أو الهاتف" value={q} onChange={e => setQ(e.target.value)} />
          <button className={'btn sm ' + (onlyUnread ? '' : 'ghost')} onClick={() => setOnlyUnread(v => !v)} title="غير المقروءة">غير مقروءة{unread ? ` (${unread})` : ''}</button>
        </div>
        {!list ? <div className="spinner" /> : list.length === 0 ? <p className="muted" style={{ padding: 16 }}>لا توجد محادثات بعد. أول رسالة من الموقع هتظهر هنا.</p> : (
          <div className="chatx-items">
            {list.map(c => (
              <button key={c.id} className={'chatx-item' + (c.id === openId ? ' on' : '')} onClick={() => setOpenId(c.id)}>
                <span className="av">{(c.name || '?').slice(0, 1)}</span>
                <span className="mid">
                  <b>{c.name}{c.status === 'closed' && <span className="badge" style={{ marginInlineStart: 6 }}>مغلقة</span>}</b>
                  <span className="last">{c.typing ? <em className="typingline">بيكتب...</em> : (c.last_author === 'admin' ? 'أنت: ' : '') + String(c.last_body || 'محادثة جديدة').slice(0, 42)}</span>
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
            <div className="chatx-body" ref={boxRef} onScroll={() => { const el = boxRef.current; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; }}>
              {msgs.map((m, i) => {
                const prev = msgs[i - 1];
                const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
                const mine = m.author === 'admin';
                const qm = m.reply_to ? byId[String(m.reply_to)] : null;
                return (
                  <React.Fragment key={m.id}>
                    {newDay && <div className="chatx-day">{dayLabel(m.created_at)}</div>}
                    <div className={'chatx-row ' + (mine ? 'me' : 'them')}>
                      <div className={'bubble' + (m.pending ? ' pending' : '')}>
                        {qm && <div className="quote"><b>{qm.author === 'admin' ? 'أنت' : 'العميل'}</b><span>{String(qm.body).slice(0, 120)}</span></div>}
                        <div className="txt">{m.body}</div>
                        <div className="meta"><span className="t">{clock(m.created_at)}</span>{mine && <Ticks m={m} />}</div>
                      </div>
                      <button className="chatx-reply" onClick={() => setReply({ id: m.id, body: m.body, author: m.author })} title="رد"><Icon n="arrowl" size={14} /></button>
                    </div>
                  </React.Fragment>
                );
              })}
              {chat && chat.typing && <div className="chatx-row them"><div className="bubble typing"><i /><i /><i /></div></div>}
            </div>
            {reply && (
              <div className="chatx-replying">
                <div className="q"><b>{reply.author === 'admin' ? 'أنت' : 'العميل'}</b><span>{String(reply.body).slice(0, 80)}</span></div>
                <button className="btn ghost sm" onClick={() => setReply(null)}>إلغاء</button>
              </div>
            )}
            <form className="chatx-compose" onSubmit={send}>
              <input className="input" value={text} onChange={e => onType(e.target.value)} placeholder="اكتب ردك..." maxLength={2000} aria-label="رسالة" />
              <button className="btn chatx-send" disabled={!text.trim() || busy} aria-label="إرسال" title="إرسال"><Icon n="send" size={18} /></button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
