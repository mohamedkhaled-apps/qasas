/* Qasas end-to-end test: exercises the real API over HTTP. */
const BASE = process.env.BASE || 'http://127.0.0.1:3000';

let pass = 0, fail = 0;
const results = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; results.push(`  ✅ ${name}`); }
  else { fail++; results.push(`  ❌ ${name} ${extra}`); }
}

class Client {
  constructor() { this.cookie = ''; }
  async req(path, { method = 'GET', body, form } = {}) {
    const headers = {};
    if (this.cookie) headers.cookie = this.cookie;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of setCookies) {
      const kv = c.split(';')[0];
      if (kv.startsWith('wc_session=')) this.cookie = kv;
    }
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  }
}

// 1x1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AF+3Z4AAAAASUVORK5CYII=', 'base64');
const pngForm = (fields) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append('photos', new Blob([PNG], { type: 'image/png' }), 'watch.png');
  return fd;
};

const stamp = String(Date.now()).slice(-7);
const customerPhone = '0109' + stamp;
const otherPhone = '0108' + stamp;

const run = async () => {
  const guest = new Client();
  const customer = new Client();
  const other = new Client();
  const admin = new Client();

  console.log('\n— كتالوج وخدمات —');
  const cat = await guest.req('/api/catalog');
  check('catalog loads 7 service types', cat.status === 200 && cat.data.serviceTypes.length === 7, `got ${cat.data.serviceTypes?.length}`);
  check('nine tracking stages exposed', cat.data.statuses.length === 9, `got ${cat.data.statuses?.length}`);

  console.log('\n— تسجيل حساب عميل —');
  const reg = await customer.req('/api/auth/register', { method: 'POST', body: { name: 'أحمد تجريبي', phone: customerPhone, password: 'Test@12345' } });
  check('customer registers', reg.status === 201 && reg.data.user.role === 'customer', JSON.stringify(reg.data));
  const badReg = await guest.req('/api/auth/register', { method: 'POST', body: { name: 'x', phone: '123', password: '1' } });
  check('invalid phone rejected', badReg.status === 400);

  const otherReg = await other.req('/api/auth/register', { method: 'POST', body: { name: 'عميل تاني', phone: otherPhone, password: 'Test@12345' } });
  check('second customer registers', otherReg.status === 201);

  console.log('\n— تقدير السعر —');
  const est = await guest.req('/api/estimate', { method: 'POST', body: { service_type_id: cat.data.serviceTypes.find((s) => s.code === 'movement').id, brand: 'Rolex', watch_type: 'male' } });
  check('estimate returns a range', est.status === 200 && est.data.max > est.data.min && est.data.premium === true, JSON.stringify(est.data).slice(0, 120));

  console.log('\n— إنشاء طلب صيانة بصورة —');
  const st = cat.data.serviceTypes.find((s) => s.code === 'battery');
  const orderRes = await customer.req('/api/orders', { method: 'POST', form: pngForm({
    service_type_id: String(st.id), watch_type: 'male', brand: 'Casio', model: 'Edifice',
    problem: 'battery', description: 'الساعة واقفة ومحتاجة بطارية جديدة', pickup_method: 'home',
    address_text: 'الإسكندرية، سموحة، شارع فوزي معاذ، عمارة 12', contact_phone: customerPhone,
  }) });
  check('order created with photo', orderRes.status === 201 && orderRes.data.order.photos.length === 1, JSON.stringify(orderRes.data).slice(0, 160));
  const orderId = orderRes.data.order?.id;
  check('order starts at "requested"', orderRes.data.order?.status === 'requested');

  const badOrder = await customer.req('/api/orders', { method: 'POST', form: pngForm({
    service_type_id: String(st.id), watch_type: 'male', brand: 'Casio', problem: 'battery',
    description: 'قصير', pickup_method: 'home', address_text: 'عنوان', contact_phone: customerPhone,
  }) });
  check('short description rejected (validation)', badOrder.status === 400);

  const anon = await guest.req('/api/orders', { method: 'POST', form: pngForm({}) });
  check('anonymous cannot create order (401)', anon.status === 401);

  const peek = await other.req(`/api/orders/${orderId}`);
  check('other customer cannot read the order (403)', peek.status === 403, `got ${peek.status}`);

  console.log('\n— لوحة الإدارة: دورة الطلب —');
  const adminLogin = await admin.req('/api/auth/login', { method: 'POST', body: { phone: '01000000001', password: process.env.ADMIN_PASSWORD || 'Admin@12345' } });
  check('admin logs in', adminLogin.status === 200 && adminLogin.data.user.role === 'admin', JSON.stringify(adminLogin.data));

  const forbidden = await customer.req('/api/admin/orders');
  check('customer blocked from admin API (403)', forbidden.status === 403);

  for (const status of ['confirmed', 'received', 'inspecting']) {
    const r = await admin.req(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status } });
    check(`status → ${status}`, r.status === 200 && r.data.order.status === status, JSON.stringify(r.data).slice(0, 120));
  }

  const earlyDeliver = await admin.req(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'delivered' } });
  check('cannot deliver without accepted quote (409)', earlyDeliver.status === 409, `got ${earlyDeliver.status}`);

  const quote = await admin.req(`/api/admin/orders/${orderId}/quote`, { method: 'POST', body: { labor_fee: 150, parts_sale: 90, parts_cost: 40, pickup_fee: 50, delivery_fee: 50, discount: 0, note: 'بطارية أصلية + تركيب' } });
  check('quote sent → awaiting_approval', quote.status === 201 && quote.data.order.status === 'awaiting_approval', JSON.stringify(quote.data).slice(0, 140));
  check('quote total computed server-side = 340', quote.data.order?.quote?.total === 340, String(quote.data.order?.quote?.total));

  const notifs = await customer.req('/api/notifications');
  check('customer got in-app notifications', notifs.status === 200 && notifs.data.notifications.length >= 2, `count=${notifs.data.notifications?.length}`);

  const decision = await customer.req(`/api/orders/${orderId}/quote-decision`, { method: 'POST', body: { decision: 'accept' } });
  check('customer accepts quote → repairing', decision.status === 200 && decision.data.order.status === 'repairing', JSON.stringify(decision.data).slice(0, 120));

  const report = await admin.req(`/api/admin/orders/${orderId}/report`, { method: 'POST', body: { diagnosis: 'البطارية تالفة والحركة سليمة', work_done: 'تغيير بطارية واختبار الدقة', parts_used: 'بطارية SR626 ×1' } });
  check('technician report saved', report.status === 201, JSON.stringify(report.data).slice(0, 120));

  await admin.req(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'repaired' } });
  await admin.req(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'out_for_delivery' } });

  const noWarranty = await admin.req(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'delivered' } });
  check('cannot deliver without warranty (409)', noWarranty.status === 409, `got ${noWarranty.status}`);

  const warranty = await admin.req(`/api/admin/orders/${orderId}/warranty`, { method: 'POST', body: { days: 180 } });
  check('warranty issued with number + dates', warranty.status === 201 && /^WC-W-/.test(warranty.data.warranty.warranty_no) && warranty.data.warranty.end_date > warranty.data.warranty.start_date, JSON.stringify(warranty.data).slice(0, 160));

  const delivered = await admin.req(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'delivered' } });
  check('order delivered', delivered.status === 200 && delivered.data.order.status === 'delivered', JSON.stringify(delivered.data).slice(0, 120));
  check('nine events recorded', delivered.data.order.events.length >= 9, `count=${delivered.data.order.events?.length}`);

  const warranties = await customer.req('/api/warranties');
  check('customer sees warranty', warranties.status === 200 && warranties.data.warranties.length === 1 && warranties.data.warranties[0].active === true);

  const ledger = await admin.req('/api/admin/ledger');
  const revenue = ledger.data.ledger.filter((l) => l.kind === 'revenue').reduce((a, l) => a + l.amount, 0);
  const expense = ledger.data.ledger.filter((l) => l.kind === 'expense').reduce((a, l) => a + l.amount, 0);
  check('finance recorded revenue from delivery', revenue >= 340, `revenue=${revenue}`);
  check('finance recorded parts cost as expense', expense >= 40, `expense=${expense}`);

  const reviewText = 'خدمة ممتازة ' + stamp;
  const review = await customer.req(`/api/orders/${orderId}/review`, { method: 'POST', body: { rating: 5, text: reviewText } });
  check('review submitted (pending moderation)', review.status === 201);
  const pubReviews = await guest.req('/api/reviews');
  check('unpublished review hidden from public list', pubReviews.data.reviews.every((r) => r.text !== reviewText));
  const adminReviews = await admin.req('/api/admin/reviews');
  const rid = adminReviews.data.reviews[0]?.id;
  const publish = await admin.req(`/api/admin/reviews/${rid}`, { method: 'PATCH', body: { status: 'published' } });
  check('admin publishes review', publish.status === 200);
  const pub2 = await guest.req('/api/reviews');
  check('published review now public', pub2.data.reviews.some((r) => r.text === reviewText));

  console.log('\n— رفض عرض السعر يلغي الطلب —');
  const o2 = await customer.req('/api/orders', { method: 'POST', form: pngForm({
    service_type_id: String(cat.data.serviceTypes.find((s) => s.code === 'glass').id), watch_type: 'female',
    brand: 'Casio', problem: 'glass', description: 'شرخ في الزجاج بعد خبطة', pickup_method: 'dropoff', contact_phone: customerPhone,
  }) });
  const o2id = o2.data.order.id;
  await admin.req(`/api/admin/orders/${o2id}`, { method: 'PATCH', body: { status: 'received' } });
  await admin.req(`/api/admin/orders/${o2id}/quote`, { method: 'POST', body: { labor_fee: 250, parts_sale: 220 } });
  const reject = await customer.req(`/api/orders/${o2id}/quote-decision`, { method: 'POST', body: { decision: 'reject' } });
  check('rejecting quote cancels the order', reject.status === 200 && reject.data.order.status === 'cancelled', JSON.stringify(reject.data).slice(0, 120));

  console.log('\n— بيع ساعة ومراجعة الإدارة —');
  const listing = await customer.req('/api/listings', { method: 'POST', form: pngForm({ brand: 'Seiko', model: '5 Sports', condition: 'good', asking_price: '4200', description: 'استعمال خفيف' }) });
  check('listing submitted as pending', listing.status === 201 && listing.data.listing.status === 'pending', JSON.stringify(listing.data).slice(0, 140));
  const lid = listing.data.listing.id;
  const publicBefore = await guest.req('/api/listings');
  check('pending listing not public', publicBefore.data.listings.every((l) => l.id !== lid));
  const approve = await admin.req(`/api/admin/listings/${lid}/review`, { method: 'POST', body: { status: 'approved' } });
  check('admin approves listing', approve.status === 200 && approve.data.listing.status === 'approved');
  const publicAfter = await guest.req('/api/listings');
  check('approved listing is public', publicAfter.data.listings.some((l) => l.id === lid));
  const inquiry = await other.req(`/api/listings/${lid}/inquiry`, { method: 'POST', body: { name: 'مشتري', phone: otherPhone, note: 'مهتم' } });
  check('buyer can send inquiry', inquiry.status === 201);
  const sold = await admin.req(`/api/admin/listings/${lid}/review`, { method: 'POST', body: { status: 'sold' } });
  check('marking sold records commission', sold.status === 200);
  const ledger2 = await admin.req('/api/admin/ledger');
  check('commission entry exists', ledger2.data.ledger.some((l) => l.category === 'commission' && l.amount === 420));

  console.log('\n— المتجر: إضافة ساعة وطلب شراء —');
  const item = await admin.req('/api/admin/shop', { method: 'POST', form: pngForm({ brand: 'Orient', model: 'Bambino', ref_no: 'RA-AC0M', condition: 'new', price: '6200', description: 'جديدة بالكرتونة' }) });
  check('admin adds shop item', item.status === 201 && item.data.item.photos.length === 1, JSON.stringify(item.data).slice(0, 140));
  const shop = await guest.req('/api/shop');
  check('shop item visible publicly', shop.data.items.some((i) => i.id === item.data.item.id));
  const buy = await customer.req(`/api/shop/${item.data.item.id}/buy-request`, { method: 'POST', body: { name: 'أحمد', phone: customerPhone, note: 'عايز أشوفها' } });
  check('buy request created', buy.status === 201);
  const buyReqs = await admin.req('/api/admin/buy-requests');
  check('admin sees buy request', buyReqs.data.requests.length >= 1);

  console.log('\n— الفني —');
  const tech = new Client();
  const techLogin = await tech.req('/api/auth/login', { method: 'POST', body: { phone: '01000000002', password: process.env.TECH_PASSWORD || 'Tech@12345' } });
  check('technician logs in', techLogin.status === 200 && techLogin.data.user.role === 'technician');
  const techList = await admin.req('/api/admin/technicians');
  const techId = techList.data.technicians[0].id;
  await admin.req(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { technician_id: techId } });
  const techOrders = await tech.req('/api/orders');
  check('technician sees the order assigned to them', techOrders.status === 200 && techOrders.data.orders.some((o) => o.id === orderId), `count=${techOrders.data.orders?.length}`);
  check('technician only sees own queue', techOrders.data.orders.every((o) => o.technician_name === techList.data.technicians[0].name), JSON.stringify(techOrders.data.orders.map((o) => o.technician_name)));
  const techPeek = await tech.req(`/api/orders/${o2id}`);
  check('technician blocked from unassigned order (403)', techPeek.status === 403, `got ${techPeek.status}`);
  const techAdmin = await tech.req('/api/admin/orders');
  check('technician blocked from admin API', techAdmin.status === 403);

  console.log('\n— الأمان —');
  const weakLogin = await guest.req('/api/auth/login', { method: 'POST', body: { phone: '01000000001', password: 'wrong' } });
  check('wrong password rejected', weakLogin.status === 401);
  for (const path of ['/uploads/..%2fdata%2fqasas.db', '/uploads/%2e%2e/data/qasas.db', '/data/qasas.db']) {
    const r = await fetch(BASE + path);
    const body = await r.text();
    check(`no db leak via ${path}`, !body.includes('SQLite format'), `status=${r.status}`);
  }
  const bigUpload = await customer.req('/api/orders', { method: 'POST', form: (() => {
    const fd = new FormData();
    fd.append('service_type_id', String(st.id)); fd.append('watch_type', 'male'); fd.append('brand', 'X');
    fd.append('problem', 'battery'); fd.append('description', 'وصف طويل بما يكفي للاختبار'); fd.append('pickup_method', 'home');
    fd.append('address_text', 'عنوان تجريبي طويل'); fd.append('contact_phone', customerPhone);
    fd.append('photos', new Blob([Buffer.alloc(6 * 1024 * 1024)], { type: 'image/png' }), 'big.png');
    return fd;
  })() });
  check('oversized image rejected', bigUpload.status === 413 || bigUpload.status === 400, `got ${bigUpload.status}`);
  const fakeImage = await customer.req('/api/orders', { method: 'POST', form: (() => {
    const fd = new FormData();
    fd.append('service_type_id', String(st.id)); fd.append('watch_type', 'male'); fd.append('brand', 'X');
    fd.append('problem', 'battery'); fd.append('description', 'وصف طويل بما يكفي للاختبار'); fd.append('pickup_method', 'home');
    fd.append('address_text', 'عنوان تجريبي طويل'); fd.append('contact_phone', customerPhone);
    fd.append('photos', new Blob([Buffer.from('not an image at all')], { type: 'image/png' }), 'fake.png');
    return fd;
  })() });
  check('non-image disguised as png rejected', fakeImage.status === 400, `got ${fakeImage.status}`);

  console.log('\n' + '─'.repeat(52));
  console.log(results.join('\n'));
  console.log('─'.repeat(52));
  console.log(`النتيجة: ${pass} نجح · ${fail} فشل`);
  process.exit(fail ? 1 : 0);
};

run().catch((e) => { console.error('TEST CRASH', e); process.exit(1); });
