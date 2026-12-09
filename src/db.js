'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'qasas.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

function all(sql, params = []) { return db.prepare(sql).all(...params); }
function get(sql, params = []) { return db.prepare(sql).get(...params) || null; }
function run(sql, params = []) { return db.prepare(sql).run(...params); }
// One-time rename: the family name is Qasas = قصاص (not قصص).
run("UPDATE settings SET value = 'Qasas – قصاص' WHERE key = 'shop_name' AND value = 'Qasas – قصص'");

/* ------------------------------------------------------------- migrations */
// schema.sql only creates missing tables; columns added later need an ALTER.
function columnsOf(table) {
  return all(`PRAGMA table_info(${table})`).map(r => r.name);
}
function addColumn(table, name, ddl) {
  if (!columnsOf(table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`);
}

// Intake details recorded when the watch physically arrives.
addColumn('orders', 'serial_no', 'TEXT');
addColumn('orders', 'has_box', 'INTEGER NOT NULL DEFAULT 0');
addColumn('orders', 'has_extra_strap', 'INTEGER NOT NULL DEFAULT 0');
addColumn('orders', 'received_by', 'INTEGER');
// Photos are tagged intake (before) or after (the finished repair).
addColumn('order_photos', 'stage', "TEXT NOT NULL DEFAULT 'intake'");

// Orders delivered before payments existed already posted their revenue as
// ledger rows. Turn each of those into one paid-in-full payment so the order
// balance and the ledger tell the same story. Idempotent: a second run finds
// the payment already there and skips it.
function syncLegacyPayments() {
  const legacy = all(`SELECT order_id, SUM(amount) AS total FROM ledger
                      WHERE kind = 'revenue' AND order_id IS NOT NULL GROUP BY order_id`);
  for (const row of legacy) {
    if (get('SELECT 1 FROM order_payments WHERE order_id = ?', [row.order_id])) continue;
    run(`INSERT INTO order_payments(order_id, kind, method, amount, note, created_at)
         VALUES(?,?,?,?,?,?)`,
      [row.order_id, 'payment', 'cash', row.total, 'مرحّل من قيود المالية القديمة', new Date().toISOString()]);
  }
}
syncLegacyPayments();

function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

const nowISO = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

// The nine tracking stages the client sees, in order.
const STATUSES = [
  { code: 'requested',        ar: 'تم استلام الطلب',              hint: 'طلبك وصلنا وهنأكده في أقرب وقت' },
  { code: 'confirmed',        ar: 'تم تأكيد الحجز',               hint: 'اتفقنا على ميعاد الاستلام' },
  { code: 'received',         ar: 'تم استلام الساعة',             hint: 'الساعة عندنا في الورشة' },
  { code: 'inspecting',       ar: 'جاري الفحص',                   hint: 'الفني بيفحص الساعة ويحدد العطل' },
  { code: 'awaiting_approval',ar: 'في انتظار موافقتك على السعر',  hint: 'راجع عرض السعر ووافق أو ارفض' },
  { code: 'repairing',        ar: 'جاري الإصلاح',                 hint: 'شغل الإصلاح بدأ' },
  { code: 'repaired',         ar: 'تم الإصلاح',                   hint: 'الساعة جاهزة' },
  { code: 'out_for_delivery', ar: 'في الطريق للتسليم',            hint: 'الساعة مع مندوب التسليم' },
  { code: 'delivered',        ar: 'تم التسليم',                   hint: 'استلمت الساعة، شكراً ليك' },
];
const STATUS_CODES = STATUSES.map(s => s.code);
const STATUS_AR = Object.fromEntries(STATUSES.map(s => [s.code, s.ar]));
STATUS_AR.cancelled = 'ملغي';

const WATCH_TYPES = [
  { code: 'male',    ar: 'رجالي' },
  { code: 'female',  ar: 'حريمي' },
  { code: 'smart',   ar: 'ساعة ذكية' },
  { code: 'classic', ar: 'كلاسيك' },
];
const PROBLEMS = [
  { code: 'battery',  ar: 'البطارية' },
  { code: 'glass',    ar: 'الزجاج' },
  { code: 'strap',    ar: 'السوار' },
  { code: 'movement', ar: 'الماكينة/الحركة' },
  { code: 'water',    ar: 'دخول مياه' },
  { code: 'other',    ar: 'مشكلة تانية' },
];
const CONDITIONS = [
  { code: 'new',      ar: 'جديد' },
  { code: 'like_new', ar: 'زي الجديد' },
  { code: 'good',     ar: 'حالة جيدة' },
  { code: 'fair',     ar: 'مستعمل بوضوح' },
];

const DEFAULT_SETTINGS = {
  pickup_fee: '50',
  delivery_fee: '50',
  commission_rate: '10',
  shop_name: 'Qasas – قصاص',
  shop_phone: '01000000001',
  city: 'الإسكندرية',
  currency: 'EGP',
  online_payment: 'disabled',
  sms_provider: 'none',
};

function getSetting(key, fallback = null) {
  const row = get('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : fallback;
}
function setSetting(key, value) {
  run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, String(value)]);
}
function settingsMap() {
  const map = { ...DEFAULT_SETTINGS };
  for (const row of all('SELECT key, value FROM settings')) map[row.key] = row.value;
  return map;
}

module.exports = {
  db, all, get, run, tx, nowISO, today,
  STATUSES, STATUS_CODES, STATUS_AR, WATCH_TYPES, PROBLEMS, CONDITIONS,
  getSetting, setSetting, settingsMap, DEFAULT_SETTINGS, syncLegacyPayments,
  DB_PATH,
};
