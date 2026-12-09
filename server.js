'use strict';
require('./src/env');
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const {
  all, get, run, tx, nowISO, today,
  STATUSES, STATUS_CODES, STATUS_AR, WATCH_TYPES, PROBLEMS, CONDITIONS,
  settingsMap, setSetting,
} = require('./src/db');
const { hashPassword, verifyPassword, newToken } = require('./src/auth');
const printDoc = require('./src/print');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
const SESSION_DAYS = 30;
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; manifest-src 'self'");
  next();
});

/* ---------------------------------------------------------------- helpers */
const iso = nowISO;
const bad = (res, code, msg) => res.status(code).json({ error: msg });
const str = (v, max = 500) => (v == null ? '' : String(v).trim().slice(0, max));
const int = (v, def = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : def; };
const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? Math.round(n) : 0; };

function addEvent(orderId, status, note, actor) {
  run('INSERT INTO order_events(order_id, status, note, actor_id, actor_role, created_at) VALUES(?,?,?,?,?,?)',
    [orderId, status, note || null, actor ? actor.id : null, actor ? actor.role : 'system', iso()]);
}
function notify(userId, title, body, kind = 'info', link = null) {
  run('INSERT INTO notifications(user_id, title, body, kind, link, created_at) VALUES(?,?,?,?,?,?)',
    [userId, title, body || null, kind, link, iso()]);
}
function logLedger(kind, category, amount, note, orderId = null, userId = null) {
  if (!amount) return null;
  return Number(run('INSERT INTO ledger(kind, category, amount, note, order_id, created_by, created_at) VALUES(?,?,?,?,?,?,?)',
    [kind, category, Math.round(amount), note || null, orderId, userId, iso()]).lastInsertRowid);
}
// The shop team gets told about a new order; there is no SMS provider yet, so
// this lands in the dashboard alert bell.
function notifyRole(roles, title, body, kind = 'info', link = null) {
  const list = Array.isArray(roles) ? roles : [roles];
  const rows = all(`SELECT id FROM users WHERE active = 1 AND role IN (${list.map(() => '?').join(',')})`, list);
  for (const r of rows) notify(r.id, title, body, kind, link);
}

/* ------------------------------------------------------------------ money */
function orderPayments(orderId) {
  return all(`SELECT p.*, u.name AS by_name FROM order_payments p
              LEFT JOIN users u ON u.id = p.created_by
              WHERE p.order_id = ? ORDER BY p.id`, [orderId]);
}
function orderBalance(orderId, quote) {
  const payments = orderPayments(orderId);
  const paid = payments.reduce((a, p) => a + (p.kind === 'refund' ? -p.amount : p.amount), 0);
  const deposit = payments.filter((p) => p.kind === 'deposit').reduce((a, p) => a + p.amount, 0);
  const total = quote && quote.status !== 'rejected' ? quote.total : 0;
  return { total, paid, deposit, outstanding: Math.max(total - paid, 0), payments };
}

/* --------------------------------------------------------------- sessions */
function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
app.use((req, res, next) => {
  req.cookies = parseCookies(req.headers.cookie || '');
  const token = req.cookies.wc_session;
  req.user = null;
  if (token) {
    const row = get(`SELECT u.id, u.name, u.phone, u.email, u.role, u.is_demo, s.token
                     FROM sessions s JOIN users u ON u.id = s.user_id
                     WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`, [token, iso()]);
    if (row) { req.user = row; req.sessionToken = token; }
  }
  next();
});

function setSession(res, userId) {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  run('INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES(?,?,?,?)', [token, userId, iso(), expires]);
  const secure = process.env.COOKIE_SECURE === '1';
  res.setHeader('Set-Cookie',
    `wc_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`);
  return token;
}

const requireAuth = (req, res, next) => (req.user ? next() : bad(res, 401, 'لازم تسجل دخول الأول'));
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return bad(res, 401, 'لازم تسجل دخول الأول');
  if (!roles.includes(req.user.role)) return bad(res, 403, 'الصفحة دي للإدارة بس');
  next();
};

/* ---------------------------------------------------------- upload handling */
const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, `${Date.now().toString(36)}-${crypto.randomBytes(8).toString('hex')}${ALLOWED[file.mimetype] || '.bin'}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED[file.mimetype]) return cb(new Error('الصور المسموحة: JPG أو PNG أو WEBP فقط'));
    cb(null, true);
  },
});

function sniffIsImage(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true;
    if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return true;
    return false;
  } catch { return false; }
}
function collectPhotos(files, res) {
  const saved = [];
  for (const f of files || []) {
    if (!sniffIsImage(f.path)) {
      try { fs.unlinkSync(f.path); } catch {}
      for (const s of saved) { try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(s))); } catch {} }
      bad(res, 400, 'الملف مش صورة صالحة');
      return null;
    }
    saved.push('/uploads/' + path.basename(f.path));
  }
  return saved;
}

/* ------------------------------------------------------------- serializers */
function photoList(table, column, id, stage) {
  const rows = stage
    ? all(`SELECT path FROM ${table} WHERE ${column} = ? AND stage = ? ORDER BY id`, [id, stage])
    : all(`SELECT path FROM ${table} WHERE ${column} = ? ORDER BY id`, [id]);
  return rows.map(r => r.path);
}
function quoteFor(orderId) {
  return get('SELECT * FROM quotes WHERE order_id = ? ORDER BY id DESC LIMIT 1', [orderId]);
}
function intakeFor(orderId) {
  return get('SELECT * FROM intake_receipts WHERE order_id = ?', [orderId]);
}
function parseList(text) {
  try {
    const v = JSON.parse(text || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}
function intakeView(ir, opts = {}) {
  if (!ir) return null;
  return {
    id: ir.id, token: ir.token, receiver_name: ir.receiver_name,
    customer_name: ir.customer_name, customer_phone: ir.customer_phone,
    brand: ir.brand, model: ir.model, serial_no: ir.serial_no, watch_type: ir.watch_type,
    service_name: ir.service_name, accessories: parseList(ir.accessories),
    condition_notes: ir.condition_notes, problem_notes: ir.problem_notes,
    estimate_min: ir.estimate_min, estimate_max: ir.estimate_max,
    has_signature: !!ir.signature, created_at: ir.created_at, updated_at: ir.updated_at,
    photos: photoList('order_photos', 'order_id', ir.order_id, 'intake'),
    ...(opts.signature ? { signature: ir.signature } : {}),
  };
}
/* Every order status says what the shop should do next, or why nothing is
   waiting on them right now. The order screen always shows this. */
const NEXT_STEPS = {
  requested:         { title: 'أكد الحجز مع العميل', action: 'confirmed', hint: 'لما تتفق مع العميل على ميعاد الاستلام، أكد الحجز. بعد كده إيصال الاستلام بيتفتح للمندوب.' },
  confirmed:         { title: 'سجّل إيصال الاستلام', action: 'intake', hint: 'المندوب بيملي استمارة الاستلام وقت ما ياخد الساعة: الملحقات والحالة والتقدير وتوقيع العميل.' },
  received:          { title: 'ابدأ الفحص', action: 'inspecting', hint: 'الساعة عند الورشة. سجّل بداية الفحص عشان العميل يشوف التحديث.' },
  inspecting:        { title: 'ابعت عرض السعر للعميل', action: 'quote', hint: 'اكتب بنود عرض السعر في كارت عرض السعر تحت وابعته، والعميل بيوافق من التطبيق.' },
  awaiting_approval: { title: 'مستنيين موافقة العميل على السعر', hint: 'الطلب واقف لحد ما العميل يوافق أو يرفض من التطبيق. مفيش خطوة من عندك دلوقتي.' },
  repairing:         { title: 'خلّص الإصلاح وسجّله', action: 'repaired', hint: 'لما الشغل يخلص سجّل «تم الإصلاح» عشان تجهّز الضمان والتسليم.' },
  repaired:          { title: 'سلّم الساعة للمندوب', action: 'out_for_delivery', hint: 'سجّل إن الساعة خرجت للتسليم.' },
  out_for_delivery:  { title: 'أكد تسليم الساعة', action: 'delivered', hint: 'التسليم محتاج عرض سعر موافق عليه وضمان مُصدر.' },
  delivered:         { title: 'الطلب اتسلم وخلص', hint: 'تقدر تطبع الفاتورة وكارت الضمان من كارت الطباعة.' },
  cancelled:         { title: 'الطلب ملغي', hint: 'مفيش خطوة جاية على طلب ملغي.' },
};
function nextStepFor(o, ir) {
  if (o.status === 'confirmed' && ir) return { ...NEXT_STEPS.received, available: true, reason: null };
  const s = NEXT_STEPS[o.status] || { title: 'حالة غير معروفة', hint: '' };
  const available = !!s.action;
  return { title: s.title, hint: s.hint || '', action: s.action || null, available,
           reason: available ? null : (s.hint || null) };
}

function serializeOrder(o, { full = true } = {}) {
  const base = {
    id: o.id, order_no: o.order_no, status: o.status, status_label: STATUS_AR[o.status] || o.status,
    service: o.service_name || null, service_type_id: o.service_type_id,
    watch_type: o.watch_type, brand: o.brand, model: o.model, problem: o.problem,
    estimate_min: o.estimate_min, estimate_max: o.estimate_max,
    pickup_method: o.pickup_method, is_demo: !!o.is_demo,
    created_at: o.created_at, updated_at: o.updated_at,
    customer_name: o.customer_name || null, customer_phone: o.customer_phone || null,
    technician_id: o.technician_id || null, technician_name: o.technician_name || null,
    photos: photoList('order_photos', 'order_id', o.id),
    serial_no: o.serial_no || null, has_box: !!o.has_box, has_extra_strap: !!o.has_extra_strap,
  };
  if (!full) return base;
  const quote = quoteFor(o.id);
  const ir = intakeFor(o.id);
  const report = get('SELECT * FROM technician_reports WHERE order_id = ? ORDER BY id DESC LIMIT 1', [o.id]);
  return {
    ...base,
    intake: intakeView(ir),
    next_step: nextStepFor(o, ir),
    description: o.description, address_text: o.address_text, contact_phone: o.contact_phone,
    technician_id: o.technician_id, technician_name: o.technician_name || null, admin_note: o.admin_note,
    photos: photoList('order_photos', 'order_id', o.id, 'intake'),
    after_photos: photoList('order_photos', 'order_id', o.id, 'after'),
    ...orderBalance(o.id, quote),
    quote: quote ? {
      id: quote.id, labor_fee: quote.labor_fee, parts_sale: quote.parts_sale, parts_cost: quote.parts_cost,
      pickup_fee: quote.pickup_fee, delivery_fee: quote.delivery_fee, discount: quote.discount,
      total: quote.total, note: quote.note, status: quote.status, created_at: quote.created_at, decided_at: quote.decided_at,
    } : null,
    warranty: get('SELECT * FROM warranties WHERE order_id = ? ORDER BY id DESC LIMIT 1', [o.id]) || null,
    report: report ? {
      ...report,
      parts: all(`SELECT rp.*, p.name FROM report_parts rp JOIN parts p ON p.id = rp.part_id
                  WHERE rp.report_id = ? ORDER BY rp.id`, [report.id]),
    } : null,
    events: all(`SELECT e.status, e.note, e.actor_role, e.created_at, u.name AS actor_name
                 FROM order_events e LEFT JOIN users u ON u.id = e.actor_id
                 WHERE e.order_id = ? ORDER BY e.id`, [o.id]),
    review: get('SELECT rating, text, status FROM reviews WHERE order_id = ? ORDER BY id DESC LIMIT 1', [o.id]) || null,
  };
}
const ORDER_SELECT = `
  SELECT o.*, st.name_ar AS service_name, u.name AS customer_name, u.phone AS customer_phone,
         t.name AS technician_name
  FROM orders o
  JOIN service_types st ON st.id = o.service_type_id
  JOIN users u ON u.id = o.user_id
  LEFT JOIN users t ON t.id = o.technician_id`;

/* ------------------------------------------------------------------- auth */
const loginAttempts = new Map();
function throttle(key) {
  const nowMs = Date.now();
  const rec = loginAttempts.get(key) || { count: 0, first: nowMs };
  if (nowMs - rec.first > 10 * 60 * 1000) { rec.count = 0; rec.first = nowMs; }
  rec.count += 1;
  loginAttempts.set(key, rec);
  return rec.count;
}

app.post('/api/auth/register', (req, res) => {
  const name = str(req.body.name, 80);
  const phone = str(req.body.phone, 20).replace(/\s|-/g, '');
  const password = String(req.body.password || '');
  if (name.length < 3) return bad(res, 400, 'اكتب اسمك بالكامل');
  if (!/^01[0-9]{9}$/.test(phone)) return bad(res, 400, 'رقم الموبايل لازم يبقى 11 رقم ويبدأ بـ 01');
  if (password.length < 6) return bad(res, 400, 'الباسورد لازم 6 حروف أو أرقام على الأقل');
  if (get('SELECT 1 FROM users WHERE phone = ?', [phone])) return bad(res, 409, 'الرقم ده مسجل قبل كده، سجل دخول');
  const id = Number(run('INSERT INTO users(phone, name, password_hash, role, created_at) VALUES(?,?,?,?,?)',
    [phone, name, hashPassword(password), 'customer', iso()]).lastInsertRowid);
  setSession(res, id);
  notify(id, 'أهلاً بيك في Qasas', 'حسابك جاهز. تقدر تطلب صيانة أو تبيع ساعتك من الرئيسية.', 'welcome', '#/');
  res.status(201).json({ user: { id, name, phone, role: 'customer' } });
});

app.post('/api/auth/login', (req, res) => {
  const phone = str(req.body.phone, 20).replace(/\s|-/g, '');
  const password = String(req.body.password || '');
  const key = `${req.ip}:${phone}`;
  if (throttle(key) > 10) return bad(res, 429, 'محاولات كتير، جرب بعد 10 دقايق');
  const user = get('SELECT * FROM users WHERE phone = ? AND active = 1', [phone]);
  if (!user || !verifyPassword(password, user.password_hash)) return bad(res, 401, 'الرقم أو الباسورد غلط');
  loginAttempts.delete(key);
  setSession(res, user.id);
  res.json({ user: { id: user.id, name: user.name, phone: user.phone, role: user.role } });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.sessionToken) run('DELETE FROM sessions WHERE token = ?', [req.sessionToken]);
  res.setHeader('Set-Cookie', 'wc_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  const unread = get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]).c;
  res.json({ user: req.user, unread });
});

app.patch('/api/me', requireAuth, (req, res) => {
  const name = str(req.body.name, 80);
  const email = str(req.body.email, 120);
  if (name && name.length < 3) return bad(res, 400, 'اكتب اسمك بالكامل');
  run("UPDATE users SET name = COALESCE(NULLIF(?,''), name), email = COALESCE(NULLIF(?,''), email) WHERE id = ?",
    [name, email, req.user.id]);
  res.json({ ok: true });
});

/* ------------------------------------------------------- password handling */
// No SMS provider yet, so a forgotten password becomes a call-back request the
// shop sees in the dashboard and clears with a temporary password.
const forgotHits = new Map();
app.post('/api/auth/forgot', (req, res) => {
  const phone = str(req.body.phone, 20).replace(/\s|-/g, '');
  const generic = { ok: true, message: 'لو الرقم ده مسجل عندنا، الورشة هتتواصل معاك وتديك باسورد مؤقت.' };
  if (!/^01[0-9]{9}$/.test(phone)) return bad(res, 400, 'رقم الموبايل لازم يبقى 11 رقم ويبدأ بـ 01');
  const nowMs = Date.now();
  const rec = forgotHits.get(req.ip) || { count: 0, first: nowMs };
  if (nowMs - rec.first > 60 * 60 * 1000) { rec.count = 0; rec.first = nowMs; }
  rec.count += 1;
  forgotHits.set(req.ip, rec);
  if (rec.count > 5) return bad(res, 429, 'طلبات كتير، جرب بعد ساعة');
  const user = get('SELECT id, name, phone FROM users WHERE phone = ? AND active = 1', [phone]);
  if (user) {
    const open = get("SELECT id FROM password_resets WHERE user_id = ? AND status = 'pending'", [user.id]);
    if (!open) {
      run("INSERT INTO password_resets(user_id, phone, status, created_at) VALUES(?,?,?,?)", [user.id, phone, 'pending', iso()]);
      notifyRole(['admin', 'receptionist'], 'طلب استرجاع باسورد', `${user.name} · ${phone} · كلّم العميل وديله باسورد مؤقت`, 'password', '#/admin/customers');
    }
  }
  res.json(generic);
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const current = String(req.body.current_password || '');
  const next = String(req.body.new_password || '');
  const row = get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!row || !verifyPassword(current, row.password_hash)) return bad(res, 400, 'الباسورد الحالي غلط');
  if (next.length < 6) return bad(res, 400, 'الباسورد الجديد لازم 6 حروف أو أرقام على الأقل');
  run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(next), req.user.id]);
  // Keep this session, drop the others.
  run('DELETE FROM sessions WHERE user_id = ? AND token <> ?', [req.user.id, req.sessionToken || '']);
  res.json({ ok: true, message: 'تم تغيير الباسورد' });
});

app.get('/api/catalog', (req, res) => {
  const s = settingsMap();
  res.json({
    serviceTypes: all('SELECT id, code, name_ar, description, estimate_min, estimate_max, warranty_days, warranty_terms, icon FROM service_types WHERE active = 1 ORDER BY id'),
    watchTypes: WATCH_TYPES, problems: PROBLEMS, conditions: CONDITIONS,
    statuses: STATUSES,
    settings: {
      pickup_fee: s.pickup_fee, delivery_fee: s.delivery_fee, city: s.city, currency: s.currency,
      shop_name: s.shop_name, shop_phone: s.shop_phone,
      online_payment: s.online_payment, sms_provider: s.sms_provider,
    },
  });
});

/* --------------------------------------------------------------- estimates */
const PREMIUM_BRANDS = ['rolex', 'omega', 'cartier', 'patek', 'breitling', 'longines', 'tag heuer', 'iwc', 'tissot', 'rado', 'tudor', 'jaeger'];
app.post('/api/estimate', (req, res) => {
  const st = get('SELECT * FROM service_types WHERE id = ? AND active = 1', [int(req.body.service_type_id)]);
  if (!st) return bad(res, 400, 'اختار نوع الخدمة');
  const brand = str(req.body.brand, 60).toLowerCase();
  const watchType = str(req.body.watch_type, 20);
  const premium = PREMIUM_BRANDS.some(b => brand.includes(b));
  const smart = watchType === 'smart';
  const factor = (premium ? 1.25 : 1) * (smart ? 0.9 : 1);
  const min = Math.round(st.estimate_min * factor / 10) * 10;
  const max = Math.round(st.estimate_max * factor / 10) * 10;
  res.json({
    service: st.name_ar, min, max, premium, warranty_days: st.warranty_days,
    lines: [
      { label: 'نطاق الخدمة الأساسي', value: `من ${st.estimate_min} لـ ${st.estimate_max} ج.م` },
      ...(premium ? [{ label: 'ماركة بريميوم', value: '+25%' }] : []),
      ...(smart ? [{ label: 'ساعة ذكية', value: '-10%' }] : []),
    ],
    note: 'ده تقدير مبدئي بس. السعر النهائي بيتحدد بعد فحص الفني، وبيتبعتلك عرض سعر توافق عليه قبل أي شغل.',
  });
});

/* ------------------------------------------------------------------ orders */
function nextOrderNo() {
  for (let i = 0; i < 200; i++) {
    const n = get('SELECT COUNT(*) AS c FROM orders').c + 1 + i;
    const candidate = `WC-${String(n).padStart(5, '0')}`;
    if (!get('SELECT 1 FROM orders WHERE order_no = ?', [candidate])) return candidate;
  }
  return `WC-${Date.now()}`;
}

app.post('/api/orders', requireAuth, upload.array('photos', 4), (req, res) => {
  if (req.user.role !== 'customer') return bad(res, 403, 'الطلب بيتعمل من حساب عميل');
  const photos = collectPhotos(req.files, res);
  if (photos === null) return;
  const body = req.body || {};
  const st = get('SELECT * FROM service_types WHERE id = ? AND active = 1', [int(body.service_type_id)]);
  if (!st) return bad(res, 400, 'اختار نوع الخدمة');
  const watchType = str(body.watch_type, 20);
  if (!WATCH_TYPES.some(w => w.code === watchType)) return bad(res, 400, 'اختار نوع الساعة');
  const brand = str(body.brand, 60);
  if (brand.length < 2) return bad(res, 400, 'اكتب ماركة الساعة');
  const problem = str(body.problem, 20);
  if (!PROBLEMS.some(p => p.code === problem)) return bad(res, 400, 'اختار المشكلة');
  const description = str(body.description, 1000);
  if (description.length < 10) return bad(res, 400, 'اوصف المشكلة في 10 حروف على الأقل');
  const pickup = str(body.pickup_method, 20);
  if (!['home', 'dropoff'].includes(pickup)) return bad(res, 400, 'اختار طريقة الاستلام');
  const contact = str(body.contact_phone, 20).replace(/\s|-/g, '') || req.user.phone;
  if (!/^01[0-9]{9}$/.test(contact)) return bad(res, 400, 'رقم التواصل لازم يبقى 11 رقم ويبدأ بـ 01');
  const addressText = str(body.address_text, 400);
  if (pickup === 'home' && addressText.length < 10) return bad(res, 400, 'اكتب العنوان بالتفصيل لاستلام الساعة من البيت');

  const premium = PREMIUM_BRANDS.some(b => brand.toLowerCase().includes(b));
  const factor = (premium ? 1.25 : 1) * (watchType === 'smart' ? 0.9 : 1);
  const estMin = Math.round(st.estimate_min * factor / 10) * 10;
  const estMax = Math.round(st.estimate_max * factor / 10) * 10;

  const orderId = tx(() => {
    const id = Number(run(`INSERT INTO orders(order_no, user_id, service_type_id, watch_type, brand, model, problem, description,
        pickup_method, address_text, contact_phone, estimate_min, estimate_max, status, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [nextOrderNo(), req.user.id, st.id, watchType, brand, str(body.model, 60), problem, description,
       pickup, addressText || null, contact, estMin, estMax, 'requested', iso(), iso()]).lastInsertRowid);
    for (const p of photos) run('INSERT INTO order_photos(order_id, path, created_at) VALUES(?,?,?)', [id, p, iso()]);
    addEvent(id, 'requested', 'تم إنشاء الطلب من التطبيق', req.user);
    notify(req.user.id, 'طلبك وصلنا', `استلمنا طلب ${st.name_ar} لساعة ${brand}. هنأكد الحجز قريب.`, 'order', `#/orders/${id}`);
    notifyRole(['admin', 'receptionist'], 'طلب جديد', `${st.name_ar} · ${brand} · ${req.user.name}`, 'new_order', `#/admin/orders/${id}`);
    return id;
  });
  res.status(201).json({ order: serializeOrder(get(`${ORDER_SELECT} WHERE o.id = ?`, [orderId])) });
});

app.get('/api/orders', requireAuth, (req, res) => {
  let rows;
  if (['admin', 'receptionist'].includes(req.user.role)) rows = all(`${ORDER_SELECT} ORDER BY o.id DESC`);
  else if (req.user.role === 'technician') rows = all(`${ORDER_SELECT} WHERE o.technician_id = ? ORDER BY o.id DESC`, [req.user.id]);
  else rows = all(`${ORDER_SELECT} WHERE o.user_id = ? ORDER BY o.id DESC`, [req.user.id]);
  res.json({ orders: rows.map(r => serializeOrder(r, { full: false })) });
});

function loadOrderFor(req, res) {
  const row = get(`${ORDER_SELECT} WHERE o.id = ?`, [int(req.params.id)]);
  if (!row) { bad(res, 404, 'الطلب مش موجود'); return null; }
  if (req.user.role === 'customer' && row.user_id !== req.user.id) { bad(res, 403, 'الطلب ده مش بتاعك'); return null; }
  if (req.user.role === 'technician' && row.technician_id !== req.user.id) { bad(res, 403, 'الطلب ده مش مسند ليك'); return null; }
  return row;
}

app.get('/api/orders/:id', requireAuth, (req, res) => {
  const row = loadOrderFor(req, res);
  if (!row) return;
  res.json({ order: serializeOrder(row) });
});

app.post('/api/orders/:id/quote-decision', requireAuth, (req, res) => {
  const row = loadOrderFor(req, res);
  if (!row) return;
  if (req.user.role !== 'customer') return bad(res, 403, 'القرار بيتاخد من حساب العميل');
  const quote = quoteFor(row.id);
  if (!quote || quote.status !== 'pending') return bad(res, 409, 'مفيش عرض سعر في انتظار قرارك');
  if (row.status !== 'awaiting_approval') return bad(res, 409, 'الطلب مش في مرحلة انتظار الموافقة');
  const decision = str(req.body.decision, 10);
  if (!['accept', 'reject'].includes(decision)) return bad(res, 400, 'القرار لازم يكون موافقة أو رفض');
  tx(() => {
    run('UPDATE quotes SET status = ?, decided_at = ? WHERE id = ?',
      [decision === 'accept' ? 'accepted' : 'rejected', iso(), quote.id]);
    if (decision === 'accept') {
      run("UPDATE orders SET status = 'repairing', updated_at = ? WHERE id = ?", [iso(), row.id]);
      addEvent(row.id, 'repairing', 'العميل وافق على عرض السعر', req.user);
      notify(row.user_id, 'وافقت على عرض السعر', `بدأنا إصلاح ${row.brand}. هنبلغك أول ما يخلص.`, 'order', `#/orders/${row.id}`);
    } else {
      run("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?", [iso(), row.id]);
      addEvent(row.id, 'cancelled', 'العميل رفض عرض السعر', req.user);
      notify(row.user_id, 'تم إلغاء الطلب', 'رفضت عرض السعر، فاتلغى الطلب. تقدر تطلب تاني في أي وقت.', 'order', `#/orders/${row.id}`);
    }
  });
  res.json({ order: serializeOrder(get(`${ORDER_SELECT} WHERE o.id = ?`, [row.id])) });
});

app.post('/api/orders/:id/review', requireAuth, (req, res) => {
  const row = loadOrderFor(req, res);
  if (!row) return;
  if (row.user_id !== req.user.id) return bad(res, 403, 'التقييم من صاحب الطلب بس');
  if (row.status !== 'delivered') return bad(res, 409, 'التقييم بعد التسليم بس');
  if (get('SELECT 1 FROM reviews WHERE order_id = ?', [row.id])) return bad(res, 409, 'قيّمت الطلب ده قبل كده');
  const rating = Math.min(5, Math.max(1, int(req.body.rating, 0)));
  if (!rating) return bad(res, 400, 'اختار تقييم من 1 لـ 5');
  run('INSERT INTO reviews(order_id, user_id, rating, text, status, created_at) VALUES(?,?,?,?,?,?)',
    [row.id, req.user.id, rating, str(req.body.text, 600), 'pending', iso()]);
  res.status(201).json({ ok: true, message: 'شكراً، تقييمك هيتنشر بعد المراجعة' });
});

app.get('/api/reviews', (req, res) => {
  res.json({
    reviews: all(`SELECT r.rating, r.text, r.created_at, u.name AS customer, st.name_ar AS service
                  FROM reviews r JOIN users u ON u.id = r.user_id
                  JOIN orders o ON o.id = r.order_id JOIN service_types st ON st.id = o.service_type_id
                  WHERE r.status = 'published' ORDER BY r.id DESC LIMIT 20`),
  });
});

/* -------------------------------------------------------------- warranties */
app.get('/api/warranties', requireAuth, (req, res) => {
  const rows = all(`SELECT w.*, o.order_no, o.brand, o.model, st.name_ar AS service
                    FROM warranties w JOIN orders o ON o.id = w.order_id
                    JOIN service_types st ON st.id = w.service_type_id
                    WHERE o.user_id = ? ORDER BY w.id DESC`, [req.user.id]);
  res.json({ warranties: rows.map(w => ({ ...w, active: w.end_date >= today() })) });
});

/* ------------------------------------------------------------ notifications */
app.get('/api/notifications', requireAuth, (req, res) => {
  res.json({
    notifications: all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [req.user.id]),
    unread: get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]).c,
  });
});
app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [iso(), req.user.id]);
  res.json({ ok: true });
});
app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', [iso(), int(req.params.id), req.user.id]);
  res.json({ ok: true });
});

/* ---------------------------------------------------------------- addresses */
app.get('/api/addresses', requireAuth, (req, res) => {
  res.json({ addresses: all('SELECT * FROM addresses WHERE user_id = ? ORDER BY id DESC', [req.user.id]) });
});
app.post('/api/addresses', requireAuth, (req, res) => {
  const b = req.body || {};
  if (str(b.street, 200).length < 3) return bad(res, 400, 'اكتب اسم الشارع');
  const id = Number(run(`INSERT INTO addresses(user_id, label, governorate, city, area, street, building, floor, notes, phone, created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    [req.user.id, str(b.label, 40) || 'البيت', str(b.governorate, 60) || 'الإسكندرية', str(b.city, 60) || 'الإسكندرية',
     str(b.area, 60), str(b.street, 200), str(b.building, 20), str(b.floor, 20), str(b.notes, 200),
     str(b.phone, 20) || req.user.phone, iso()]).lastInsertRowid);
  res.status(201).json({ address: get('SELECT * FROM addresses WHERE id = ?', [id]) });
});
app.delete('/api/addresses/:id', requireAuth, (req, res) => {
  run('DELETE FROM addresses WHERE id = ? AND user_id = ?', [int(req.params.id), req.user.id]);
  res.json({ ok: true });
});

/* ----------------------------------------------------------------- listings */
function serializeListing(l) {
  return { ...l, photos: photoList('listing_photos', 'listing_id', l.id), is_mine: l.is_mine === 1 };
}
app.post('/api/listings', requireAuth, upload.array('photos', 4), (req, res) => {
  const photos = collectPhotos(req.files, res);
  if (photos === null) return;
  const b = req.body || {};
  const brand = str(b.brand, 60);
  if (brand.length < 2) return bad(res, 400, 'اكتب ماركة الساعة');
  const price = num(b.asking_price);
  if (price < 100) return bad(res, 400, 'اكتب سعر بيع معقول');
  const cond = str(b.condition, 20);
  if (!CONDITIONS.some(c => c.code === cond)) return bad(res, 400, 'اختار حالة الساعة');
  const id = tx(() => {
    const lid = Number(run(`INSERT INTO listings(user_id, brand, model, ref_no, condition, asking_price, description, status, created_at)
        VALUES(?,?,?,?,?,?,?,?,?)`,
      [req.user.id, brand, str(b.model, 60), str(b.ref_no, 40), cond, price, str(b.description, 1000), 'pending', iso()]).lastInsertRowid);
    for (const p of photos) run('INSERT INTO listing_photos(listing_id, path) VALUES(?,?)', [lid, p]);
    return lid;
  });
  notify(req.user.id, 'ساعتك في المراجعة', 'استلمنا العرض بتاعك، هنراجعه وننشره قريب.', 'listing', '#/sell');
  res.status(201).json({ listing: serializeListing(get('SELECT * FROM listings WHERE id = ?', [id])) });
});

app.get('/api/listings', (req, res) => {
  const mine = req.user ? int(req.query.mine) === 1 : false;
  let rows;
  if (mine && req.user) {
    rows = all(`SELECT l.*, (l.user_id = ?) AS is_mine, u.name AS seller FROM listings l JOIN users u ON u.id = l.user_id
                WHERE l.user_id = ? ORDER BY l.id DESC`, [req.user.id, req.user.id]);
  } else {
    rows = all(`SELECT l.*, 0 AS is_mine, u.name AS seller FROM listings l JOIN users u ON u.id = l.user_id
                WHERE l.status = 'approved' ORDER BY l.id DESC`);
  }
  res.json({ listings: rows.map(serializeListing) });
});

app.post('/api/listings/:id/inquiry', (req, res) => {
  const listing = get("SELECT * FROM listings WHERE id = ? AND status = 'approved'", [int(req.params.id)]);
  if (!listing) return bad(res, 404, 'الإعلان مش متاح');
  const name = str(req.body.name, 60);
  const phone = str(req.body.phone, 20).replace(/\s|-/g, '');
  if (name.length < 3) return bad(res, 400, 'اكتب اسمك');
  if (!/^01[0-9]{9}$/.test(phone)) return bad(res, 400, 'رقم الموبايل لازم 11 رقم');
  run('INSERT INTO listing_inquiries(listing_id, user_id, name, phone, note, created_at) VALUES(?,?,?,?,?,?)',
    [listing.id, req.user ? req.user.id : null, name, phone, str(req.body.note, 300), iso()]);
  notify(listing.user_id, 'حد مهتم بساعتك', `${name} سأل عن ${listing.brand}. الإدارة هتوصلك ببياناته.`, 'listing', '#/sell');
  res.status(201).json({ ok: true, message: 'وصلنا طلبك، الإدارة هتتواصل معاك.' });
});

/* --------------------------------------------------------------------- shop */
function serializeShopItem(i) {
  return { ...i, photos: photoList('shop_photos', 'shop_item_id', i.id) };
}
app.get('/api/shop', (req, res) => {
  const rows = all("SELECT * FROM shop_items WHERE status = 'available' ORDER BY id DESC");
  res.json({ items: rows.map(serializeShopItem) });
});
app.post('/api/shop/:id/buy-request', (req, res) => {
  const item = get("SELECT * FROM shop_items WHERE id = ? AND status = 'available'", [int(req.params.id)]);
  if (!item) return bad(res, 404, 'الساعة مش متاحة');
  const name = str(req.body.name, 60);
  const phone = str(req.body.phone, 20).replace(/\s|-/g, '');
  if (name.length < 3) return bad(res, 400, 'اكتب اسمك');
  if (!/^01[0-9]{9}$/.test(phone)) return bad(res, 400, 'رقم الموبايل لازم 11 رقم');
  run('INSERT INTO buy_requests(item_id, user_id, name, phone, note, created_at) VALUES(?,?,?,?,?,?)',
    [item.id, req.user ? req.user.id : null, name, phone, str(req.body.note, 300), iso()]);
  res.status(201).json({ ok: true, message: 'وصلنا طلبك، هنكلمك لتأكيد الشراء.' });
});

/* -------------------------------------------------------------- admin core */
const adminOnly = requireRole('admin');

app.get('/api/admin/overview', adminOnly, (req, res) => {
  const byStatus = all('SELECT status, COUNT(*) AS c FROM orders GROUP BY status');
  const statusCounts = Object.fromEntries(byStatus.map(r => [r.status, r.c]));
  const sum = (kind, category) => {
    const q = category
      ? get('SELECT COALESCE(SUM(amount),0) AS s FROM ledger WHERE kind = ? AND category = ?', [kind, category]).s
      : get('SELECT COALESCE(SUM(amount),0) AS s FROM ledger WHERE kind = ?', [kind]).s;
    return q;
  };
  const monthStart = new Date().toISOString().slice(0, 7);
  const monthRevenue = get("SELECT COALESCE(SUM(amount),0) AS s FROM ledger WHERE kind='revenue' AND substr(created_at,1,7)=?", [monthStart]).s;
  const monthExpense = get("SELECT COALESCE(SUM(amount),0) AS s FROM ledger WHERE kind='expense' AND substr(created_at,1,7)=?", [monthStart]).s;
  // What customers still owe us across live orders.
  const balances = all(`SELECT o.id,
      (SELECT q.total FROM quotes q WHERE q.order_id = o.id AND q.status <> 'rejected' ORDER BY q.id DESC LIMIT 1) AS total,
      (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END),0)
         FROM order_payments p WHERE p.order_id = o.id) AS paid
    FROM orders o WHERE o.status <> 'cancelled'`);
  const openMoney = balances.reduce((acc, r) => {
    const left = Math.max((r.total || 0) - (r.paid || 0), 0);
    if (left > 0) { acc.outstanding += left; acc.unpaid_count += 1; }
    return acc;
  }, { outstanding: 0, unpaid_count: 0 });
  res.json({
    orders: {
      total: get('SELECT COUNT(*) AS c FROM orders').c,
      open: get("SELECT COUNT(*) AS c FROM orders WHERE status NOT IN ('delivered','cancelled')").c,
      awaiting_approval: statusCounts.awaiting_approval || 0,
      delivered: statusCounts.delivered || 0,
      cancelled: statusCounts.cancelled || 0,
      by_status: statusCounts,
    },
    customers: get("SELECT COUNT(*) AS c FROM users WHERE role='customer'").c,
    technicians: get("SELECT COUNT(*) AS c FROM users WHERE role='technician' AND active=1").c,
    listings: {
      pending: get("SELECT COUNT(*) AS c FROM listings WHERE status='pending'").c,
      approved: get("SELECT COUNT(*) AS c FROM listings WHERE status='approved'").c,
      sold: get("SELECT COUNT(*) AS c FROM listings WHERE status='sold'").c,
    },
    shop: {
      available: get("SELECT COUNT(*) AS c FROM shop_items WHERE status='available'").c,
      sold: get("SELECT COUNT(*) AS c FROM shop_items WHERE status='sold'").c,
      buy_requests: get("SELECT COUNT(*) AS c FROM buy_requests WHERE status='new'").c,
    },
    low_stock: all('SELECT id, name, qty, low_stock_at FROM parts WHERE qty <= low_stock_at ORDER BY qty'),
    finance: {
      revenue: sum('revenue'), expense: sum('expense'),
      profit: sum('revenue') - sum('expense'),
      labor: sum('revenue', 'labor'), parts_margin: sum('revenue', 'parts_sale') - sum('expense', 'parts_cost'),
      fees: sum('revenue', 'fees'), commission: sum('revenue', 'commission'),
      collected: sum('revenue', 'order_payment'),
      outstanding: openMoney.outstanding, unpaid_orders: openMoney.unpaid_count,
      month_revenue: monthRevenue, month_expense: monthExpense,
    },
    demo_rows: {
      orders: get('SELECT COUNT(*) AS c FROM orders WHERE is_demo = 1').c,
      shop: get('SELECT COUNT(*) AS c FROM shop_items WHERE is_demo = 1').c,
    },
  });
});

app.get('/api/admin/orders', requireRole('admin', 'receptionist'), (req, res) => {
  const status = str(req.query.status, 30);
  const q = str(req.query.q, 60);
  const clauses = [];
  const params = [];
  if (status && status !== 'all') { clauses.push('o.status = ?'); params.push(status); }
  if (q) { clauses.push('(o.order_no LIKE ? OR o.brand LIKE ? OR u.name LIKE ? OR u.phone LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
  const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
  const rows = all(`${ORDER_SELECT}${where} ORDER BY o.id DESC LIMIT 200`, params);
  res.json({ orders: rows.map(r => serializeOrder(r)) });
});

app.patch('/api/admin/orders/:id', requireRole('admin', 'receptionist'), (req, res) => {
  const row = get(`${ORDER_SELECT} WHERE o.id = ?`, [int(req.params.id)]);
  if (!row) return bad(res, 404, 'الطلب مش موجود');
  const status = str(req.body.status, 30) || row.status;
  const note = str(req.body.note, 300);
  if (status !== row.status && ![...STATUS_CODES, 'cancelled'].includes(status))
    return bad(res, 400, 'حالة غير معروفة');
  if (status === 'delivered' && req.user.role !== 'admin')
    return bad(res, 403, 'تسجيل التسليم بيتعمل من الإدارة');
  if (status === 'awaiting_approval') {
    const q = quoteFor(row.id);
    if (!q || q.status !== 'pending') return bad(res, 409, 'لازم تبعت عرض سعر الأول قبل مرحلة انتظار الموافقة');
  }
  if (status === 'delivered') {
    const q = quoteFor(row.id);
    if (!q || q.status !== 'accepted') return bad(res, 409, 'مينفعش تسلم الطلب قبل ما العميل يوافق على عرض السعر');
    if (!get('SELECT 1 FROM warranties WHERE order_id = ?', [row.id]))
      return bad(res, 409, 'لازم تصدر الضمان قبل التسليم');
  }
  tx(() => {
    run('UPDATE orders SET status = ?, admin_note = COALESCE(NULLIF(?,\'\'), admin_note), updated_at = ? WHERE id = ?',
      [status, note, iso(), row.id]);
    if (req.body.technician_id !== undefined) {
      const t = get("SELECT id FROM users WHERE id = ? AND role = 'technician'", [int(req.body.technician_id)]);
      run('UPDATE orders SET technician_id = ? WHERE id = ?', [t ? t.id : null, row.id]);
    }
    if (status !== row.status) {
      addEvent(row.id, status, note || null, req.user);
      const s = STATUSES.find(x => x.code === status);
      notify(row.user_id, s ? s.ar : STATUS_AR[status], s ? s.hint : null, 'order', `#/orders/${row.id}`);
    }
    if (status === 'delivered' && !get("SELECT 1 FROM ledger WHERE order_id = ? AND kind = 'expense' AND category = 'parts_cost'", [row.id])) {
      // Revenue is booked when money is actually collected (order payments).
      // Delivery only books the cost of the parts that went into the watch.
      const q = quoteFor(row.id);
      if (q && q.parts_cost) logLedger('expense', 'parts_cost', q.parts_cost, `تكلفة قطع ${row.order_no}`, row.id, req.user.id);
    }
  });
  res.json({ order: serializeOrder(get(`${ORDER_SELECT} WHERE o.id = ?`, [row.id])) });
});

app.post('/api/admin/orders/:id/quote', adminOnly, (req, res) => {
  const row = get(`${ORDER_SELECT} WHERE o.id = ?`, [int(req.params.id)]);
  if (!row) return bad(res, 404, 'الطلب مش موجود');
  if (['delivered', 'cancelled'].includes(row.status)) return bad(res, 409, 'الطلب مقفول');
  const labor = num(req.body.labor_fee);
  const partsSale = num(req.body.parts_sale);
  const partsCost = num(req.body.parts_cost);
  const pickupFee = num(req.body.pickup_fee);
  const deliveryFee = num(req.body.delivery_fee);
  const discount = num(req.body.discount);
  const total = labor + partsSale + pickupFee + deliveryFee - discount;
  if (total <= 0) return bad(res, 400, 'الإجمالي لازم يكون أكبر من صفر');
  const id = tx(() => {
    const qid = Number(run(`INSERT INTO quotes(order_id, labor_fee, parts_sale, parts_cost, pickup_fee, delivery_fee, discount, total, note, status, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      [row.id, labor, partsSale, partsCost, pickupFee, deliveryFee, discount, total, str(req.body.note, 400), 'pending', iso()]).lastInsertRowid);
    run("UPDATE orders SET status = 'awaiting_approval', updated_at = ? WHERE id = ?", [iso(), row.id]);
    addEvent(row.id, 'awaiting_approval', 'تم إرسال عرض سعر للعميل', req.user);
    notify(row.user_id, 'عرض سعر جاهز للمراجعة', `عرض سعر ${row.brand} بإجمالي ${total} ج.م. راجعه ووافق أو ارفض.`, 'quote', `#/orders/${row.id}`);
    return qid;
  });
  res.status(201).json({ order: serializeOrder(get(`${ORDER_SELECT} WHERE o.id = ?`, [row.id])), quote_id: id });
});

app.post('/api/admin/orders/:id/warranty', requireRole('admin', 'receptionist'), (req, res) => {
  const row = get(`${ORDER_SELECT} WHERE o.id = ?`, [int(req.params.id)]);
  if (!row) return bad(res, 404, 'الطلب مش موجود');
  const st = get('SELECT * FROM service_types WHERE id = ?', [row.service_type_id]);
  const days = int(req.body.days, st.warranty_days);
  if (days < 1 || days > 3650) return bad(res, 400, 'مدة الضمان لازم تكون بين يوم و10 سنين');
  if (get('SELECT 1 FROM warranties WHERE order_id = ?', [row.id])) return bad(res, 409, 'الضمان اتصدر قبل كده');
  const start = today();
  const end = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  let no = `WC-W-${String(row.id).padStart(4, '0')}`;
  if (get('SELECT 1 FROM warranties WHERE warranty_no = ?', [no])) no = `${no}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  run(`INSERT INTO warranties(order_id, warranty_no, service_type_id, start_date, end_date, terms, created_at)
       VALUES(?,?,?,?,?,?,?)`,
    [row.id, no, st.id, start, end, str(req.body.terms, 800) || st.warranty_terms, iso()]);
  addEvent(row.id, row.status, `تم إصدار ضمان ${no} لمدة ${days} يوم`, req.user);
  notify(row.user_id, 'ضمانك اتصدر', `رقم الضمان ${no}، صالح لحد ${end}.`, 'warranty', '#/account/warranties');
  res.status(201).json({ warranty: get('SELECT * FROM warranties WHERE order_id = ?', [row.id]) });
});

app.post('/api/admin/orders/:id/report', requireRole('admin', 'technician'), (req, res) => {
  const row = loadOrderFor(req, res);
  if (!row) return;
  const diagnosis = str(req.body.diagnosis, 800);
  const work = str(req.body.work_done, 800);
  if (diagnosis.length < 5) return bad(res, 400, 'اكتب تشخيص الفني');

  // Parts consumed: [{part_id, qty}] from the technician form.
  let raw = req.body.parts;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = []; } }
  const used = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    const part = get('SELECT * FROM parts WHERE id = ?', [int(p.part_id)]);
    const qty = int(p.qty);
    if (!part || qty <= 0) continue;
    used.push({ part, qty });
  }

  const out = tx(() => {
    const partsText = [str(req.body.parts_used, 400), used.map((u) => `${u.part.name} × ${u.qty}`).join(' · ')]
      .filter(Boolean).join(' · ') || null;
    const id = Number(run('INSERT INTO technician_reports(order_id, technician_id, diagnosis, work_done, parts_used, created_at) VALUES(?,?,?,?,?,?)',
      [row.id, req.user.id, diagnosis, work, partsText, iso()]).lastInsertRowid);
    const low = [];
    for (const { part, qty } of used) {
      run('INSERT INTO report_parts(report_id, part_id, qty, unit_cost, unit_sale, created_at) VALUES(?,?,?,?,?,?)',
        [id, part.id, qty, part.cost_price, part.sale_price, iso()]);
      run('UPDATE parts SET qty = MAX(qty - ?, 0) WHERE id = ?', [qty, part.id]);
      const after = get('SELECT qty, low_stock_at FROM parts WHERE id = ?', [part.id]);
      if (after && after.qty <= after.low_stock_at) low.push(`${part.name} (${after.qty})`);
    }
    addEvent(row.id, row.status, used.length ? `تقرير فني · خصم ${used.length} قطعة من المخزون` : 'تم إضافة تقرير فني', req.user);
    if (low.length) notifyRole(['admin'], 'قطع غيار قربت تخلص', low.join(' · '), 'stock', '#/admin/parts');
    return { id, used };
  });

  const report = get('SELECT * FROM technician_reports WHERE id = ?', [out.id]);
  report.parts = all(`SELECT rp.*, p.name FROM report_parts rp JOIN parts p ON p.id = rp.part_id
                      WHERE rp.report_id = ? ORDER BY rp.id`, [out.id]);
  res.status(201).json({ report });
});

app.get('/api/admin/customers', requireRole('admin', 'receptionist'), (req, res) => {
  const q = str(req.query.q, 60);
  const where = q ? ' AND (u.name LIKE ? OR u.phone LIKE ? OR u.email LIKE ?)' : '';
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
  res.json({
    customers: all(`SELECT u.id, u.name, u.phone, u.email, u.is_demo, u.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders_count,
        (SELECT COALESCE(SUM(q.total),0) FROM quotes q JOIN orders o ON o.id = q.order_id
          WHERE o.user_id = u.id AND q.status = 'accepted') AS spend,
        (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END),0)
          FROM order_payments p JOIN orders o ON o.id = p.order_id WHERE o.user_id = u.id) AS paid,
        (SELECT COUNT(*) FROM listings l WHERE l.user_id = u.id) AS listings_count,
        (SELECT COUNT(*) FROM password_resets r WHERE r.user_id = u.id AND r.status = 'pending') AS reset_requests
      FROM users u WHERE u.role = 'customer'${where} ORDER BY u.id DESC`, params),
    reset_requests: all(`SELECT r.*, u.name, u.phone AS user_phone FROM password_resets r
                         JOIN users u ON u.id = r.user_id
                         WHERE r.status = 'pending' ORDER BY r.id DESC`),
  });
});

app.get('/api/admin/technicians', requireRole('admin', 'receptionist'), (req, res) => {
  res.json({
    technicians: all(`SELECT u.id, u.name, u.phone, u.active, u.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.technician_id = u.id AND o.status NOT IN ('delivered','cancelled')) AS open_orders,
        (SELECT COUNT(*) FROM orders o WHERE o.technician_id = u.id) AS total_orders
      FROM users u WHERE u.role = 'technician' ORDER BY u.id`),
  });
});

app.post('/api/admin/technicians', adminOnly, (req, res) => {
  const name = str(req.body.name, 80);
  const phone = str(req.body.phone, 20).replace(/\s|-/g, '');
  const password = String(req.body.password || '');
  if (name.length < 3) return bad(res, 400, 'اكتب اسم الفني');
  if (!/^01[0-9]{9}$/.test(phone)) return bad(res, 400, 'رقم الموبايل لازم 11 رقم');
  if (password.length < 6) return bad(res, 400, 'الباسورد لازم 6 حروف على الأقل');
  if (get('SELECT 1 FROM users WHERE phone = ?', [phone])) return bad(res, 409, 'الرقم مسجل قبل كده');
  const id = Number(run("INSERT INTO users(phone, name, password_hash, role, created_at) VALUES(?,?,?,'technician',?)",
    [phone, name, hashPassword(password), iso()]).lastInsertRowid);
  res.status(201).json({ technician: { id, name, phone } });
});

app.get('/api/admin/parts', adminOnly, (req, res) => {
  res.json({ parts: all('SELECT * FROM parts ORDER BY id DESC') });
});
app.post('/api/admin/parts', adminOnly, (req, res) => {
  const name = str(req.body.name, 100);
  if (name.length < 2) return bad(res, 400, 'اكتب اسم القطعة');
  const id = Number(run('INSERT INTO parts(name, sku, qty, low_stock_at, cost_price, sale_price, created_at) VALUES(?,?,?,?,?,?,?)',
    [name, str(req.body.sku, 40), int(req.body.qty), int(req.body.low_stock_at, 3), num(req.body.cost_price), num(req.body.sale_price), iso()]).lastInsertRowid);
  res.status(201).json({ part: get('SELECT * FROM parts WHERE id = ?', [id]) });
});
app.patch('/api/admin/parts/:id', adminOnly, (req, res) => {
  const part = get('SELECT * FROM parts WHERE id = ?', [int(req.params.id)]);
  if (!part) return bad(res, 404, 'القطعة مش موجودة');
  run(`UPDATE parts SET name = ?, sku = ?, qty = ?, low_stock_at = ?, cost_price = ?, sale_price = ? WHERE id = ?`,
    [str(req.body.name, 100) || part.name, str(req.body.sku, 40) || part.sku,
     req.body.qty !== undefined ? int(req.body.qty) : part.qty,
     req.body.low_stock_at !== undefined ? int(req.body.low_stock_at) : part.low_stock_at,
     req.body.cost_price !== undefined ? num(req.body.cost_price) : part.cost_price,
     req.body.sale_price !== undefined ? num(req.body.sale_price) : part.sale_price, part.id]);
  res.json({ part: get('SELECT * FROM parts WHERE id = ?', [part.id]) });
});

app.get('/api/admin/ledger', adminOnly, (req, res) => {
  const rows = all('SELECT * FROM ledger ORDER BY id DESC LIMIT 300');
  const revenue = rows.filter(r => r.kind === 'revenue').reduce((a, r) => a + r.amount, 0);
  const expense = rows.filter(r => r.kind === 'expense').reduce((a, r) => a + r.amount, 0);
  const byCategory = all('SELECT kind, category, SUM(amount) AS total FROM ledger GROUP BY kind, category ORDER BY total DESC');
  res.json({ ledger: rows, summary: { revenue, expense, profit: revenue - expense, by_category: byCategory } });
});
app.post('/api/admin/ledger', adminOnly, (req, res) => {
  const kind = str(req.body.kind, 10);
  if (!['revenue', 'expense'].includes(kind)) return bad(res, 400, 'النوع لازم إيراد أو مصروف');
  const amount = num(req.body.amount);
  if (amount <= 0) return bad(res, 400, 'اكتب مبلغ صحيح');
  const category = str(req.body.category, 40) || (kind === 'revenue' ? 'other_revenue' : 'other_expense');
  const id = Number(run('INSERT INTO ledger(kind, category, amount, note, created_by, created_at) VALUES(?,?,?,?,?,?)',
    [kind, category, amount, str(req.body.note, 300), req.user.id, iso()]).lastInsertRowid);
  res.status(201).json({ entry: get('SELECT * FROM ledger WHERE id = ?', [id]) });
});

app.get('/api/admin/service-types', adminOnly, (req, res) => {
  res.json({ serviceTypes: all('SELECT * FROM service_types ORDER BY id') });
});
app.patch('/api/admin/service-types/:id', adminOnly, (req, res) => {
  const st = get('SELECT * FROM service_types WHERE id = ?', [int(req.params.id)]);
  if (!st) return bad(res, 404, 'نوع الخدمة مش موجود');
  run(`UPDATE service_types SET name_ar = ?, description = ?, estimate_min = ?, estimate_max = ?,
        warranty_days = ?, warranty_terms = ?, active = ? WHERE id = ?`,
    [str(req.body.name_ar, 80) || st.name_ar, str(req.body.description, 400) || st.description,
     req.body.estimate_min !== undefined ? num(req.body.estimate_min) : st.estimate_min,
     req.body.estimate_max !== undefined ? num(req.body.estimate_max) : st.estimate_max,
     req.body.warranty_days !== undefined ? int(req.body.warranty_days, st.warranty_days) : st.warranty_days,
     str(req.body.warranty_terms, 800) || st.warranty_terms,
     req.body.active !== undefined ? (req.body.active ? 1 : 0) : st.active, st.id]);
  res.json({ serviceType: get('SELECT * FROM service_types WHERE id = ?', [st.id]) });
});

app.get('/api/admin/settings', adminOnly, (req, res) => res.json({ settings: settingsMap() }));
app.patch('/api/admin/settings', adminOnly, (req, res) => {
  const allowed = ['pickup_fee', 'delivery_fee', 'commission_rate', 'shop_name', 'shop_phone', 'city', 'online_payment', 'sms_provider'];
  for (const key of allowed) {
    if (req.body[key] !== undefined) setSetting(key, str(req.body[key], 200));
  }
  res.json({ settings: settingsMap() });
});

app.get('/api/admin/listings', adminOnly, (req, res) => {
  const status = str(req.query.status, 20);
  const rows = status && status !== 'all'
    ? all('SELECT l.*, u.name AS seller, u.phone AS seller_phone FROM listings l JOIN users u ON u.id = l.user_id WHERE l.status = ? ORDER BY l.id DESC', [status])
    : all('SELECT l.*, u.name AS seller, u.phone AS seller_phone FROM listings l JOIN users u ON u.id = l.user_id ORDER BY l.id DESC');
  res.json({ listings: rows.map(serializeListing) });
});
app.post('/api/admin/listings/:id/review', adminOnly, (req, res) => {
  const l = get('SELECT * FROM listings WHERE id = ?', [int(req.params.id)]);
  if (!l) return bad(res, 404, 'الإعلان مش موجود');
  const status = str(req.body.status, 20);
  if (!['approved', 'rejected', 'sold', 'pending'].includes(status)) return bad(res, 400, 'حالة غير معروفة');
  const note = str(req.body.admin_note, 300);
  tx(() => {
    run('UPDATE listings SET status = ?, admin_note = ?, reviewed_at = ? WHERE id = ?', [status, note || null, iso(), l.id]);
    if (status === 'approved') notify(l.user_id, 'إعلانك اتنشر', `${l.brand} بقت معروضة في قسم البيع.`, 'listing', '#/sell');
    if (status === 'rejected') notify(l.user_id, 'إعلانك محتاج تعديل', note || 'راجع بيانات الإعلان وابعته تاني.', 'listing', '#/sell');
    if (status === 'sold') {
      const rate = Number(settingsMap().commission_rate || 0);
      const commission = Math.round(l.asking_price * rate / 100);
      logLedger('revenue', 'commission', commission, `عمولة بيع ${l.brand} (${rate}%)`, null, req.user.id);
      notify(l.user_id, 'تم بيع ساعتك', `تم تسجيل بيع ${l.brand}. عمولة المنصة ${commission} ج.م.`, 'listing', '#/sell');
    }
  });
  res.json({ listing: serializeListing(get('SELECT * FROM listings WHERE id = ?', [l.id])) });
});

app.get('/api/admin/shop', adminOnly, (req, res) => {
  res.json({ items: all('SELECT * FROM shop_items ORDER BY id DESC').map(serializeShopItem) });
});
app.post('/api/admin/shop', adminOnly, upload.array('photos', 4), (req, res) => {
  const photos = collectPhotos(req.files, res);
  if (photos === null) return;
  const brand = str(req.body.brand, 60);
  if (brand.length < 2) return bad(res, 400, 'اكتب ماركة الساعة');
  const price = num(req.body.price);
  if (price < 100) return bad(res, 400, 'اكتب سعر صحيح');
  const id = tx(() => {
    const sid = Number(run(`INSERT INTO shop_items(brand, model, ref_no, condition, price, description, status, created_at)
        VALUES(?,?,?,?,?,?,?,?)`,
      [brand, str(req.body.model, 60), str(req.body.ref_no, 40), str(req.body.condition, 20) || 'good', price,
       str(req.body.description, 800), 'available', iso()]).lastInsertRowid);
    for (const p of photos) run('INSERT INTO shop_photos(shop_item_id, path) VALUES(?,?)', [sid, p]);
    return sid;
  });
  res.status(201).json({ item: serializeShopItem(get('SELECT * FROM shop_items WHERE id = ?', [id])) });
});
app.patch('/api/admin/shop/:id', adminOnly, (req, res) => {
  const item = get('SELECT * FROM shop_items WHERE id = ?', [int(req.params.id)]);
  if (!item) return bad(res, 404, 'الساعة مش موجودة');
  const status = str(req.body.status, 20) || item.status;
  if (!['available', 'reserved', 'sold', 'hidden'].includes(status)) return bad(res, 400, 'حالة غير معروفة');
  tx(() => {
    run('UPDATE shop_items SET price = ?, status = ?, description = ? WHERE id = ?',
      [req.body.price !== undefined ? num(req.body.price) : item.price, status,
       str(req.body.description, 800) || item.description, item.id]);
    if (status === 'sold' && item.status !== 'sold') {
      const rate = Number(settingsMap().commission_rate || 0);
      const commission = Math.round((req.body.price !== undefined ? num(req.body.price) : item.price) * rate / 100);
      logLedger('revenue', 'commission', commission, `عمولة بيع ${item.brand} (${rate}%)`, null, req.user.id);
    }
  });
  res.json({ item: serializeShopItem(get('SELECT * FROM shop_items WHERE id = ?', [item.id])) });
});

app.get('/api/admin/buy-requests', adminOnly, (req, res) => {
  res.json({
    requests: all(`SELECT b.*, s.brand, s.model, s.price FROM buy_requests b JOIN shop_items s ON s.id = b.item_id ORDER BY b.id DESC`),
  });
});
app.patch('/api/admin/buy-requests/:id', adminOnly, (req, res) => {
  const status = str(req.body.status, 20);
  if (!['new', 'contacted', 'closed'].includes(status)) return bad(res, 400, 'حالة غير معروفة');
  run('UPDATE buy_requests SET status = ? WHERE id = ?', [status, int(req.params.id)]);
  res.json({ ok: true });
});

app.get('/api/admin/reviews', adminOnly, (req, res) => {
  res.json({
    reviews: all(`SELECT r.*, u.name AS customer, o.order_no FROM reviews r JOIN users u ON u.id = r.user_id
                  JOIN orders o ON o.id = r.order_id ORDER BY r.id DESC`),
  });
});
app.patch('/api/admin/reviews/:id', adminOnly, (req, res) => {
  const status = str(req.body.status, 20);
  if (!['published', 'hidden'].includes(status)) return bad(res, 400, 'حالة غير معروفة');
  run('UPDATE reviews SET status = ? WHERE id = ?', [status, int(req.params.id)]);
  res.json({ ok: true });
});

/* ---------------------------------------------- money on the order, intake */
const staffOnly = requireRole('admin', 'receptionist');

app.post('/api/admin/orders/:id/payments', staffOnly, (req, res) => {
  const row = get(`${ORDER_SELECT} WHERE o.id = ?`, [int(req.params.id)]);
  if (!row) return bad(res, 404, 'الطلب مش موجود');
  const kind = str(req.body.kind, 12) || 'payment';
  if (!['deposit', 'payment', 'refund'].includes(kind)) return bad(res, 400, 'نوع الدفعة غير معروف');
  const amount = num(req.body.amount);
  if (amount <= 0) return bad(res, 400, 'اكتب مبلغ صحيح');
  const method = str(req.body.method, 20) || 'cash';
  const before = orderBalance(row.id, quoteFor(row.id));
  if (kind === 'refund') {
    if (amount > before.paid) return bad(res, 400, `المدفوع على الطلب ${before.paid} ج.م بس`);
  } else if (before.total && before.paid + amount > before.total) {
    return bad(res, 400, `المتبقي على الطلب ${before.outstanding} ج.م`);
  }
  tx(() => {
    const label = kind === 'deposit' ? 'عربون' : kind === 'refund' ? 'استرداد' : 'دفعة';
    const ledgerId = logLedger(kind === 'refund' ? 'expense' : 'revenue', kind === 'refund' ? 'refund' : 'order_payment',
      amount, `${label} — ${row.order_no}`, row.id, req.user.id);
    run(`INSERT INTO order_payments(order_id, kind, method, amount, note, ledger_id, created_by, created_at)
         VALUES(?,?,?,?,?,?,?,?)`,
      [row.id, kind, method, amount, str(req.body.note, 200) || null, ledgerId, req.user.id, iso()]);
    addEvent(row.id, row.status, `${label} ${amount} ج.م`, req.user);
    if (kind !== 'refund') notify(row.user_id, `تم تسجيل ${label}`, `${amount} ج.م على طلب ${row.order_no}.`, 'money', `#/orders/${row.id}`);
  });
  res.status(201).json({ order: serializeOrder(get(`${ORDER_SELECT} WHERE o.id = ?`, [row.id])) });
});

app.delete('/api/admin/orders/:id/payments/:pid', adminOnly, (req, res) => {
  const pay = get('SELECT * FROM order_payments WHERE id = ? AND order_id = ?', [int(req.params.pid), int(req.params.id)]);
  if (!pay) return bad(res, 404, 'الدفعة مش موجودة');
  tx(() => {
    if (pay.ledger_id) run('DELETE FROM ledger WHERE id = ?', [pay.ledger_id]);
    run('DELETE FROM order_payments WHERE id = ?', [pay.id]);
    addEvent(pay.order_id, 'payment_removed', `تم حذف دفعة ${pay.amount} ج.م`, req.user);
  });
  res.json({ order: serializeOrder(get(`${ORDER_SELECT} WHERE o.id = ?`, [pay.order_id])) });
});

app.patch('/api/admin/orders/:id/intake', requireRole('admin', 'receptionist', 'technician'), (req, res) => {
  const row = loadOrderFor(req, res);
  if (!row) return;
  const b = req.body || {};
  run(`UPDATE orders SET serial_no = ?, has_box = ?, has_extra_strap = ?, received_by = COALESCE(received_by, ?), updated_at = ?
       WHERE id = ?`,
    [str(b.serial_no, 60) || null,
     b.has_box === undefined ? row.has_box : (b.has_box ? 1 : 0),
     b.has_extra_strap === undefined ? row.has_extra_strap : (b.has_extra_strap ? 1 : 0),
     req.user.id, iso(), row.id]);
  res.json({ order: serializeOrder(get(`${ORDER_SELECT} WHERE o.id = ?`, [row.id])) });
});

/* ------------------------------------- إيصال الاستلام: نموذج كامل + مشاركة */
function intakeLockReason(row) {
  if (row.status === 'cancelled') return 'الطلب ملغي، مفيش استلام.';
  if (row.status === 'requested') return 'الطلب لسه مستني تأكيد العميل. أكد الحجز الأول عشان استمارة الاستلام تتفتح.';
  return null;
}

app.get('/api/orders/:id/intake', requireAuth, (req, res) => {
  const row = loadOrderFor(req, res);
  if (!row) return;
  const staff = ['admin', 'receptionist', 'technician'].includes(req.user.role);
  const reason = staff ? intakeLockReason(row) : 'الإيصال بيتملى من الورشة أو المندوب.';
  res.json({ intake: intakeView(intakeFor(row.id)), can_edit: staff && !reason, reason, status: row.status });
});

app.put('/api/admin/orders/:id/intake', requireRole('admin', 'receptionist', 'technician'), (req, res) => {
  const row = get(`${ORDER_SELECT} WHERE o.id = ?`, [int(req.params.id)]);
  if (!row) return bad(res, 404, 'الطلب مش موجود');
  const locked = intakeLockReason(row);
  if (locked) return bad(res, 409, locked);
  const b = req.body || {};
  const accessories = Array.isArray(b.accessories)
    ? b.accessories.map((x) => str(x, 40)).filter(Boolean).slice(0, 12) : [];
  const sig = typeof b.signature === 'string' && b.signature.startsWith('data:image/')
    ? b.signature.slice(0, 400000) : null;
  const f = {
    receiver_name: str(b.receiver_name, 80) || req.user.name || null,
    customer_name: str(b.customer_name, 80) || row.customer_name,
    customer_phone: str(b.customer_phone, 30) || row.contact_phone || row.customer_phone,
    brand: str(b.brand, 60) || row.brand,
    model: str(b.model, 60) || row.model,
    serial_no: str(b.serial_no, 60) || null,
    watch_type: str(b.watch_type, 20) || row.watch_type,
    accessories: JSON.stringify(accessories),
    condition_notes: str(b.condition_notes, 800) || null,
    problem_notes: str(b.problem_notes, 800) || row.description || null,
    estimate_min: num(b.estimate_min) || row.estimate_min,
    estimate_max: num(b.estimate_max) || row.estimate_max,
  };
  let created = false;
  tx(() => {
    const existing = intakeFor(row.id);
    if (existing) {
      run(`UPDATE intake_receipts SET receiver_name = ?, customer_name = ?, customer_phone = ?, brand = ?, model = ?,
           serial_no = ?, watch_type = ?, service_name = ?, accessories = ?, condition_notes = ?, problem_notes = ?,
           estimate_min = ?, estimate_max = ?, signature = COALESCE(?, signature), updated_by = ?, updated_at = ?
           WHERE id = ?`,
        [f.receiver_name, f.customer_name, f.customer_phone, f.brand, f.model, f.serial_no, f.watch_type,
         row.service_name, f.accessories, f.condition_notes, f.problem_notes, f.estimate_min, f.estimate_max,
         sig, req.user.id, iso(), existing.id]);
      run('UPDATE orders SET serial_no = COALESCE(?, serial_no), updated_at = ? WHERE id = ?', [f.serial_no, iso(), row.id]);
      addEvent(row.id, row.status, 'تم تعديل إيصال الاستلام', req.user);
    } else {
      created = true;
      const token = crypto.randomBytes(9).toString('base64url');
      run(`INSERT INTO intake_receipts(order_id, token, receiver_name, customer_name, customer_phone, brand, model,
           serial_no, watch_type, service_name, accessories, condition_notes, problem_notes, estimate_min, estimate_max,
           signature, created_by, created_at, updated_by, updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [row.id, token, f.receiver_name, f.customer_name, f.customer_phone, f.brand, f.model, f.serial_no,
         f.watch_type, row.service_name, f.accessories, f.condition_notes, f.problem_notes, f.estimate_min,
         f.estimate_max, sig, req.user.id, iso(), req.user.id, iso()]);
      run('UPDATE orders SET serial_no = COALESCE(?, serial_no), updated_at = ? WHERE id = ?', [f.serial_no, iso(), row.id]);
      addEvent(row.id, row.status, 'تم تسجيل إيصال الاستلام', req.user);
      if (row.status === 'confirmed') {
        run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', ['received', iso(), row.id]);
        addEvent(row.id, 'received', 'تم استلام الساعة بإيصال', req.user);
        notify(row.user_id, STATUS_AR.received, (STATUSES.find((s) => s.code === 'received') || {}).hint, 'order', `#/orders/${row.id}`);
      }
    }
  });
  const fresh = get(`${ORDER_SELECT} WHERE o.id = ?`, [row.id]);
  res.json({ order: serializeOrder(fresh), intake: intakeView(intakeFor(row.id)), created });
});

/* صفحة الإيصال اللي بتتبعت على واتساب: لينك مقروء بس، من غير تسجيل دخول. */
app.get('/r/intake/:token', (req, res) => {
  const ir = get('SELECT * FROM intake_receipts WHERE token = ?', [String(req.params.token || '')]);
  if (!ir) {
    return res.status(404).type('html').send(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>الإيصال مش موجود</title>' +
      '<p style="font-family:system-ui;padding:48px 24px;text-align:center">الإيصال ده مش موجود أو اتشال.</p></html>');
  }
  const row = get(`${ORDER_SELECT} WHERE o.id = ?`, [ir.order_id]);
  if (!row) return res.status(404).end();
  const html = printDoc.render('intake', {
    order: serializeOrder(row), intake: intakeView(ir, { signature: true }), settings: settingsMap(),
    service: get('SELECT * FROM service_types WHERE id = ?', [row.service_type_id]),
  });
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(html);
});

app.post('/api/admin/orders/:id/photos', requireRole('admin', 'receptionist', 'technician'), upload.array('photos', 5), (req, res) => {
  const row = loadOrderFor(req, res);
  if (!row) return;
  const photos = collectPhotos(req.files, res);
  if (photos === null) return;
  if (!photos.length) return bad(res, 400, 'اختار صور الأول');
  const stage = str(req.body.stage, 12) === 'after' ? 'after' : 'intake';
  tx(() => {
    for (const p of photos) run('INSERT INTO order_photos(order_id, path, stage, created_at) VALUES(?,?,?,?)', [row.id, p, stage, iso()]);
    addEvent(row.id, row.status, stage === 'after' ? `تم إضافة ${photos.length} صورة بعد الإصلاح` : `تم إضافة ${photos.length} صورة استلام`, req.user);
  });
  res.status(201).json({ order: serializeOrder(get(`${ORDER_SELECT} WHERE o.id = ?`, [row.id])) });
});

/* ---------------------------------------------------------- shop alerts */
app.get('/api/admin/alerts', staffOnly, (req, res) => {
  res.json({
    unread: get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]).c,
    items: all('SELECT id, title, body, kind, link, created_at FROM notifications WHERE user_id = ? AND read_at IS NULL ORDER BY id DESC LIMIT 20', [req.user.id]),
  });
});
app.post('/api/admin/alerts/read', staffOnly, (req, res) => {
  run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [iso(), req.user.id]);
  res.json({ ok: true, unread: 0 });
});

/* -------------------------------------------------------- password resets */
function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes).map((b) => abc[b % abc.length]).join('');
}

app.post('/api/admin/users/:id/reset-password', staffOnly, (req, res) => {
  const user = get('SELECT id, name, phone, role FROM users WHERE id = ?', [int(req.params.id)]);
  if (!user) return bad(res, 404, 'المستخدم مش موجود');
  if (user.role === 'admin' && req.user.role !== 'admin') return bad(res, 403, 'باسورد الإدارة بيتغير من الإدارة');
  let password = String(req.body.password || '');
  if (password && password.length < 6) return bad(res, 400, 'الباسورد لازم 6 حروف أو أرقام على الأقل');
  const generated = !password;
  if (generated) password = tempPassword();
  tx(() => {
    run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(password), user.id]);
    run('DELETE FROM sessions WHERE user_id = ?', [user.id]);
    run("UPDATE password_resets SET status = 'done', handled_by = ?, handled_at = ? WHERE user_id = ? AND status = 'pending'",
      [req.user.id, iso(), user.id]);
    notify(user.id, 'تم تغيير باسورد حسابك', 'الورشة عملتلك باسورد مؤقت. سجل دخول بيه وغيّره من حسابك.', 'password', '#/account');
  });
  res.json({ ok: true, generated, password: generated ? password : null, user: { id: user.id, name: user.name, phone: user.phone } });
});

/* ------------------------------------------------------------------ staff */
app.get('/api/admin/staff', adminOnly, (req, res) => {
  res.json({
    staff: all(`SELECT u.id, u.name, u.phone, u.role, u.active, u.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.technician_id = u.id AND o.status NOT IN ('delivered','cancelled')) AS open_orders,
        (SELECT COUNT(*) FROM orders o WHERE o.technician_id = u.id) AS total_orders
      FROM users u WHERE u.role IN ('technician','receptionist') ORDER BY u.role, u.id`),
  });
});
app.post('/api/admin/staff', adminOnly, (req, res) => {
  const name = str(req.body.name, 80);
  const phone = str(req.body.phone, 20).replace(/\s|-/g, '');
  const password = String(req.body.password || '');
  const role = str(req.body.role, 20) || 'technician';
  if (!['technician', 'receptionist'].includes(role)) return bad(res, 400, 'الوظيفة لازم فني أو استقبال');
  if (name.length < 3) return bad(res, 400, 'اكتب الاسم');
  if (!/^01[0-9]{9}$/.test(phone)) return bad(res, 400, 'رقم الموبايل لازم 11 رقم');
  if (password.length < 6) return bad(res, 400, 'الباسورد لازم 6 حروف على الأقل');
  if (get('SELECT 1 FROM users WHERE phone = ?', [phone])) return bad(res, 409, 'الرقم مسجل قبل كده');
  const id = Number(run('INSERT INTO users(phone, name, password_hash, role, created_at) VALUES(?,?,?,?,?)',
    [phone, name, hashPassword(password), role, iso()]).lastInsertRowid);
  res.status(201).json({ staff: { id, name, phone, role, active: 1 } });
});
app.patch('/api/admin/staff/:id', adminOnly, (req, res) => {
  const user = get("SELECT * FROM users WHERE id = ? AND role IN ('technician','receptionist')", [int(req.params.id)]);
  if (!user) return bad(res, 404, 'الموظف مش موجود');
  if (req.body.active !== undefined) run('UPDATE users SET active = ? WHERE id = ?', [req.body.active ? 1 : 0, user.id]);
  res.json({ ok: true });
});

/* ------------------------------------------------------- parts for staff */
app.get('/api/parts', requireRole('admin', 'receptionist', 'technician'), (req, res) => {
  res.json({ parts: all('SELECT id, name, sku, qty, sale_price FROM parts ORDER BY name') });
});

/* ---------------------------------------------------------------- export */
function sendCsv(res, filename, header, rows) {
  const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = '\ufeff' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
}
const stamp = () => new Date().toISOString().slice(0, 10);

app.get('/api/admin/export/orders.csv', adminOnly, (req, res) => {
  const rows = all(`${ORDER_SELECT} ORDER BY o.id DESC`).map((o) => {
    const q = quoteFor(o.id);
    const m = orderBalance(o.id, q);
    return [o.order_no, o.created_at.slice(0, 10), STATUS_AR[o.status] || o.status, o.customer_name, o.customer_phone,
      o.service_name, o.brand, o.model || '', o.serial_no || '', m.total, m.paid, m.outstanding,
      o.technician_name || '', o.updated_at.slice(0, 10)];
  });
  sendCsv(res, `qasas-orders-${stamp()}.csv`,
    ['رقم الطلب', 'التاريخ', 'الحالة', 'العميل', 'الموبايل', 'الخدمة', 'الماركة', 'الموديل', 'السيريال', 'الإجمالي', 'المدفوع', 'المتبقي', 'الفني', 'آخر تحديث'],
    rows);
});

app.get('/api/admin/export/customers.csv', adminOnly, (req, res) => {
  const rows = all(`SELECT u.id, u.name, u.phone, u.email, u.created_at,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders_count,
      (SELECT COALESCE(SUM(q.total),0) FROM quotes q JOIN orders o ON o.id = q.order_id
        WHERE o.user_id = u.id AND q.status = 'accepted') AS spend,
      (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END),0)
        FROM order_payments p JOIN orders o ON o.id = p.order_id WHERE o.user_id = u.id) AS paid
    FROM users u WHERE u.role = 'customer' ORDER BY u.id`)
    .map((u) => [u.id, u.name, u.phone, u.email || '', u.created_at.slice(0, 10), u.orders_count, u.spend, u.paid,
      Math.max(u.spend - u.paid, 0)]);
  sendCsv(res, `qasas-customers-${stamp()}.csv`,
    ['الكود', 'الاسم', 'الموبايل', 'الإيميل', 'تاريخ التسجيل', 'عدد الطلبات', 'إجمالي المعتمد', 'المدفوع', 'المتبقي'], rows);
});

app.get('/api/admin/export/ledger.csv', adminOnly, (req, res) => {
  const rows = all(`SELECT l.*, o.order_no FROM ledger l LEFT JOIN orders o ON o.id = l.order_id ORDER BY l.id`)
    .map((l) => [l.created_at.slice(0, 10), l.kind === 'revenue' ? 'إيراد' : 'مصروف', l.category, l.amount, l.note || '', l.order_no || '']);
  sendCsv(res, `qasas-ledger-${stamp()}.csv`, ['التاريخ', 'النوع', 'التصنيف', 'المبلغ', 'البيان', 'الطلب'], rows);
});

/* ------------------------------------------------------------ printable */
app.get('/print/:kind/:id', (req, res) => {
  const kind = String(req.params.kind);
  if (!printDoc.KINDS[kind]) return bad(res, 404, 'مستند غير معروف');
  if (!req.user) return res.redirect('/#/login');
  const row = get(`${ORDER_SELECT} WHERE o.id = ?`, [int(req.params.id)]);
  if (!row) return bad(res, 404, 'الطلب مش موجود');
  if (req.user.role === 'customer' && row.user_id !== req.user.id) return bad(res, 403, 'الطلب ده مش بتاعك');
  if (req.user.role === 'technician' && row.technician_id !== req.user.id) return bad(res, 403, 'الطلب ده مش مسند ليك');
  const quote = quoteFor(row.id);
  const warranty = get('SELECT * FROM warranties WHERE order_id = ? ORDER BY id DESC LIMIT 1', [row.id]);
  if (kind === 'quote' && !quote) return bad(res, 404, 'مفيش عرض سعر على الطلب ده');
  if (kind === 'warranty' && !warranty) return bad(res, 404, 'مفيش ضمان على الطلب ده');
  const intake = intakeFor(row.id);
  if (kind === 'intake' && !intake) return bad(res, 404, 'لسه مفيش إيصال استلام محفوظ على الطلب ده');
  const html = printDoc.render(kind, {
    order: serializeOrder(row),
    quote, warranty,
    intake: intakeView(intake, { signature: true }),
    money: orderBalance(row.id, quote),
    settings: settingsMap(),
    service: get('SELECT * FROM service_types WHERE id = ?', [row.service_type_id]),
  });
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(html);
});

/* ------------------------------------------------------------ static + spa */
app.get('/api/health', (req, res) => res.json({ ok: true, time: iso() }));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', setHeaders: (res, p) => {
  if (p.endsWith('sw.js') || p.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
} }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', dotfiles: 'deny', index: false }));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') return bad(res, 413, 'أقصى حجم للصورة 5 ميجا');
  if (err && err.message && /الصور المسموحة/.test(err.message)) return bad(res, 400, err.message);
  console.error('[error]', err && err.message);
  bad(res, 500, 'حصل خطأ في السيرفر، جرب تاني');
});

if (require.main === module) {
  // على استضافة قرصها مؤقت (خطة مجانية) القاعدة بتتمسح مع أي إعادة تشغيل.
  // لو لقيناها فاضية بنهيّئ الحسابات والإعدادات تلقائيًا بدل ما الموقع يفتح مقفول.
  try {
    const users = get('SELECT count(*) AS c FROM users');
    if (!users || users.c === 0) {
      console.log('[boot] قاعدة البيانات فاضية — بتهيئة الحسابات والإعدادات...');
      const r = require('node:child_process').spawnSync(
        process.execPath, [path.join(__dirname, 'src', 'seed.js')],
        { stdio: 'inherit', env: process.env });
      if (r.status !== 0) console.error('[boot] التهيئة التلقائية فشلت، الكود:', r.status);
    }
  } catch (e) {
    console.error('[boot] فشل فحص القاعدة:', e.message);
  }
  app.listen(PORT, HOST, () => {
    console.log(`Qasas شغال على http://localhost:${PORT}`);
    console.log('لوحة الإدارة: /#/admin  —  الفني: /#/tech');
  });
}
module.exports = app;
