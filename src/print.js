'use strict';
/* Printable shop documents: intake receipt, price quote, warranty card.
   Plain server-rendered HTML with a print stylesheet, so any phone browser can
   print it or save it as a PDF without a PDF library. */

const { STATUS_AR } = require('./db');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `${new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0))} ج.م`;
const day = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
};

function page({ title, body }) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="stylesheet" href="/css/print.css?v=10">
</head>
<body>
<div class="toolbar">
  <button class="btn" data-print>طباعة / حفظ PDF</button>
  <button class="btn ghost" data-back>رجوع</button>
</div>
<main class="doc">${body}</main>
<script src="/js/print.js?v=10" defer></script>
</body>
</html>`;
}

function header(settings, docTitle, docNo, docDate) {
  return `
  <header class="doc-head">
    <div class="shop">
      <img src="/img/logo.svg" alt="" width="46" height="46">
      <div>
        <div class="shop-name">${esc(settings.shop_name || 'Qasas')}</div>
        <div class="shop-meta">صيانة وبيع وشراء ساعات · ${esc(settings.city || '')}</div>
        <div class="shop-meta">تليفون: ${esc(settings.shop_phone || '')}</div>
      </div>
    </div>
    <div class="doc-id">
      <div class="doc-title">${esc(docTitle)}</div>
      <div class="doc-no">${esc(docNo)}</div>
      <div class="shop-meta">${esc(day(docDate))}</div>
    </div>
  </header>`;
}

const WATCH_AR = { male: 'رجالي', female: 'حريمي', smart: 'ساعة ذكية', classic: 'كلاسيك' };

const row = (label, value) => (value === undefined || value === null || value === ''
  ? '' : `<div class="kv"><span>${esc(label)}</span><b>${esc(value)}</b></div>`);

function watchBlock(o) {
  return `
  <section class="block">
    <h2>بيانات الساعة</h2>
    <div class="grid2">
      ${row('الماركة', o.brand)}
      ${row('الموديل', o.model)}
      ${row('النوع', { male: 'رجالي', female: 'حريمي', smart: 'ساعة ذكية', classic: 'كلاسيك' }[o.watch_type] || o.watch_type)}
      ${row('الخدمة', o.service_name)}
      ${row('رقم السيريال', o.serial_no)}
      ${row('المشكلة', { battery: 'البطارية', glass: 'الزجاج', strap: 'السوار', movement: 'الماكينة/الحركة', water: 'دخول مياه', other: 'مشكلة تانية' }[o.problem] || o.problem)}
    </div>
    ${o.description ? `<div class="kv wide"><span>وصف العميل</span><b>${esc(o.description)}</b></div>` : ''}
  </section>`;
}

function signatureBlock(leftLabel, rightLabel) {
  return `
  <div class="signs">
    <div class="sign"><span>${esc(leftLabel)}</span><i></i></div>
    <div class="sign"><span>${esc(rightLabel)}</span><i></i></div>
  </div>`;
}

/* ------------------------------------------------------ إيصال استلام الساعة */
function receipt(ctx) {
  const { order: o, money: m, settings } = ctx;
  const deposit = (m.payments || []).filter((p) => p.kind === 'deposit').reduce((a, p) => a + p.amount, 0);
  return page({
    title: `إيصال استلام ${o.order_no}`,
    body: `
    ${header(settings, 'إيصال استلام ساعة', o.order_no, o.created_at)}
    <section class="block">
      <h2>بيانات العميل</h2>
      <div class="grid2">
        ${row('الاسم', o.customer_name)}
        ${row('الموبايل', o.contact_phone || o.customer_phone)}
        ${row('طريقة الاستلام', o.pickup_method === 'home' ? 'استلام من البيت' : 'تسليم في الفرع')}
        ${row('الحالة', STATUS_AR[o.status] || o.status)}
      </div>
      ${o.address_text ? `<div class="kv wide"><span>العنوان</span><b>${esc(o.address_text)}</b></div>` : ''}
    </section>
    ${watchBlock(o)}
    <section class="block">
      <h2>الملحقات المستلمة</h2>
      <div class="grid2">
        ${row('العلبة', o.has_box ? 'معاه علبة' : 'من غير علبة')}
        ${row('سوار إضافي', o.has_extra_strap ? 'معاه سوار إضافي' : 'من غير سوار إضافي')}
        ${row('صور الساعة', `${(o.photos || []).length} صورة وقت الاستلام`)}
      </div>
    </section>
    <section class="block">
      <h2>التقدير المبدئي</h2>
      <div class="kv wide"><span>نطاق السعر</span><b>${money(o.estimate_min)} إلى ${money(o.estimate_max)}</b></div>
      ${deposit ? `<div class="kv wide paid"><span>مدفوع مقدمًا</span><b>${money(deposit)}</b></div>` : ''}
      <p class="note">النطاق ده تقدير مبدئي بس. بعد الفحص بيتبعت للعميل عرض سعر على التطبيق، والشغل مبيبدأش غير بعد موافقته.</p>
    </section>
    ${signatureBlock('توقيع العميل', 'توقيع الورشة')}
    <footer class="doc-foot">
      <span>متابعة الطلب من التطبيق: رقم الطلب ${esc(o.order_no)}</span>
      <span>${esc(settings.shop_name || '')} · ${esc(settings.shop_phone || '')}</span>
    </footer>`,
  });
}

/* ---------------------------------------------------------------- عرض سعر */
function quote(ctx) {
  const { order: o, quote: q, settings, service } = ctx;
  const lines = [
    ['أجرة الإصلاح', q.labor_fee],
    ['قطع الغيار', q.parts_sale],
    ['استلام من البيت', q.pickup_fee],
    ['تسليم', q.delivery_fee],
    ['خصم', q.discount ? -q.discount : 0],
  ].filter(([, v]) => Number(v));
  return page({
    title: `عرض سعر ${o.order_no}`,
    body: `
    ${header(settings, 'عرض سعر', o.order_no, q.created_at)}
    <section class="block">
      <h2>العميل</h2>
      <div class="grid2">
        ${row('الاسم', o.customer_name)}
        ${row('الموبايل', o.contact_phone || o.customer_phone)}
      </div>
    </section>
    ${watchBlock(o)}
    <section class="block">
      <h2>تفاصيل السعر</h2>
      <table class="items">
        <thead><tr><th>البند</th><th class="amt">المبلغ</th></tr></thead>
        <tbody>
          ${lines.map(([label, v]) => `<tr><td>${esc(label)}</td><td class="amt">${money(v)}</td></tr>`).join('')}
        </tbody>
        <tfoot><tr><td>الإجمالي</td><td class="amt total">${money(q.total)}</td></tr></tfoot>
      </table>
      ${q.note ? `<p class="note">${esc(q.note)}</p>` : ''}
      ${service && service.warranty_days ? `<p class="note">الضمان بعد الإصلاح: ${esc(String(service.warranty_days))} يوم على الشغل والقطع المستبدلة.</p>` : ''}
      <p class="note">العرض ساري ٧ أيام من تاريخه. الموافقة بتتم من التطبيق على صفحة الطلب، والشغل مبيبدأش غير بعد الموافقة.</p>
    </section>
    ${signatureBlock('توقيع العميل بالموافقة', 'توقيع الورشة')}
    <footer class="doc-foot">
      <span>حالة العرض: ${q.status === 'accepted' ? 'تمت الموافقة' : q.status === 'rejected' ? 'مرفوض' : 'في انتظار الموافقة'}</span>
      <span>${esc(settings.shop_name || '')} · ${esc(settings.shop_phone || '')}</span>
    </footer>`,
  });
}

/* ------------------------------------------------------------- كارت الضمان */
function warranty(ctx) {
  const { order: o, warranty: w, settings, service } = ctx;
  const days = Math.max(0, Math.round((new Date(w.end_date) - new Date(w.start_date)) / 864e5));
  return page({
    title: `ضمان ${w.warranty_no}`,
    body: `
    ${header(settings, 'شهادة ضمان', w.warranty_no, w.created_at)}
    <section class="block">
      <h2>بيانات الضمان</h2>
      <div class="grid2">
        ${row('رقم الضمان', w.warranty_no)}
        ${row('رقم الطلب', o.order_no)}
        ${row('العميل', o.customer_name)}
        ${row('الموبايل', o.contact_phone || o.customer_phone)}
        ${row('من', day(w.start_date))}
        ${row('إلى', day(w.end_date))}
        ${row('المدة', `${days} يوم`)}
        ${row('الخدمة', (service && service.name_ar) || o.service_name)}
      </div>
    </section>
    ${watchBlock(o)}
    <section class="block">
      <h2>شروط الضمان</h2>
      <p class="terms">${esc(w.terms || 'الضمان يغطي شغل الصيانة والقطع المستبدلة فقط.')}</p>
    </section>
    ${signatureBlock('توقيع الورشة', 'توقيع العميل بالاستلام')}
    <footer class="doc-foot">
      <span>احتفظ بالكارت ده، بيلزمك عند أي مطالبة بالضمان.</span>
      <span>${esc(settings.shop_name || '')} · ${esc(settings.shop_phone || '')}</span>
    </footer>`,
  });
}


/* ---------------------------------------- إيصال الاستلام (اللي اتحفظ) */
function intake(ctx) {
  const { order: o, intake: ir, settings } = ctx;
  const acc = (ir.accessories || []);
  const photos = ir.photos || [];
  return page({
    title: `إيصال استلام ${o.order_no}`,
    body: `
    ${header(settings, 'إيصال استلام ساعة', o.order_no, ir.created_at)}
    <section class="block">
      <h2>بيانات العميل</h2>
      <div class="grid2">
        ${row('الاسم', ir.customer_name || o.customer_name)}
        ${row('الموبايل', ir.customer_phone || o.contact_phone || o.customer_phone)}
        ${row('طريقة الاستلام', o.pickup_method === 'home' ? 'استلام من البيت' : 'تسليم في الفرع')}
        ${row('المستلم', ir.receiver_name)}
      </div>
      ${o.address_text ? `<div class="kv wide"><span>العنوان</span><b>${esc(o.address_text)}</b></div>` : ''}
    </section>
    <section class="block">
      <h2>بيانات الساعة</h2>
      <div class="grid2">
        ${row('الماركة', ir.brand || o.brand)}
        ${row('الموديل', ir.model || o.model)}
        ${row('النوع', WATCH_AR[ir.watch_type] || ir.watch_type)}
        ${row('الخدمة', ir.service_name || o.service_name)}
        ${row('رقم السيريال', ir.serial_no)}
      </div>
      ${ir.problem_notes ? `<div class="kv wide"><span>العيب كما وصفه العميل</span><b>${esc(ir.problem_notes)}</b></div>` : ''}
    </section>
    <section class="block">
      <h2>الملحقات وحالة الساعة</h2>
      <div class="kv wide"><span>الملحقات المستلمة</span><b>${acc.length ? acc.map(esc).join(' · ') : 'الساعة بس'}</b></div>
      ${ir.condition_notes ? `<div class="kv wide"><span>حالة الساعة وقت الاستلام</span><b>${esc(ir.condition_notes)}</b></div>` : ''}
      <div class="kv wide"><span>صور وقت الاستلام</span><b>${photos.length} صورة</b></div>
    </section>
    <section class="block">
      <h2>التقدير المبدئي</h2>
      <div class="kv wide"><span>نطاق السعر</span><b>${money(ir.estimate_min)} إلى ${money(ir.estimate_max)}</b></div>
      <p class="note">النطاق ده تقدير مبدئي وقت الاستلام. بعد الفحص بيتبعت للعميل عرض سعر على التطبيق، والشغل مبيبدأش غير بعد موافقته.</p>
    </section>
    ${photos.length ? `<section class="block"><h2>صور الساعة وقت الاستلام</h2><div class="doc-photos">${photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div></section>` : ''}
    <div class="signs">
      <div class="sign"><span>توقيع العميل</span>${ir.signature ? `<img class="sig" src="${esc(ir.signature)}" alt="">` : '<i></i>'}</div>
      <div class="sign"><span>توقيع المستلم</span><i></i></div>
    </div>
    <footer class="doc-foot">
      <span>متابعة الطلب من التطبيق: رقم الطلب ${esc(o.order_no)}</span>
      <span>${esc(settings.shop_name || '')} · ${esc(settings.shop_phone || '')}</span>
    </footer>`,
  });
}

const KINDS = { receipt, quote, warranty, intake };

function render(kind, ctx) {
  const fn = KINDS[kind];
  return fn ? fn(ctx) : null;
}

module.exports = { render, KINDS };
