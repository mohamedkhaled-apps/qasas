'use strict';
require('./env');
// Seeds the fixed configuration (service types, settings, admin + technician accounts)
// and, only when SEED_DEMO is not "0", clearly-labelled demo content (is_demo = 1).
const fs = require('fs');
const path = require('path');
const { all, get, run, tx, nowISO, setSetting, DEFAULT_SETTINGS, syncLegacyPayments } = require('./db');
const { hashPassword } = require('./auth');

const args = process.argv.slice(2);
if (args.includes('--reset')) {
  const dir = path.join(__dirname, '..', 'data');
  for (const f of fs.readdirSync(dir)) {
    if (f.startsWith('qasas.db')) fs.rmSync(path.join(dir, f), { force: true });
  }
  console.log('تم حذف قاعدة البيانات القديمة.');
  require('node:child_process').spawnSync(process.execPath, [__filename], { stdio: 'inherit' });
  process.exit(0);
}

const DEMO = process.env.SEED_DEMO !== '0';

const SERVICE_TYPES = [
  { code: 'battery', name_ar: 'تغيير بطارية', icon: 'battery', min: 150, max: 450, days: 180,
    desc: 'بطارية أصلية مناسبة لموديل ساعتك، مع اختبار للحركة بعد التركيب.',
    terms: 'الضمان يغطي البطارية نفسها فقط، ومش بيغطي تسريب ناتج عن دخول مياه أو كسر.' },
  { code: 'glass', name_ar: 'تغيير زجاج', icon: 'glass', min: 200, max: 700, days: 90,
    desc: 'زجاج سافير أو كريستال حسب الموديل، بتركيب محكم ضد البخار.',
    terms: 'الضمان يغطي إحكام التركيب والبخار من الداخل، ومش بيغطي الكسر أو الخدش بعد التسليم.' },
  { code: 'strap', name_ar: 'تغيير سوار', icon: 'strap', min: 100, max: 600, days: 60,
    desc: 'أساور جلد أو ستانلس أو مطاط، بمقاسات مختلفة.',
    terms: 'الضمان يغطي خياطة السوار والمشبك، ومش بيغطي تلف الجلد من الاستخدام العادي أو المياه.' },
  { code: 'movement', name_ar: 'صيانة ماكينة', icon: 'movement', min: 400, max: 2500, days: 180,
    desc: 'تفكيك وتنظيف وتزييت الماكينة، وضبط الدقة، وتغيير الأجزاء التالفة.',
    terms: 'الضمان يغطي دقة الحركة والأجزاء اللي غيرناها. مش بيغطي الصدمات أو المغناطيس أو دخول المياه بعد التسليم.' },
  { code: 'water', name_ar: 'معالجة دخول مياه', icon: 'water', min: 300, max: 1200, days: 90,
    desc: 'تنشيف كامل، تنظيف الصدأ، تغيير الجوانات، واختبار ضغط.',
    terms: 'الضمان يغطي إحكام الجوانات واختبار الضغط. الساعة اللي دخلها مياه بتبقى عرضة لصدأ لاحق، وده مش داخل الضمان.' },
  { code: 'cleaning', name_ar: 'تنظيف وتلميع', icon: 'clean', min: 150, max: 400, days: 30,
    desc: 'تنظيف الوش والسوار وتلميع العلبة، من غير فك الماكينة.',
    terms: 'الضمان يغطي جودة التنظيف لمدة 30 يوم. الخدوش العميقة مش بتتشال بالكامل.' },
  { code: 'full_service', name_ar: 'صيانة شاملة', icon: 'full', min: 600, max: 3000, days: 365,
    desc: 'صيانة كاملة: ماكينة + إحكام + تلميع + ضبط دقة، مع تقرير فني.',
    terms: 'ضمان سنة على شغل الصيانة والأجزاء المستبدلة. مش بيغطي الكسر أو الصدمات أو دخول المياه.' },
];

function seedConfig() {
  tx(() => {
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      if (!get('SELECT 1 FROM settings WHERE key = ?', [k])) setSetting(k, v);
    }
    for (const s of SERVICE_TYPES) {
      if (get('SELECT 1 FROM service_types WHERE code = ?', [s.code])) continue;
      run(`INSERT INTO service_types(code, name_ar, description, estimate_min, estimate_max, warranty_days, warranty_terms, icon)
           VALUES(?,?,?,?,?,?,?,?)`, [s.code, s.name_ar, s.desc, s.min, s.max, s.days, s.terms, s.icon]);
    }
    const accounts = [
      { phone: '01000000001', name: 'إدارة Qasas', role: 'admin',
        hash: process.env.ADMIN_PASSWORD_HASH || hashPassword(process.env.ADMIN_PASSWORD || 'Admin@12345') },
      { phone: '01000000002', name: 'محمود الفني', role: 'technician',
        hash: process.env.TECH_PASSWORD_HASH || hashPassword(process.env.TECH_PASSWORD || 'Tech@12345') },
    ];
    for (const a of accounts) {
      if (get('SELECT 1 FROM users WHERE phone = ?', [a.phone])) continue;
      run('INSERT INTO users(phone, name, password_hash, role, created_at) VALUES(?,?,?,?,?)',
        [a.phone, a.name, a.hash, a.role, nowISO()]);
    }
  });
}

function seedDemo() {
  const existing = get("SELECT 1 FROM users WHERE phone = '01000000003'");
  if (existing) { console.log('بيانات تجريبية موجودة بالفعل.'); return; }
  const { hashPassword: hp } = require('./auth');
  tx(() => {
    const uid = run('INSERT INTO users(phone, name, password_hash, role, is_demo, created_at) VALUES(?,?,?,?,1,?)',
      ['01000000003', 'عميل تجريبي', hp('Demo@12345'), 'customer', nowISO()]).lastInsertRowid;
    run('INSERT INTO addresses(user_id, label, governorate, city, area, street, building, floor, phone, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      [uid, 'البيت', 'الإسكندرية', 'الإسكندرية', 'سموحة', 'شارع فوزي معاذ', '12', '3', '01000000003', nowISO()]);
    const st = all('SELECT * FROM service_types');
    const byCode = Object.fromEntries(st.map(s => [s.code, s]));
    const tech = get("SELECT id FROM users WHERE role='technician' LIMIT 1");

    // Demo order 1: delivered, with quote + warranty.
    const o1 = run(`INSERT INTO orders(order_no, user_id, service_type_id, watch_type, brand, model, problem, description,
        pickup_method, address_text, contact_phone, estimate_min, estimate_max, status, technician_id, is_demo, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
      ['WC-DEMO-1001', uid, byCode.movement.id, 'male', 'Seiko', '5 Sports', 'movement',
       'الساعة بتتأخر حوالي 10 دقايق في اليوم.', 'home',
       'الإسكندرية، سموحة، شارع فوزي معاذ، عمارة 12، دور 3', '01000000003',
       400, 2500, 'delivered', tech ? tech.id : null, '2026-11-20T10:00:00.000Z', '2026-11-27T16:00:00.000Z']).lastInsertRowid;
    const q1 = run(`INSERT INTO quotes(order_id, labor_fee, parts_sale, parts_cost, pickup_fee, delivery_fee, discount, total, note, status, created_at, decided_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      [o1, 450, 180, 90, 50, 50, 0, 730, 'الماكينة محتاجة تنظيف وتزييت وتغيير جوز عجل.', 'accepted', '2026-11-22T09:00:00.000Z', '2026-11-22T12:00:00.000Z']);
    for (const s of ['requested', 'confirmed', 'received', 'inspecting', 'awaiting_approval', 'repairing', 'repaired', 'out_for_delivery', 'delivered']) {
      run('INSERT INTO order_events(order_id, status, note, actor_role, created_at) VALUES(?,?,?,?,?)',
        [o1, s, null, 'admin', '2026-11-2' + Math.min(9, 2 + ['requested','confirmed','received','inspecting','awaiting_approval','repairing','repaired','out_for_delivery','delivered'].indexOf(s)) + 'T10:00:00.000Z']);
    }
    run('INSERT INTO warranties(order_id, warranty_no, service_type_id, start_date, end_date, terms, created_at) VALUES(?,?,?,?,?,?,?)',
      [o1, 'WC-W-1001', byCode.movement.id, '2026-11-27', '2027-05-26', byCode.movement.warranty_terms, '2026-11-27T16:00:00.000Z']);
    const demoLedger = [
      ['revenue', 'labor', 450, 'أجرة إصلاح WC-DEMO-1001'],
      ['revenue', 'parts_sale', 180, 'قطع غيار WC-DEMO-1001'],
      ['revenue', 'fees', 100, 'استلام وتسليم WC-DEMO-1001'],
      ['expense', 'parts_cost', 90, 'تكلفة قطع WC-DEMO-1001'],
    ];
    for (const [kind, category, amount, note] of demoLedger) {
      run('INSERT INTO ledger(kind, category, amount, note, order_id, created_at) VALUES(?,?,?,?,?,?)',
        [kind, category, amount, note, o1, '2026-11-27T16:00:00.000Z']);
    }

    // Demo order 2: awaiting the customer's price approval.
    const o2 = run(`INSERT INTO orders(order_no, user_id, service_type_id, watch_type, brand, model, problem, description,
        pickup_method, address_text, contact_phone, estimate_min, estimate_max, status, is_demo, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
      ['WC-DEMO-1002', uid, byCode.glass.id, 'female', 'Casio', 'Sheen', 'glass',
       'شرخ في الزجاج بعد خبطة بسيطة.', 'dropoff', null, '01000000003',
       200, 700, 'awaiting_approval', '2026-12-06T09:30:00.000Z', '2026-12-07T11:00:00.000Z']).lastInsertRowid;
    for (const s of ['requested', 'confirmed', 'received', 'inspecting', 'awaiting_approval']) {
      run('INSERT INTO order_events(order_id, status, actor_role, created_at) VALUES(?,?,?,?)',
        [o2, s, 'admin', '2026-12-07T11:00:00.000Z']);
    }
    run(`INSERT INTO quotes(order_id, labor_fee, parts_sale, parts_cost, pickup_fee, delivery_fee, discount, total, note, status, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      [o2, 250, 220, 120, 0, 0, 0, 470, 'زجاج سافير أصلي للـCasio Sheen + تركيب.', 'pending', '2026-12-07T11:05:00.000Z']);
    run('INSERT INTO notifications(user_id, title, body, kind, link, created_at) VALUES(?,?,?,?,?,?)',
      [uid, 'عرض سعر جاهز للمراجعة', 'راجع عرض السعر للطلب WC-DEMO-1002 ووافق أو ارفض.', 'quote', '#/orders/' + o2, '2026-12-07T11:05:00.000Z']);

    // Demo shop items, clearly labelled in the UI.
    const items = [
      ['Seiko', 'Presage Cocktail Time', 'SRPB41', 'like_new', 14500, 'ساعة أوتوماتيك، علبة وأوراق، استعمال خفيف جداً.'],
      ['Casio', 'Edifice EFR-573', 'EFR-573D', 'good', 3800, 'كوارتز، سوار ستانلس، بطارية جديدة.'],
      ['Orient', 'Bambino Version 4', 'RA-AC0M', 'new', 6200, 'جديدة بالكرتونة، لم تُستخدم.'],
    ];
    for (const [brand, model, ref, cond, price, desc] of items) {
      run('INSERT INTO shop_items(brand, model, ref_no, condition, price, description, status, is_demo, created_at) VALUES(?,?,?,?,?,?,?,1,?)',
        [brand, model, ref, cond, price, desc, 'available', nowISO()]);
    }
    run('INSERT INTO parts(name, sku, qty, low_stock_at, cost_price, sale_price, created_at) VALUES(?,?,?,?,?,?,?)',
      ['بطارية SR626SW', 'BAT-SR626', 25, 5, 15, 45, nowISO()]);
    run('INSERT INTO parts(name, sku, qty, low_stock_at, cost_price, sale_price, created_at) VALUES(?,?,?,?,?,?,?)',
      ['زجاج سافير 30مم', 'GLS-SAP30', 4, 5, 90, 220, nowISO()]);
  });
  console.log('تم إدخال بيانات تجريبية معلَّمة (is_demo = 1).');
}

seedConfig();
if (DEMO) seedDemo();
// Demo orders are delivered with ledger rows from before payments existed.
syncLegacyPayments();
  console.log('جاهز: حساب الإدارة 01000000001 · الفني 01000000002 — الباسورد هو الافتراضي الموثّق أو اللي محدد في ADMIN_PASSWORD / ADMIN_PASSWORD_HASH.');
