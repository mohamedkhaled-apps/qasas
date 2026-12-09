/* Visual + console-error check of the new screens against a local server. */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3100';
const OUT = '/downloads/qasas/screenshots';
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

async function cookieFor(phone, password) {
  const res = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone, password }),
  });
  if (!res.ok) throw new Error(`login failed for ${phone}: ${res.status} ${await res.text()}`);
  const raw = res.headers.getSetCookie().find((c) => c.startsWith('wc_session=')).split(';')[0];
  const [name, value] = raw.split('=');
  return { name, value, domain: '127.0.0.1', path: '/' };
}

async function apiGet(phone, password, path) {
  const res = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone, password }),
  });
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('wc_session=')).split(';')[0];
  const r = await fetch(BASE + path, { headers: { cookie } });
  return r.json();
}

const problems = [];
(async () => {
  const orders = await apiGet('01000000001', 'Admin@12345', '/api/admin/orders');
  const order = orders.orders.find((o) => o.quote && o.warranty) || orders.orders[0];
  if (!order) throw new Error('no orders');
  console.log('order', order.order_no, order.id, 'status', order.status);

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const shot = async (label, path, cookies, { full = true, waitFor = null, width = 430 } = {}) => {
    const page = await browser.newPage();
    await page.setViewport({ width, height: 900, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => problems.push(`${label}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`${label} console: ${m.text()}`); });
    if (cookies) await page.setCookie(cookies);
    await page.goto(BASE + path, { waitUntil: 'networkidle2' });
    if (waitFor) {
      try { await page.waitForFunction((txt) => document.body.innerText.includes(txt), { timeout: 8000 }, waitFor); }
      catch { problems.push(`${label}: missing text "${waitFor}"`); }
    }
    await new Promise((r) => setTimeout(r, 600));
    await page.screenshot({ path: `${OUT}/${label}.png`, fullPage: full });
    const text = await page.evaluate(() => document.body.innerText.slice(0, 300));
    await page.close();
    return text;
  };

  const admin = await cookieFor('01000000001', 'Admin@12345');
  const cust = await cookieFor('01000000003', 'Demo@12345');
  // A fresh order for the demo customer, so the customer screens have real content.
  const cRes = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone: '01000000003', password: 'Demo@12345' }),
  });
  const cCookie = cRes.headers.getSetCookie().find((c) => c.startsWith('wc_session=')).split(';')[0];
  const fd = new FormData();
  for (const [k, v] of Object.entries({ service_type_id: '2', watch_type: 'male', brand: 'Orient', model: 'Bambino', problem: 'glass', description: 'الزجاج متشقق ومحتاج تغيير', pickup_method: 'home', address_text: 'سموحة، شارع فوزي معاذ، عمارة 12', contact_phone: '01000000003' })) fd.append(k, v);
  const newOrder = await (await fetch(BASE + '/api/orders', { method: 'POST', headers: { cookie: cCookie }, body: fd })).json();
  const custOrder = newOrder.order.id;
  // Give it a quote + deposit so the customer sees the account block.
  const aRes = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '01000000001', password: 'Admin@12345' }) });
  const aCookie = aRes.headers.getSetCookie().find((c) => c.startsWith('wc_session=')).split(';')[0];
  await fetch(BASE + `/api/admin/orders/${custOrder}/quote`, { method: 'POST', headers: { cookie: aCookie, 'content-type': 'application/json' }, body: JSON.stringify({ labor_fee: 250, parts_sale: 200, parts_cost: 120, delivery_fee: 50 }) });
  await fetch(BASE + `/api/admin/orders/${custOrder}/payments`, { method: 'POST', headers: { cookie: aCookie, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'deposit', amount: 150 }) });

  await shot('new-admin-order', `/#/admin/orders/${order.id}`, admin, { waitFor: 'الفلوس على الطلب', width: 900 });
  await shot('new-admin-customers', '/#/admin/customers', admin, { waitFor: 'بحث بالاسم أو الموبايل', width: 900 });
  await shot('new-admin-staff', '/#/admin/technicians', admin, { waitFor: 'إضافة موظف', width: 900 });
  await shot('new-admin-finance', '/#/admin/finance', admin, { waitFor: 'تصدير للمحاسب', width: 900 });
  await shot('new-admin-overview', '/#/admin', admin, { waitFor: 'مستحق على العملاء', width: 900 });
  await shot('new-print-receipt', `/print/receipt/${order.id}`, admin, { waitFor: 'إيصال استلام ساعة', width: 820 });
  if (order.quote) await shot('new-print-quote', `/print/quote/${order.id}`, admin, { waitFor: 'عرض سعر', width: 820 });
  if (order.warranty) await shot('new-print-warranty', `/print/warranty/${order.id}`, admin, { waitFor: 'شهادة ضمان', width: 820 });
  await shot('new-customer-order', `/#/orders/${custOrder}`, cust, { waitFor: 'أوراق الطلب' });
  await shot('new-login', '/#/login', null, { waitFor: 'نسيت الباسورد؟' });

  await browser.close();
  console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'no page errors');
})().catch((e) => { console.error('CRASH', e); process.exit(1); });
