/* Qasas client app — phone-first PWA, RTL, vanilla JS (no build step). */
(function () {
  'use strict';

  const WC = (window.WC = window.WC || {});
  WC.views = WC.views || {};
  WC.actions = WC.actions || {};
  WC.forms = WC.forms || {};
  WC.S = { user: null, catalog: null, unread: 0, orders: null, installEvent: null };

  /* --------------------------------------------------------------- utils */
  const app = document.getElementById('app');
  const tabbar = document.getElementById('tabbar');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => `${new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0))} ج.م`;
  const moneyRange = (a, b) => `من ${money(a)} لـ ${money(b)}`;
  const dateFmt = (iso, withTime) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const opt = { day: 'numeric', month: 'long' };
    if (withTime) { opt.hour = 'numeric'; opt.minute = '2-digit'; }
    return d.toLocaleString('ar-EG-u-nu-latn', opt);
  };
  const relTime = (iso) => {
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 60) return 'الآن';
    if (diff < 3600) return `من ${Math.floor(diff / 60)} دقيقة`;
    if (diff < 86400) return `من ${Math.floor(diff / 3600)} ساعة`;
    if (diff < 2592000) return `من ${Math.floor(diff / 86400)} يوم`;
    return dateFmt(iso);
  };

  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
    shop: '<path d="M3 7h18l-1.5 4.5a2.5 2.5 0 0 1-4.7.6 2.5 2.5 0 0 1-4.6 0 2.5 2.5 0 0 1-4.7-.6L3 7Z"/><path d="M5 12v9h14v-9"/>',
    orders: '<path d="M7 3h10a1 1 0 0 1 1 1v17l-6-3-6 3V4a1 1 0 0 1 1-1Z"/><path d="M9.5 8h5M9.5 12h5"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c1.6-3.6 4.2-5.2 7.5-5.2s5.9 1.6 7.5 5.2"/>',
    bell: '<path d="M18 15.5V11a6 6 0 1 0-12 0v4.5L4.5 18h15L18 15.5Z"/><path d="M10 21h4"/>',
    watch: '<circle cx="12" cy="12" r="5.2"/><path d="M12 9.6V12l1.8 1.2"/><path d="M9.5 7 10 3h4l.5 4M9.5 17l.5 4h4l.5-4"/>',
    tools: '<path d="M14.7 6.3a4 4 0 0 0 5 5L21 21H3l8.7-8.7a4 4 0 0 0 3-6Z"/>',
    tag: '<path d="M20 12.5 12.5 20 4 11.5V4h7.5L20 12.5Z"/><circle cx="8" cy="8" r="1.4"/>',
    cart: '<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2.5 3h2.2l2.4 11.5h11.6L21 7H6"/>',
    camera: '<path d="M4 8h3l1.6-2h6.8L17 8h3v11H4V8Z"/><circle cx="12" cy="13" r="3.2"/>',
    check: '<path d="M4.5 12.5 9.5 17.5 20 6.5"/>',
    chevron: '<path d="M14 6l-6 6 6 6"/>',
    back: '<path d="M10 6l6 6-6 6"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    shield: '<path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3Z"/><path d="M9 12l2 2 4-4"/>',
    truck: '<path d="M3 7h10v9H3z"/><path d="M13 10h4l3 3v3h-7z"/><circle cx="6.5" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    logout: '<path d="M15 4h4v16h-4"/><path d="M11 8l-4 4 4 4"/><path d="M7 12h9"/>',
    pin: '<path d="M12 21s6.5-5.5 6.5-10a6.5 6.5 0 1 0-13 0C5.5 15.5 12 21 12 21Z"/><circle cx="12" cy="11" r="2.4"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/>',
    star: '<path d="M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4L4.2 9.7l5.4-.8L12 4Z"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    wrench: '<path d="M15.5 3.5a5 5 0 0 0-6.6 6.1L3.5 15v5.5H9l5.4-5.4a5 5 0 0 0 6.1-6.6l-3 3-3-3 3-3Z"/>',
    money: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 10v4M17.5 10v4"/>',
    box: '<path d="M12 3l8 4v10l-8 4-8-4V7l8-4Z"/><path d="M4 7l8 4 8-4M12 11v10"/>',
    users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 20c1.3-3.2 3.4-4.7 6-4.7s4.7 1.5 6 4.7"/><path d="M16 5.5a3 3 0 0 1 0 6M17.5 20c-.3-2-1-3.5-2-4.5 3 .2 4.7 1.8 5.5 4.5"/>',
    chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-4M12.5 16V8M17 16v-6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.5 12H2.1M21.9 12h-2.4M6.4 6.4 4.7 4.7M19.3 19.3l-1.7-1.7M17.6 6.4l1.7-1.7M4.7 19.3l1.7-1.7"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5Z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5"/>',
    phone: '<path d="M7 3h10a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 17 21H7a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 7 3Z"/><path d="M10.5 18h3"/>',
    download: '<path d="M12 3v11"/><path d="M8 10.5l4 4 4-4"/><path d="M4 19h16"/>',
  };
  const icon = (name, size = 22, cls = '') =>
    `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  /* ----------------------------------------------------------------- api */
  async function api(path, { method = 'GET', body, form } = {}) {
    const opts = { method, credentials: 'same-origin', headers: {} };
    if (form) opts.body = form;
    else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    const res = await fetch(path, opts);
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'حصل خطأ، جرب تاني');
      err.status = res.status;
      throw err;
    }
    return data || {};
  }

  function toast(msg, kind = '') {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; el.style.transition = 'all .25s'; }, 2600);
    setTimeout(() => el.remove(), 2950);
  }

  function openSheet(html, onMount) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="sheet-backdrop" data-act="sheet-close"><div class="sheet" role="dialog" aria-modal="true"><div class="grabber"></div>${html}</div></div>`;
    const sheet = root.querySelector('.sheet');
    sheet.addEventListener('click', (e) => e.stopPropagation());
    if (onMount) onMount(sheet);
    document.body.style.overflow = 'hidden';
    return sheet;
  }
  function closeSheet() {
    document.getElementById('modal-root').innerHTML = '';
    document.body.style.overflow = '';
  }
  WC.closeSheet = closeSheet;

  function statusPill(status) {
    const map = {
      requested: 'pill', confirmed: 'pill', received: 'pill', inspecting: 'pill warn',
      awaiting_approval: 'pill gold', repairing: 'pill warn', repaired: 'pill ok',
      out_for_delivery: 'pill gold', delivered: 'pill ok', cancelled: 'pill danger',
    };
    const label = (WC.S.catalog && WC.S.catalog.statuses.find((s) => s.code === status) || {}).ar || (status === 'cancelled' ? 'ملغي' : status);
    return `<span class="${map[status] || 'pill'}">${esc(label)}</span>`;
  }
  const demoBadge = (isDemo) => (isDemo ? '<span class="pill demo">بيانات تجريبية</span>' : '');

  function shell({ title, sub, back, right = '', body, showTabs = true, hero = true }) {
    return `
      <div class="screen">
        <header class="topbar">
          <div class="topbar-row">
            ${back ? `<button class="back-btn" data-act="back" aria-label="رجوع">${icon('back', 22)}</button>` : `<img class="logo" src="/img/logo.svg" alt="Qasas">`}
            <div class="grow">
              <h1>${esc(title)}</h1>
              ${sub ? `<div class="sub">${esc(sub)}</div>` : ''}
            </div>
            ${right}
          </div>
        </header>
        ${body}
      </div>`;
  }

  const bellBtn = () => `
    <button class="icon-btn" data-act="go" data-to="/account/notifications" aria-label="الإشعارات">
      ${icon('bell', 22)}${WC.S.unread ? '<i class="dot"></i>' : ''}
    </button>`;

  const emptyState = (ico, title, text, cta = '') => `
    <div class="empty">
      <div class="ico">${icon(ico, 30)}</div>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
      ${cta}
    </div>`;

  /* -------------------------------------------------------------- routing */
  const ROUTES = [];
  const route = (pattern, fn) => ROUTES.push({ pattern, fn });
  WC.route = route;

  function currentPath() {
    const h = location.hash.replace(/^#/, '');
    return h || '/';
  }

  async function render() {
    const path = currentPath();
    const [pathname] = path.split('?');
    const parts = pathname.split('/').filter(Boolean);
    tabbar.hidden = true;
    for (const r of ROUTES) {
      const m = matchRoute(r.pattern, parts);
      if (m) {
        try {
          const out = await r.fn(m, path);
          if (out && typeof out === 'object' && out.redirect) { location.hash = out.redirect; return; }
          app.innerHTML = out;
          const isConsole = pathname.startsWith('/admin') || pathname.startsWith('/tech');
          app.className = isConsole ? 'console-root' : 'app-shell';
          window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
          if (typeof r.after === 'function') r.after();
          WC.afterRender && WC.afterRender(path);
          renderTabs(pathname);
        } catch (e) {
          if (e.status === 401) { location.hash = '#/login'; return; }
          app.innerHTML = shell({ title: 'مشكلة', body: `<div class="wrap" style="padding-top:16px">${emptyState('x', 'حصل خطأ', e.message || 'جرب تاني')}</div>` });
        }
        return;
      }
    }
    app.innerHTML = shell({ title: 'مش موجودة', body: `<div class="wrap" style="padding-top:16px">${emptyState('search', 'الصفحة مش موجودة', 'ارجع للرئيسية.', `<a class="btn" href="#/">الرئيسية</a>`)}</div>` });
  }
  function matchRoute(pattern, parts) {
    const pp = pattern.split('/').filter(Boolean);
    if (pp.length !== parts.length) return null;
    const params = {};
    for (let i = 0; i < pp.length; i++) {
      if (pp[i].startsWith(':')) params[pp[i].slice(1)] = decodeURIComponent(parts[i]);
      else if (pp[i] !== parts[i]) return null;
    }
    return params;
  }

  const TABS = [
    { to: '/', label: 'الرئيسية', ico: 'home', match: (p) => p === '/' },
    { to: '/shop', label: 'المتجر', ico: 'shop', match: (p) => p.startsWith('/shop') || p.startsWith('/sell') },
    { to: '/orders', label: 'طلباتي', ico: 'orders', match: (p) => p.startsWith('/orders') },
    { to: '/account', label: 'حسابي', ico: 'user', match: (p) => p.startsWith('/account') },
  ];
  function renderTabs(pathname) {
    if (pathname.startsWith('/admin') || pathname.startsWith('/tech')) {
      tabbar.hidden = true; tabbar.innerHTML = '';
      document.getElementById('install-banner').hidden = true;
      return;
    }
    if (pathname === '/login' || pathname === '/register') {
      tabbar.hidden = true; tabbar.innerHTML = ''; return;
    }
    tabbar.innerHTML = TABS.map((t) => `
      <a class="tab ${t.match(pathname) ? 'active' : ''}" href="#${t.to}">
        ${icon(t.ico, 24)}
        <span>${t.label}</span>
      </a>`).join('');
    tabbar.hidden = false;
  }
  WC.renderTabs = renderTabs;

  /* --------------------------------------------------------------- boot */
  async function boot() {
    try {
      const [me, catalog] = await Promise.all([api('/api/me'), api('/api/catalog')]);
      WC.S.user = me.user;
      WC.S.unread = me.unread || 0;
      WC.S.catalog = catalog;
    } catch {
      WC.S.catalog = WC.S.catalog || { serviceTypes: [], statuses: [], watchTypes: [], problems: [], conditions: [], settings: {} };
    }
    window.addEventListener('hashchange', render);
    if (!location.hash) location.hash = '#/';
    render();
    setupInstall();
    registerSW();
  }

  /* ------------------------------------------------------- PWA install UX */
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }
  function setupInstall() {
    const banner = document.getElementById('install-banner');
    const dismissedAt = Number(localStorage.getItem('wc_install_dismissed') || 0);
    const recentlyDismissed = Date.now() - dismissedAt < 7 * 864e5;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const show = (html) => {
      if (isStandalone() || recentlyDismissed) return;
      banner.innerHTML = html;
      banner.hidden = false;
    };
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      WC.S.installEvent = e;
      show(`<img src="/img/icon-192.png" alt="">
        <div class="txt"><b>ثبّت Qasas على موبايلك</b><span>يفتح زي أي تطبيق، من غير متجر</span></div>
        <button class="btn sm gold" data-act="install">تثبيت</button>
        <button class="icon-btn" style="background:#f2eee6;color:#6f7b89;width:34px;height:34px" data-act="install-dismiss" aria-label="إغلاق">${icon('x', 16)}</button>`);
    });
    window.addEventListener('appinstalled', () => {
      banner.hidden = true;
      toast('تم تثبيت التطبيق', 'ok');
    });
    if (isIOS && !isStandalone()) {
      show(`<img src="/img/icon-192.png" alt="">
        <div class="txt"><b>ضيفه للشاشة الرئيسية</b><span>من سفاري: مشاركة ← إضافة إلى الشاشة الرئيسية</span></div>
        <button class="btn sm gold" data-act="install-help">إزاي؟</button>
        <button class="icon-btn" style="background:#f2eee6;color:#6f7b89;width:34px;height:34px" data-act="install-dismiss" aria-label="إغلاق">${icon('x', 16)}</button>`);
    }
  }
  WC.installHelp = function () {
    openSheet(`
      <h3>تثبيت التطبيق على الموبايل</h3>
      <div class="stack">
        <div class="card flat"><b>آيفون (سفاري)</b><p class="small muted">زرار المشاركة (المربع اللي فيه سهم) ← «إضافة إلى الشاشة الرئيسية» ← إضافة.</p></div>
        <div class="card flat"><b>أندرويد (كروم)</b><p class="small muted">من قائمة النقط التلاتة ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p></div>
        <p class="small muted">بعد التثبيت التطبيق بيفتح على الشاشة الكاملة من غير شريط المتصفح، وبيشتغل حتى لو النت قطع.</p>
      </div>`);
  };

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker registration failed', e));
    };
    // Register as soon as possible: by the time boot() finishes, `load` may already have fired.
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }

  /* --------------------------------------------------------- global acts */
  WC.actions['go'] = (d) => { location.hash = '#' + d.to; };
  WC.actions['back'] = () => { if (history.length > 1) history.back(); else location.hash = '#/'; };
  WC.actions['sheet-close'] = () => closeSheet();
  WC.actions['install'] = async () => {
    const ev = WC.S.installEvent;
    if (!ev) { WC.installHelp(); return; }
    ev.prompt();
    const res = await ev.userChoice;
    if (res.outcome === 'dismissed') localStorage.setItem('wc_install_dismissed', String(Date.now()));
    document.getElementById('install-banner').hidden = true;
    WC.S.installEvent = null;
  };
  WC.actions['install-dismiss'] = () => {
    localStorage.setItem('wc_install_dismissed', String(Date.now()));
    document.getElementById('install-banner').hidden = true;
  };
  WC.actions['install-help'] = () => WC.installHelp();
  WC.actions['logout'] = async () => {
    await api('/api/auth/logout', { method: 'POST' });
    WC.S.user = null;
    location.hash = '#/';
    toast('تم تسجيل الخروج');
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'sheet-close' && e.target.closest('.sheet')) return;
    const fn = WC.actions[act];
    if (fn) { e.preventDefault(); fn(el.dataset, el, e); }
  });
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    const fn = WC.forms[form.dataset.form];
    if (fn) { e.preventDefault(); fn(form); }
  });

  /* ---------------------------------------------------------------- HOME */
  route('/', async () => {
    const [ordersRes] = await Promise.all([
      WC.S.user ? api('/api/orders') : Promise.resolve({ orders: [] }),
    ]);
    WC.S.orders = ordersRes.orders;
    const active = ordersRes.orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).slice(0, 3);
    const cat = WC.S.catalog;
    const first = (WC.S.user?.name || '').split(' ')[0];
    const settings = cat.settings || {};
    let reviews = [];
    try { reviews = (await api('/api/reviews')).reviews; } catch {}

    return shell({
      title: WC.S.user ? `أهلاً، ${first}` : 'Qasas',
      sub: WC.S.user ? 'إيه اللي محتاجه النهاردة؟' : 'خدمة ساعات في الإسكندرية',
      right: WC.S.user ? bellBtn() : `<a class="icon-btn" href="#/login" aria-label="دخول">${icon('user', 22)}</a>`,
      body: `
      <div class="wrap stack-lg" style="margin-top:-6px">
        <section class="hero">
          <div class="eyebrow">${esc(settings.city || 'الإسكندرية')}</div>
          <h2>ساعتك تستاهل<br>إيد أمينة</h2>
          <p>استلام من البيت، فحص عند فني، وعرض سعر توافق عليه قبل أي شغل. وضمان مكتوب بعد الإصلاح.</p>
          <div class="hero-actions">
            <a class="btn gold block" href="#/request">اطلب صيانة</a>
            <a class="btn on-dark block" href="#/estimate">قدّر التكلفة الأول</a>
          </div>
        </section>

        <section class="tiles">
          <a class="tile" href="#/request"><span class="ico">${icon('wrench', 22)}</span><span>صيانة وإصلاح</span></a>
          <a class="tile" href="#/sell"><span class="ico">${icon('tag', 22)}</span><span>بيع ساعتك</span></a>
          <a class="tile" href="#/shop"><span class="ico navy">${icon('cart', 22)}</span><span>اشتري ساعة</span></a>
        </section>

        ${active.length ? `
        <section class="stack">
          <div class="section-title"><h2>طلباتك الحالية</h2><a class="link" href="#/orders">كل الطلبات</a></div>
          ${active.map(orderCard).join('')}
        </section>` : ''}

        <section class="stack">
          <div class="section-title"><h2>خدماتنا</h2><a class="link" href="#/estimate">احسب التكلفة</a></div>
          <div class="services-grid">
            ${(cat.serviceTypes || []).map((s) => `
              <a class="service-card" href="#/request?service=${s.id}">
                <span class="ico">${icon(iconForService(s.code), 20)}</span>
                <h3>${esc(s.name_ar)}</h3>
                <div class="price">من <b>${money(s.estimate_min)}</b> لـ ${money(s.estimate_max)}</div>
              </a>`).join('')}
          </div>
        </section>

        <section class="stack">
          <div class="card" style="display:grid;gap:12px">
            <div class="row"><span class="ico" style="width:40px;height:40px;border-radius:12px;background:var(--ok-bg);color:var(--ok);display:grid;place-items:center">${icon('truck', 20)}</span>
              <div class="grow"><b class="small">استلام وتسليم من البيت</b><div class="tiny muted">مندوب بياخد الساعة ويرجعها لباب البيت</div></div></div>
            <div class="row"><span class="ico" style="width:40px;height:40px;border-radius:12px;background:var(--info-bg);color:var(--navy);display:grid;place-items:center">${icon('shield', 20)}</span>
              <div class="grow"><b class="small">مش هتدفع قبل ما توافق</b><div class="tiny muted">الفني بيفحص ويبعت عرض سعر، وإنت اللي بتقرر</div></div></div>
            <div class="row"><span class="ico" style="width:40px;height:40px;border-radius:12px;background:#f6ecd7;color:var(--gold-dark);display:grid;place-items:center">${icon('receipt', 20)}</span>
              <div class="grow"><b class="small">ضمان مكتوب لكل إصلاح</b><div class="tiny muted">رقم ضمان وتاريخ بداية ونهاية تقدر تشوفهم في حسابك</div></div></div>
          </div>
        </section>

        ${reviews.length ? `
        <section class="stack">
          <div class="section-title"><h2>تقييمات العملاء</h2></div>
          ${reviews.slice(0, 3).map((r) => `
            <div class="card">
              <div class="row-between"><b class="small">${esc(r.customer)}</b><span class="small gold">${'★'.repeat(r.rating)}</span></div>
              <p class="small muted" style="margin-top:4px">${esc(r.text || '')}</p>
              <div class="tiny muted">${esc(r.service)} · ${dateFmt(r.created_at)}</div>
            </div>`).join('')}
        </section>` : ''}

        <section class="stack">
          <a class="card row" href="#/account" style="text-decoration:none">
            <span style="width:40px;height:40px;border-radius:12px;background:var(--paper-2);display:grid;place-items:center;color:var(--navy)">${icon('phone', 20)}</span>
            <div class="grow"><b class="small">ثبّت التطبيق على موبايلك</b><div class="tiny muted">يفتح على الشاشة الكاملة ويشتغل أوفلاين</div></div>
            ${icon('chevron', 18)}
          </a>
          <p class="tiny muted center" style="padding-bottom:6px">Qasas · نسخة تجريبية ${esc(settings.city || '')}</p>
        </section>
      </div>`,
    });
  });

  function iconForService(code) {
    return ({ battery: 'watch', glass: 'shield', strap: 'tag', movement: 'wrench', water: 'truck', cleaning: 'star', full_service: 'tools' })[code] || 'tools';
  }

  function orderCard(o) {
    const idx = (WC.S.catalog?.statuses || []).findIndex((s) => s.code === o.status);
    const pct = o.status === 'cancelled' ? 100 : Math.max(6, Math.round(((idx + 1) / 9) * 100));
    return `
      <a class="card order-card" href="#/orders/${o.id}">
        <div class="top">
          <div class="grow">
            <div class="brand">${esc(o.brand)} ${o.model ? `<span class="muted small">${esc(o.model)}</span>` : ''}</div>
            <div class="meta">${esc(o.service || '')} · ${esc(o.order_no)}</div>
          </div>
          ${statusPill(o.status)}
        </div>
        <div class="progress-line"><i style="width:${pct}%"></i></div>
        <div class="row-between">
          <span class="tiny muted">${dateFmt(o.created_at)}</span>
          <span class="tiny gold bold">${o.is_demo ? 'بيانات تجريبية' : 'متابعة الطلب ←'}</span>
        </div>
      </a>`;
  }

  /* --------------------------------------------------------------- AUTH */
  const authScreen = (mode) => `
    <div class="screen">
      <div class="wrap">
        <div class="auth-hero">
          <img src="/img/logo.svg" alt="Qasas">
          <h1>${mode === 'login' ? 'تسجيل الدخول' : 'حساب جديد'}</h1>
          <p>${mode === 'login' ? 'ادخل برقم موبايلك عشان تتابع طلباتك وضماناتك.' : 'دقيقة واحدة وتقدر تطلب صيانة أو تبيع ساعتك.'}</p>
        </div>
        <form class="card stack" data-form="${mode === 'login' ? 'login' : 'register'}">
          ${mode === 'register' ? `<div class="field"><label>الاسم</label><input class="input" name="name" placeholder="اسمك بالكامل" autocomplete="name" required></div>` : ''}
          <div class="field"><label>رقم الموبايل</label><input class="input" name="phone" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel" required></div>
          <div class="field"><label>الباسورد</label><input class="input" name="password" type="password" placeholder="6 حروف على الأقل" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required></div>
          <button class="btn gold" type="submit">${mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
          ${mode === 'login' ? '<button type="button" class="link center" data-act="forgot-pw" style="align-self:center">نسيت الباسورد؟</button>' : ''}
          <p class="small center muted">
            ${mode === 'login' ? 'معندكش حساب؟ <a href="#/register" class="gold bold">سجل من هنا</a>' : 'عندك حساب؟ <a href="#/login" class="gold bold">ادخل</a>'}
          </p>
        </form>
        ${mode === 'login' ? `<div class="help-note info" style="margin-top:12px">لتجربة التطبيق: حساب عميل تجريبي <b>01000000003</b> / <b>Demo@12345</b></div>` : ''}
        <p class="tiny muted center" style="margin-top:14px">للمتابعة من غير حساب: <a href="#/estimate" class="gold bold">احسب تكلفة الصيانة</a></p>
      </div>
    </div>`;

  WC.actions['forgot-pw'] = () => {
    openSheet(`
      <h3>نسيت الباسورد</h3>
      <p class="small muted">اكتب رقم موبايلك، والورشة هتكلمك وتديك باسورد مؤقت تغيّره بعد ما تدخل.</p>
      <form class="stack" data-form="forgot">
        <div class="field"><label>رقم الموبايل</label><input class="input" name="phone" inputmode="tel" placeholder="01xxxxxxxxx" required></div>
        <button class="btn gold" type="submit">أرسل الطلب</button>
      </form>`);
  };
  WC.forms['forgot'] = async (form) => {
    const d = new FormData(form);
    try {
      const r = await api('/api/auth/forgot', { method: 'POST', body: { phone: d.get('phone') } });
      closeSheet();
      toast(r.message || 'وصلنا طلبك', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  route('/login', async () => authScreen('login'));
  route('/register', async () => authScreen('register'));

  WC.forms['login'] = async (form) => {
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const d = new FormData(form);
      await api('/api/auth/login', { method: 'POST', body: { phone: d.get('phone'), password: d.get('password') } });
      await refreshMe();
      toast('أهلاً بيك تاني', 'ok');
      location.hash = WC.S.user && WC.S.user.role === 'admin' ? '#/admin' : WC.S.user && WC.S.user.role === 'technician' ? '#/tech' : '#/';
    } catch (e) { toast(e.message, 'err'); }
    finally { btn.disabled = false; }
  };
  WC.forms['register'] = async (form) => {
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const d = new FormData(form);
      await api('/api/auth/register', { method: 'POST', body: { name: d.get('name'), phone: d.get('phone'), password: d.get('password') } });
      await refreshMe();
      toast('تم إنشاء الحساب', 'ok');
      location.hash = '#/';
    } catch (e) { toast(e.message, 'err'); }
    finally { btn.disabled = false; }
  };
  async function refreshMe() {
    const me = await api('/api/me');
    WC.S.user = me.user;
    WC.S.unread = me.unread || 0;
    return me;
  }
  WC.refreshMe = refreshMe;
  WC.api = api; WC.toast = toast; WC.money = money; WC.esc = esc; WC.dateFmt = dateFmt;
  WC.moneyRange = moneyRange;
  WC.icon = icon; WC.shell = shell; WC.emptyState = emptyState; WC.statusPill = statusPill;
  WC.demoBadge = demoBadge; WC.openSheet = openSheet; WC.relTime = relTime; WC.orderCard = orderCard;
  WC.iconForService = iconForService; WC.bellBtn = bellBtn;

  /* ------------------------------------------------------------- REQUEST */
  const REQ_DEFAULT = () => ({
    step: 1, service_type_id: null, watch_type: '', brand: '', model: '', problem: '',
    description: '', pickup_method: 'home', address_text: '', contact_phone: '', photos: [], estimate: null,
  });
  WC.S.req = REQ_DEFAULT();

  route('/request', async () => {
    if (!WC.S.user) return { redirect: '/login' };
    if (WC.S.user.role !== 'customer') return { redirect: '/admin' };
    if (!WC.S.req.service_type_id) {
      WC.S.req = REQ_DEFAULT();
      const q = new URLSearchParams((location.hash.split('?')[1] || ''));
      if (q.get('service')) WC.S.req.service_type_id = Number(q.get('service'));
      WC.S.req.contact_phone = WC.S.user.phone;
    }
    return requestScreen();
  });

  function requestScreen() {
    const r = WC.S.req;
    const cat = WC.S.catalog;
    const svc = (cat.serviceTypes || []).find((s) => s.id === Number(r.service_type_id));
    const stepNames = ['الخدمة والساعة', 'المشكلة', 'الاستلام والتواصل'];
    const stepper = `
      <div class="stack" style="gap:6px">
        <div class="row-between"><span class="lbl">خطوة ${r.step} من 3 · ${stepNames[r.step - 1]}</span>
          ${r.step > 1 ? `<button class="tiny gold bold" data-act="req-step" data-step="${r.step - 1}">رجوع</button>` : ''}</div>
        <div class="stepper">${[1, 2, 3].map((i) => `<span class="st ${i < r.step ? 'done' : i === r.step ? 'current' : ''}">${i < r.step ? '✓' : i}</span>`).join('')}</div>
      </div>`;

    let body = '';
    if (r.step === 1) {
      body = `
        <div class="field">
          <label>نوع الخدمة</label>
          <div class="chips">
            ${cat.serviceTypes.map((s) => `<button class="chip ${Number(r.service_type_id) === s.id ? 'active' : ''}" data-act="req-service" data-id="${s.id}">${esc(s.name_ar)}</button>`).join('')}
          </div>
          ${svc ? `<div class="tiny muted">${esc(svc.description)}</div>` : ''}
        </div>
        <div class="field">
          <label>نوع الساعة</label>
          <div class="chips">
            ${cat.watchTypes.map((w) => `<button class="chip ${r.watch_type === w.code ? 'active' : ''}" data-act="req-watch" data-code="${w.code}">${esc(w.ar)}</button>`).join('')}
          </div>
        </div>
        <div class="field-row">
          <div class="field"><label>الماركة</label><input class="input" id="brand-input" placeholder="سيكو، كاسيو، رولكس…" value="${esc(r.brand)}" data-change="req-brand"></div>
          <div class="field"><label>الموديل (اختياري)</label><input class="input" placeholder="5 Sports" value="${esc(r.model)}" data-change="req-model"></div>
        </div>
        <div id="est-box">${estimateBox(r.estimate)}</div>
        ${(() => {
          const miss = [];
          if (!r.service_type_id) miss.push('نوع الخدمة');
          if (!r.watch_type) miss.push('نوع الساعة');
          if (r.brand.trim().length < 2) miss.push('الماركة');
          return `<div class="cta-dock">
            <div class="cta-hint" id="req-cta-hint" ${miss.length ? '' : 'hidden'}>لسه محتاج: ${miss.join(' · ')}</div>
            <button class="btn gold ${miss.length ? 'is-pending' : ''}" id="req-next-1" data-act="req-step" data-step="2">التالي: المشكلة</button>
          </div>`;
        })()}`;
    } else if (r.step === 2) {
      body = `
        <div class="field">
          <label>المشكلة الأساسية</label>
          <div class="chips">
            ${cat.problems.map((p) => `<button class="chip ${r.problem === p.code ? 'active' : ''}" data-act="req-problem" data-code="${p.code}">${esc(p.ar)}</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label>اوصف المشكلة بالتفصيل</label>
          <textarea class="textarea" data-change="req-desc" placeholder="مثال: الساعة بتتأخر حوالي 10 دقايق في اليوم، والزجاج فيه خدش بسيط.">${esc(r.description)}</textarea>
          <span class="hint">كل ما الوصف يبقى أدق، الفني يحدد السعر أسرع.</span>
        </div>
        <div class="field">
          <label>صور الساعة (اختياري، لحد 4 صور)</label>
          <div class="photo-picker">
            <div class="picks">
              ${r.photos.map((p, i) => `<div class="pick"><img src="${p.preview}" alt=""><button data-act="req-photo-del" data-i="${i}" aria-label="حذف">✕</button></div>`).join('')}
              ${r.photos.length < 4 ? `<button type="button" class="photo-add" data-act="req-photo">${icon('camera', 20)}<span>صورة</span></button>` : ''}
            </div>
            <input type="file" id="photo-input" accept="image/jpeg,image/png,image/webp" multiple hidden>
            <span class="hint">صور واضحة للساعة والزجاج بتساعد الفني يقدّر السعر بدقة.</span>
          </div>
        </div>
        ${(() => {
          const miss = [];
          if (!r.problem) miss.push('المشكلة');
          if (r.description.trim().length < 10) miss.push('وصف المشكلة');
          return `<div class="cta-dock">
            <div class="cta-hint" id="req-cta-hint2" ${miss.length ? '' : 'hidden'}>لسه محتاج: ${miss.join(' · ')}</div>
            <button class="btn gold ${miss.length ? 'is-pending' : ''}" id="req-next-2" data-act="req-step" data-step="3">التالي: الاستلام والتواصل</button>
          </div>`;
        })()}`;
    } else {
      body = `
        <div class="field">
          <label>طريقة الاستلام</label>
          <div class="chips">
            <button class="chip gold ${r.pickup_method === 'home' ? 'active' : ''}" data-act="req-pickup" data-code="home">${icon('truck', 16)} استلام من البيت</button>
            <button class="chip ${r.pickup_method === 'dropoff' ? 'active' : ''}" data-act="req-pickup" data-code="dropoff">${icon('pin', 16)} أسلمها في الفرع</button>
          </div>
        </div>
        ${r.pickup_method === 'home' ? `
        <div class="field">
          <label>عنوان الاستلام</label>
          <textarea class="textarea" data-change="req-address" placeholder="الإسكندرية، سموحة، شارع فوزي معاذ، عمارة 12، دور 3، شقة 5">${esc(r.address_text)}</textarea>
          <span class="hint">مندوب Qasas هيتواصل معاك قبل الاستلام.</span>
        </div>` : `<div class="help-note info">هنسجل الطلب، وهيتبعتلك عنوان الفرع وميعاد الاستقبال على الإشعارات.</div>`}
        <div class="field">
          <label>رقم التواصل</label>
          <input class="input" inputmode="tel" value="${esc(r.contact_phone)}" data-change="req-phone" placeholder="01xxxxxxxxx">
        </div>
        <div class="card flat" style="background:#fbf8f1">
          <div class="row-between"><b class="small">${esc(svc ? svc.name_ar : '')} · ${esc(r.brand)}</b><span class="small">${esc((cat.watchTypes.find((w) => w.code === r.watch_type) || {}).ar || '')}</span></div>
          <div class="small muted">${esc((cat.problems.find((p) => p.code === r.problem) || {}).ar || '')}</div>
          ${r.estimate ? `<div class="quote-total" style="margin-top:8px"><span class="small">تقدير مبدئي</span><b style="font-size:15px">${moneyRange(r.estimate.min, r.estimate.max)}</b></div>` : ''}
          <p class="tiny muted" style="margin-top:6px">ده تقدير مبدئي. السعر النهائي بعد الفحص، وبيتبعتلك عرض سعر توافق عليه قبل أي شغل.</p>
        </div>
        <div class="cta-dock"><button class="btn gold" data-act="req-submit">إرسال الطلب</button></div>`;
    }

    return shell({
      title: 'طلب صيانة',
      sub: 'استلام، فحص، وعرض سعر قبل أي شغل',
      back: true,
      right: bellBtn(),
      body: `<div class="wrap stack" style="padding-top:16px">${stepper}${body}</div>`,
    });
  }

  function estimateBox(est) {
    if (!est) return `<div class="card flat" style="background:#fbf8f1"><p class="tiny muted">اختار الخدمة ونوع الساعة والمشكلة عشان يظهر لك تقدير مبدئي للسعر.</p></div>`;
    return `
      <div class="card" style="background:linear-gradient(140deg,#fdf8ec,#f8efdb);border-color:#eddfc0">
        <div class="row-between"><b class="small">تقدير مبدئي للتكلفة</b><span class="pill gold">قبل الفحص</span></div>
        <div class="row" style="align-items:baseline;gap:6px;margin-top:4px"><b style="font-size:19px">${moneyRange(est.min, est.max)}</b></div>
        <p class="tiny muted" style="margin-top:4px">${esc(est.note || '')}</p>
      </div>`;
  }

  let estTimer = null;
  async function fetchEstimate() {
    const r = WC.S.req;
    if (!r.service_type_id) return;
    clearTimeout(estTimer);
    estTimer = setTimeout(async () => {
      try {
        const est = await api('/api/estimate', { method: 'POST', body: { service_type_id: r.service_type_id, brand: r.brand, watch_type: r.watch_type } });
        r.estimate = est;
        const box = document.getElementById('est-box');
        if (box) box.innerHTML = estimateBox(est);
      } catch {}
    }, 320);
  }
  WC.fetchEstimate = fetchEstimate;

  function rerenderRequest() {
    app.innerHTML = requestScreen();
    window.scrollTo({ top: 0 });
  }
  WC.rerenderRequest = rerenderRequest;

  WC.actions['req-service'] = (d) => { WC.S.req.service_type_id = Number(d.id); rerenderRequest(); fetchEstimate(); };
  WC.actions['req-watch'] = (d) => { WC.S.req.watch_type = d.code; rerenderRequest(); fetchEstimate(); };
  WC.actions['req-problem'] = (d) => { WC.S.req.problem = d.code; rerenderRequest(); };
  WC.actions['req-pickup'] = (d) => { WC.S.req.pickup_method = d.code; rerenderRequest(); };
  function reqMissing1(r) {
    const miss = [];
    if (!r.service_type_id) miss.push('نوع الخدمة');
    if (!r.watch_type) miss.push('نوع الساعة');
    if (r.brand.trim().length < 2) miss.push('الماركة');
    return miss;
  }
  function reqMissing2(r) {
    const miss = [];
    if (!r.problem) miss.push('المشكلة');
    if (r.description.trim().length < 10) miss.push('وصف المشكلة');
    return miss;
  }
  WC.actions['req-step'] = (d) => {
    const step = Number(d.step);
    const r = WC.S.req;
    if (step === 2) {
      const miss = reqMissing1(r);
      if (miss.length) return toast('اختار الأول: ' + miss.join(' · '), 'err');
    }
    if (step === 3) {
      const miss = reqMissing2(r);
      if (miss.length) return toast('كمّل الأول: ' + miss.join(' · '), 'err');
    }
    r.step = step;
    rerenderRequest();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  WC.actions['req-photo'] = () => document.getElementById('photo-input').click();
  WC.actions['req-photo-del'] = (d) => { WC.S.req.photos.splice(Number(d.i), 1); rerenderRequest(); };
  WC.actions['req-submit'] = async (d, el) => {
    const r = WC.S.req;
    if (r.pickup_method === 'home' && r.address_text.trim().length < 10) return toast('اكتب عنوان الاستلام بالتفصيل', 'err');
    if (!/^01[0-9]{9}$/.test(r.contact_phone.replace(/\s/g, ''))) return toast('رقم التواصل لازم 11 رقم ويبدأ بـ 01', 'err');
    el.disabled = true;
    el.textContent = 'جاري الإرسال…';
    try {
      const fd = new FormData();
      fd.append('service_type_id', r.service_type_id);
      fd.append('watch_type', r.watch_type);
      fd.append('brand', r.brand);
      fd.append('model', r.model);
      fd.append('problem', r.problem);
      fd.append('description', r.description);
      fd.append('pickup_method', r.pickup_method);
      fd.append('address_text', r.address_text);
      fd.append('contact_phone', r.contact_phone);
      r.photos.forEach((p) => fd.append('photos', p.file, p.file.name));
      const { order } = await api('/api/orders', { method: 'POST', form: fd });
      WC.S.req = REQ_DEFAULT();
      WC.S.orders = null;
      await refreshMe();
      toast('تم إرسال الطلب', 'ok');
      location.hash = `#/orders/${order.id}`;
    } catch (e) {
      toast(e.message, 'err');
      el.disabled = false;
      el.textContent = 'إرسال الطلب';
    }
  };

  /* ------------------------------------------------------------ ESTIMATE */
  WC.S.est = { service_type_id: null, watch_type: '', brand: '' };
  route('/estimate', async () => {
    const cat = WC.S.catalog;
    return shell({
      title: 'تقدير التكلفة',
      sub: 'اعرف النطاق قبل ما تطلب',
      back: true,
      right: WC.S.user ? bellBtn() : '',
      body: `
      <div class="wrap stack" style="padding-top:16px">
        <div class="field">
          <label>نوع الخدمة</label>
          <div class="chips">${cat.serviceTypes.map((s) => `<button class="chip" data-act="est-service" data-id="${s.id}">${esc(s.name_ar)}</button>`).join('')}</div>
        </div>
        <div class="field">
          <label>نوع الساعة</label>
          <div class="chips">${cat.watchTypes.map((w) => `<button class="chip" data-act="est-watch" data-code="${w.code}">${esc(w.ar)}</button>`).join('')}</div>
        </div>
        <div class="field"><label>الماركة (اختياري)</label><input class="input" id="est-brand" placeholder="سيكو، كاسيو، رولكس…" data-change="est-brand"></div>
        <div id="est-result">${emptyState('money', 'اختار الخدمة', 'هيظهر لك نطاق السعر وضمان الخدمة.')}</div>
        <div class="help-note">السعر النهائي بيتحدد بعد فحص الفني، وبتبعتلك عرض سعر تفصيلي توافق عليه أو ترفضه قبل أي شغل.</div>
      </div>`,
    });
  });
  WC.actions['est-service'] = (d, el) => { WC.S.est.service_type_id = Number(d.id); el.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.remove('active')); el.classList.add('active'); runEstimate(); };
  WC.actions['est-watch'] = (d, el) => { WC.S.est.watch_type = d.code; el.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.remove('active')); el.classList.add('active'); runEstimate(); };
  async function runEstimate() {
    const s = WC.S.est;
    const box = document.getElementById('est-result');
    if (!s.service_type_id || !box) return;
    try {
      const est = await api('/api/estimate', { method: 'POST', body: s });
      box.innerHTML = `
        <div class="card" style="background:linear-gradient(140deg,#16324e,#0b1a2b);color:#fff;border:0">
          <div class="tiny" style="color:var(--gold-soft);letter-spacing:.1em">تقدير مبدئي</div>
          <div style="font-size:22px;font-weight:800;margin:4px 0">${moneyRange(est.min, est.max)}</div>
          <div class="small" style="color:rgba(255,255,255,.72)">${esc(est.service)} · ضمان ${est.warranty_days} يوم</div>
          <div style="margin-top:10px;display:grid;gap:4px">
            ${est.lines.map((l) => `<div class="row-between tiny" style="color:rgba(255,255,255,.8)"><span>${esc(l.label)}</span><span>${esc(l.value)}</span></div>`).join('')}
          </div>
        </div>
        <a class="btn gold" style="margin-top:10px" href="#/request?service=${s.service_type_id}">اطلب الخدمة دي</a>`;
    } catch (e) { toast(e.message, 'err'); }
  }
  WC.runEstimate = runEstimate;

  /* -------------------------------------------------------------- ORDERS */
  route('/orders', async () => {
    if (!WC.S.user) return { redirect: '/login' };
    const { orders } = await api('/api/orders');
    WC.S.orders = orders;
    const active = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status));
    const done = orders.filter((o) => ['delivered', 'cancelled'].includes(o.status));
    return shell({
      title: 'طلباتي',
      sub: `${orders.length} طلب`,
      right: bellBtn(),
      body: `
      <div class="wrap stack-lg" style="padding-top:16px">
        ${!orders.length ? emptyState('orders', 'مفيش طلبات لسه', 'ابدأ بطلب صيانة، هنستلم الساعة من البيت.', `<a class="btn gold" href="#/request">اطلب صيانة</a>`) : ''}
        ${active.length ? `<section class="stack"><div class="section-title"><h2>شغالة دلوقتي</h2></div>${active.map(orderCard).join('')}</section>` : ''}
        ${done.length ? `<section class="stack"><div class="section-title"><h2>خلصت</h2></div>${done.map(orderCard).join('')}</section>` : ''}
      </div>`,
    });
  });

  route('/orders/:id', async (m) => {
    if (!WC.S.user) return { redirect: '/login' };
    const { order } = await api(`/api/orders/${m.id}`);
    return orderDetailScreen(order);
  });

  function orderDetailScreen(o) {
    const stages = WC.S.catalog.statuses;
    const currentIdx = stages.findIndex((s) => s.code === o.status);
    const cancelled = o.status === 'cancelled';
    const eventsByStatus = {};
    (o.events || []).forEach((e) => { eventsByStatus[e.status] = e; });
    const timeline = stages.map((s, i) => {
      const done = !cancelled && i < currentIdx;
      const current = !cancelled && i === currentIdx;
      const ev = eventsByStatus[s.code];
      return `
        <div class="tl-item ${done ? 'done' : current ? 'current' : 'pending'}">
          <div class="tl-rail"><div class="tl-dot">${done ? '✓' : i + 1}</div>${i < stages.length - 1 ? '<div class="tl-line"></div>' : ''}</div>
          <div class="tl-body">
            <div class="t">${esc(s.ar)}</div>
            ${current ? `<div class="h">${esc(s.hint)}</div>` : ''}
            ${ev && ev.created_at ? `<div class="when">${dateFmt(ev.created_at, true)}</div>` : ''}
            ${ev && ev.note ? `<div class="h">${esc(ev.note)}</div>` : ''}
          </div>
        </div>`;
    }).join('');

    const q = o.quote;
    const quoteCard = q ? `
      <div class="card stack" style="border-color:#eddfc0">
        <div class="row-between"><b>عرض السعر</b>${q.status === 'pending' ? '<span class="pill gold">في انتظار قرارك</span>' : q.status === 'accepted' ? '<span class="pill ok">موافق عليه</span>' : '<span class="pill danger">مرفوض</span>'}</div>
        <div>
          <div class="quote-line"><span>أجرة الإصلاح</span><span>${money(q.labor_fee)}</span></div>
          <div class="quote-line"><span>قطع الغيار</span><span>${money(q.parts_sale)}</span></div>
          ${q.pickup_fee ? `<div class="quote-line"><span>استلام من البيت</span><span>${money(q.pickup_fee)}</span></div>` : ''}
          ${q.delivery_fee ? `<div class="quote-line"><span>تسليم</span><span>${money(q.delivery_fee)}</span></div>` : ''}
          ${q.discount ? `<div class="quote-line"><span>خصم</span><span>-${money(q.discount)}</span></div>` : ''}
          <div class="quote-total"><span>الإجمالي</span><b>${money(q.total)}</b></div>
        </div>
        ${q.note ? `<p class="small muted">${esc(q.note)}</p>` : ''}
        ${q.status === 'pending' && o.status === 'awaiting_approval' ? `
          <div class="cta-dock"><div class="btn-row">
            <button class="btn ok" data-act="quote-accept" data-id="${o.id}">موافق، ابدأوا</button>
            <button class="btn danger" data-act="quote-reject" data-id="${o.id}">مش موافق</button>
          </div></div>
          <p class="tiny muted center">لو مش موافق، الطلب بيتلغي ومش هتدفع حاجة.</p>` : ''}
      </div>` : '';

    const warranty = o.warranty ? `
      <div class="card stack" style="background:linear-gradient(150deg,#123a2d,#0b1a2b);color:#fff;border:0">
        <div class="row-between"><b>ضمان الإصلاح</b><span class="pill" style="background:rgba(198,161,91,.22);color:var(--gold-soft)">${esc(o.warranty.warranty_no)}</span></div>
        <div class="row" style="gap:18px">
          <div><div class="tiny" style="color:rgba(255,255,255,.6)">من</div><div class="small bold">${esc(o.warranty.start_date)}</div></div>
          <div><div class="tiny" style="color:rgba(255,255,255,.6)">لحد</div><div class="small bold">${esc(o.warranty.end_date)}</div></div>
        </div>
        <p class="tiny" style="color:rgba(255,255,255,.7)">${esc(o.warranty.terms || '')}</p>
      </div>` : '';

    const reviewBlock = o.status === 'delivered' ? (o.review ? `
      <div class="card"><div class="row-between"><b class="small">تقييمك</b><span class="gold">${'★'.repeat(o.review.rating)}</span></div>
      <p class="small muted">${esc(o.review.text || '')}</p>
      ${o.review.status === 'pending' ? '<p class="tiny muted">قيد المراجعة قبل النشر.</p>' : ''}</div>` : `
      <form class="card stack" data-form="review" data-id="${o.id}">
        <b class="small">قيّم الخدمة</b>
        <div class="chips" id="stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="chip" data-act="star" data-n="${n}">${'★'.repeat(n)}</button>`).join('')}</div>
        <input type="hidden" name="rating" value="">
        <textarea class="textarea" name="text" placeholder="اكتب تجربتك (اختياري)"></textarea>
        <button class="btn soft" type="submit">إرسال التقييم</button>
      </form>`) : '';

    return shell({
      title: `${o.brand}${o.model ? ' · ' + o.model : ''}`,
      sub: `${o.service} · ${o.order_no}`,
      back: true,
      right: bellBtn(),
      body: `
      <div class="wrap stack" style="padding-top:16px">
        <div class="card">
          <div class="row-between">
            <div><div class="tiny muted">حالة الطلب</div><div class="bold" style="font-size:16px">${esc(o.status_label)}</div></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">${demoBadge(o.is_demo)}${statusPill(o.status)}</div>
          </div>
          ${o.is_demo ? '<div class="help-note demo" style="margin-top:10px">الطلب ده بيانات تجريبية للعرض، مش طلب حقيقي من عميل.</div>' : ''}
        </div>

        ${(o.total || o.paid) ? `<div class="card stack">
          <b class="small">حساب الطلب</b>
          <div class="quote-line"><span>الإجمالي</span><span>${money(o.total)}</span></div>
          <div class="quote-line"><span>المدفوع</span><span style="color:var(--ok)">${money(o.paid)}</span></div>
          <div class="quote-total"><span>المتبقي</span><b>${money(o.outstanding)}</b></div>
        </div>` : ''}

        ${cancelled ? `<div class="help-note">الطلب ملغي${(o.events.find((e) => e.status === 'cancelled') || {}).note ? ': ' + esc(o.events.find((e) => e.status === 'cancelled').note) : ''}</div>` : ''}
        ${quoteCard}
        ${!cancelled ? `<div class="card"><div class="section-title" style="margin:0 0 10px"><h2 style="font-size:15px">تتبع الطلب</h2></div><div class="timeline">${timeline}</div></div>` : ''}
        ${warranty}

        <div class="card stack">
          <b class="small">تفاصيل الطلب</b>
          <div class="quote-line"><span>الخدمة</span><span>${esc(o.service || '')}</span></div>
          <div class="quote-line"><span>المشكلة</span><span>${esc((WC.S.catalog.problems.find((p) => p.code === o.problem) || {}).ar || o.problem)}</span></div>
          <div class="quote-line"><span>طريقة الاستلام</span><span>${o.pickup_method === 'home' ? 'استلام من البيت' : 'تسليم في الفرع'}</span></div>
          ${o.address_text ? `<div class="quote-line"><span>العنوان</span><span style="max-width:60%;text-align:end">${esc(o.address_text)}</span></div>` : ''}
          <div class="quote-line"><span>تقدير مبدئي</span><span>${moneyRange(o.estimate_min, o.estimate_max)}</span></div>
          ${o.technician_name ? `<div class="quote-line"><span>الفني</span><span>${esc(o.technician_name)}</span></div>` : ''}
          ${o.description ? `<p class="small muted">${esc(o.description)}</p>` : ''}
          ${o.report ? `<div class="help-note info"><b>تقرير الفني:</b> ${esc(o.report.diagnosis)}${o.report.work_done ? `<br><b>الشغل اللي اتعمل:</b> ${esc(o.report.work_done)}` : ''}</div>` : ''}
          ${o.serial_no ? `<div class="quote-line"><span>رقم السيريال</span><span>${esc(o.serial_no)}</span></div>` : ''}
          ${o.has_box || o.has_extra_strap ? `<div class="quote-line"><span>ملحقات</span><span>${[o.has_box ? 'علبة' : '', o.has_extra_strap ? 'سوار إضافي' : ''].filter(Boolean).join(' · ')}</span></div>` : ''}
          ${o.photos.length ? `<div class="photo-grid">${o.photos.map((p) => `<img src="${esc(p)}" alt="" loading="lazy">`).join('')}</div>` : ''}
          ${(o.after_photos || []).length ? `<div class="tiny muted">بعد الإصلاح</div><div class="photo-grid">${o.after_photos.map((p) => `<img src="${esc(p)}" alt="" loading="lazy">`).join('')}</div>` : ''}
        </div>

        ${o.intake ? `<div class="card stack">
          <div class="row-between"><b class="small">إيصال الاستلام</b><span class="pill ok">محفوظ</span></div>
          <p class="tiny muted">اتسجل ${dateFmt(o.intake.created_at)}${o.intake.receiver_name ? ` · المستلم ${esc(o.intake.receiver_name)}` : ''}</p>
          <a class="btn soft" href="/r/intake/${esc(o.intake.token)}" target="_blank" rel="noopener">شوف الإيصال</a>
        </div>` : ''}

        <div class="card stack">
          <b class="small">أوراق الطلب</b>
          <div class="btn-row" style="flex-wrap:wrap">
            <a class="btn sm soft" href="/print/receipt/${o.id}" target="_blank" rel="noopener">إيصال الاستلام</a>
            ${q ? `<a class="btn sm soft" href="/print/quote/${o.id}" target="_blank" rel="noopener">عرض السعر</a>` : ''}
            ${o.warranty ? `<a class="btn sm soft" href="/print/warranty/${o.id}" target="_blank" rel="noopener">كارت الضمان</a>` : ''}
          </div>
          <p class="tiny muted">تقدر تطبعها أو تحفظها PDF من الموبايل.</p>
        </div>

        ${reviewBlock}

        <div class="card row" style="gap:12px">
          <span style="width:40px;height:40px;border-radius:12px;background:var(--paper-2);display:grid;place-items:center;color:var(--navy)">${icon('phone', 20)}</span>
          <div class="grow"><b class="small">محتاج مساعدة؟</b><div class="tiny muted">كلمنا على ${esc(WC.S.catalog.settings.shop_phone || '')}</div></div>
          <a class="btn sm soft" href="tel:${esc(WC.S.catalog.settings.shop_phone || '')}">اتصال</a>
        </div>
      </div>`,
    });
  }

  WC.actions['star'] = (d, el) => {
    const form = el.closest('form');
    form.querySelector('input[name=rating]').value = d.n;
    form.querySelectorAll('#stars .chip').forEach((c) => c.classList.toggle('active', Number(c.dataset.n) <= Number(d.n)));
  };
  WC.forms['review'] = async (form) => {
    const rating = form.querySelector('input[name=rating]').value;
    if (!rating) return toast('اختار عدد النجوم', 'err');
    try {
      const d = new FormData(form);
      await api(`/api/orders/${form.dataset.id}/review`, { method: 'POST', body: { rating: Number(rating), text: d.get('text') } });
      toast('شكراً لتقييمك', 'ok');
      render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['quote-accept'] = (d) => quoteDecision(d.id, 'accept');
  WC.actions['quote-reject'] = (d) => quoteDecision(d.id, 'reject');
  async function quoteDecision(id, decision) {
    if (decision === 'reject' && !confirm('متأكد إنك مش موافق؟ الطلب هيتلغي.')) return;
    try {
      await api(`/api/orders/${id}/quote-decision`, { method: 'POST', body: { decision } });
      toast(decision === 'accept' ? 'تمت الموافقة، بدأنا الإصلاح' : 'تم إلغاء الطلب', 'ok');
      render();
    } catch (e) { toast(e.message, 'err'); }
  }

  /* ----------------------------------------------------------------- SELL */
  WC.S.sellPhotos = [];
  WC.actions['sell-again'] = () => { const f = document.querySelector('form'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  route('/sell', async () => {
    if (!WC.S.user) return { redirect: '/login' };
    const { listings } = await api('/api/listings?mine=1');
    const cat = WC.S.catalog;
    const rate = cat.settings.commission_rate;
    if (location.hash.includes('list=1')) setTimeout(() => { const b = document.getElementById('sell-listings'); if (b) b.scrollIntoView({ block: 'start' }); }, 60);
    return shell({
      title: 'بيع ساعتك',
      sub: 'اعرضها علينا، وإحنا نسوقها ونبيعها',
      right: bellBtn(),
      body: `
      <div class="wrap stack-lg" style="padding-top:16px">
        <div class="card" style="background:linear-gradient(150deg,#16324e,#0b1a2b);color:#fff;border:0">
          <div class="tiny" style="color:var(--gold-soft);letter-spacing:.1em">QASAS SELL</div>
          <h2 style="font-size:19px;margin:6px 0">ساعتك القديمة فلوس في جيبك</h2>
          <p class="small" style="color:rgba(255,255,255,.75)">ارفع صورها وبياناتها، الإدارة بتراجع الإعلان قبل النشر${rate ? `، والعمولة ${esc(rate)}% من سعر البيع` : ''}.</p>
        </div>

        <form class="card stack" data-form="listing">
          <b>بيانات الساعة</b>
          <div class="field-row">
            <div class="field"><label>الماركة</label><input class="input" name="brand" placeholder="سيكو" required></div>
            <div class="field"><label>الموديل</label><input class="input" name="model" placeholder="5 Sports"></div>
          </div>
          <div class="field-row">
            <div class="field"><label>رقم المرجع (اختياري)</label><input class="input" name="ref_no" placeholder="SRPD55"></div>
            <div class="field"><label>سعر البيع المطلوب (ج.م)</label><input class="input" name="asking_price" inputmode="numeric" placeholder="4500" required></div>
          </div>
          <div class="field">
            <label>حالة الساعة</label>
            <div class="chips">${cat.conditions.map((c) => `<button type="button" class="chip" data-act="sell-cond" data-code="${c.code}">${esc(c.ar)}</button>`).join('')}</div>
            <input type="hidden" name="condition" value="">
          </div>
          <div class="field"><label>وصف إضافي</label><textarea class="textarea" name="description" placeholder="سنة الشراء، العلبة والأوراق، أي خدوش…"></textarea></div>
          <div class="field">
            <label>صور الساعة</label>
            <div class="photo-picker"><div class="picks" id="sell-picks"></div>
              <input type="file" id="sell-photo-input" accept="image/jpeg,image/png,image/webp" multiple hidden>
              <button type="button" class="btn soft" data-act="sell-photo">${icon('camera', 18)} إضافة صور</button>
            </div>
          </div>
          <button class="btn gold" type="submit">إرسال العرض للمراجعة</button>
        </form>

        <section class="stack" id="sell-listings">
          <div class="section-title"><h2>عروضي</h2></div>
          ${WC.S.sellJustSent ? `<div class="help-note info">تم إرسال عرضك. هيظهر هنا بحالة «قيد المراجعة» لحد ما الإدارة تراجعه وتنشره في المتجر.</div>` : ''}
          ${!listings.length ? `<div class="card center"><p class="small muted">مفيش عروض لسه.</p></div>` : listings.map((l) => `
            <div class="card stack">
              <div class="row-between">
                <div><b class="small">${esc(l.brand)} ${esc(l.model || '')}</b><div class="tiny muted">${money(l.asking_price)} · ${esc((cat.conditions.find((c) => c.code === l.condition) || {}).ar || '')}</div></div>
                ${l.status === 'approved' ? '<span class="pill ok">منشور</span>' : l.status === 'rejected' ? '<span class="pill danger">مرفوض</span>' : l.status === 'sold' ? '<span class="pill gold">اتباعت</span>' : '<span class="pill warn">قيد المراجعة</span>'}
              </div>
              ${l.photos && l.photos.length ? `<div class="photo-grid">${l.photos.slice(0, 4).map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : ''}
              ${l.admin_note ? `<p class="small" style="color:var(--danger)">سبب الرفض: ${esc(l.admin_note)}</p>` : ''}
              ${l.status === 'rejected' ? `<button class="btn sm soft" data-act="sell-again">عدّل العرض وابعت تاني</button>` : ''}
              <div class="tiny muted">${dateFmt(l.created_at)}</div>
            </div>`).join('')}
        </section>
      </div>`,
    });
  });

  WC.actions['sell-cond'] = (d, el) => {
    const form = el.closest('form');
    form.querySelector('input[name=condition]').value = d.code;
    form.querySelectorAll('[data-act=sell-cond]').forEach((c) => c.classList.toggle('active', c.dataset.code === d.code));
  };
  WC.actions['sell-photo'] = () => document.getElementById('sell-photo-input').click();
  WC.actions['sell-photo-del'] = (d, el) => { WC.S.sellPhotos.splice(Number(d.i), 1); el.closest('.pick').remove(); };

  WC.forms['listing'] = async (form) => {
    const d = new FormData(form);
    if (!d.get('condition')) return toast('اختار حالة الساعة', 'err');
    const fd = new FormData();
    ['brand', 'model', 'ref_no', 'asking_price', 'condition', 'description'].forEach((k) => fd.append(k, d.get(k) || ''));
    WC.S.sellPhotos.forEach((p) => fd.append('photos', p.file, p.file.name));
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await api('/api/listings', { method: 'POST', form: fd });
      WC.S.sellPhotos = [];
      WC.S.sellJustSent = true;
      toast('تم إرسال العرض للمراجعة', 'ok');
      await render();
      const box = document.getElementById('sell-listings');
      if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { toast(e.message, 'err'); }
    finally { btn.disabled = false; }
  };

  /* ----------------------------------------------------------------- SHOP */
  route('/shop', async () => {
    const { items } = await api('/api/shop');
    return shell({
      title: 'سوق الساعات',
      sub: 'ساعات متاحة للبيع الآن',
      right: bellBtn(),
      body: `
      <div class="wrap stack-lg" style="padding-top:16px">
        ${!items.length ? emptyState('shop', 'مفيش ساعات معروضة دلوقتي', 'تابعنا، بنضيف ساعات جديدة كل أسبوع.') : ''}
        <div class="stack">
          ${items.map((i) => `
            <button class="card" style="text-align:start;display:grid;gap:0;padding:0;overflow:hidden" data-act="shop-open" data-id="${i.id}">
              ${i.photos.length ? `<img src="${esc(i.photos[0])}" alt="" style="width:100%;aspect-ratio:16/10;object-fit:cover;background:var(--paper-2)">`
                : `<div style="aspect-ratio:16/10;background:linear-gradient(140deg,#122a44,#0b1a2b);display:grid;place-items:center;color:var(--gold)">${icon('watch', 46)}</div>`}
              <div style="padding:12px 14px 14px;display:grid;gap:4px">
                <div class="row-between"><b>${esc(i.brand)} ${esc(i.model || '')}</b><span class="bold gold">${money(i.price)}</span></div>
                <div class="row" style="gap:6px;flex-wrap:wrap">
                  <span class="pill">${esc((WC.S.catalog.conditions.find((c) => c.code === i.condition) || {}).ar || '')}</span>
                  ${i.is_demo ? '<span class="pill demo">بيانات تجريبية</span>' : ''}
                </div>
                <p class="tiny muted" style="text-align:start">${esc(i.description || '')}</p>
              </div>
            </button>`).join('')}
        </div>
        <div class="help-note info">الشراء بيتم بطلب من التطبيق، والإدارة بتكلمك لتأكيد الساعة وطريقة الدفع.</div>
      </div>`,
    });
  });

  WC.actions['shop-open'] = async (d) => {
    const { items } = await api('/api/shop');
    const item = items.find((i) => i.id === Number(d.id));
    if (!item) return;
    openSheet(`
      <h3>${esc(item.brand)} ${esc(item.model || '')}</h3>
      ${item.photos.length ? `<div class="photo-grid" style="grid-template-columns:1fr 1fr">${item.photos.map((p) => `<img src="${esc(p)}" alt="" style="aspect-ratio:4/3">`).join('')}</div>` : ''}
      <div class="card flat" style="margin-top:10px">
        <div class="quote-line"><span>السعر</span><span>${money(item.price)}</span></div>
        <div class="quote-line"><span>الحالة</span><span>${esc((WC.S.catalog.conditions.find((c) => c.code === item.condition) || {}).ar || '')}</span></div>
        ${item.ref_no ? `<div class="quote-line"><span>رقم المرجع</span><span>${esc(item.ref_no)}</span></div>` : ''}
        ${item.is_demo ? '<div class="help-note demo" style="margin-top:8px">الساعة دي بيانات تجريبية للعرض.</div>' : ''}
        <p class="small muted" style="margin-top:8px">${esc(item.description || '')}</p>
      </div>
      <form class="stack" data-form="buy" data-id="${item.id}" style="margin-top:12px">
        <div class="field"><label>اسمك</label><input class="input" name="name" value="${esc(WC.S.user?.name || '')}" required></div>
        <div class="field"><label>رقم الموبايل</label><input class="input" name="phone" inputmode="tel" value="${esc(WC.S.user?.phone || '')}" required></div>
        <div class="field"><label>ملاحظة (اختياري)</label><input class="input" name="note" placeholder="مثال: عايز أشوفها في الفرع"></div>
        <button class="btn gold" type="submit">اطلب الساعة دي</button>
      </form>`);
  };
  WC.forms['buy'] = async (form) => {
    try {
      const d = new FormData(form);
      const res = await api(`/api/shop/${form.dataset.id}/buy-request`, { method: 'POST', body: { name: d.get('name'), phone: d.get('phone'), note: d.get('note') } });
      closeSheet();
      toast(res.message || 'وصلنا طلبك', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  /* -------------------------------------------------------------- ACCOUNT */
  route('/account', async () => {
    if (!WC.S.user) return { redirect: '/login' };
    const u = WC.S.user;
    const initials = u.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
    const links = [
      { to: '/orders', ico: 'orders', label: 'طلباتي', sub: 'متابعة كل طلب' },
      { to: '/account/warranties', ico: 'shield', label: 'ضماناتي', sub: 'أرقام الضمان ومدته' },
      { to: '/account/addresses', ico: 'pin', label: 'عناويني', sub: 'عناوين الاستلام' },
      { to: '/account/notifications', ico: 'bell', label: 'الإشعارات', sub: WC.S.unread ? `${WC.S.unread} جديد` : 'كل حاجة مقروءة' },
      { to: '/sell?list=1', ico: 'tag', label: 'عروض البيع', sub: 'ساعاتك المعروضة' },
    ];
    return shell({
      title: 'حسابي',
      sub: u.phone,
      right: bellBtn(),
      body: `
      <div class="wrap stack-lg" style="padding-top:16px">
        <div class="card row" style="gap:14px">
          <div style="width:56px;height:56px;border-radius:18px;background:linear-gradient(140deg,#16324e,#0b1a2b);color:var(--gold-soft);display:grid;place-items:center;font-weight:800;font-size:18px">${esc(initials)}</div>
          <div class="grow"><b style="font-size:16px">${esc(u.name)}</b><div class="tiny muted">${esc(u.phone)}${u.email ? ' · ' + esc(u.email) : ''}</div></div>
          <button class="btn sm soft" data-act="profile-edit">تعديل</button>
        </div>

        <div class="card stack" style="padding:6px 0">
          ${links.map((l, i) => `
            <a class="row" href="#${l.to}" style="padding:12px 16px;${i ? 'border-top:1px solid #f0ece3' : ''}">
              <span style="width:36px;height:36px;border-radius:11px;background:var(--paper-2);display:grid;place-items:center;color:var(--navy)">${icon(l.ico, 18)}</span>
              <div class="grow"><b class="small">${l.label}</b><div class="tiny muted">${esc(l.sub)}</div></div>
              ${icon('chevron', 16)}
            </a>`).join('')}
        </div>

        <button class="btn soft" data-act="change-pw">تغيير الباسورد</button>

        <div class="card stack">
          <b class="small">التطبيق على موبايلك</b>
          <p class="tiny muted">Qasas بيشتغل كتطبيق من غير متجر: يفتح على الشاشة الكاملة، والواجهة بتشتغل حتى لو النت قطع.</p>
          <button class="btn soft" data-act="install-help">إزاي أثبته؟</button>
        </div>

        ${u.role === 'admin' ? `<a class="btn ghost" href="#/admin">لوحة الإدارة</a>` : ''}
        ${u.role === 'technician' ? `<a class="btn ghost" href="#/tech">شاشة الفني</a>` : ''}
        <button class="btn danger" data-act="logout">تسجيل الخروج</button>
        <p class="tiny muted center">Qasas · نسخة MVP</p>
      </div>`,
    });
  });

  WC.actions['profile-edit'] = () => {
    const u = WC.S.user;
    openSheet(`
      <h3>تعديل البيانات</h3>
      <form class="stack" data-form="profile">
        <div class="field"><label>الاسم</label><input class="input" name="name" value="${esc(u.name)}"></div>
        <div class="field"><label>الإيميل (اختياري)</label><input class="input" name="email" type="email" value="${esc(u.email || '')}"></div>
        <button class="btn gold" type="submit">حفظ</button>
      </form>`);
  };
  WC.forms['profile'] = async (form) => {
    try {
      const d = new FormData(form);
      await api('/api/me', { method: 'PATCH', body: { name: d.get('name'), email: d.get('email') } });
      await refreshMe();
      closeSheet();
      toast('تم الحفظ', 'ok');
      render();
    } catch (e) { toast(e.message, 'err'); }
  };

  WC.actions['change-pw'] = () => {
    openSheet(`
      <h3>تغيير الباسورد</h3>
      <form class="stack" data-form="change-pw">
        <div class="field"><label>الباسورد الحالي</label><input class="input" name="current_password" type="password" autocomplete="current-password" required></div>
        <div class="field"><label>الباسورد الجديد</label><input class="input" name="new_password" type="password" autocomplete="new-password" placeholder="6 حروف أو أرقام على الأقل" required></div>
        <button class="btn gold" type="submit">حفظ</button>
      </form>`);
  };
  WC.forms['change-pw'] = async (form) => {
    const d = new FormData(form);
    try {
      await api('/api/auth/change-password', { method: 'POST', body: {
        current_password: d.get('current_password'), new_password: d.get('new_password'),
      } });
      closeSheet();
      toast('تم تغيير الباسورد', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  route('/account/warranties', async () => {
    if (!WC.S.user) return { redirect: '/login' };
    const { warranties } = await api('/api/warranties');
    return shell({
      title: 'ضماناتي',
      sub: `${warranties.length} ضمان`,
      back: true,
      body: `
      <div class="wrap stack" style="padding-top:16px">
        ${!warranties.length ? emptyState('shield', 'مفيش ضمانات لسه', 'الضمان بيتصدر مع كل إصلاح بيتم.') : ''}
        ${warranties.map((w) => `
          <div class="card stack" style="${w.active ? 'border-color:#cfe6da' : ''}">
            <div class="row-between">
              <div><b class="small">${esc(w.service)}</b><div class="tiny muted">${esc(w.brand)} ${esc(w.model || '')} · ${esc(w.order_no)}</div></div>
              ${w.active ? '<span class="pill ok">ساري</span>' : '<span class="pill grey">انتهى</span>'}
            </div>
            <div class="row-between tiny muted"><span>رقم الضمان</span><b class="bold" style="color:var(--ink)">${esc(w.warranty_no)}</b></div>
            <div class="row" style="gap:20px"><div><div class="tiny muted">من</div><div class="small bold">${esc(w.start_date)}</div></div>
              <div><div class="tiny muted">لحد</div><div class="small bold">${esc(w.end_date)}</div></div></div>
            <p class="tiny muted">${esc(w.terms || '')}</p>
            <a class="btn sm soft" href="/print/warranty/${w.order_id}" target="_blank" rel="noopener">طباعة الكارت</a>
          </div>`).join('')}
      </div>`,
    });
  });

  route('/account/addresses', async () => {
    if (!WC.S.user) return { redirect: '/login' };
    const { addresses } = await api('/api/addresses');
    return shell({
      title: 'عناويني',
      sub: 'عناوين استلام الساعة',
      back: true,
      right: `<button class="icon-btn" data-act="address-add" aria-label="إضافة">${icon('plus', 20)}</button>`,
      body: `
      <div class="wrap stack" style="padding-top:16px">
        ${!addresses.length ? emptyState('pin', 'مفيش عناوين', 'ضيف عنوان عشان مندوب الاستلام يوصلك.', `<button class="btn gold" data-act="address-add">إضافة عنوان</button>`) : ''}
        ${addresses.map((a) => `
          <div class="card stack">
            <div class="row-between"><b class="small">${esc(a.label || 'عنوان')}</b>
              <button class="tiny" style="color:var(--danger);font-weight:700" data-act="address-del" data-id="${a.id}">حذف</button></div>
            <p class="small muted">${esc([a.governorate, a.city, a.area, a.street, a.building && 'عمارة ' + a.building, a.floor && 'دور ' + a.floor].filter(Boolean).join('، '))}</p>
            ${a.phone ? `<div class="tiny muted">${esc(a.phone)}</div>` : ''}
          </div>`).join('')}
      </div>`,
    });
  });
  WC.actions['address-add'] = () => openSheet(`
    <h3>عنوان جديد</h3>
    <form class="stack" data-form="address">
      <div class="field"><label>اسم العنوان</label><input class="input" name="label" placeholder="البيت / الشغل"></div>
      <div class="field-row">
        <div class="field"><label>المحافظة</label><input class="input" name="governorate" value="الإسكندرية"></div>
        <div class="field"><label>المنطقة</label><input class="input" name="area" placeholder="سموحة"></div>
      </div>
      <div class="field"><label>الشارع</label><input class="input" name="street" placeholder="شارع فوزي معاذ" required></div>
      <div class="field-row">
        <div class="field"><label>رقم العمارة</label><input class="input" name="building" inputmode="numeric"></div>
        <div class="field"><label>الدور</label><input class="input" name="floor" inputmode="numeric"></div>
      </div>
      <div class="field"><label>رقم الموبايل</label><input class="input" name="phone" inputmode="tel" value="${esc(WC.S.user?.phone || '')}"></div>
      <button class="btn gold" type="submit">حفظ العنوان</button>
    </form>`);
  WC.forms['address'] = async (form) => {
    try {
      const body = Object.fromEntries(new FormData(form).entries());
      await api('/api/addresses', { method: 'POST', body });
      closeSheet();
      toast('تم إضافة العنوان', 'ok');
      render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['address-del'] = async (d) => {
    try { await api(`/api/addresses/${d.id}`, { method: 'DELETE' }); toast('تم الحذف'); render(); }
    catch (e) { toast(e.message, 'err'); }
  };

  route('/account/notifications', async () => {
    if (!WC.S.user) return { redirect: '/login' };
    const { notifications } = await api('/api/notifications');
    return shell({
      title: 'الإشعارات',
      sub: notifications.length ? `${notifications.length} إشعار` : '',
      back: true,
      right: notifications.length ? `<button class="icon-btn" data-act="notif-readall" aria-label="تحديد الكل كمقروء">${icon('check', 20)}</button>` : '',
      body: `
      <div class="wrap stack" style="padding-top:16px">
        ${!notifications.length ? emptyState('bell', 'مفيش إشعارات', 'هنبلغك أول ما يحصل جديد على طلباتك.') : ''}
        ${notifications.map((n) => `
          <a class="card stack" href="${n.link ? esc(n.link) : '#/account'}" style="${n.read_at ? '' : 'border-color:#eddfc0;background:#fffdf7'}" data-act="notif-open" data-id="${n.id}">
            <div class="row-between"><b class="small">${esc(n.title)}</b><span class="tiny muted">${relTime(n.created_at)}</span></div>
            ${n.body ? `<p class="small muted">${esc(n.body)}</p>` : ''}
          </a>`).join('')}
      </div>`,
    });
  });
  WC.actions['notif-open'] = (d) => { api(`/api/notifications/${d.id}/read`, { method: 'POST' }).catch(() => {}); };
  WC.actions['notif-readall'] = async () => {
    await api('/api/notifications/read-all', { method: 'POST' });
    await refreshMe();
    toast('تم تحديد الكل كمقروء', 'ok');
    render();
  };

  /* ------------------------------------------------- input + photo wiring */
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const kind = el.dataset.change;
    if (kind === 'req-brand') { WC.S.req.brand = el.value; fetchEstimate(); }
    if (kind === 'req-model') WC.S.req.model = el.value;
    if (kind === 'req-desc') WC.S.req.description = el.value;
    if (kind === 'req-address') WC.S.req.address_text = el.value;
    if (kind === 'req-phone') WC.S.req.contact_phone = el.value;
    if (kind === 'est-brand') { WC.S.est.brand = el.value; runEstimate(); }
  });
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    if (el.dataset.change === 'req-desc') {
      WC.S.req.description = el.value;
      const btn = document.getElementById('req-next-2');
      const hint = document.getElementById('req-cta-hint2');
      const miss2 = reqMissing2(WC.S.req);
      if (btn) btn.classList.toggle('is-pending', miss2.length > 0);
      if (hint) { hint.hidden = miss2.length === 0; hint.textContent = miss2.length ? ('لسه محتاج: ' + miss2.join(' · ')) : ''; }
    }
    if (el.dataset.change === 'req-brand') {
      WC.S.req.brand = el.value;
      const btn = document.getElementById('req-next-1');
      const hint = document.getElementById('req-cta-hint');
      const miss1 = reqMissing1(WC.S.req);
      if (btn) btn.classList.toggle('is-pending', miss1.length > 0);
      if (hint) { hint.hidden = miss1.length === 0; hint.textContent = miss1.length ? ('لسه محتاج: ' + miss1.join(' · ')) : ''; }
    }
  });
  document.addEventListener('change', (e) => {
    const input = e.target;
    if (input.id === 'photo-input') {
      const files = Array.from(input.files || []).slice(0, 4 - WC.S.req.photos.length);
      for (const file of files) {
        if (file.size > 5 * 1024 * 1024) { toast('الصورة أكبر من 5 ميجا', 'err'); continue; }
        WC.S.req.photos.push({ file, preview: URL.createObjectURL(file) });
      }
      rerenderRequest();
    }
    if (input.id === 'sell-photo-input') {
      const files = Array.from(input.files || []).slice(0, 4 - WC.S.sellPhotos.length);
      for (const file of files) {
        if (file.size > 5 * 1024 * 1024) { toast('الصورة أكبر من 5 ميجا', 'err'); continue; }
        WC.S.sellPhotos.push({ file, preview: URL.createObjectURL(file) });
      }
      const picks = document.getElementById('sell-picks');
      if (picks) picks.innerHTML = WC.S.sellPhotos.map((p, i) => `<div class="pick"><img src="${p.preview}" alt=""><button type="button" data-act="sell-photo-del" data-i="${i}">✕</button></div>`).join('');
    }
  });

  WC.render = render;

  boot();
})();
