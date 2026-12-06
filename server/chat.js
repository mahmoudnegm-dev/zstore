'use strict';
// Community chat: a WhatsApp-style inbox inside the storefront, answered from the admin dashboard.
// No WebSocket on Vercel - the store polls every few seconds, which is plenty for a shop.
const crypto = require('crypto');
const db = require('./db');

const TOKEN_RE = /^[A-Za-z0-9_-]{10,40}$/;
const body1 = v => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, 2000);
const who = a => (a === 'admin' ? 'admin' : 'customer');

function mount(ctx) {
  const { app, pub, h, P, log, limit, int, id, bad, HttpError, str, UA } = ctx;

  // ---------- storefront side ----------
  const noStore = (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); };

  pub.get('/chat', noStore, h(async (req, res) => {
    const t = String(req.query.token || '');
    if (!TOKEN_RE.test(t)) return res.json({ chat: null, messages: [] });
    const chat = await db.get('SELECT id,name,phone,account_id,status,admin_typing_at,created_at FROM chats WHERE token=?', t);
    if (!chat) return res.json({ chat: null, messages: [] });
    const after = Math.max(int(req.query.after, 0), 0);
    const rows = await db.all('SELECT id,author,body,reply_to,delivered_at,read_at,created_at FROM chat_messages WHERE chat_id=? AND id>? ORDER BY id LIMIT 200', chat.id, after);
    if (rows.length) {
      await db.run("UPDATE chat_messages SET delivered_at=COALESCE(delivered_at,NOW()), read_at=COALESCE(read_at,NOW()) WHERE chat_id=? AND author='admin' AND read_at IS NULL", chat.id);
      await db.run('UPDATE chats SET cust_unread=0 WHERE id=?', chat.id);
    }
    res.json({
      chat: { id: chat.id, name: chat.name, status: chat.status, admin_typing: !!(chat.admin_typing_at && Date.now() - new Date(String(chat.admin_typing_at).replace(' ', 'T')).getTime() < 6000), created_at: chat.created_at },
      messages: rows, now: new Date().toISOString(),
    });
  }));

  pub.post('/chat/start', noStore, limit(30, 3600e3), h(async (req, res) => {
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
    res.json({ token: t, chat: { id: chat.id, name: chat.name, status: chat.status }, messages: await db.all('SELECT id,author,body,reply_to,delivered_at,read_at,created_at FROM chat_messages WHERE chat_id=? ORDER BY id LIMIT 200', chat.id) });
  }));

  pub.post('/chat/messages', noStore, limit(120, 600e3), h(async (req, res) => {
    const t = String((req.body || {}).token || '');
    if (!TOKEN_RE.test(t)) throw new HttpError(401, 'ابدأ المحادثة الأول');
    const chat = await db.get('SELECT * FROM chats WHERE token=?', t);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const body = body1(req.body.body);
    if (!body) throw bad('الرسالة فاضية');
    if (chat.status === 'closed') await db.run("UPDATE chats SET status='open' WHERE id=?", chat.id);
    const replyTo = req.body.reply_to ? int(req.body.reply_to, 0) || null : null;
    const r = await db.run('INSERT INTO chat_messages(chat_id,author,body,reply_to) VALUES(?,?,?,?)', chat.id, 'customer', body, replyTo);
    await db.run('UPDATE chats SET last_msg_at=NOW(), admin_unread=admin_unread+1, updated_at=NOW() WHERE id=?', chat.id);
    await db.run('INSERT INTO activity_logs(username,action,entity,entity_id,detail,ip) VALUES(?,?,?,?,?,?)', 'store', 'chat_message', 'chat', String(chat.id), body.slice(0, 120), req.ip || null).catch(() => {});
    res.json({ ok: true, id: r.insertId });
  }));

  pub.post('/chat/typing', noStore, limit(60, 600e3), h(async (req, res) => {
    const t = String((req.body || {}).token || '');
    if (TOKEN_RE.test(t)) await db.run('UPDATE chats SET cust_typing_at=NOW() WHERE token=?', t);
    res.json({ ok: true });
  }));

  // ---------- admin side ----------
  const canChat = P('orders', 'content');
  app.get('/api/chats', canChat, h(async (req, res) => {
    // the admin inbox has now received these messages -> show double grey ticks on the storefront
    await db.run("UPDATE chat_messages SET delivered_at=COALESCE(delivered_at,NOW()) WHERE author='customer' AND delivered_at IS NULL").catch(() => {});
    const q = str(req.query.q, 60);
    const w = [], p = [];
    if (q) { w.push('(c.name LIKE ? OR c.phone LIKE ?)'); p.push('%' + q + '%', '%' + q + '%'); }
    if (req.query.unread) w.push('c.admin_unread>0');
    const rows = await db.all(`SELECT c.id,c.name,c.phone,c.status,c.admin_unread,c.cust_unread,c.last_msg_at,c.created_at,c.cust_typing_at,
        (SELECT body FROM chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) last_body,
        (SELECT author FROM chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) last_author,
        (SELECT COUNT(*) FROM chat_messages m WHERE m.chat_id=c.id) total
      FROM chats c ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY COALESCE(c.last_msg_at,c.created_at) DESC LIMIT 200`, ...p);
    res.json(rows.map(r => ({ ...r, typing: !!(r.cust_typing_at && Date.now() - new Date(String(r.cust_typing_at).replace(' ', 'T')).getTime() < 6000) })));
  }));

  app.get('/api/chats/:id', canChat, h(async (req, res) => {
    const cid = id(req.params.id);
    const chat = await db.get('SELECT * FROM chats WHERE id=?', cid);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const after = Math.max(int(req.query.after, 0), 0);
    const rows = await db.all('SELECT id,author,user_id,body,reply_to,delivered_at,read_at,created_at FROM chat_messages WHERE chat_id=? AND id>? ORDER BY id LIMIT 300', cid, after);
    if (rows.length) {
      await db.run("UPDATE chat_messages SET delivered_at=COALESCE(delivered_at,NOW()), read_at=COALESCE(read_at,NOW()) WHERE chat_id=? AND author='customer' AND read_at IS NULL", cid);
      await db.run('UPDATE chats SET admin_unread=0 WHERE id=?', cid);
    }
    const typing = !!(chat.cust_typing_at && Date.now() - new Date(String(chat.cust_typing_at).replace(' ', 'T')).getTime() < 6000);
    res.json({ chat: { ...chat, typing }, messages: rows, now: new Date().toISOString() });
  }));

  app.post('/api/chats/:id/messages', canChat, h(async (req, res) => {
    const cid = id(req.params.id);
    const chat = await db.get('SELECT * FROM chats WHERE id=?', cid);
    if (!chat) throw new HttpError(404, 'المحادثة غير موجودة');
    const body = body1(req.body.body);
    if (!body) throw bad('الرسالة فاضية');
    const replyTo = req.body.reply_to ? int(req.body.reply_to, 0) || null : null;
    const r = await db.run('INSERT INTO chat_messages(chat_id,author,user_id,body,reply_to) VALUES(?,?,?,?,?)', cid, 'admin', req.user.id, body, replyTo);
    await db.run("UPDATE chats SET last_msg_at=NOW(), cust_unread=cust_unread+1, admin_unread=0, status='open', updated_at=NOW() WHERE id=?", cid);
    await log(req, 'chat_reply', 'chat', cid, { name: chat.name, body: body.slice(0, 120) });
    res.json({ ok: true, id: r.insertId });
  }));

  app.post('/api/chats/:id/typing', canChat, h(async (req, res) => {
    await db.run('UPDATE chats SET admin_typing_at=NOW() WHERE id=?', id(req.params.id));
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
