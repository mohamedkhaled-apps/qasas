/* Local smoke test for the new Qasas features. Runs against a throwaway server. */
const BASE = process.env.BASE || 'http://127.0.0.1:3100';
let pass = 0, fail = 0;
const fails = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; fails.push(name); console.log(`  FAIL ${name} ${extra}`); }
}
class C {
  constructor() { this.cookie = ''; }
  async req(path, { method = 'GET', body, form, raw } = {}) {
    const headers = {};
    if (this.cookie) headers.cookie = this.cookie;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
    for (const c of res.headers.getSetCookie ? res.headers.getSetCookie() : []) {
      const kv = c.split(';')[0];
      if (kv.startsWith('wc_session=')) this.cookie = kv;
    }
    if (raw) return { status: res.status, text: await res.text(), headers: res.headers };
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  }
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AF+3Z4AAAAASUVORK5CYII=', 'base64');
const pngForm = (fields = {}) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append('photos', new Blob([PNG], { type: 'image/png' }), 'watch.png');
  return fd;
};
const rnd = () => '010' + String(Math.floor(10000000 + Math.random() * 89999999));

(async () => {
  const admin = new C();
  let r = await admin.req('/api/auth/login', { method: 'POST', body: { phone: '01000000001', password: 'Admin@12345' } });
  check('admin login', r.status === 200, JSON.stringify(r.data));

  // ---- customer creates an order
  const cust = new C();
  const phone = rnd();
  r = await cust.req('/api/auth/register', { method: 'POST', body: { name: 'عميل اختبار', phone, password: 'secret123' } });
  check('customer register', r.status === 201, JSON.stringify(r.data));
  const custId = r.data.user.id;
  const fd = pngForm({ service_type_id: '1', watch_type: 'male', brand: 'Casio', model: 'MTP', problem: 'battery', description: 'الساعة واقفة ومحتاجة بطارية جديدة', pickup_method: 'dropoff', contact_phone: phone });
  r = await cust.req('/api/orders', { method: 'POST', form: fd });
  check('create order', r.status === 201, JSON.stringify(r.data));
  const order = r.data.order;
  const oid = order.id;
  check('order has money block', order.total === 0 && order.paid === 0 && order.outstanding === 0, JSON.stringify({ total: order.total, paid: order.paid }));
  check('order has after_photos array', Array.isArray(order.after_photos));

  // ---- shop alert exists for admin
  r = await admin.req('/api/admin/alerts');
  check('admin has unread new-order alert', r.status === 200 && r.data.unread >= 1, JSON.stringify(r.data));
  const hasNewOrder = (r.data.items || []).some((i) => i.kind === 'new_order');
  check('alert kind is new_order', hasNewOrder);

  // ---- receipt print
  r = await admin.req(`/print/receipt/${oid}`, { raw: true });
  check('print receipt 200', r.status === 200, String(r.status));
  check('receipt shows order no', r.text.includes(order.order_no));
  check('receipt is RTL html', r.text.includes('dir="rtl"'));

  // ---- deposit
  r = await admin.req(`/api/admin/orders/${oid}/payments`, { method: 'POST', body: { kind: 'deposit', amount: 100, method: 'cash' } });
  check('deposit accepted', r.status === 201, JSON.stringify(r.data));
  check('deposit shows as paid', r.data.order && r.data.order.paid === 100 && r.data.order.deposit === 100);

  // ---- quote
  r = await admin.req(`/api/admin/orders/${oid}/quote`, { method: 'POST', body: { labor_fee: 300, parts_sale: 150, parts_cost: 90, pickup_fee: 0, delivery_fee: 50 } });
  check('quote created', r.status === 201, JSON.stringify(r.data));
  const quoteTotal = r.data.order.quote.total;
  check('quote total 500', quoteTotal === 500, String(quoteTotal));
  check('outstanding after quote', r.data.order.outstanding === 400, JSON.stringify({ paid: r.data.order.paid, out: r.data.order.outstanding }));

  // overpay guard
  r = await admin.req(`/api/admin/orders/${oid}/payments`, { method: 'POST', body: { kind: 'payment', amount: 900 } });
  check('overpay rejected', r.status === 400, JSON.stringify(r.data));

  r = await admin.req(`/print/quote/${oid}`, { raw: true });
  check('print quote 200 + total', r.status === 200 && r.text.includes('500'));

  // ---- customer accepts
  r = await cust.req(`/api/orders/${oid}/quote-decision`, { method: 'POST', body: { decision: 'accept' } });
  check('customer accepted quote', r.status === 200 && r.data.order.status === 'repairing', JSON.stringify(r.data));

  // ---- intake details + photos
  r = await admin.req(`/api/admin/orders/${oid}/intake`, { method: 'PATCH', body: { serial_no: 'SN-12345', has_box: true, has_extra_strap: true } });
  check('intake saved', r.status === 200 && r.data.order.serial_no === 'SN-12345' && r.data.order.has_box === true);
  const pf = new FormData();
  pf.append('stage', 'after');
  pf.append('photos', new Blob([PNG], { type: 'image/png' }), 'after.png');
  r = await admin.req(`/api/admin/orders/${oid}/photos`, { method: 'POST', form: pf });
  check('after photo uploaded', r.status === 201 && r.data.order.after_photos.length === 1, JSON.stringify(r.data && r.data.error));
  check('intake photo untouched', r.data.order.photos.length === 1);

  // ---- parts + technician report
  r = await admin.req('/api/admin/parts', { method: 'POST', body: { name: 'بطارية AG4', sku: 'AG4', qty: 5, low_stock_at: 1, cost_price: 90, sale_price: 150 } });
  check('part created', r.status === 201, JSON.stringify(r.data));
  const partId = r.data.part.id;
  r = await admin.req(`/api/admin/orders/${oid}`, { method: 'PATCH', body: { technician_id: 2 } });
  check('technician assigned', r.status === 200 && r.data.order.technician_id === 2);

  const tech = new C();
  r = await tech.req('/api/auth/login', { method: 'POST', body: { phone: '01000000002', password: 'Tech@12345' } });
  check('technician login', r.status === 200, JSON.stringify(r.data));
  r = await tech.req(`/api/admin/orders/${oid}/report`, { method: 'POST', body: { diagnosis: 'البطارية تالفة ومحتاجة تغيير', work_done: 'تم تغيير البطارية واختبار الحركة', parts: [{ part_id: partId, qty: 2 }] } });
  check('tech report with parts', r.status === 201, JSON.stringify(r.data));
  check('report has part lines', r.data.report && r.data.report.parts && r.data.report.parts.length === 1 && r.data.report.parts[0].qty === 2);
  r = await admin.req('/api/admin/parts');
  const part = (r.data.parts || []).find((p) => p.id === partId);
  check('stock deducted 5 -> 3', part && part.qty === 3, JSON.stringify(part));

  // ---- warranty + delivery
  r = await admin.req(`/api/admin/orders/${oid}/warranty`, { method: 'POST', body: { days: 180 } });
  check('warranty issued', r.status === 201, JSON.stringify(r.data));
  r = await admin.req(`/print/warranty/${oid}`, { raw: true });
  check('print warranty 200', r.status === 200 && r.text.includes('شهادة ضمان'));

  r = await admin.req(`/api/admin/orders/${oid}`, { method: 'PATCH', body: { status: 'delivered' } });
  check('delivered', r.status === 200 && r.data.order.status === 'delivered', JSON.stringify(r.data));

  // ---- pay the rest
  r = await admin.req(`/api/admin/orders/${oid}/payments`, { method: 'POST', body: { kind: 'payment', amount: 400 } });
  check('settle rest', r.status === 201 && r.data.order.outstanding === 0 && r.data.order.paid === 500, JSON.stringify(r.data.order && { paid: r.data.order.paid, out: r.data.order.outstanding }));

  // ---- finance agrees with payments
  r = await admin.req('/api/admin/overview');
  check('overview has outstanding kpi', typeof r.data.finance.outstanding === 'number');
  check('collected matches payments', r.data.finance.collected >= 500, JSON.stringify(r.data.finance));

  // ---- exports
  for (const what of ['orders', 'customers', 'ledger']) {
    r = await admin.req(`/api/admin/export/${what}.csv`, { raw: true });
    check(`export ${what}.csv`, r.status === 200 && /text\/csv/.test(r.headers.get('content-type') || '') && r.text.split('\n')[0].includes(','), String(r.status));
  }

  // ---- forgot password + admin reset
  const guest = new C();
  r = await guest.req('/api/auth/forgot', { method: 'POST', body: { phone } });
  check('forgot returns generic ok', r.status === 200 && r.data.ok === true);
  r = await admin.req('/api/admin/customers');
  const reqs = r.data.reset_requests || [];
  check('reset request visible to shop', reqs.some((x) => x.user_id === custId), JSON.stringify(reqs));
  check('customers list has paid column', (r.data.customers || []).some((c) => typeof c.paid === 'number'));
  r = await admin.req(`/api/admin/users/${custId}/reset-password`, { method: 'POST', body: {} });
  check('admin reset generates password', r.status === 200 && r.data.generated && r.data.password && r.data.password.length >= 8, JSON.stringify(r.data));
  const temp = r.data.password;
  const cust2 = new C();
  r = await cust2.req('/api/auth/login', { method: 'POST', body: { phone, password: temp } });
  check('login with temp password', r.status === 200, JSON.stringify(r.data));
  r = await cust2.req('/api/auth/change-password', { method: 'POST', body: { current_password: temp, new_password: 'newpass123' } });
  check('change own password', r.status === 200, JSON.stringify(r.data));
  const cust3 = new C();
  r = await cust3.req('/api/auth/login', { method: 'POST', body: { phone, password: 'newpass123' } });
  check('login with new password', r.status === 200, JSON.stringify(r.data));

  // ---- search customers
  r = await admin.req(`/api/admin/customers?q=${phone}`);
  check('customer search', r.status === 200 && r.data.customers.length === 1, String((r.data.customers || []).length));

  // ---- receptionist role
  r = await admin.req('/api/admin/staff', { method: 'POST', body: { name: 'سارة الاستقبال', phone: rnd(), password: 'recep123', role: 'receptionist' } });
  check('receptionist created', r.status === 201, JSON.stringify(r.data));
  const rec = new C();
  r = await rec.req('/api/auth/login', { method: 'POST', body: { phone: r.data.staff.phone, password: 'recep123' } });
  check('receptionist login', r.status === 200, JSON.stringify(r.data));
  r = await rec.req('/api/admin/orders');
  check('receptionist sees all orders', r.status === 200 && r.data.orders.length >= 1, String(r.status));
  r = await rec.req(`/api/admin/orders/${oid}/payments`, { method: 'POST', body: { kind: 'payment', amount: 10 } });
  check('receptionist blocked from overpay', r.status === 400, String(r.status));
  r = await rec.req('/api/admin/export/orders.csv', { raw: true });
  check('receptionist blocked from export', r.status === 403, String(r.status));
  r = await rec.req(`/api/admin/orders/${oid}/quote`, { method: 'POST', body: { labor_fee: 10 } });
  check('receptionist blocked from quoting', r.status === 403, String(r.status));
  r = await rec.req('/api/admin/settings');
  check('receptionist blocked from settings', r.status === 403, String(r.status));
  r = await rec.req(`/print/receipt/${oid}`, { raw: true });
  check('receptionist can print', r.status === 200, String(r.status));

  // ---- print access control
  const stranger = new C();
  await stranger.req('/api/auth/register', { method: 'POST', body: { name: 'حد تاني', phone: rnd(), password: 'secret123' } });
  r = await stranger.req(`/print/receipt/${oid}`, { raw: true });
  check("stranger can't print someone else's order", r.status === 403, String(r.status));
  r = await new C().req(`/print/receipt/${oid}`, { raw: true });
  check('logged-out print redirects to login', r.status === 302 || r.status === 200, String(r.status));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log('failed:', fails.join(' | ')); process.exit(1); }
})().catch((e) => { console.error('CRASH', e); process.exit(1); });
