import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './icons.jsx';
import { api } from './api.js';
import { useLang } from './i18n.jsx';

const TKEY = 'zs_chat_token';
const TNAME = 'zs_chat_name';
const TPHONE = 'zs_chat_phone';
const readTok = () => { try { return localStorage.getItem(TKEY) || ''; } catch (_) { return ''; } };
const writeTok = t => { try { t ? localStorage.setItem(TKEY, t) : localStorage.removeItem(TKEY); } catch (_) {} };

const two = n => String(n).padStart(2, '0');
const clock = (s, ar) => {
  const d = s ? new Date(String(s).replace(' ', 'T')) : new Date();
  if (isNaN(d)) return '';
  let h = d.getHours(); const m = two(d.getMinutes());
  if (ar) { const p = h < 12 ? 'ص' : 'م'; h = h % 12 || 12; return `${h}:${m} ${p}`; }
  const p = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12; return `${h}:${m} ${p}`;
};
const dayKey = s => String(s || '').slice(0, 10);
const dayLabel = (s, ar) => {
  const d = new Date(String(s).replace(' ', 'T')); if (isNaN(d)) return '';
  const today = new Date(); const y = new Date(Date.now() - 864e5);
  if (dayKey(s) === dayKey(today.toISOString())) return ar ? 'اليوم' : 'Today';
  if (dayKey(s) === dayKey(y.toISOString())) return ar ? 'أمس' : 'Yesterday';
  try { return d.toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long' }); } catch (_) { return dayKey(s); }
};

// polling hook: refresh every `ms` while the tab is visible
function usePoll(fn, ms, on) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    if (!on) return;
    let stop = false, timer;
    const tick = async () => { if (stop) return; if (!document.hidden) { try { await ref.current(); } catch (_) {} } timer = setTimeout(tick, ms); };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [ms, on]);
}

export function ChatPage({ settings, account }) {
  const { ar } = useLang();
  const L = (a, e) => (ar ? a : e);
  const [token, setToken] = useState(readTok);
  const [chat, setChat] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState(() => { try { return localStorage.getItem(TNAME) || ''; } catch (_) { return ''; } });
  const [phone, setPhone] = useState(() => { try { return localStorage.getItem(TPHONE) || ''; } catch (_) { return ''; } });
  const [starting, setStarting] = useState(false);
  const lastId = useRef(0);
  const boxRef = useRef(null);
  const endRef = useRef(null);
  const stick = useRef(true);
  const typT = useRef(0);

  const scrollDown = useCallback((force) => {
    const el = boxRef.current; if (!el) return;
    if (force || stick.current) el.scrollTop = el.scrollHeight;
  }, []);

  const load = useCallback(async () => {
    const t = readTok(); if (!t) return;
    const d = await api(`/chat?token=${encodeURIComponent(t)}&after=${lastId.current}`);
    if (!d.chat) { writeTok(''); setToken(''); setChat(null); return; }
    setChat(d.chat); setTyping(!!d.chat.admin_typing);
    if (d.messages && d.messages.length) {
      setMsgs(cur => { const seen = new Set(cur.map(m => m.id)); const add = d.messages.filter(m => !seen.has(m.id)); return add.length ? [...cur, ...add] : cur; });
      lastId.current = Math.max(lastId.current, ...d.messages.map(m => m.id));
      setTimeout(() => scrollDown(false), 40);
    }
  }, [scrollDown]);

  usePoll(load, 2500, !!token);

  useEffect(() => { if (account && account.acct && !name) setName(account.acct.name || ''); }, [account, name]);
  useEffect(() => { if (token) load().catch(() => {}); /* first paint */ }, [token, load]);

  const start = async e => {
    e.preventDefault(); setErr(''); setStarting(true);
    try {
      const d = await api('/chat/start', { method: 'POST', body: { token: readTok(), name: name.trim(), phone: phone.trim() } });
      writeTok(d.token); setToken(d.token); setChat(d.chat); setMsgs(d.messages || []);
      lastId.current = Math.max(0, ...(d.messages || []).map(m => m.id));
      try { localStorage.setItem(TNAME, name.trim()); if (phone.trim()) localStorage.setItem(TPHONE, phone.trim()); } catch (_) {}
      setTimeout(() => scrollDown(true), 60);
    } catch (x) { setErr(x.message); } finally { setStarting(false); }
  };

  const send = async e => {
    e && e.preventDefault();
    const body = text.trim(); if (!body || busy) return;
    setBusy(true); setErr('');
    const optimistic = { id: 'tmp' + Date.now(), author: 'customer', body, reply_to: reply ? reply.id : null, created_at: new Date().toISOString(), pending: true };
    setMsgs(cur => [...cur, optimistic]); setText(''); const rep = reply; setReply(null);
    setTimeout(() => scrollDown(true), 30);
    try {
      await api('/chat/messages', { method: 'POST', body: { token, body, reply_to: rep ? rep.id : null } });
      await load();
    } catch (x) { setErr(x.message); setMsgs(cur => cur.filter(m => m.id !== optimistic.id)); setText(body); }
    finally { setBusy(false); }
  };

  const onType = v => {
    setText(v);
    const now = Date.now();
    if (now - typT.current > 4000 && token) { typT.current = now; api('/chat/typing', { method: 'POST', body: { token } }).catch(() => {}); }
  };

  const byId = useMemo(() => Object.fromEntries(msgs.map(m => [m.id, m])), [msgs]);

  if (!token || !chat) {
    return (
      <div className="container chat-wrap">
        <div className="chat-card chat-intro">
          <div className="chat-hero"><span className="chat-avatar"><Icon n="chat" size={26} /></span>
            <div><h2>{L('تواصل مع Z.STORE', 'Chat with Z.STORE')}</h2>
              <p>{L('اسأل عن أي جهاز أو سعر أو متوفر، وهنرد عليك هنا في الموقع.', 'Ask about any device, price or availability - we answer right here on the site.')}</p></div>
          </div>
          <form onSubmit={start} className="chat-form">
            <label>{L('اسمك', 'Your name')}<input className="input" value={name} onChange={e => setName(e.target.value)} placeholder={L('اكتب اسمك', 'Your name')} maxLength={80} required autoFocus /></label>
            <label>{L('رقم الموبايل (اختياري)', 'Phone (optional)')}<input className="input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01xxxxxxxxx" dir="ltr" maxLength={20} /></label>
            {err && <div className="err">{err}</div>}
            <button className="btn block" disabled={starting}>{starting ? '...' : L('ابدأ المحادثة', 'Start chat')}</button>
            <p className="chat-fine">{L('مش لازم حساب - اكتب اسمك وابدأ. لو عندك حساب سجّل الدخول من ', 'No account needed - just your name. Already have one? Sign in from ')}<Link to="/account">{L('حسابي', 'My account')}</Link>.</p>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="container chat-wrap">
      <div className="chat-card chat-live">
        <header className="chat-head">
          <span className="chat-avatar sm"><Icon n="chat" size={18} /></span>
          <div className="who"><b>{L('فريق Z.STORE', 'Z.STORE team')}</b><span className={typing ? 'on' : ''}>{typing ? L('بيكتب...', 'typing...') : L('متصل الآن', 'online')}</span></div>
          <Link to="/" className="btn ghost sm">{L('المتجر', 'Store')}</Link>
        </header>
        <div className="chat-body" ref={boxRef} onScroll={() => { const el = boxRef.current; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
            const mine = m.author === 'customer';
            const q = m.reply_to ? byId[m.reply_to] : null;
            return (
              <React.Fragment key={m.id}>
                {newDay && <div className="chat-day">{dayLabel(m.created_at, ar)}</div>}
                <div className={'chat-row ' + (mine ? 'me' : 'them')}>
                  <div className={'bubble' + (m.pending ? ' pending' : '')}>
                    {q && <div className="quote"><b>{q.author === 'customer' ? L('أنت', 'You') : L('المتجر', 'Store')}</b><span>{String(q.body).slice(0, 90)}</span></div>}
                    <div className="txt">{m.body}</div>
                    <div className="meta"><span>{clock(m.created_at, ar)}</span>{mine && <span className={'ticks' + (m.read_at ? ' read' : '')}>{m.pending ? '🕓' : (m.read_at ? '✓✓' : '✓')}</span>}</div>
                  </div>
                  <button className="chat-reply" onClick={() => setReply({ id: m.id, body: m.body, author: m.author })} aria-label={L('رد', 'Reply')}><Icon n="arrowl" size={13} /></button>
                </div>
              </React.Fragment>
            );
          })}
          {typing && <div className="chat-row them"><div className="bubble typing"><i></i><i></i><i></i></div></div>}
          <div ref={endRef} />
        </div>
        {reply && <div className="chat-replying"><span>{L('رد على', 'Replying to')}: {String(reply.body).slice(0, 60)}</span><button className="btn ghost sm" onClick={() => setReply(null)} aria-label="x"><Icon n="x" size={12} /></button></div>}
        {err && <div className="chat-err">{err}</div>}
        <form className="chat-compose" onSubmit={send}>
          <input className="input" value={text} onChange={e => onType(e.target.value)} placeholder={L('اكتب رسالتك...', 'Type a message...')} maxLength={2000} aria-label={L('رسالة', 'Message')} />
          <button className="btn chat-send" disabled={!text.trim() || busy} aria-label={L('إرسال', 'Send')}><Icon n="arrowl" size={18} /></button>
        </form>
      </div>
    </div>
  );
}

export function ChatFab() {
  const { ar } = useLang();
  return <Link className="wa-fab chat-fab" to="/chat" aria-label={ar ? 'المحادثة' : 'Chat'} title={ar ? 'تواصل معنا' : 'Chat with us'}><Icon n="chat" size={26} /></Link>;
}
