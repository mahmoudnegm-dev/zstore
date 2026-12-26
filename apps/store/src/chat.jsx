import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './icons.jsx';
import { api } from './api.js';
import { useLang } from './i18n.jsx';
import { useSeo } from './seo.js';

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
const localDay = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dayLabel = (s, ar) => {
  const d = new Date(String(s).replace(' ', 'T')); if (isNaN(d)) return '';
  const today = new Date(); const y = new Date(Date.now() - 864e5);
  if (localDay(d) === localDay(today)) return ar ? 'اليوم' : 'Today';
  if (localDay(d) === localDay(y)) return ar ? 'أمس' : 'Yesterday';
  try { return d.toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long' }); } catch (_) { return dayKey(s); }
};
const size = n => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

// whatsapp-style ticks: one tick = sent, two grey = delivered, two blue = read
function Ticks({ m }) {
  if (m.pending) return <span className="tk wait">◌</span>;
  if (m.read_at) return <span className="tk read" title="read">✓✓</span>;
  if (m.delivered_at) return <span className="tk" title="delivered">✓✓</span>;
  return <span className="tk" title="sent">✓</span>;
}

const EMOJI = [
  '😀','😁','😂','🤣','😊','😍','🥰','😘','😎','🤩','🥳','😇','🙂','🙃','😉','😌',
  '😔','😢','😭','😤','😡','🤬','🤯','😱','😳','🥺','😴','🤔','🤨','😐','😬','🙄',
  '👍','👎','👌','🙏','👏','💪','🤝','✌️','🤞','👋','🫶','❤️','🧡','💛','💚','💙',
  '💜','🖤','🤍','💔','💯','🔥','✨','⭐','🎉','🎊','🎁','💰','💳','📱','📦','🚚',
  '✅','❌','⚠️','❓','❗','🕐','📅','📍','🔧','🛠️','🔋','🔌','🎧','⌚','🖥️','🛡️',
];
const EMOJI_GROUPS = { faces: EMOJI.slice(0, 32), hands: EMOJI.slice(32, 64), things: EMOJI.slice(64) };
const EMOJI_GROUP_LABEL = { faces: ['وجوه', 'Faces'], hands: ['إيدين وقلوب', 'Hands & hearts'], things: ['حاجات', 'Things'] };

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

function EmojiPad({ onPick, ar }) {
  const [g, setG] = useState('faces');
  return (
    <div className="emoji-pad" role="dialog" aria-label={ar ? 'إيموجي' : 'Emoji'}>
      <div className="emoji-tabs">{Object.keys(EMOJI_GROUPS).map(k => <button type="button" key={k} className={g === k ? 'on' : ''} aria-pressed={g === k} onClick={() => setG(k)}>{EMOJI_GROUP_LABEL[k][ar ? 0 : 1]}</button>)}</div>
      <div className="emoji-grid">{EMOJI_GROUPS[g].map(e => <button type="button" key={e} aria-label={e} onClick={() => onPick(e)}>{e}</button>)}</div>
    </div>
  );
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

// WhatsApp-style reaction chips under a bubble: one reaction per side, tap your own to take it back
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
        <button type="button" key={e} className={'rx' + (groups[e].own ? ' own' : '')} onClick={ev => { ev.stopPropagation(); onPick(e); }} title={groups[e].own ? 'إزالة التفاعل' : 'تفاعل'} aria-label={e}>
          <span>{e}</span>{groups[e].n > 1 && <b>{groups[e].n}</b>}
        </button>
      ))}
    </div>
  );
}

function Bubble({ m, mine, q, ar, L, onAct, onReact, sel, onSelect }) {
  const del = !!m.deleted_at;
  return (
    <div className={'bubble' + (m.pending ? ' pending' : '') + (del ? ' deleted' : '') + (sel ? ' sel' : '')} onClick={() => !del && !m.pending && onSelect(sel ? null : m.id)}>
      {q && <div className="quote"><b>{q.author === 'customer' ? L('أنت', 'You') : L('المتجر', 'Store')}</b><span>{String(q.deleted_at ? L('رسالة محذوفة', 'deleted message') : q.body || (q.kind === 'image' ? L('صورة', 'photo') : L('ملف', 'file'))).slice(0, 120)}</span></div>}
      {!!m.forwarded && !del && <div className="fwd-tag"><Icon n="arrowr" size={11} /> {L('تمت إعادة توجيهها', 'Forwarded')}</div>}
      {del ? <div className="txt deleted-txt"><Icon n="x" size={12} /> {L('تم حذف هذه الرسالة', 'This message was deleted')}</div> : <>
        {m.kind === 'image' && m.attach_url && <a className="chat-img" href={m.attach_url} target="_blank" rel="noreferrer"><img src={m.attach_url} alt={m.attach_name || 'photo'} loading="lazy" /></a>}
        {m.kind === 'file' && m.attach_url && <a className="chat-file" href={m.attach_url} target="_blank" rel="noreferrer" download><Icon n="file" size={16} /><span><b>{m.attach_name || L('ملف', 'File')}</b><i>{L('اضغط للتحميل', 'Tap to download')}</i></span></a>}
        {!!m.body && <div className="txt">{m.body}</div>}
      </>}
      <div className="meta"><span className="t">{clock(m.created_at, ar)}</span>{mine && <Ticks m={m} />}{!del && !m.pending && <button type="button" className="bubble-more" aria-label={L('خيارات الرسالة', 'Message options')} aria-expanded={!!sel} onClick={e => { e.stopPropagation(); onSelect(sel ? null : m.id); }}>⋯</button>}</div>
      {!del && <Reactions r={m.reactions} mine="customer" onPick={e => onReact(m, e)} />}
      {sel && <div className="bubble-actions" onClick={e => e.stopPropagation()}>
        <div className="react-row">{QUICK_REACTIONS.map(e => <button type="button" key={e} className={'react-pick' + (((m.reactions || {}).customer) === e ? ' on' : '')} onClick={() => onReact(m, e)}>{e}</button>)}</div>
        <button type="button" onClick={() => onAct('reply', m)}>{L('رد', 'Reply')}</button>
        <button type="button" onClick={() => onAct('copy', m)}>{L('نسخ', 'Copy')}</button>
        <button type="button" onClick={() => onAct('forward', m)}>{L('إعادة توجيه', 'Forward')}</button>
        {mine && <button type="button" className="danger" onClick={() => onAct('delete', m)}>{L('حذف', 'Delete')}</button>}
      </div>}
    </div>
  );
}

export function ChatPage({ settings, account }) {
  const { ar } = useLang();
  useSeo({ path: '/chat', title: ar ? 'المحادثة المباشرة | Z.STORE' : 'Live chat | Z.STORE', description: ar ? 'كلّم فريق Z.STORE مباشرة.' : 'Chat with the Z.STORE team.', noindex: true });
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
  const [emoji, setEmoji] = useState(false);
  const [sel, setSel] = useState(null);
  const [att, setAtt] = useState(null);          // {url,mime,kind,name,size}
  const [upBusy, setUpBusy] = useState(false);
  const [flash, setFlash] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const lastId = useRef(0);
  const boxRef = useRef(null);
  const stick = useRef(true);
  const typT = useRef(0);
  const inputRef = useRef(null);
  const fileRef = useRef(null);

  const scrollDown = useCallback((force) => {
    const el = boxRef.current; if (!el) return;
    if (force || stick.current) el.scrollTop = el.scrollHeight;
  }, []);

  const [pollMs, setPollMs] = useState(3000);
  const idle = useRef(0);
  const bump = useCallback(() => { idle.current = 0; setPollMs(3000); }, []);
  const load = useCallback(async () => {
    const t = readTok(); if (!t) return;
    const d = await api(`/chat?after=${lastId.current}`, { headers: { 'X-Chat-Token': t } }); // bearer token in header, never in the URL
    if (!d.chat) { writeTok(''); setToken(''); setChat(null); setMsgs([]); lastId.current = 0; return; }
    setChat(d.chat); setTyping(!!d.chat.admin_typing);
    if (d.messages && d.messages.length) {
      setMsgs(cur => {
        const seen = new Set(cur.map(m => String(m.id)));
        const add = d.messages.filter(m => !seen.has(String(m.id)));
        const next = cur.map(m => { const upd = d.messages.find(x => String(x.id) === String(m.id)); return upd ? { ...m, ...upd } : m; });
        if (!add.length) return next;
        return [...next.filter(m => !String(m.id).startsWith('tmp')), ...add];
      });
      lastId.current = Math.max(lastId.current, ...d.messages.map(m => m.id));
      setTimeout(() => scrollDown(false), 40);
      idle.current = 0; setPollMs(3000);
    } else {
      idle.current += 1;
      if (idle.current > 20) setPollMs(20000);
      else if (idle.current > 8) setPollMs(8000);
    }
    // reactions on older messages arrive on every poll (they are not new messages)
    if (d.reactions && d.reactions.length) {
      setMsgs(cur => cur.map(m => {
        const upd = d.reactions.find(x => String(x.id) === String(m.id));
        return upd ? { ...m, reactions: upd.reactions } : m;
      }));
    }
  }, [scrollDown]);

  usePoll(load, pollMs, !!token);

  useEffect(() => { if (account && account.acct && !name) setName(account.acct.name || ''); }, [account, name]);
  useEffect(() => { if (token) load().then(() => setLoadErr('')).catch(e => setLoadErr(e.message)); }, [token, load]);
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(''), 1800); return () => clearTimeout(t); }, [flash]);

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

  const stopTyping = () => { typT.current = 0; if (token) api('/chat/typing/stop', { method: 'POST', body: { token } }).catch(() => {}); };

  const send = async (e, override) => {
    e && e.preventDefault();
    const body = (override && override.body !== undefined ? override.body : text).trim();
    const file = (override && override.att !== undefined ? override.att : att);
    if ((!body && !file) || busy) return false;
    if (chat && chat.status === 'closed') { setErr(L('المحادثة مغلقة — ابدأ محادثة جديدة من المتجر', 'This chat is closed')); return false; }
    setBusy(true); setErr('');
    const tmpId = 'tmp' + Date.now();
    const optimistic = {
      id: tmpId, author: 'customer', body, reply_to: reply ? reply.id : null, created_at: new Date().toISOString(), pending: true,
      kind: file ? file.kind : 'text', attach_url: file ? file.url : null, attach_name: file ? file.name : null, forwarded: !!(override && override.forwarded),
    };
    setMsgs(cur => [...cur, optimistic]); setText(''); setAtt(null); setEmoji(false);
    const rep = reply; setReply(null); setSel(null); bump();
    stick.current = true;
    setTimeout(() => scrollDown(true), 30);
    try {
      const r = await api('/chat/messages', { method: 'POST', body: { token, body, reply_to: rep ? rep.id : null, kind: optimistic.kind, attach_url: optimistic.attach_url, attach_name: optimistic.attach_name, attach_mime: file ? file.mime : null, forwarded: optimistic.forwarded } });
      if (r && r.id) {
        lastId.current = Math.max(lastId.current, r.id);
        setMsgs(cur => cur.map(m => (m.id === tmpId ? { ...m, id: r.id, pending: false } : m)));
      }
      stopTyping();
      return true;
    } catch (x) {
      setErr(x.message);
      setMsgs(cur => cur.filter(m => m.id !== tmpId));
      setText(body); if (file) setAtt(file); setReply(rep);
      return false;
    } finally { setBusy(false); }
  };

  const onType = v => {
    setText(v);
    const now = Date.now();
    if (now - typT.current > 3500 && token) { typT.current = now; bump(); api('/chat/typing', { method: 'POST', body: { token } }).catch(() => {}); }
  };

  const pickFile = async e => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    e.target.value = '';
    setErr(''); setUpBusy(true);
    try {
      const isImg = /^image\//.test(file.type);
      if (isImg && file.size > 6 * 1024 * 1024) throw new Error(L('الصورة كبيرة. أقصى حجم 6MB', 'Image too large (max 6MB)'));
      if (!isImg && file.size > 5 * 1024 * 1024) throw new Error(L('الملف كبير. أقصى حجم 5MB', 'File too large (max 5MB)'));
      const data = isImg ? await shrink(file) : await readAsDataURL(file);
      const r = await api('/chat/upload', { method: 'POST', body: { token, data } });
      setAtt({ url: r.url, mime: r.mime, kind: r.kind, name: file.name, size: file.size });
      setTimeout(() => inputRef.current && inputRef.current.focus(), 40);
    } catch (x) { setErr(x.message); } finally { setUpBusy(false); }
  };

  const react = async (m, emoji) => {
    if (!token || String(m.id).startsWith('tmp')) return;
    setSel(null);
    const cur = (m.reactions || {}).customer || '';
    const next = cur === emoji ? '' : emoji;
    setMsgs(list => list.map(x => (String(x.id) === String(m.id) ? { ...x, reactions: { ...(x.reactions || {}), customer: next } } : x)));
    try {
      const r = await api('/chat/react', { method: 'POST', body: { token, id: m.id, emoji: next } });
      if (r && r.reactions) setMsgs(list => list.map(x => (String(x.id) === String(m.id) ? { ...x, reactions: r.reactions } : x)));
    } catch (x) {
      setErr(x.message);
      setMsgs(list => list.map(v => (String(v.id) === String(m.id) ? { ...v, reactions: { ...(v.reactions || {}), customer: cur } } : v)));
    }
  };

  const act = async (kind, m) => {
    setSel(null);
    if (kind === 'reply') { setReply({ id: m.id, body: m.body, author: m.author, kind: m.kind }); inputRef.current && inputRef.current.focus(); return; }
    if (kind === 'copy') {
      try { await navigator.clipboard.writeText(m.body || m.attach_url || ''); setFlash(L('تم نسخ الرسالة', 'Copied')); }
      catch (_) { setErr(L('المتصفح منع النسخ', 'Copy blocked by the browser')); }
      return;
    }
    if (kind === 'forward') {
      const f = m.kind === 'image' || m.kind === 'file' ? { url: m.attach_url, mime: m.attach_mime, kind: m.kind, name: m.attach_name } : null;
      if (await send(null, { body: m.body || '', att: f, forwarded: true }))
        setFlash(L('تمت إعادة توجيه الرسالة', 'Message forwarded'));
      return;
    }
    if (kind === 'delete') {
      if (!window.confirm(L('حذف الرسالة للطرفين؟', 'Delete this message for everyone?'))) return;
      try {
        await api(`/chat/messages/${m.id}`, { method: 'DELETE', body: { token } });
        setMsgs(cur => cur.map(x => (String(x.id) === String(m.id) ? { ...x, deleted_at: new Date().toISOString(), body: '' } : x)));
        setFlash(L('تم حذف الرسالة', 'Message deleted'));
      } catch (x) { setErr(x.message); }
    }
  };

  const addEmoji = em => {
    const el = inputRef.current;
    const at = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length;
    const next = (text.slice(0, at) + em + text.slice(at)).slice(0, 2000);
    setText(next);
    setTimeout(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = at + em.length; } }, 0);
  };

  const byId = useMemo(() => Object.fromEntries(msgs.map(m => [String(m.id), m])), [msgs]);
  const qOf = m => (m.reply_to ? byId[String(m.reply_to)] : null);

  if (token && !chat && !loadErr) {
    return <div className="container chat-wrap"><div className="chat-card chat-intro"><div className="spinner" aria-busy="true" /></div></div>;
  }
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
            {(err || loadErr) && <div className="err" role="alert">{err || loadErr}</div>}
            <button className="btn block" disabled={starting}>{starting ? '...' : L('ابدأ المحادثة', 'Start chat')}</button>
            <p className="chat-fine">{L('مش لازم حساب - اكتب اسمك وابدأ. لو عندك حساب سجّل الدخول من ', 'No account needed - just your name. Already have one? Sign in from ')}<Link to="/account">{L('حسابي', 'My account')}</Link>.</p>
          </form>
        </div>
      </div>
    );
  }

  const hasAccount = !!(account && account.acct);
  const sub = typing ? L('بيكتب...', 'typing...') : (chat.status === 'closed' ? L('المحادثة مغلقة', 'Chat closed') : L('محادثة مباشرة مع المتجر', 'Live chat with the store'));
  const canSend = !!(text.trim() || att) && !busy && !upBusy && chat.status !== 'closed';

  return (
    <div className="container chat-wrap">
      <div className="chat-card chat-live">
        <header className="chat-head">
          <span className="chat-avatar sm"><Icon n="chat" size={18} /></span>
          <div className="who"><b>{L('فريق Z.STORE', 'Z.STORE team')}</b><span className={typing ? 'on' : ''}>{sub}</span></div>
          <Link to="/" className="btn ghost sm">{L('المتجر', 'Store')}</Link>
        </header>
        <div className="chat-body" ref={boxRef} onClick={() => { if (sel) setSel(null); }} onScroll={() => { const el = boxRef.current; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; }}>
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
            return (
              <React.Fragment key={m.id}>
                {newDay && <div className="chat-day">{dayLabel(m.created_at, ar)}</div>}
                <div className={'chat-row ' + (mine ? 'me' : 'them')}>
                  <Bubble m={m} mine={mine} q={qOf(m)} ar={ar} L={L} onAct={act} onReact={react} sel={String(sel) === String(m.id)} onSelect={setSel} />
                </div>
              </React.Fragment>
            );
          })}
          {typing && <div className="chat-row them"><div className="bubble typing"><i /><i /><i /></div></div>}
        </div>
        {flash && <div className="chat-flash">{flash}</div>}
        {reply && (
          <div className="chat-replying">
            <div className="q"><b>{reply.author === 'customer' ? L('أنت', 'You') : L('المتجر', 'Store')}</b><span>{String(reply.body || (reply.kind === 'image' ? L('صورة', 'photo') : L('ملف', 'file'))).slice(0, 80)}</span></div>
            <button className="btn ghost sm" onClick={() => setReply(null)} aria-label={L('إلغاء', 'Cancel')}><Icon n="x" size={13} /></button>
          </div>
        )}
        {att && (
          <div className="chat-att">
            {att.kind === 'image' ? <img src={att.url} alt="" /> : <span className="ico"><Icon n="file" size={18} /></span>}
            <div className="info"><b>{att.name}</b><i>{size(att.size || 0)}</i></div>
            <button className="btn ghost sm" onClick={() => setAtt(null)} aria-label={L('إلغاء', 'Cancel')}><Icon n="x" size={13} /></button>
          </div>
        )}
        {!hasAccount && msgs.some(m => m.author === 'customer') && (
          <div className="chat-suggest">
            <div className="cs-txt"><b>{L('احتفظ بمحادثتك', 'Keep this chat')}</b><span>{L('اعمل أكونت مجاني وترجع للمحادثة من أي جهاز.', 'Create a free account to keep this chat on any device.')}</span></div>
            <Link className="btn sm" to="/account">{L('اعمل أكونت', 'Create account')}</Link>
          </div>
        )}
        {chat.status === 'closed' && <div className="chat-err" role="status">{L('المحادثة مغلقة من المتجر. لو محتاج حاجة تانية كلّمنا على واتساب أو ابدأ من صفحة التواصل.', 'This chat was closed by the store. Message us on WhatsApp or via the contact page if you need anything else.')}</div>}
        {err && <div className="chat-err" role="alert">{err}</div>}
        {emoji && <EmojiPad onPick={addEmoji} ar={ar} />}
        <form className="chat-compose" onSubmit={send}>
          <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,application/zip,text/plain,text/csv,.doc,.docx,.xls,.xlsx" onChange={pickFile} />
          <button type="button" className="chat-tool" onClick={() => fileRef.current && fileRef.current.click()} disabled={upBusy} aria-label={L('إرفاق ملف', 'Attach')} title={L('إرفاق صورة أو ملف', 'Attach photo or file')}>{upBusy ? '…' : <Icon n="file" size={18} />}</button>
          <button type="button" className={'chat-tool' + (emoji ? ' on' : '')} onClick={() => setEmoji(v => !v)} aria-label={L('إيموجي', 'Emoji')} title={L('إيموجي', 'Emoji')}>🙂</button>
          <input ref={inputRef} className="input" value={text} disabled={chat.status === 'closed'} onChange={e => onType(e.target.value)} onBlur={stopTyping} placeholder={L('اكتب رسالة', 'Type a message')} maxLength={2000} aria-label={L('رسالة', 'Message')} />
          <button className="btn chat-send" disabled={!canSend} aria-label={L('إرسال', 'Send')} title={L('إرسال', 'Send')}><Icon n="send" size={18} /></button>
        </form>
      </div>
    </div>
  );
}

function readAsDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('تعذر قراءة الملف')); r.readAsDataURL(file); });
}
// keep chat photos small enough for the upload endpoint (max 3MB after encoding)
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

export function ChatFab() {
  const { ar } = useLang();
  return <Link className="wa-fab chat-fab" to="/chat" aria-label={ar ? 'المحادثة' : 'Chat'} title={ar ? 'تواصل معنا' : 'Chat with us'}><Icon n="chat" size={26} /></Link>;
}
