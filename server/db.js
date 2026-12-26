'use strict';
// MySQL data layer (mysql2/promise). Works with MySQL 8, MariaDB (XAMPP) and TiDB Cloud.
// Transactions use AsyncLocalStorage, so db.get/all/run inside db.tx() automatically use the transaction connection.
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();
const TZ = process.env.ZSTORE_TZ || 'Africa/Cairo';

function config() {
  if (process.env.DATABASE_URL) {
    const u = new URL(process.env.DATABASE_URL);
    return { host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1), ssl: u.searchParams.get('ssl') === 'false' || process.env.DB_SSL === 'false' ? undefined : (u.hostname === 'localhost' || u.hostname === '127.0.0.1' ? undefined : { minVersion: 'TLSv1.2', rejectUnauthorized: true }) };
  }
  return {
    host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME || 'zstore',
    ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  };
}

let pool;
function getPool() {
  if (!pool) {
    pool = mysql.createPool({ ...config(), charset: 'utf8mb4', waitForConnections: true, connectionLimit: Number(process.env.DB_POOL || 5), dateStrings: true, decimalNumbers: true, multipleStatements: false, enableKeepAlive: true });
    pool.on('connection', c => {
      c.query(`SET time_zone='${TZ}'`, err => { if (err) c.query(`SET time_zone='${process.env.ZSTORE_TZ_OFFSET || '+02:00'}'`, () => {}); });
    });
  }
  return pool;
}
const ex = () => als.getStore() || getPool();

async function all(sql, ...p) { const [rows] = await ex().query(sql, p); return rows; }
async function get(sql, ...p) { const rows = await all(sql, ...p); return rows[0]; }
async function run(sql, ...p) { const [r] = await ex().query(sql, p); return { insertId: r.insertId, affectedRows: r.affectedRows }; }
async function tx(fn) {
  if (als.getStore()) return fn(); // nested: join the outer transaction
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const r = await als.run(conn, fn);
    await conn.commit();
    return r;
  } catch (e) { try { await conn.rollback(); } catch (_) {} throw e; }
  finally { conn.release(); }
}
async function setting(k, d = '') { const r = await get('SELECT v FROM settings WHERE k=?', k); return r ? r.v : d; }
async function setSetting(k, v) { await run('INSERT INTO settings(k,v) VALUES(?,?) ON DUPLICATE KEY UPDATE v=VALUES(v)', k, String(v ?? '')); }

let ready;
function init() {
  if (!ready) ready = (async () => {
    if (!process.env.DATABASE_URL && process.env.DB_SSL !== 'true') { // local/XAMPP convenience: create the database if it does not exist
      const c = config(); const conn = await mysql.createConnection({ host: c.host, port: c.port, user: c.user, password: c.password });
      await conn.query(`CREATE DATABASE IF NOT EXISTS \`${c.database.replace(/[^\w]/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`); await conn.end();
    }
    const sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');
    const stmts = sql.split(/;\s*\n/).map(s => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean);
    // Create only the tables that are actually missing, by name. (The old fast path compared
    // table COUNTS, so extra tables like accounts/backups masked newly added schema tables on
    // existing databases and they were never created.) One information_schema query keeps the
    // serverless cold-start fast path; CREATE TABLE IF NOT EXISTS is idempotent either way.
    let existing = null;
    try { existing = new Set((await all('SELECT table_name n FROM information_schema.tables WHERE table_schema = DATABASE()')).map(r => String(r.n).toLowerCase())); } catch (_) {}
    for (const stmt of stmts) {
      const m = /^CREATE TABLE IF NOT EXISTS\s+`?(\w+)`?/i.exec(stmt);
      if (existing && m && existing.has(m[1].toLowerCase())) continue;
      await run(stmt);
    }
  })().catch(e => { ready = null; throw e; });
  return ready;
}

// ---- JSON backup / restore (portable: no mysqldump, no disk needed, works on serverless) ----
// Parents before children: importAll deletes in reverse order and inserts in this order,
// so FK children (redemptions, reviews, warehouse_stock, order_events...) come last.
const BACKUP_TABLES = ['users', 'branches', 'categories', 'products', 'devices', 'stock_moves', 'customers', 'suppliers', 'sales', 'sale_items', 'purchases', 'purchase_items', 'payments', 'repairs', 'repair_parts', 'accounts', 'orders', 'expenses', 'banners', 'pages', 'messages', 'chats', 'chat_messages', 'offers', 'coupons', 'coupon_redemptions', 'reviews', 'stock_alerts', 'newsletter_subscribers', 'homepage_sections', 'product_variants', 'warehouses', 'warehouse_stock', 'order_events', 'loyalty_ledger', 'settings', 'activity_logs', 'images'];
async function exportAll(opts) {
  const skip = (opts && opts.skip) || [];
  const out = { format: 'zstore-backup', version: 1, created_at: new Date().toISOString(), tables: {}, skipped: [], excluded: [] };
  for (const t of BACKUP_TABLES) {
    if (skip.includes(t)) { out.tables[t] = []; out.excluded.push(t); continue; }
    try {
      const rows = await all(`SELECT * FROM \`${t}\``);
      out.tables[t] = rows.map(r => { const o = {}; for (const [k, v] of Object.entries(r)) o[k] = typeof v === 'bigint' ? Number(v) : Buffer.isBuffer(v) ? { $b64: v.toString('base64') } : v; return o; });
    } catch (e) { out.skipped.push(t + ': ' + e.message); out.tables[t] = []; }
  }
  // the signing secret must never leave the database inside a backup
  out.tables.settings = out.tables.settings.filter(r => r.k !== 'session_secret');
  return out;
}
async function importAll(dump) {
  if (!dump || dump.format !== 'zstore-backup' || !dump.tables) throw new Error('invalid backup');
  const conn = await getPool().getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS=0');
    await conn.beginTransaction();
    const RESTORE = BACKUP_TABLES.filter(t => t !== 'activity_logs'); // the audit trail is never rolled back
    for (const t of [...RESTORE].reverse()) { if (t === 'settings') await conn.query("DELETE FROM settings WHERE k<>'session_secret'"); else await conn.query(`DELETE FROM \`${t}\``); }
    for (const t of RESTORE) {
      for (const row of dump.tables[t] || []) {
        const cols = Object.keys(row); if (!cols.length) continue;
        if (!/^[a-z_]+$/.test(cols.join('').replace(/,/g, ''))) throw new Error('invalid column');
        const vals = cols.map(c => row[c] && typeof row[c] === 'object' && row[c].$b64 ? Buffer.from(row[c].$b64, 'base64') : row[c]);
        await conn.query(`INSERT INTO \`${t}\`(${cols.map(c => '`' + c + '`').join(',')}) VALUES(${cols.map(() => '?').join(',')})`, vals);
      }
    }
    await conn.commit();
  } catch (e) { try { await conn.rollback(); } catch (_) {} throw e; }
  finally { try { await conn.query('SET FOREIGN_KEY_CHECKS=1'); } catch (_) {} conn.release(); }
}
async function close() { if (pool) { await pool.end(); pool = null; ready = null; } }

module.exports = { all, get, run, tx, setting, setSetting, init, exportAll, importAll, close, TZ };

