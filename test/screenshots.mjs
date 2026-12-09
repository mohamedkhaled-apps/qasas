/* Renders real screenshots of the running app into /downloads/qasas/screenshots. */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const OUT = process.env.OUT || new URL('../screenshots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

async function login(phone, password) {
  const res = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone, password }),
  });
  if (!res.ok) throw new Error('login failed ' + res.status);
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('wc_session=')).split(';')[0];
  const [name, value] = cookie.split('=');
  return { name, value, domain: '127.0.0.1', path: '/' };
}

async function apiGet(path, cookie) {
  const res = await fetch(BASE + path, { headers: { cookie: `${cookie.name}=${cookie.value}` } });
  return res.json();
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const run = async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1', '--font-render-hinting=none', '--lang=ar-EG'],
  });

  const phone = async (cookie) => {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    if (cookie) await page.setCookie(cookie);
    page.on('console', (m) => { if (m.type() === 'error') console.log('  [browser error]', m.text()); });
    page.on('pageerror', (e) => console.log('  [page error]', e.message));
    return page;
  };
  const shot = async (page, name) => {
    await wait(450);
    await page.screenshot({ path: `${OUT}${name}.png` });
    console.log('  ✓', name + '.png');
  };
  const go = async (page, hash) => {
    await page.goto(`${BASE}/${hash}`, { waitUntil: 'networkidle2' });
    await page.evaluate(() => document.fonts.ready);
    await wait(500);
  };

  console.log('— شاشات العميل —');
  const customer = await login('01000000003', 'Demo@12345');
  const orders = await apiGet('/api/orders', customer);
  const awaiting = orders.orders.find((o) => o.status === 'awaiting_approval');
  const delivered = orders.orders.find((o) => o.status === 'delivered');

  let p = await phone(customer);
  await go(p, '#/');
  await shot(p, '01-client-home');
  // dismiss the add-to-home-screen prompt so it does not cover the screens below
  await p.evaluate(() => document.querySelector('[data-act="install-dismiss"]')?.click());
  await wait(250);

  await go(p, '#/estimate');
  await p.evaluate(() => {
    const groups = document.querySelectorAll('.field .chips');
    groups[0]?.querySelectorAll('.chip')[3]?.click();
    setTimeout(() => groups[1]?.querySelectorAll('.chip')[0]?.click(), 60);
  });
  await wait(900);
  await shot(p, '02-client-estimate');

  await go(p, '#/request');
  await p.evaluate(() => {
    document.querySelectorAll('.chips')[0]?.querySelectorAll('.chip')[2]?.click();
  });
  await wait(400);
  await p.evaluate(() => {
    const chips = document.querySelectorAll('.chips');
    chips[1]?.querySelectorAll('.chip')[0]?.click();
  });
  await wait(400);
  await p.type('#brand-input', 'Seiko');
  await wait(900);
  await shot(p, '03-client-request');

  if (awaiting) {
    await go(p, `#/orders/${awaiting.id}`);
    await shot(p, '04-client-order-quote');
  }
  if (delivered) {
    await go(p, `#/orders/${delivered.id}`);
    await shot(p, '05-client-order-tracking');
  }
  await go(p, '#/sell');
  await shot(p, '06-client-sell');
  await go(p, '#/shop');
  await shot(p, '07-client-shop');
  await go(p, '#/account');
  await shot(p, '08-client-account');

  const anon = await phone(null);
  await go(anon, '#/login');
  await shot(anon, '09-client-login');

  console.log('— لوحة الإدارة —');
  const admin = await login('01000000001', 'Admin@12345');
  const adminOrders = await apiGet('/api/admin/orders', admin);
  const liveOrder = adminOrders.orders.find((o) => o.status === 'awaiting_approval') || adminOrders.orders[0];

  const d = await browser.newPage();
  await d.setViewport({ width: 1440, height: 950, deviceScaleFactor: 1.5 });
  await d.setCookie(admin);
  d.on('pageerror', (e) => console.log('  [page error]', e.message));
  const shotD = async (name, fullPage = false) => { await wait(500); await d.screenshot({ path: `${OUT}${name}.png`, fullPage }); console.log('  ✓', name + '.png'); };

  await go(d, '#/admin');
  await shotD('10-admin-overview', true);
  await go(d, '#/admin/orders');
  await shotD('11-admin-orders');
  if (liveOrder) { await go(d, `#/admin/orders/${liveOrder.id}`); await shotD('12-admin-order-detail'); }
  await go(d, '#/admin/settings');
  await shotD('13-admin-warranty-settings');
  await go(d, '#/admin/finance');
  await shotD('14-admin-finance');
  await go(d, '#/admin/shop');
  await shotD('15-admin-shop');

  // narrow phone width: the console must stay readable on a phone
  const m = await browser.newPage();
  await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await m.setCookie(admin);
  await go(m, '#/admin');
  await wait(500);
  await m.screenshot({ path: `${OUT}16-admin-overview-phone.png`, fullPage: true });
  console.log('  ✓ 16-admin-overview-phone.png');

  await browser.close();
  console.log('\nتم حفظ الصور في', OUT);
};

run().catch((e) => { console.error(e); process.exit(1); });
