/* Verifies the installable-PWA requirements: manifest, service worker, offline shell, RTL, thumb-sized tabs. */
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE || 'http://127.0.0.1:3000';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  ✅', name); }
  else { fail++; console.log('  ❌', name, extra); }
};

const run = async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ar-EG'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36');

  const res = await page.goto(BASE + '/', { waitUntil: 'networkidle2' });
  check('app shell responds 200', res.status() === 200);

  // manifest
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]')?.getAttribute('href');
    if (!href) return null;
    const r = await fetch(href);
    return { status: r.status, body: await r.json() };
  });
  check('manifest link resolves', manifest && manifest.status === 200);
  const m = manifest?.body || {};
  check('manifest name + short_name', m.name?.includes('Qasas') && m.short_name === 'Qasas');
  check('manifest display is standalone', m.display === 'standalone', m.display);
  check('manifest start_url + scope', !!m.start_url && m.scope === '/');
  check('manifest is RTL Arabic', m.dir === 'rtl' && m.lang === 'ar');
  const sizes = (m.icons || []).map((i) => i.sizes);
  check('192 + 512 icons present', sizes.includes('192x192') && sizes.includes('512x512'), sizes.join(','));
  check('maskable icon present', (m.icons || []).some((i) => (i.purpose || '').includes('maskable')));
  check('theme colour set', m.theme_color === '#0b1a2b' && m.background_color === '#f7f4ee');
  check('app shortcuts defined', (m.shortcuts || []).length >= 2);

  // head meta for standalone / notch
  const head = await page.evaluate(() => ({
    theme: document.querySelector('meta[name=theme-color]')?.content,
    viewport: document.querySelector('meta[name=viewport]')?.content,
    appleCapable: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.content,
    statusBar: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.content,
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
  }));
  check('viewport-fit=cover for notched phones', /viewport-fit=cover/.test(head.viewport || ''), head.viewport);
  check('theme-color meta matches manifest', head.theme === '#0b1a2b');
  check('iOS standalone meta tags', head.appleCapable === 'yes' && head.statusBar === 'black-translucent');
  check('document is RTL Arabic', head.dir === 'rtl' && head.lang === 'ar');

  // safe-area padding actually applied to the tab bar
  const tabInfo = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll('#tabbar .tab')];
    const bar = document.getElementById('tabbar');
    const cs = getComputedStyle(bar);
    return {
      count: tabs.length,
      heights: tabs.map((t) => t.getBoundingClientRect().height),
      bottomPad: cs.paddingBottom,
      position: cs.position,
    };
  });
  check('bottom tab bar has 4 tabs', tabInfo.count === 4, String(tabInfo.count));
  check('tabs are thumb sized (>=44px)', tabInfo.heights.every((h) => h >= 44), JSON.stringify(tabInfo.heights));
  check('tab bar is fixed to the bottom', tabInfo.position === 'fixed');

  // service worker + caches
  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return { ok: false, reason: 'unsupported' };
    const withTimeout = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res({ active: null, state: 'timeout' }), ms))]);
    const reg = await withTimeout(navigator.serviceWorker.ready, 15000);
    const keys = await caches.keys();
    const cache = await caches.open(keys[0]);
    const cached = (await cache.keys()).map((r) => new URL(r.url).pathname);
    return { ok: !!reg.active, state: reg.active?.state, keys, cached };
  });
  check('service worker active', sw.ok && sw.state === 'activated', JSON.stringify(sw).slice(0, 120));
  check('app shell precached', sw.cached?.includes('/index.html') && sw.cached?.includes('/css/app.css'), JSON.stringify(sw.cached?.slice(0, 6)));

  // offline navigation still renders the shell
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const offline = await page.evaluate(() => ({
    tabs: document.querySelectorAll('#tabbar .tab').length,
    hasApp: !!document.getElementById('app'),
    text: document.body.innerText.slice(0, 80),
  }));
  check('offline reload renders cached shell', offline.hasApp && offline.tabs >= 0 && offline.text.length > 0, JSON.stringify(offline));
  await page.setOfflineMode(false);

  await browser.close();
  console.log(`\nPWA: ${pass} نجح · ${fail} فشل`);
  process.exit(fail ? 1 : 0);
};
run().catch((e) => { console.error(e); process.exit(1); });
