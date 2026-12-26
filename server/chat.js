'use strict';
// Community chat: a WhatsApp-style inbox inside the storefront, answered from the admin dashboard.
// No WebSocket on Vercel - the store polls every few seconds, which is plenty for a shop.
const crypto = require('crypto');
const db = require('./db');
const guards = require('./guards');

const TOKEN_RE = /^[A-Za-z0-9_-]{10,40}$/;
const body1 = v => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, 2000);
const KIND = k => (k === 'image' || k === 'file' || k === 'audio' ? k : 'text');
const MSG = 'id,author,user_id,body,reply_to,kind,attach_url,attach_name,attach_mime,forwarded,deleted_at,deleted_by,delivered_at,read_at,created_at,reactions';
// one reaction per side (customer / admin) per message, kept as {"customer":"👍","admin":"❤️"}
const REACTIONS = v => { try { const o = JSON.parse(v || '{}'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } };
const mapMsg = r => ({ ...r, forwarded: !!Number(r.forwarded), reactions: REACTIONS(r.reactions) });
const EMOJI_RE = /^[^A-Za-z0-9\s]{1,16}$/u;
// Typing freshness is computed in the database: rows hold store-timezone timestamps, and parsing
// them as UTC in JS kept the "typing..." indicator on for hours.
const TYPING = col => `(${col} IS NOT NULL AND ${col} > (NOW() - INTERVAL 6 SECOND))`;

// one-time schema upgrade for the richer message model (safe on an existing database)
let migrating = null;
function migrate() {
  if (migrating) return migrating;
  migrating = (async () => {
    if (!(await db.get("SELECT v FROM settings WHERE k='chat_schema_v2'"))) {
      const stmts = [
        "ALTER TABLE chat_messages ADD COLUMN kind VARCHAR(12) NOT NULL DEFAULT 'text', ADD COLUMN attach_url VARCHAR(400) NULL, ADD COLUMN attach_name VARCHAR(160) NULL, ADD COLUMN attach_mime VARCHAR(80) NULL, ADD COLUMN forwarded TINYINT NOT NULL DEFAULT 0, ADD COLUMN deleted_at DATETIME NULL, ADD COLUMN deleted_by VARCHAR(10) NULL",
        'ALTER TABLE chats ADD COLUMN cust_read_at DATETIME NULL',
      ];
      for (const s of stmts) { try { await db.run(s); } catch (e) { /* already applied */ } }
      await db.run("INSERT INTO settings(k,v) VALUES('chat_schema_v2',?) ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
    }
    // v3: emoji reactions on a message
    if (!(await db.get("SELECT v FROM settings WHERE k='chat_schema_v3'"))) {
      try { await db.run('ALTER TABLE chat_messages ADD COLUMN reactions VARCHAR(200) NULL'); } catch (e) { /* already applied */ }
      await db.run("INSERT INTO settings(k,v) VALUES('chat_schema_v3',?) ON DUPLICATE KEY UPDATE v=VALUES(v)", new Date().toISOString());
    }
  })().catch(e => { migrating = null; throw e; });
  return migrating;
}

function mount(ctx) {
  const { app, pub, h, P, log, limit, int, id, bad, HttpError, str } = ctx;
  const noStore = (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); };
  const ready = () => migrate();

  // flip the caller's reaction on a message: same emoji again removes it, a different one replaces it
  async function toggleReaction(mid, side, emoji) {
    const row = await db.get('SELECT reactions FROM chat_messages WHERE id=?', mid);
    const o = REACTIONS(row && row.reactions);
    const e = String(emoji || '').trim();
    if (e && !EMOJI_RE.test(e)) throw bad('إيموجي غير صالح');
    if (!e || o[side] === e) delete o[side]; else o[side] = e;
    const payload = Object.keys(o).length ? JSON.stringify(o) : null;
    await db.run('UPDATE chat_messages SET reactions=? WHERE id=?', payload, mid);
    return o;
  }
  const reactionsOf = cid => db.all("SELECT id,reactions FROM chat_messages WHERE chat_id=? AND reactions IS NOT NULL AND reactions<>''", cid)
    .then(rows => rows.map(r => ({ id: r.id, reactions: REACTIONS(r.reactions) })));

  // ---------- storefront side ----------
  // The chat token is a bearer credential: the storefront sends it in the
  // X-Chat-Token header so it never lands in URLs/logs/history. The query
  // parameter is still accepted for already-deployed clients.
  const chatToken = req => String(req.headers['x-chat-token'] || req.query.token || '');
  pub.get('/chat', noStore, h(async (req, res) => {
    await ready();
    const t = chatToken(req);
    if (!TOKEN_RE.test(t)) return res.json({ chat: null, messages: [] });
    const chat = await db.get(`SELECT id,name,phone,account_id,status,created_at,${TYPING('admin_typing_at')} admin_typing FROM chats WHERE token=?`, t);
    if (!chat) return res.json({ chat: null, messages: [] });
    const after = Math.max(int(req.query.after, 0), 0);
    const rows = await db.all(`SELECT ${MSG} FROM chat_messages WHERE chat_id=? AND id>? ORDER BY id LIMIT 300`, chat.id, after);
    if (rows.length) {
      await db.run("UPDATE chat_messages SET delivered_at=COALESCE(delivered_at,NOW()), read_at=COALESCE(read_at,NOW()) WHERE chat_id=? AND author='admin' AND read_at IS NULL", chat.id);
      await db.run('UPDATE chats SET cust_unread=0 WHERE id=?', chat.id);
    }
    res.json({
      chat: { id: chat.id, name: chat.name, status: chat.status, admin_typing: !!Number(chat.admin_typing), created_at: chat.created_at },
      messages: rows.map(mapMsg), reactions: await reactionsOf(chat.id), now: new Date().toISOString(),
    });
  }));

  pub.post('/chat/start', noStore, limit(30, 3600e3, { db: true }), h(async (req, res) => {
    await ready();
    const b = req.body || {};
    const name = str(b.name, 80);
    const phone = str(b.phone, 30);
    const accountId = req.customer ? req.customer.id : null;
    if (!name || name.length < 2) throw bad('اكتب اسمك الأول عشان نعرف نرد عليك');
    if (phone && !/^[0-9+\s-]{6,20}$/.test(phone)) throw bad('رقم الهاتف غير صحيح');
    let t = String(b.token || '');
    let chat = TOKEN_RE.test(t) ? await db.get('SELECT * FROM chats WHERE token=?', t) : null;
    if (chat) {
      await db.run('UPDATE chats SET name=?, phone=COALESCE(?,phone), account_id=COALESCE(?,account_id), status=? WHERE id=?',
        name, phone, accountId, chat.status === 'closed' ? 'open' : chat.status, chat.id);
      chat = await db.get('SELECT * FROM chats WHERE id=?', chat.id);
    } else {
      t = crypto.randomBytes(18).toString('base64url');
      const r = await db.run('INSERT INTO chats(token,name,phone,account_id,status,last_msg_at) VALUES(?,?,?,?,?,NOW())', t, name, phone || null, accountId, 'open');
      chat = await db.get('SELECT * FROM chats WHERE id=?', r.insertId);
    }
    const messages = await db.all(`SELECT ${MSG} FROM chat_messages WHERE chat_id=? ORDER BY id LIMIT 300`, chat.id);
    res.json({ token: t, chat: { id: chat.id, name: chat.name, status: chat.status }, messages: messages.map(mapMsg), reactions: await reactionsOf(chat.id) });
  }));

  pub.post('/chat/messages', noStore, limit(120, 600e3), h(async (req, res) => {
    await ready();
    const b = req.body || {};
    const t = String(b.token || '');
    if (!TOKEN_RE.test(t)) throw new HttpError(401, 'ابدأ المحادثة الأول');
    const chat = await db.get('SELECT * FROM chats WHERE token=?', t);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const body = body1(b.body);
    const kind = KIND(b.kind);
    const url = str(b.attach_url, 400);
    if (!body && !url) throw bad('الرسالة فاضية');
    if (url && !/^\/(uploads|products|banners)\//.test(url)) throw bad('مرفق غير صالح');
    if (chat.status === 'closed') await db.run("UPDATE chats SET status='open' WHERE id=?", chat.id);
    const replyTo = b.reply_to ? int(b.reply_to, 0) || null : null;
    const r = await db.run('INSERT INTO chat_messages(chat_id,author,body,reply_to,kind,attach_url,attach_name,attach_mime,forwarded) VALUES(?,?,?,?,?,?,?,?,?)',
      chat.id, 'customer', body, replyTo, url ? kind : 'text', url || null, url ? str(b.attach_name, 160) || null : null, url ? str(b.attach_mime, 80) || null : null, b.forwarded ? 1 : 0);
    await db.run('UPDATE chats SET last_msg_at=NOW(), admin_unread=admin_unread+1, cust_typing_at=NULL, updated_at=NOW() WHERE id=?', chat.id);
    await db.run('INSERT INTO activity_logs(username,action,entity,entity_id,detail,ip) VALUES(?,?,?,?,?,?)', 'store', 'chat_message', 'chat', String(chat.id), (body || kind).slice(0, 120), req.ip || null).catch(() => {});
    res.json({ ok: true, id: r.insertId });
  }));

  pub.post('/chat/typing', noStore, limit(90, 600e3), h(async (req, res) => {
    const t = String((req.body || {}).token || '');
    if (TOKEN_RE.test(t)) await db.run('UPDATE chats SET cust_typing_at=NOW() WHERE token=?', t);
    res.json({ ok: true });
  }));

  // the visitor stopped typing (sent, left the box, or the tab went away)
  pub.post('/chat/typing/stop', noStore, limit(150, 600e3), h(async (req, res) => {
    const t = String((req.body || {}).token || '');
    if (TOKEN_RE.test(t)) await db.run('UPDATE chats SET cust_typing_at=NULL WHERE token=?', t);
    res.json({ ok: true });
  }));

  // the visitor reacts to a message (or takes the reaction back)
  pub.post('/chat/react', noStore, limit(150, 600e3), h(async (req, res) => {
    await ready();
    const b = req.body || {};
    const t = String(b.token || '');
    if (!TOKEN_RE.test(t)) throw new HttpError(401, 'ابدأ المحادثة الأول');
    const chat = await db.get('SELECT id FROM chats WHERE token=?', t);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const mid = int(b.id, 0);
    const m = await db.get('SELECT id,deleted_at FROM chat_messages WHERE id=? AND chat_id=?', mid, chat.id);
    if (!m || m.deleted_at) throw new HttpError(404, 'الرسالة غير موجودة');
    const reactions = await toggleReaction(mid, 'customer', b.emoji);
    res.json({ ok: true, id: mid, reactions });
  }));

  // attachment upload for a chat message (images, PDFs and office files)
  pub.post('/chat/upload', noStore, limit(40, 600e3, { db: true }), h(async (req, res) => {
    await ready();
    const t = String((req.body || {}).token || '');
    if (!TOKEN_RE.test(t)) throw new HttpError(401, 'ابدأ المحادثة الأول');
    const chat = await db.get('SELECT id FROM chats WHERE token=?', t);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const m = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(String((req.body || {}).data || ''));
    if (!m) throw bad('ملف غير صالح');
    const mime = m[1].toLowerCase();
    const okImage = /^image\/(png|jpe?g|webp|gif|avif)$/.test(mime);
    const okFile = /^(application\/(pdf|zip|x-zip-compressed|msword|vnd\.openxmlformats-officedocument\.[a-z.]+|vnd\.ms-excel|vnd\.ms-powerpoint)|text\/(plain|csv))$/.test(mime);
    if (!okImage && !okFile) throw bad('النوع غير مدعوم. صور أو PDF أو Word/Excel أو ZIP');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > (okImage ? 3 : 5) * 1024 * 1024) throw bad(okImage ? 'الصورة أكبر من 3MB' : 'الملف أكبر من 5MB');
    // declared MIME is client-controlled: bytes must prove the claimed type
    if (!guards.declaredMatches(buf, mime)) throw bad('محتوى الملف لا يطابق نوعه المعلن');
    const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'application/pdf': 'pdf', 'application/zip': 'zip', 'application/x-zip-compressed': 'zip', 'text/plain': 'txt', 'text/csv': 'csv' })[mime] || (mime.split('/')[1] || 'bin').replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
    const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
    await db.run('INSERT INTO images(name,mime,data) VALUES(?,?,?)', name, mime, buf);
    res.json({ url: '/uploads/' + name, mime, kind: okImage ? 'image' : 'file' });
  }));

  // the visitor deletes one of their own messages (for everyone)
  pub.delete('/chat/messages/:id', noStore, limit(60, 600e3), h(async (req, res) => {
    await ready();
    const t = String((req.body || {}).token || chatToken(req));
    if (!TOKEN_RE.test(t)) throw new HttpError(401, 'ابدأ المحادثة الأول');
    const chat = await db.get('SELECT id FROM chats WHERE token=?', t);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const mid = id(req.params.id);
    const msg = await db.get('SELECT id,author FROM chat_messages WHERE id=? AND chat_id=?', mid, chat.id);
    if (!msg) throw new HttpError(404, 'الرسالة غير موجودة');
    if (msg.author !== 'customer') throw bad('متقدرش تحذف رسالة من المتجر');
    await db.run("UPDATE chat_messages SET deleted_at=NOW(), deleted_by='customer', body='' WHERE id=?", mid);
    res.json({ ok: true });
  }));

  // ---------- admin side ----------
  const canChat = P('orders', 'content');
  app.get('/api/chats', canChat, h(async (req, res) => {
    await ready();
    // the admin inbox has now received these messages -> show double grey ticks on the storefront
    await db.run("UPDATE chat_messages SET delivered_at=COALESCE(delivered_at,NOW()) WHERE author='customer' AND delivered_at IS NULL").catch(() => {});
    const q = str(req.query.q, 60);
    const w = [], p = [];
    if (q) { const like = '%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%'; w.push("(c.name LIKE ? ESCAPE '\\\\' OR c.phone LIKE ? ESCAPE '\\\\')"); p.push(like, like); }
    if (req.query.unread) w.push('c.admin_unread>0');
    const rows = await db.all(`SELECT c.id,c.name,c.phone,c.status,c.admin_unread,c.cust_unread,c.last_msg_at,c.created_at,${TYPING('c.cust_typing_at')} typing,
        (SELECT body FROM chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) last_body,
        (SELECT kind FROM chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) last_kind,
        (SELECT author FROM chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) last_author,
        (SELECT COUNT(*) FROM chat_messages m WHERE m.chat_id=c.id) total
      FROM chats c ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY COALESCE(c.last_msg_at,c.created_at) DESC LIMIT 200`, ...p);
    res.json(rows.map(r => ({ ...r, typing: !!Number(r.typing) })));
  }));

  app.get('/api/chats/:id', canChat, h(async (req, res) => {
    await ready();
    const cid = id(req.params.id);
    // Explicit columns: the guest bearer token must never be returned to
    // admin roles (orders/content includes cashiers) - anyone holding it
    // can fully impersonate the customer.
    const chat = await db.get(`SELECT id,account_id,name,phone,status,last_msg_at,admin_unread,cust_unread,created_at,updated_at, ${TYPING('cust_typing_at')} typing FROM chats WHERE id=?`, cid);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const after = Math.max(int(req.query.after, 0), 0);
    const rows = await db.all(`SELECT ${MSG} FROM chat_messages WHERE chat_id=? AND id>? ORDER BY id LIMIT 300`, cid, after);
    if (rows.length) {
      await db.run("UPDATE chat_messages SET delivered_at=COALESCE(delivered_at,NOW()), read_at=COALESCE(read_at,NOW()) WHERE chat_id=? AND author='customer' AND read_at IS NULL", cid);
      await db.run('UPDATE chats SET admin_unread=0 WHERE id=?', cid);
    }
    res.json({ chat: { ...chat, typing: !!Number(chat.typing) }, messages: rows.map(mapMsg), reactions: await reactionsOf(cid), now: new Date().toISOString() });
  }));

  app.post('/api/chats/:id/messages', canChat, h(async (req, res) => {
    await ready();
    const cid = id(req.params.id);
    const chat = await db.get('SELECT * FROM chats WHERE id=?', cid);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const b = req.body || {};
    const body = body1(b.body);
    const url = str(b.attach_url, 400);
    if (!body && !url) throw bad('الرسالة فاضية');
    if (url && !/^\/(uploads|products|banners)\//.test(url)) throw bad('مرفق غير صالح');
    const kind = KIND(b.kind);
    const replyTo = b.reply_to ? int(b.reply_to, 0) || null : null;
    const r = await db.run('INSERT INTO chat_messages(chat_id,author,user_id,body,reply_to,kind,attach_url,attach_name,attach_mime,forwarded) VALUES(?,?,?,?,?,?,?,?,?,?)',
      cid, 'admin', req.user.id, body, replyTo, url ? kind : 'text', url || null, url ? str(b.attach_name, 160) || null : null, url ? str(b.attach_mime, 80) || null : null, b.forwarded ? 1 : 0);
    await db.run("UPDATE chats SET last_msg_at=NOW(), cust_unread=cust_unread+1, admin_unread=0, admin_typing_at=NULL, status='open', updated_at=NOW() WHERE id=?", cid);
    await log(req, 'chat_reply', 'chat', cid, { name: chat.name, body: (body || kind).slice(0, 120) });
    res.json({ ok: true, id: r.insertId });
  }));

  // admin forwards a message into another conversation
  app.post('/api/chats/:id/forward', canChat, h(async (req, res) => {
    await ready();
    const from = id(req.params.id);
    const target = id((req.body || {}).target_id);
    const mid = id((req.body || {}).message_id);
    if (!target || !mid) throw bad('اختار المحادثة اللي هتحوّل لها');
    const m = await db.get('SELECT * FROM chat_messages WHERE id=? AND chat_id=?', mid, from);
    if (!m) throw new HttpError(404, 'الرسالة غير موجودة');
    const dest = await db.get('SELECT id,name FROM chats WHERE id=?', target);
    if (!dest) throw new HttpError(404, 'المحادثة الهدف غير موجودة');
    const r = await db.run('INSERT INTO chat_messages(chat_id,author,user_id,body,kind,attach_url,attach_name,attach_mime,forwarded) VALUES(?,?,?,?,?,?,?,?,1)',
      target, 'admin', req.user.id, m.body || '', m.kind || 'text', m.attach_url || null, m.attach_name || null, m.attach_mime || null);
    await db.run("UPDATE chats SET last_msg_at=NOW(), cust_unread=cust_unread+1, status='open', updated_at=NOW() WHERE id=?", target);
    await log(req, 'chat_forward', 'chat', target, { from_chat: from, message: mid });
    res.json({ ok: true, id: r.insertId, chat: dest.name });
  }));

  app.delete('/api/chats/:id/messages/:mid', canChat, h(async (req, res) => {
    await ready();
    const cid = id(req.params.id), mid = id(req.params.mid);
    const m = await db.get('SELECT id FROM chat_messages WHERE id=? AND chat_id=?', mid, cid);
    if (!m) throw new HttpError(404, 'الرسالة غير موجودة');
    await db.run("UPDATE chat_messages SET deleted_at=NOW(), deleted_by='admin', body='' WHERE id=?", mid);
    await log(req, 'chat_message_delete', 'chat', cid, String(mid));
    res.json({ ok: true });
  }));

  // the shop reacts to a message (or takes the reaction back)
  app.post('/api/chats/:id/messages/:mid/react', canChat, h(async (req, res) => {
    await ready();
    const cid = id(req.params.id), mid = id(req.params.mid);
    const m = await db.get('SELECT id,deleted_at FROM chat_messages WHERE id=? AND chat_id=?', mid, cid);
    if (!m || m.deleted_at) throw new HttpError(404, 'الرسالة غير موجودة');
    const reactions = await toggleReaction(mid, 'admin', (req.body || {}).emoji);
    res.json({ ok: true, id: mid, reactions });
  }));

  app.post('/api/chats/:id/typing', canChat, h(async (req, res) => {
    await db.run('UPDATE chats SET admin_typing_at=NOW() WHERE id=?', id(req.params.id));
    res.json({ ok: true });
  }));

  app.post('/api/chats/:id/typing/stop', canChat, h(async (req, res) => {
    await db.run('UPDATE chats SET admin_typing_at=NULL WHERE id=?', id(req.params.id));
    res.json({ ok: true });
  }));

  app.post('/api/chats/:id/read', canChat, h(async (req, res) => {
    const cid = id(req.params.id);
    await db.run('UPDATE chats SET admin_unread=0 WHERE id=?', cid);
    await db.run("UPDATE chat_messages SET delivered_at=COALESCE(delivered_at,NOW()), read_at=COALESCE(read_at,NOW()) WHERE chat_id=? AND author='customer' AND read_at IS NULL", cid);
    res.json({ ok: true });
  }));

  app.post('/api/chats/:id/status', canChat, h(async (req, res) => {
    const cid = id(req.params.id), st = req.body.status === 'closed' ? 'closed' : 'open';
    await db.run('UPDATE chats SET status=?, updated_at=NOW() WHERE id=?', st, cid);
    await log(req, st === 'closed' ? 'chat_close' : 'chat_open', 'chat', cid);
    res.json({ ok: true, status: st });
  }));

  app.delete('/api/chats/:id', canChat, h(async (req, res) => {
    const cid = id(req.params.id);
    const chat = await db.get('SELECT name FROM chats WHERE id=?', cid);
    await db.tx(async () => { await db.run('DELETE FROM chat_messages WHERE chat_id=?', cid); await db.run('DELETE FROM chats WHERE id=?', cid); });
    await log(req, 'chat_delete', 'chat', cid, chat && chat.name);
    res.json({ ok: true });
  }));

  app.get('/api/chat-stats', canChat, h(async (req, res) => {
    const t = new Date().toLocaleDateString('sv-SE');
    const all = await db.get('SELECT COUNT(*) n FROM chats');
    const today = await db.get("SELECT COUNT(*) n FROM chats WHERE date(created_at)=?", t);
    const unread = await db.get('SELECT COALESCE(SUM(admin_unread),0) n FROM chats');
    const msgs = await db.get("SELECT COUNT(*) n FROM chat_messages WHERE author='customer'");
    const replies = await db.get("SELECT COUNT(*) n FROM chat_messages WHERE author='admin'");
    res.json({ chats: Number(all.n), today: Number(today.n), unread: Number(unread.n), customer_messages: Number(msgs.n), admin_replies: Number(replies.n) });
  }));
}

module.exports = { mount };
