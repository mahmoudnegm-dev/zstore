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

// whatsapp-style ticks: one tick = sent, two grey = delivered, two blue = read
function Ticks({ m }) {
  if (m.pending) return <span className="tk wait">◌</span>;
  if (m.read_at) return <span className="tk read" title="read">✓✓</span>;
  if (m.delivered_at) return <span className="tk" title="delivered">✓✓</span>;
  return <span className="tk" title="sent">✓</span>;
}

// polling hook: one request every `ms`, only while the tab is visible
function usePoll(fn, ms, on) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    if (!on) return;
    let stop = false, timer;
    const tick = async () => {
      if (stop) return;
      if (!document.hidden) { try { await ref.current(); } catch (_) {} }
      timer = setTimeout(tick, ms);
    };
    timer = setTimeout(tick, 400);
    const onVis = () => { if (!document.hidden) { clearTimeout(timer); tick(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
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
  const stick = useRef(true);
  const typT = useRef(0);

  const scrollDown = useCallback((force) => {
    const el = boxRef.current; if (!el) return;
    if (force || stick.current) el.scrollTop = el.scrollHeight;
  }, []);

  const [pollMs, setPollMs] = useState(3000);
  const idle = useRef(0);
  const bump = useCallback(() => { idle.current = 0; setPollMs(3000); }, []);
  const load = useCallback(async () => {
    const t = readTok(); if (!t) return;
    const d = await api(`/chat?token=${encodeURIComponent(t)}&after=${lastId.current}`);
    if (!d.chat) { writeTok(''); setToken(''); setChat(null); setMsgs([]); lastId.current = 0; return; }
    setChat(d.chat); setTyping(!!d.chat.admin_typing);
    if (d.messages && d.messages.length) {
      setMsgs(cur => {
        const seen = new Set(cur.map(m => String(m.id)));
        const add = d.messages.filter(m => !seen.has(String(m.id)));
        if (!add.length) return cur;
        return [...cur.filter(m => !String(m.id).startsWith('tmp')), ...add];
      });
      lastId.current = Math.max(lastId.current, ...d.messages.map(m => m.id));
      setTimeout(() => scrollDown(false), 40);
      idle.current = 0; setPollMs(3000);
    } else {
      idle.current += 1;
      if (idle.current > 20) setPollMs(20000);
      else if (idle.current > 8) setPollMs(8000);
    }
  }, [scrollDown]);

  usePoll(load, pollMs, !!token);

  useEffect(() => { if (account && account.acct && !name) setName(account.acct.name || ''); }, [account, name]);
  useEffect(() => { if (token) load().catch(() => {}); }, [token, load]);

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
    const tmpId = 'tmp' + Date.now();
    const optimistic = { id: tmpId, author: 'customer', body, reply_to: reply ? reply.id : null, created_at: new Date().toISOString(), pending: true };
    setMsgs(cur => [...cur, optimistic]); setText(''); const rep = reply; setReply(null); bump();
    stick.current = true;
    setTimeout(() => scrollDown(true), 30);
    try {
      const r = await api('/chat/messages', { method: 'POST', body: { token, body, reply_to: rep ? rep.id : null } });
      if (r && r.id) {
        lastId.current = Math.max(lastId.current, r.id);
        setMsgs(cur => cur.map(m => (m.id === tmpId ? { ...m, id: r.id, pending: false } : m)));
      }
    } catch (x) {
      setErr(x.message);
      setMsgs(cur => cur.filter(m => m.id !== tmpId));
      setText(body); setReply(rep);
    } finally { setBusy(false); }
  };

  const onType = v => {
    setText(v);
    const now = Date.now();
    if (now - typT.current > 4000 && token) { typT.current = now; bump(); api('/chat/typing', { method: 'POST', body: { token } }).catch(() => {}); }
  };

  const byId = useMemo(() => Object.fromEntries(msgs.map(m => [String(m.id), m])), [msgs]);
  const qOf = m => (m.reply_to ? byId[String(m.reply_to)] : null);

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

  const hasAccount = !!(account && account.acct);
  const sub = typing ? L('بيكتب...', 'typing...') : (chat.status === 'closed' ? L('المحادثة مغلقة', 'Chat closed') : L('محادثة مباشرة مع المتجر', 'Live chat with the store'));

  return (
    <div className="container chat-wrap">
      <div className="chat-card chat-live">
        <header className="chat-head">
          <span className="chat-avatar sm"><Icon n="chat" size={18} /></span>
          <div className="who"><b>{L('فريق Z.STORE', 'Z.STORE team')}</b><span className={typing ? 'on' : ''}>{sub}</span></div>
          <Link to="/" className="btn ghost sm">{L('المتجر', 'Store')}</Link>
        </header>
        <div className="chat-body" ref={boxRef} onScroll={() => { const el = boxRef.current; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; }}>
          {msgs.length === 0 && (
            <div className="chat-empty">
              <span className="chat-avatar sm"><Icon n="chat" size={18} /></span>
              <p>{L('مفيش رسائل لسه. اكتب سؤالك الأول وهنرد عليك هنا.', 'No messages yet. Send your first question and we will reply here.')}</p>
            </div>
          )}
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
            const mine = m.author === 'customer';
            const q = qOf(m);
            return (
              <React.Fragment key={m.id}>
                {newDay && <div className="chat-day">{dayLabel(m.created_at, ar)}</div>}
                <div className={'chat-row ' + (mine ? 'me' : 'them')}>
                  <div className={'bubble' + (m.pending ? ' pending' : '')}>
                    {q && <div className="quote"><b>{q.author === 'customer' ? L('أنت', 'You') : L('المتجر', 'Store')}</b><span>{String(q.body).slice(0, 120)}</span></div>}
                    <div className="txt">{m.body}</div>
                    <div className="meta"><span className="t">{clock(m.created_at, ar)}</span>{mine && <Ticks m={m} />}</div>
                  </div>
                  <button className="chat-reply" onClick={() => { setReply({ id: m.id, body: m.body, author: m.author }); }} aria-label={L('رد', 'Reply')} title={L('رد', 'Reply')}><Icon n="arrowl" size={14} /></button>
                </div>
              </React.Fragment>
            );
          })}
          {typing && <div className="chat-row them"><div className="bubble typing"><i /><i /><i /></div></div>}
        </div>
        {reply && (
          <div className="chat-replying">
            <div className="q"><b>{reply.author === 'customer' ? L('أنت', 'You') : L('المتجر', 'Store')}</b><span>{String(reply.body).slice(0, 80)}</span></div>
            <button className="btn ghost sm" onClick={() => setReply(null)} aria-label="x"><Icon n="x" size={13} /></button>
          </div>
        )}
        {!hasAccount && msgs.some(m => m.author === 'customer') && (
          <div className="chat-suggest">
            <div className="cs-txt"><b>{L('احتفظ بمحادثتك', 'Keep this chat')}</b><span>{L('اعمل أكونت مجاني وترجع للمحادثة من أي جهاز.', 'Create a free account to keep this chat on any device.')}</span></div>
            <Link className="btn sm" to="/account">{L('اعمل أكونت', 'Create account')}</Link>
          </div>
        )}
        {err && <div className="chat-err">{err}</div>}
        <form className="chat-compose" onSubmit={send}>
          <input className="input" value={text} onChange={e => onType(e.target.value)} placeholder={L('اكتب رسالة', 'Type a message')} maxLength={2000} aria-label={L('رسالة', 'Message')} />
          <button className="btn chat-send" disabled={!text.trim() || busy} aria-label={L('إرسال', 'Send')} title={L('إرسال', 'Send')}><Icon n="send" size={18} /></button>
        </form>
      </div>
    </div>
  );
}

export function ChatFab() {
  const { ar } = useLang();
  return <Link className="wa-fab chat-fab" to="/chat" aria-label={ar ? 'المحادثة' : 'Chat'} title={ar ? 'تواصل معنا' : 'Chat with us'}><Icon n="chat" size={26} /></Link>;
}
