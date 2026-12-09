/* Qasas admin dashboard + technician screen (Arabic, responsive). */
(function () {
  'use strict';
  const WC = window.WC;
  if (!WC) return;
  const { route, api, esc, money, dateFmt, relTime, icon, emptyState, statusPill, demoBadge, openSheet, closeSheet, toast } = WC;

  const NAV = [
    { to: '/admin', label: 'نظرة عامة', ico: 'grid', exact: true, roles: ['admin'] },
    { to: '/admin/orders', label: 'الطلبات', ico: 'orders', roles: ['admin', 'receptionist'] },
    { to: '/admin/customers', label: 'العملاء', ico: 'users', roles: ['admin', 'receptionist'] },
    { to: '/admin/listings', label: 'عروض البيع', ico: 'tag', roles: ['admin'] },
    { to: '/admin/shop', label: 'المتجر', ico: 'shop', roles: ['admin'] },
    { to: '/admin/technicians', label: 'الفريق', ico: 'wrench', roles: ['admin'] },
    { to: '/admin/parts', label: 'المخزون', ico: 'box', roles: ['admin'] },
    { to: '/admin/finance', label: 'المالية', ico: 'money', roles: ['admin'] },
    { to: '/admin/settings', label: 'الضمان والإعدادات', ico: 'settings', roles: ['admin'] },
  ];
  const myRole = () => (WC.S.user && WC.S.user.role) || 'customer';
  const isAdmin = () => myRole() === 'admin';
  const navFor = () => NAV.filter((n) => n.roles.includes(myRole()));

  function adminShell(active, title, sub, body, right = '') {
    return `
      <div class="admin-shell">
        <aside class="admin-side">
          <div class="brand"><img src="/img/logo.svg" alt=""><div><b>Qasas</b><span>لوحة الإدارة</span></div></div>
          ${navFor().map((n) => `<a href="#${n.to}" class="${active === n.to ? 'active' : ''}">${n.label}</a>`).join('')}
          <a href="#/" style="margin-top:10px;color:rgba(255,255,255,.55)">← رجوع للتطبيق</a>
        </aside>
        <main class="admin-main">
          <div class="admin-top">
            <img src="/img/logo.svg" alt="" style="width:30px;height:30px;border-radius:9px">
            <div class="grow"><h1>${esc(title)}</h1>${sub ? `<div class="tiny" style="color:rgba(255,255,255,.6)">${esc(sub)}</div>` : ''}</div>
            ${right}
            <button class="icon-btn alert-btn" data-act="admin-alerts" aria-label="التنبيهات">
              ${icon('bell', 18)}<span class="alert-badge" id="alert-badge" hidden>0</span>
            </button>
            <a class="icon-btn" href="#/" aria-label="التطبيق">${icon('phone', 18)}</a>
          </div>
          <nav class="admin-tabs">
            ${navFor().map((n) => `<a href="#${n.to}" class="${active === n.to ? 'active' : ''}">${n.label}</a>`).join('')}
          </nav>
          <div class="admin-body">${body}</div>
        </main>
      </div>`;
  }
  const guard = () => {
    if (!WC.S.user) return { redirect: '/login' };
    if (WC.S.user.role === 'technician') return { redirect: '/tech' };
    if (!['admin', 'receptionist'].includes(WC.S.user.role)) return { redirect: '/' };
    return null;
  };
  // Pages only the owner sees: money, pricing, stock, settings, team, shop.
  const adminGuard = () => guard() || (isAdmin() ? null : { redirect: '/admin/orders' });

  /* --------------------------------------------------------- new-order bell */
  let alertTimer = null;
  let lastUnread = null;
  async function pollAlerts(quiet) {
    try {
      const r = await api('/api/admin/alerts');
      const badge = document.getElementById('alert-badge');
      if (badge) { badge.textContent = r.unread > 99 ? '99+' : String(r.unread); badge.hidden = !r.unread; }
      if (!quiet && lastUnread !== null && r.unread > lastUnread) toast(`${r.unread} تنبيه جديد`, 'ok');
      lastUnread = r.unread;
    } catch { /* offline: the badge just stays as it was */ }
  }
  WC.afterRender = (path) => {
    if (path.startsWith('/admin')) {
      pollAlerts(true);
      if (!alertTimer) alertTimer = setInterval(() => pollAlerts(false), 30000);
    } else if (alertTimer) {
      clearInterval(alertTimer); alertTimer = null; lastUnread = null;
    }
  };
  WC.actions['admin-alerts'] = async () => {
    const r = await api('/api/admin/alerts');
    openSheet(`
      <h3>تنبيهات الورشة</h3>
      ${r.items.length ? `<div class="stack">${r.items.map((n) => `
        <a class="card flat" href="${esc(n.link || '#/admin/orders')}" data-act="sheet-close" style="display:block">
          <div class="row-between"><b class="small">${esc(n.title)}</b><span class="tiny muted">${relTime(n.created_at)}</span></div>
          ${n.body ? `<div class="small muted">${esc(n.body)}</div>` : ''}
        </a>`).join('')}</div>` : '<p class="small muted">مفيش تنبيهات جديدة.</p>'}
      ${r.items.length ? `<button class="btn soft" data-act="admin-alerts-read">تحديد الكل كمقروء</button>` : ''}
    `);
  };
  WC.actions['admin-alerts-read'] = async () => {
    try {
      await api('/api/admin/alerts/read', { method: 'POST' });
      const badge = document.getElementById('alert-badge');
      if (badge) badge.hidden = true;
      lastUnread = 0;
      closeSheet();
    } catch (e) { toast(e.message, 'err'); }
  };

  /* ------------------------------------------------------------- overview */
  /* -------------------------------------------- الخطوة الجاية وإيصال الاستلام */
  function nextStepCard(o) {
    const n = o.next_step || {};
    let btn = '';
    if (n.available) {
      if (n.action === 'intake') btn = `<a class="btn gold" href="#/admin/orders/${o.id}/intake">افتح إيصال الاستلام</a>`;
      else if (n.action === 'quote') btn = `<button class="btn gold" type="button" data-act="scroll-quote">اكتب عرض السعر تحت</button>`;
      else btn = `<button class="btn gold" type="button" data-act="admin-next" data-id="${o.id}" data-status="${esc(n.action)}">${esc(n.title)}</button>`;
    }
    return `<div class="card stack" style="border-color:#eddfc0;grid-column:1/-1">
      <div class="row-between"><b class="small">الخطوة الجاية</b>${n.available ? '<span class="pill gold">متاحة دلوقتي</span>' : '<span class="pill">مستنية</span>'}</div>
      <div class="bold" style="font-size:16px">${esc(n.title || '—')}</div>
      <p class="small muted">${esc(n.reason || n.hint || '')}</p>
      ${btn}
    </div>`;
  }
  WC.actions['admin-next'] = async (d) => {
    try {
      await api(`/api/admin/orders/${d.id}`, { method: 'PATCH', body: { status: d.status } });
      toast('اتحدثت الحالة', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['scroll-quote'] = () => {
    const f = document.querySelector('[data-form="admin-quote"]');
    if (f) f.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const receiptUrl = (token) => `${location.origin}/r/intake/${token}`;
  WC.actions['share-receipt'] = async (d) => {
    const url = receiptUrl(d.token);
    const text = d.text || '';
    if (navigator.share) {
      try { await navigator.share({ title: 'إيصال استلام', text, url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('اتنسخ لينك الإيصال. الصقه في واتساب.', 'ok'); }
    catch (e) { toast(url, 'ok'); }
  };
  WC.actions['wa-receipt'] = (d) => {
    const raw = String(d.phone || '').replace(/[^0-9]/g, '');
    const intl = raw.startsWith('0') ? '2' + raw : raw;
    const msg = `${d.text || ''}\n${receiptUrl(d.token)}`;
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(msg)}`, '_blank');
  };
  WC.actions['sig-clear'] = () => {
    const c = document.querySelector('canvas[data-sig]');
    if (!c) return;
    const cx = c.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
    delete c.dataset.drawn;
  };
  function initSigPad() {
    const c = document.querySelector('canvas[data-sig]');
    if (!c || c.dataset.bound) return;
    c.dataset.bound = '1';
    const cx = c.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
    cx.lineWidth = 2.6; cx.lineCap = 'round'; cx.strokeStyle = '#0b1a2b';
    let drawing = false;
    const pt = (e) => {
      const r = c.getBoundingClientRect();
      const t = (e.touches && e.touches[0]) ? e.touches[0] : e;
      return { x: (t.clientX - r.left) * (c.width / r.width), y: (t.clientY - r.top) * (c.height / r.height) };
    };
    const start = (e) => { drawing = true; const p = pt(e); cx.beginPath(); cx.moveTo(p.x, p.y); e.preventDefault(); };
    const move = (e) => { if (!drawing) return; const p = pt(e); cx.lineTo(p.x, p.y); cx.stroke(); c.dataset.drawn = '1'; e.preventDefault(); };
    const stop = () => { drawing = false; };
    c.addEventListener('mousedown', start);
    c.addEventListener('mousemove', move);
    c.addEventListener('mouseup', stop);
    c.addEventListener('mouseleave', stop);
    c.addEventListener('touchstart', start, { passive: false });
    c.addEventListener('touchmove', move, { passive: false });
    c.addEventListener('touchend', stop);
  }
  if (document.body) new MutationObserver(() => initSigPad()).observe(document.body, { childList: true, subtree: true });

  WC.forms['admin-intake-full'] = async (form) => {
    const fd = new FormData(form);
    const canvas = form.querySelector('canvas[data-sig]');
    const accs = Array.from(form.querySelectorAll('input[name="acc"]:checked')).map((x) => x.value);
    const extra = String(fd.get('accessories_extra') || '').split(/[،,]/).map((x) => x.trim()).filter(Boolean);
    const body = {
      receiver_name: fd.get('receiver_name'), customer_name: fd.get('customer_name'),
      customer_phone: fd.get('customer_phone'), brand: fd.get('brand'), model: fd.get('model'),
      watch_type: fd.get('watch_type'), serial_no: fd.get('serial_no'),
      condition_notes: fd.get('condition_notes'), problem_notes: fd.get('problem_notes'),
      estimate_min: fd.get('estimate_min'), estimate_max: fd.get('estimate_max'),
      accessories: accs.concat(extra),
      signature: canvas && canvas.dataset.drawn ? canvas.toDataURL('image/png') : null,
    };
    try {
      await api(`/api/admin/orders/${form.dataset.id}/intake`, { method: 'PUT', body });
      toast('الإيصال اتحفظ', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };

  route('/admin', async () => {
    const g = adminGuard(); if (g) return g;
    const o = await api('/api/admin/overview');
    const f = o.finance;
    return adminShell('/admin', 'نظرة عامة', 'كل حاجة بتحصل في Qasas', `
      <div class="kpi-grid">
        <div class="kpi navy"><div class="k">طلبات شغالة</div><div class="v">${o.orders.open}</div></div>
        <div class="kpi"><div class="k">في انتظار موافقة العميل</div><div class="v">${o.orders.awaiting_approval}</div></div>
        <div class="kpi"><div class="k">إجمالي الطلبات</div><div class="v">${o.orders.total}</div></div>
        <div class="kpi gold"><div class="k">الصافي من المحصّل</div><div class="v">${money(f.profit)}</div></div>
        <div class="kpi"><div class="k">مستحق على العملاء</div><div class="v">${money(f.outstanding)}</div></div>
      </div>

      ${o.demo_rows.orders || o.demo_rows.shop ? `<div class="help-note demo">فيه ${o.demo_rows.orders} طلب و${o.demo_rows.shop} ساعة بعلامة «بيانات تجريبية» — دي أمثلة للعرض بس ومش محسوبة كطلبات حقيقية. امسحها من قاعدة البيانات لو هتبدأ شغل حقيقي.</div>` : ''}

      <div class="card">
        <div class="section-title" style="margin-bottom:10px"><h2 style="font-size:15px">المالية</h2><a class="link" href="#/admin/finance">التفاصيل</a></div>
        <div class="quote-line"><span>محصّل</span><b>${money(f.revenue)}</b></div>
        <div class="quote-line"><span>مصروفات</span><b>${money(f.expense)}</b></div>
        <div class="quote-line"><span>لسه عند العملاء</span><b style="color:var(--danger)">${money(f.outstanding)}</b></div>
        <div class="quote-line"><span>أجرة إصلاح</span><b>${money(f.labor)}</b></div>
        <div class="quote-line"><span>هامش قطع الغيار</span><b>${money(f.parts_margin)}</b></div>
        <div class="quote-line"><span>رسوم استلام/تسليم</span><b>${money(f.fees)}</b></div>
        <div class="quote-line"><span>عمولة بيع</span><b>${money(f.commission)}</b></div>
        <p class="tiny muted" style="margin-top:8px">الشهر الحالي: إيراد ${money(f.month_revenue)} · مصروف ${money(f.month_expense)}</p>
      </div>

      <div class="kpi-grid">
        <div class="kpi"><div class="k">عملاء</div><div class="v">${o.customers}</div></div>
        <div class="kpi"><div class="k">فنيين</div><div class="v">${o.technicians}</div></div>
        <div class="kpi"><div class="k">عروض بيع للمراجعة</div><div class="v">${o.listings.pending}</div></div>
        <div class="kpi"><div class="k">طلبات شراء جديدة</div><div class="v">${o.shop.buy_requests}</div></div>
      </div>

      <div class="overview-bottom">
        <div class="card">
          <b class="small">حالة الطلبات</b>
          <div class="status-counts">
            ${WC.S.catalog.statuses.map((s) => `<div class="row-between small"><span>${esc(s.ar)}</span><b>${o.orders.by_status[s.code] || 0}</b></div>`).join('')}
          </div>
        </div>

        ${o.low_stock.length ? `<div class="card">
          <b class="small">قطع غيار قربت تخلص</b>
          ${o.low_stock.map((p) => `<div class="row-between small" style="padding-top:6px"><span>${esc(p.name)}</span><b style="color:var(--danger)">${p.qty} متبقي</b></div>`).join('')}
        </div>` : `<div class="card"><b class="small">قطع غيار</b><p class="small muted" style="margin-top:6px">كل القطع فوق حد التنبيه.</p></div>`}
      </div>
    `, `<a class="icon-btn" href="#/admin/orders" aria-label="الطلبات">${icon('orders', 18)}</a>`);
  });

  /* --------------------------------------------------------------- orders */
  route('/admin/orders', async () => {
    const g = guard(); if (g) return g;
    const status = WC.S.adminStatus || 'all';
    const { orders } = await api(`/api/admin/orders?status=${encodeURIComponent(status)}`);
    return adminShell('/admin/orders', 'الطلبات', `${orders.length} طلب`, `
      <div class="chips" style="margin-bottom:4px">
        <button class="chip ${status === 'all' ? 'active' : ''}" data-act="admin-filter" data-status="all">الكل</button>
        ${WC.S.catalog.statuses.map((s) => `<button class="chip ${status === s.code ? 'active' : ''}" data-act="admin-filter" data-status="${s.code}">${esc(s.ar)}</button>`).join('')}
        <button class="chip ${status === 'cancelled' ? 'active' : ''}" data-act="admin-filter" data-status="cancelled">ملغي</button>
      </div>
      ${!orders.length ? emptyState('orders', 'مفيش طلبات', 'أول ما يجي طلب هيظهر هنا.') : ''}
      <div class="stack">
        ${orders.map((o) => `
          <a class="admin-order-row" href="#/admin/orders/${o.id}">
            <div class="l1"><span class="no">${esc(o.order_no)}</span><span style="display:flex;gap:6px;align-items:center">${demoBadge(o.is_demo)}${statusPill(o.status)}</span></div>
            <div class="brand">${esc(o.brand)} ${esc(o.model || '')} · <span class="small muted">${esc(o.service || '')}</span></div>
            <div class="row-between"><span class="tiny muted">${esc(o.customer_name || '')} · ${esc(o.customer_phone || '')}</span><span class="tiny muted">${dateFmt(o.created_at)}</span></div>
          </a>`).join('')}
      </div>
    `);
  });
  WC.actions['admin-filter'] = (d) => { WC.S.adminStatus = d.status; WC.render(); };

  route('/admin/orders/:id', async (m) => {
    const g = guard(); if (g) return g;
    const [{ order: o }, { technicians }] = await Promise.all([api(`/api/orders/${m.id}`), api('/api/admin/technicians')]);
    const st = WC.S.catalog.serviceTypes.find((s) => s.id === o.service_type_id) || {};
    const q = o.quote || {};
    const reportParts = (o.report && o.report.parts) || [];
    const rpSale = reportParts.reduce((a, rp) => a + rp.qty * rp.unit_sale, 0);
    const rpCost = reportParts.reduce((a, rp) => a + rp.qty * rp.unit_cost, 0);
    const mid = Math.round(((o.estimate_min || 0) + (o.estimate_max || 0)) / 2);
    return adminShell('/admin/orders', `طلب ${o.order_no}`, `${o.brand} · ${o.service}`, `
      <div class="detail-grid">
      <div class="row" style="gap:8px;flex-wrap:wrap;grid-column:1/-1">
        ${statusPill(o.status)}${demoBadge(o.is_demo)}
        <a class="btn sm soft" href="#/admin/orders">كل الطلبات</a>
      </div>

      ${nextStepCard(o)}

      <div class="card stack">
        <b class="small">بيانات العميل والاستلام</b>
        <div class="quote-line"><span>العميل</span><span>${esc(o.customer_name || '')}</span></div>
        <div class="quote-line"><span>الموبايل</span><span><a href="tel:${esc(o.contact_phone || o.customer_phone || '')}" style="color:var(--gold-dark);font-weight:700">${esc(o.contact_phone || o.customer_phone || '')}</a></span></div>
        <div class="quote-line"><span>الطريقة</span><span>${o.pickup_method === 'home' ? 'استلام من البيت' : 'تسليم في الفرع'}</span></div>
        ${o.address_text ? `<div class="quote-line"><span>العنوان</span><span style="max-width:62%;text-align:end">${esc(o.address_text)}</span></div>` : ''}
        <div class="quote-line"><span>الساعة</span><span>${esc(o.brand)} ${esc(o.model || '')}</span></div>
        <div class="quote-line"><span>المشكلة</span><span>${esc((WC.S.catalog.problems.find((p) => p.code === o.problem) || {}).ar || o.problem)}</span></div>
        <div class="quote-line"><span>التقدير المبدئي</span><span>${WC.moneyRange(o.estimate_min, o.estimate_max)}</span></div>
        <p class="small muted">${esc(o.description || '')}</p>
        ${o.photos.length ? `<div class="photo-grid">${o.photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : ''}
      </div>

      <div class="card stack">
        <b class="small">طباعة</b>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <a class="btn sm soft" href="/print/receipt/${o.id}" target="_blank" rel="noopener">إيصال استلام</a>
          ${o.quote ? `<a class="btn sm soft" href="/print/quote/${o.id}" target="_blank" rel="noopener">عرض السعر</a>` : ''}
          ${o.warranty ? `<a class="btn sm soft" href="/print/warranty/${o.id}" target="_blank" rel="noopener">كارت الضمان</a>` : ''}
        </div>
        <p class="tiny muted">بتفتح صفحة نضيفة تطبعها أو تحفظها PDF من الموبايل.</p>
      </div>

      <div class="card stack">
        <b class="small">الفلوس على الطلب</b>
        <div class="quote-line"><span>الإجمالي</span><b>${money(o.total)}</b></div>
        <div class="quote-line"><span>المدفوع</span><b style="color:var(--ok)">${money(o.paid)}</b></div>
        <div class="quote-line"><span>المتبقي</span><b style="color:${o.outstanding ? 'var(--danger)' : 'var(--ok)'}">${money(o.outstanding)}</b></div>
        ${(o.payments || []).length ? `<div class="stack" style="gap:4px;margin-top:6px">${o.payments.map((p) => `
          <div class="row-between tiny muted">
            <span>${p.kind === 'deposit' ? 'عربون' : p.kind === 'refund' ? 'استرداد' : 'دفعة'} ${money(p.amount)} · ${dateFmt(p.created_at)}</span>
            ${isAdmin() ? `<button class="link" data-act="admin-pay-del" data-id="${o.id}" data-pid="${p.id}">حذف</button>` : ''}
          </div>`).join('')}</div>` : '<p class="tiny muted">مفيش مدفوعات مسجلة.</p>'}
        ${o.status !== 'cancelled' ? `
        <form class="form-grid" data-form="admin-payment" data-id="${o.id}" style="margin-top:6px">
          <div class="form-grid three">
            <div class="field"><label>المبلغ</label><input class="input" name="amount" inputmode="numeric" required placeholder="0"></div>
            <div class="field"><label>النوع</label><select class="select" name="kind"><option value="deposit">عربون</option><option value="payment" selected>دفعة</option><option value="refund">استرداد</option></select></div>
            <div class="field"><label>الطريقة</label><select class="select" name="method"><option value="cash">كاش</option><option value="instapay">إنستاباي</option><option value="wallet">محفظة موبايل</option><option value="card">كارت</option><option value="other">تاني</option></select></div>
          </div>
          <div class="field"><label>ملاحظة</label><input class="input" name="note" placeholder="اختياري"></div>
          <button class="btn" type="submit">تسجيل الدفعة</button>
          ${o.outstanding ? `<button class="btn soft" type="button" data-act="admin-pay-rest" data-id="${o.id}" data-amount="${o.outstanding}">تحصيل المتبقي ${money(o.outstanding)}</button>` : ''}
        </form>` : ''}
        <p class="tiny muted">كل دفعة بتتسجل في المالية مربوطة بالطلب، والعميل بيوصله إشعار.</p>
      </div>

      <div class="card stack">
        <b class="small">تفاصيل الاستلام</b>
        ${o.intake
          ? `<div class="row-between"><span class="pill ok">إيصال الاستلام محفوظ</span><a class="btn sm soft" href="#/admin/orders/${o.id}/intake">تعديل الإيصال</a></div>`
          : `<p class="small muted">${esc((o.next_step || {}).reason || 'الاستمارة الكاملة بتتفتح من كارت «الخطوة الجاية» فوق.')}</p>`}
        <form class="form-grid" data-form="admin-intake" data-id="${o.id}">
          <div class="field"><label>رقم السيريال</label><input class="input" name="serial_no" value="${esc(o.serial_no || '')}" placeholder="اختياري"></div>
          <div class="row" style="gap:16px;flex-wrap:wrap">
            <label class="check"><input type="checkbox" name="has_box" ${o.has_box ? 'checked' : ''}> معاه علبة</label>
            <label class="check"><input type="checkbox" name="has_extra_strap" ${o.has_extra_strap ? 'checked' : ''}> معاه سوار إضافي</label>
          </div>
          <button class="btn sm" type="submit">حفظ تفاصيل الاستلام</button>
        </form>
        <div class="form-grid two">
          <div class="field"><label>صور الاستلام (قبل)</label><input type="file" accept="image/*" multiple data-photo-input data-id="${o.id}" data-stage="intake"></div>
          <div class="field"><label>صور بعد الإصلاح</label><input type="file" accept="image/*" multiple data-photo-input data-id="${o.id}" data-stage="after"></div>
        </div>
        <div class="photo-pairs">
          <div><span class="tiny muted">قبل (${o.photos.length})</span>
            ${o.photos.length ? `<div class="photo-grid">${o.photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : '<p class="tiny muted">مفيش صور.</p>'}</div>
          <div><span class="tiny muted">بعد (${o.after_photos.length})</span>
            ${o.after_photos.length ? `<div class="photo-grid">${o.after_photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : '<p class="tiny muted">مفيش صور.</p>'}</div>
        </div>
      </div>

      <form class="card form-grid" data-form="admin-status" data-id="${o.id}">
        <b class="small">تحديث الحالة</b>
        <div class="form-grid two">
          <div class="field"><label>الحالة</label>
            <select class="select" name="status">
              ${WC.S.catalog.statuses.map((s) => `<option value="${s.code}" ${o.status === s.code ? 'selected' : ''}>${esc(s.ar)}</option>`).join('')}
              <option value="cancelled" ${o.status === 'cancelled' ? 'selected' : ''}>ملغي</option>
            </select>
          </div>
          <div class="field"><label>الفني المسؤول</label>
            <select class="select" name="technician_id">
              <option value="">بدون</option>
              ${technicians.map((t) => `<option value="${t.id}" ${o.technician_id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field"><label>ملاحظة داخلية (اختياري)</label><input class="input" name="note" placeholder="مثال: العميل طلب استلام بعد 6"></div>
        <button class="btn" type="submit">حفظ التحديث</button>
        <p class="tiny muted">التسليم بيتطلب عرض سعر موافق عليه وضمان مُصدر.</p>
      </form>

      <form class="card form-grid" data-form="admin-quote" data-id="${o.id}">
        <b class="small">عرض السعر ${q.id ? `<span class="pill ${q.status === 'accepted' ? 'ok' : q.status === 'rejected' ? 'danger' : 'gold'}">${q.status === 'accepted' ? 'موافق' : q.status === 'rejected' ? 'مرفوض' : 'مُرسل'}</span>` : ''}</b>
        <div class="form-grid three">
          <div class="field"><label>أجرة الإصلاح</label><input class="input" name="labor_fee" inputmode="numeric" value="${q.labor_fee || mid}"></div>
          <div class="field"><label>قطع الغيار (بيع)</label><input class="input" name="parts_sale" inputmode="numeric" value="${q.parts_sale || rpSale || 0}"></div>
          <div class="field"><label>تكلفة القطع (علينا)</label><input class="input" name="parts_cost" inputmode="numeric" value="${q.parts_cost || rpCost || 0}"></div>
          <div class="field"><label>استلام من البيت</label><input class="input" name="pickup_fee" inputmode="numeric" value="${q.pickup_fee ?? (o.pickup_method === 'home' ? WC.S.catalog.settings.pickup_fee : 0)}"></div>
          <div class="field"><label>تسليم</label><input class="input" name="delivery_fee" inputmode="numeric" value="${q.delivery_fee ?? (o.pickup_method === 'home' ? WC.S.catalog.settings.delivery_fee : 0)}"></div>
          <div class="field"><label>خصم</label><input class="input" name="discount" inputmode="numeric" value="${q.discount || 0}"></div>
        </div>
        <div class="field"><label>ملاحظة للعميل</label><input class="input" name="note" value="${esc(q.note || '')}" placeholder="مثال: الماكينة محتاجة تنظيف وتغيير عجل"></div>
        <button class="btn gold" type="submit">إرسال عرض السعر للعميل</button>
        <p class="tiny muted">إرسال عرض سعر بينقل الطلب لمرحلة «في انتظار موافقة العميل» ويبعتله إشعار.</p>
      </form>

      <form class="card form-grid" data-form="admin-report" data-id="${o.id}">
        <b class="small">تقرير الفني</b>
        <div class="field"><label>التشخيص</label><textarea class="textarea" name="diagnosis" placeholder="العطل اللي اتحدد بعد الفحص">${esc((o.report || {}).diagnosis || '')}</textarea></div>
        <div class="field"><label>الشغل اللي اتعمل</label><textarea class="textarea" name="work_done" placeholder="الأجزاء اللي اتغيرت والخطوات">${esc((o.report || {}).work_done || '')}</textarea></div>
        <div class="field"><label>قطع مستخدمة</label><input class="input" name="parts_used" placeholder="بطارية SR626 × 1" value="${esc((o.report || {}).parts_used || '')}"></div>
        ${reportParts.length ? `<div class="tiny muted">من المخزون: ${reportParts.map((rp) => `${esc(rp.name)} × ${rp.qty}`).join(' · ')}</div>` : ''}
        <button class="btn soft" type="submit">حفظ التقرير</button>
      </form>

      <form class="card form-grid" data-form="admin-warranty" data-id="${o.id}">
        <b class="small">الضمان ${o.warranty ? `<span class="pill ok">${esc(o.warranty.warranty_no)}</span>` : ''}</b>
        ${o.warranty ? `
          <div class="quote-line"><span>من</span><span>${esc(o.warranty.start_date)}</span></div>
          <div class="quote-line"><span>لحد</span><span>${esc(o.warranty.end_date)}</span></div>
          <p class="tiny muted">${esc(o.warranty.terms || '')}</p>` : `
          <div class="form-grid two">
            <div class="field"><label>المدة (يوم)</label><input class="input" name="days" inputmode="numeric" value="${st.warranty_days || 90}"></div>
            <div class="field"><label>الخدمة</label><input class="input" value="${esc(st.name_ar || '')}" disabled></div>
          </div>
          <div class="field"><label>شروط الضمان</label><textarea class="textarea" name="terms">${esc(st.warranty_terms || '')}</textarea></div>
          <button class="btn" type="submit">إصدار الضمان</button>
          <p class="tiny muted">المدة الافتراضية بتتحدد من إعدادات نوع الخدمة، وتقدر تعدلها لكل طلب.</p>`}
      </form>

      <div class="card">
        <b class="small">سجل الطلب</b>
        <div class="timeline" style="margin-top:10px">
          ${o.events.map((e) => `
            <div class="tl-item done">
              <div class="tl-rail"><div class="tl-dot">✓</div><div class="tl-line"></div></div>
              <div class="tl-body"><div class="t">${esc((WC.S.catalog.statuses.find((s) => s.code === e.status) || {}).ar || (e.status === 'cancelled' ? 'ملغي' : e.status))}</div>
                ${e.note ? `<div class="h">${esc(e.note)}</div>` : ''}
                <div class="when">${dateFmt(e.created_at, true)} · ${esc(e.actor_name || e.actor_role || '')}</div></div>
            </div>`).join('')}
        </div>
      </div>
      </div>
    `);
  });

  WC.forms['admin-status'] = async (form) => {
    const d = new FormData(form);
    try {
      await api(`/api/admin/orders/${form.dataset.id}`, { method: 'PATCH', body: {
        status: d.get('status'), note: d.get('note'), technician_id: d.get('technician_id') || null,
      } });
      toast('تم تحديث الطلب', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.forms['admin-quote'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await api(`/api/admin/orders/${form.dataset.id}/quote`, { method: 'POST', body: d });
      toast('تم إرسال عرض السعر', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.forms['admin-report'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await api(`/api/admin/orders/${form.dataset.id}/report`, { method: 'POST', body: d });
      toast('تم حفظ التقرير', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.forms['admin-payment'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await api(`/api/admin/orders/${form.dataset.id}/payments`, { method: 'POST', body: d });
      toast('تم تسجيل الدفعة', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['admin-pay-rest'] = async (d) => {
    try {
      await api(`/api/admin/orders/${d.id}/payments`, { method: 'POST', body: { kind: 'payment', amount: d.amount, method: 'cash', note: 'تحصيل المتبقي' } });
      toast('تم تسجيل التحصيل', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['admin-pay-del'] = async (d) => {
    if (!window.confirm('تحذف الدفعة دي؟ هتتشال من المالية كمان.')) return;
    try {
      await api(`/api/admin/orders/${d.id}/payments/${d.pid}`, { method: 'DELETE' });
      toast('تم الحذف', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.forms['admin-intake'] = async (form) => {
    const fd = new FormData(form);
    try {
      await api(`/api/admin/orders/${form.dataset.id}/intake`, { method: 'PATCH', body: {
        serial_no: fd.get('serial_no'), has_box: !!fd.get('has_box'), has_extra_strap: !!fd.get('has_extra_strap'),
      } });
      toast('تم حفظ تفاصيل الاستلام', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  // Photo inputs post as soon as a picture is picked.
  document.addEventListener('change', async (e) => {
    const input = e.target.closest('[data-photo-input]');
    if (!input || !input.files || !input.files.length) return;
    const fd = new FormData();
    fd.append('stage', input.dataset.stage);
    for (const f of input.files) fd.append('photos', f);
    try {
      await api(`/api/admin/orders/${input.dataset.id}/photos`, { method: 'POST', form: fd });
      toast('تم رفع الصور', 'ok');
      WC.render();
    } catch (err) { toast(err.message, 'err'); }
  });

  WC.forms['admin-warranty'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      const r = await api(`/api/admin/orders/${form.dataset.id}/warranty`, { method: 'POST', body: d });
      toast(`تم إصدار الضمان ${r.warranty.warranty_no}`, 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };

  /* ------------------------------------------------------------- listings */
  route('/admin/orders/:id/intake', async (m) => {
    const g = guard(); if (g) return g;
    const { order: o } = await api(`/api/orders/${m.id}`);
    const ir = o.intake || {};
    const accs = ir.accessories || [];
    const accOptions = ['علبة', 'سوار إضافي', 'أوراق الضمان', 'شنطة', 'قطعة الغيار القديمة'];
    const locked = o.status === 'requested' || o.status === 'cancelled';
    const types = WC.S.catalog.watchTypes || [];
    const shareRow = o.intake ? `
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn gold" type="button" data-act="share-receipt" data-token="${esc(o.intake.token)}" data-text="إيصال استلام ${esc(o.order_no)} من قصاص">ابعت الإيصال (شير الموبايل)</button>
        <button class="btn soft" type="button" data-act="wa-receipt" data-token="${esc(o.intake.token)}" data-phone="${esc(o.contact_phone || o.customer_phone || '')}" data-text="إيصال استلام ${esc(o.order_no)} من قصاص">واتساب للعميل</button>
        <button class="btn soft" type="button" data-act="wa-receipt" data-token="${esc(o.intake.token)}" data-phone="${esc(WC.S.catalog.settings.shop_phone || '')}" data-text="إيصال استلام ${esc(o.order_no)} من قصاص">واتساب للشركة</button>
        <a class="btn soft" href="/print/intake/${o.id}" target="_blank" rel="noopener">طباعة / PDF</a>
      </div>` : '';
    return adminShell('/admin/orders', `إيصال استلام ${o.order_no}`, `${esc(o.brand)} · ${esc(o.customer_name || '')}`, `
      <div class="stack" style="max-width:820px">
        <div class="card stack">
          <div class="row-between"><b>إيصال استلام الساعة</b><span class="pill ${o.intake ? 'ok' : 'gold'}">${o.intake ? 'محفوظ' : 'لسه متسجلش'}</span></div>
          <p class="small muted">${esc((o.next_step || {}).hint || '')}</p>
          ${shareRow}
          ${o.intake ? '<p class="tiny muted">الزرار الأول بيفتح شير الموبايل: اختار واتساب وابعت. التاني بيفتح واتساب على رقم العميل، والتالت على رقم الشركة.</p>' : ''}
        </div>
        ${locked ? `<div class="help-note">${esc((o.next_step || {}).reason || 'مش متاح دلوقتي.')}</div>` : `
        <form class="card form-grid" data-form="admin-intake-full" data-id="${o.id}">
          <b class="small">الاستمارة</b>
          <div class="form-grid two">
            <div class="field"><label>اسم المستلم (المندوب)</label><input class="input" name="receiver_name" value="${esc(ir.receiver_name || '')}" required></div>
            <div class="field"><label>اسم العميل</label><input class="input" name="customer_name" value="${esc(ir.customer_name || o.customer_name || '')}" required></div>
            <div class="field"><label>موبايل العميل</label><input class="input" name="customer_phone" inputmode="tel" value="${esc(ir.customer_phone || o.contact_phone || o.customer_phone || '')}"></div>
            <div class="field"><label>الماركة</label><input class="input" name="brand" value="${esc(ir.brand || o.brand || '')}"></div>
            <div class="field"><label>الموديل</label><input class="input" name="model" value="${esc(ir.model || o.model || '')}"></div>
            <div class="field"><label>النوع</label><select class="select" name="watch_type">${types.map((t) => `<option value="${t.code}" ${(ir.watch_type || o.watch_type) === t.code ? 'selected' : ''}>${esc(t.ar)}</option>`).join('')}</select></div>
            <div class="field"><label>رقم السيريال</label><input class="input" name="serial_no" value="${esc(ir.serial_no || o.serial_no || '')}" placeholder="اختياري"></div>
          </div>
          <div class="field"><label>الملحقات المستلمة</label>
            <div class="row" style="gap:14px;flex-wrap:wrap">
              ${accOptions.map((a) => `<label class="check"><input type="checkbox" name="acc" value="${esc(a)}" ${accs.includes(a) ? 'checked' : ''}> ${esc(a)}</label>`).join('')}
            </div>
            <input class="input" name="accessories_extra" placeholder="حاجة تانية (افصل بفاصلة)" style="margin-top:8px">
          </div>
          <div class="field"><label>حالة الساعة وقت الاستلام</label><textarea class="textarea" name="condition_notes" placeholder="خدوش، كسر في الزجاج، السوار مقطوع...">${esc(ir.condition_notes || '')}</textarea></div>
          <div class="field"><label>العيب كما وصفه العميل</label><textarea class="textarea" name="problem_notes">${esc(ir.problem_notes || o.description || '')}</textarea></div>
          <div class="form-grid two">
            <div class="field"><label>التقدير من (ج.م)</label><input class="input" name="estimate_min" inputmode="numeric" value="${ir.estimate_min || o.estimate_min || ''}"></div>
            <div class="field"><label>التقدير لحد (ج.م)</label><input class="input" name="estimate_max" inputmode="numeric" value="${ir.estimate_max || o.estimate_max || ''}"></div>
          </div>
          <div class="field"><label>صور الساعة</label><input type="file" accept="image/*" multiple data-photo-input data-id="${o.id}" data-stage="intake">
            ${o.photos.length ? `<div class="photo-grid" style="margin-top:8px">${o.photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : '<p class="tiny muted">لسه مفيش صور.</p>'}
          </div>
          <div class="field"><label>توقيع العميل</label>
            <canvas data-sig width="640" height="220" style="width:100%;max-width:640px;height:180px;border:1px solid #d9d2c5;border-radius:12px;background:#fff;touch-action:none"></canvas>
            <button class="btn sm soft" type="button" data-act="sig-clear" style="margin-top:6px">امسح التوقيع</button>
          </div>
          <button class="btn" type="submit">حفظ الإيصال</button>
          <p class="tiny muted">الحفظ بيسجل إن الساعة اتستلمت، والطلب بيتحول لـ«تم استلام الساعة» لو كان «تم تأكيد الحجز».</p>
        </form>`}
      </div>`);
  });

  route('/admin/listings', async () => {
    const g = adminGuard(); if (g) return g;
    const status = WC.S.adminListingStatus || 'pending';
    const { listings } = await api(`/api/admin/listings?status=${status}`);
    return adminShell('/admin/listings', 'عروض البيع', `${listings.length} عرض`, `
      <div class="chips">
        ${[['pending', 'للمراجعة'], ['approved', 'منشور'], ['rejected', 'مرفوض'], ['sold', 'اتباع'], ['all', 'الكل']]
          .map(([k, l]) => `<button class="chip ${status === k ? 'active' : ''}" data-act="admin-listing-filter" data-status="${k}">${l}</button>`).join('')}
      </div>
      ${!listings.length ? emptyState('tag', 'مفيش عروض', 'عروض العملاء هتظهر هنا للمراجعة.') : ''}
      <div class="stack">
        ${listings.map((l) => `
          <div class="card stack">
            <div class="row-between">
              <div><b class="small">${esc(l.brand)} ${esc(l.model || '')}</b>
                <div class="tiny muted">${esc(l.seller || '')} · ${esc(l.seller_phone || '')}</div></div>
              ${l.status === 'approved' ? '<span class="pill ok">منشور</span>' : l.status === 'rejected' ? '<span class="pill danger">مرفوض</span>' : l.status === 'sold' ? '<span class="pill gold">اتباع</span>' : '<span class="pill warn">للمراجعة</span>'}
            </div>
            ${l.photos && l.photos.length ? `<div class="photo-grid">${l.photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : ''}
            <div class="quote-line"><span>السعر المطلوب</span><span>${money(l.asking_price)}</span></div>
            <div class="quote-line"><span>الحالة</span><span>${esc((WC.S.catalog.conditions.find((c) => c.code === l.condition) || {}).ar || '')}</span></div>
            ${l.ref_no ? `<div class="quote-line"><span>المرجع</span><span>${esc(l.ref_no)}</span></div>` : ''}
            <p class="small muted">${esc(l.description || '')}</p>
            ${l.admin_note ? `<p class="tiny" style="color:var(--danger)">ملاحظتك: ${esc(l.admin_note)}</p>` : ''}
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <button class="btn sm ok" data-act="admin-listing-review" data-id="${l.id}" data-status="approved">نشر</button>
              <button class="btn sm danger" data-act="admin-listing-review" data-id="${l.id}" data-status="rejected">رفض</button>
              <button class="btn sm gold" data-act="admin-listing-review" data-id="${l.id}" data-status="sold">تم البيع</button>
              <a class="btn sm soft" href="tel:${esc(l.seller_phone || '')}">اتصال بالبائع</a>
            </div>
          </div>`).join('')}
      </div>
    `);
  });
  WC.actions['admin-listing-filter'] = (d) => { WC.S.adminListingStatus = d.status; WC.render(); };
  WC.actions['admin-listing-review'] = (d) => {
    const note = d.status === 'rejected' ? (prompt('سبب الرفض (هيوصل للعميل):') || '') : '';
    api(`/api/admin/listings/${d.id}/review`, { method: 'POST', body: { status: d.status, admin_note: note } })
      .then(() => { toast('تم التحديث', 'ok'); WC.render(); })
      .catch((e) => toast(e.message, 'err'));
  };

  /* ----------------------------------------------------------------- shop */
  route('/admin/shop', async () => {
    const g = adminGuard(); if (g) return g;
    const { items } = await api('/api/admin/shop');
    return adminShell('/admin/shop', 'المتجر', `${items.length} ساعة`, `
      <form class="card form-grid" data-form="admin-shop-item">
        <b class="small">إضافة ساعة للمتجر</b>
        <div class="form-grid three">
          <div class="field"><label>الماركة</label><input class="input" name="brand" required placeholder="سيكو"></div>
          <div class="field"><label>الموديل</label><input class="input" name="model" placeholder="Presage"></div>
          <div class="field"><label>رقم المرجع</label><input class="input" name="ref_no" placeholder="SRPB41"></div>
          <div class="field"><label>السعر (ج.م)</label><input class="input" name="price" inputmode="numeric" required></div>
          <div class="field"><label>الحالة</label>
            <select class="select" name="condition">${WC.S.catalog.conditions.map((c) => `<option value="${c.code}">${esc(c.ar)}</option>`).join('')}</select>
          </div>
          <div class="field"><label>صور</label><input class="input" type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple style="padding:9px"></div>
        </div>
        <div class="field"><label>الوصف</label><textarea class="textarea" name="description"></textarea></div>
        <button class="btn gold" type="submit">إضافة الساعة</button>
      </form>

      <div class="stack">
        ${items.map((i) => `
          <div class="card stack">
            <div class="row-between">
              <div><b class="small">${esc(i.brand)} ${esc(i.model || '')}</b><div class="tiny muted">${esc(i.ref_no || '')}</div></div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">${demoBadge(i.is_demo)}<span class="pill ${i.status === 'available' ? 'ok' : i.status === 'sold' ? 'gold' : 'grey'}">${i.status === 'available' ? 'متاحة' : i.status === 'sold' ? 'اتباعت' : i.status === 'reserved' ? 'محجوزة' : 'مخفية'}</span></div>
            </div>
            ${i.photos.length ? `<div class="photo-grid">${i.photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : ''}
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <span class="bold">${money(i.price)}</span>
              <button class="btn sm soft" data-act="admin-shop-status" data-id="${i.id}" data-status="available">متاحة</button>
              <button class="btn sm soft" data-act="admin-shop-status" data-id="${i.id}" data-status="reserved">حجز</button>
              <button class="btn sm gold" data-act="admin-shop-status" data-id="${i.id}" data-status="sold">تم البيع</button>
              <button class="btn sm soft" data-act="admin-shop-status" data-id="${i.id}" data-status="hidden">إخفاء</button>
            </div>
          </div>`).join('')}
      </div>
    `);
  });
  WC.forms['admin-shop-item'] = async (form) => {
    const fd = new FormData(form);
    try {
      await api('/api/admin/shop', { method: 'POST', form: fd });
      toast('تمت إضافة الساعة', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['admin-shop-status'] = (d) => {
    api(`/api/admin/shop/${d.id}`, { method: 'PATCH', body: { status: d.status } })
      .then(() => { toast('تم التحديث', 'ok'); WC.render(); })
      .catch((e) => toast(e.message, 'err'));
  };

  /* ------------------------------------------------------------ customers */
  route('/admin/customers', async () => {
    const g = guard(); if (g) return g;
    const q = WC.S.custQ || '';
    const { customers, reset_requests } = await api(`/api/admin/customers?q=${encodeURIComponent(q)}`);
    return adminShell('/admin/customers', 'العملاء', `${customers.length} عميل`, `
      ${reset_requests.length ? `<div class="card stack">
        <b class="small">طلبات استرجاع باسورد</b>
        ${reset_requests.map((r) => `<div class="row-between small">
          <span>${esc(r.name)} · <a href="tel:${esc(r.user_phone)}" style="color:var(--gold-dark);font-weight:700">${esc(r.user_phone)}</a></span>
          <button class="btn sm" data-act="admin-reset-pw" data-id="${r.user_id}" data-name="${esc(r.name)}">باسورد مؤقت</button>
        </div>`).join('')}
        <p class="tiny muted">كلّم العميل، اديله الباسورد المؤقت، وقوله يغيّره من حسابه.</p>
      </div>` : ''}

      <form class="card form-grid" data-form="admin-cust-search">
        <div class="field"><label>بحث بالاسم أو الموبايل</label><input class="input" name="q" value="${esc(q)}" placeholder="مثال: 01012345678"></div>
        <div class="row" style="gap:8px">
          <button class="btn sm" type="submit">بحث</button>
          ${q ? '<button class="btn sm soft" type="button" data-act="admin-cust-clear">مسح البحث</button>' : ''}
        </div>
      </form>

      <div class="card table-scroll">
        <table class="data-table">
          <thead><tr><th>الاسم</th><th>الموبايل</th><th>طلبات</th><th>إجمالي معتمد</th><th>مدفوع</th><th>متبقي</th><th></th></tr></thead>
          <tbody>
            ${customers.map((c) => `<tr>
              <td>${esc(c.name)}${c.is_demo ? ' <span class="pill demo">تجريبي</span>' : ''}</td>
              <td><a href="tel:${esc(c.phone)}" style="color:var(--gold-dark);font-weight:700">${esc(c.phone)}</a></td>
              <td>${c.orders_count}</td>
              <td>${money(c.spend)}</td>
              <td style="color:var(--ok)">${money(c.paid)}</td>
              <td style="color:${Math.max(c.spend - c.paid, 0) ? 'var(--danger)' : 'inherit'}">${money(Math.max(c.spend - c.paid, 0))}</td>
              <td><button class="btn sm soft" data-act="admin-reset-pw" data-id="${c.id}" data-name="${esc(c.name)}">باسورد مؤقت</button></td>
            </tr>`).join('')}
          </tbody>
        </table>
        ${!customers.length ? '<p class="small muted">مفيش نتايج.</p>' : ''}
      </div>
    `);
  });
  WC.forms['admin-cust-search'] = (form) => {
    WC.S.custQ = String(new FormData(form).get('q') || '').trim();
    WC.render();
  };
  WC.actions['admin-cust-clear'] = () => { WC.S.custQ = ''; WC.render(); };
  WC.actions['admin-reset-pw'] = async (d) => {
    if (!window.confirm(`تعمل باسورد مؤقت لـ ${d.name}؟`)) return;
    try {
      const r = await api(`/api/admin/users/${d.id}/reset-password`, { method: 'POST', body: {} });
      openSheet(`<h3>باسورد مؤقت لـ ${esc(d.name)}</h3>
        <p class="small muted">اديله للعميل دلوقتي على التليفون. الباسورد مش هيتعرض تاني، والعميل يقدر يغيّره من حسابه.</p>
        <div class="pw-box">${esc(r.password)}</div>
        <button class="btn" data-act="sheet-close">تم</button>`);
    } catch (e) { toast(e.message, 'err'); }
  };

  /* ---------------------------------------------------------- technicians */
  route('/admin/technicians', async () => {
    const g = adminGuard(); if (g) return g;
    const { staff } = await api('/api/admin/staff');
    const roleAr = { technician: 'فني', receptionist: 'استقبال' };
    return adminShell('/admin/technicians', 'الفريق', `${staff.length} موظف`, `
      <form class="card form-grid" data-form="admin-staff">
        <b class="small">إضافة موظف</b>
        <div class="form-grid three">
          <div class="field"><label>الاسم</label><input class="input" name="name" required></div>
          <div class="field"><label>الموبايل</label><input class="input" name="phone" inputmode="tel" required placeholder="01xxxxxxxxx"></div>
          <div class="field"><label>باسورد مؤقت</label><input class="input" name="password" type="text" required placeholder="6 حروف على الأقل"></div>
        </div>
        <div class="field"><label>الوظيفة</label>
          <select class="select" name="role">
            <option value="technician">فني — يشوف الطلبات المسندة له ويسجل التقرير</option>
            <option value="receptionist">استقبال — يشوف الطلبات والعملاء ويسجل المدفوعات والاستلام</option>
          </select>
        </div>
        <button class="btn" type="submit">إضافة الموظف</button>
        <p class="tiny muted">الاستقبال مش شايف المالية ولا الأسعار ولا الإعدادات. تسجيل التسليم بيتم من الإدارة.</p>
      </form>
      <div class="card table-scroll">
        <table class="data-table">
          <thead><tr><th>الاسم</th><th>الموبايل</th><th>الوظيفة</th><th>طلبات شغالة</th><th>إجمالي</th><th></th></tr></thead>
          <tbody>${staff.map((t) => `<tr>
            <td>${esc(t.name)}${t.active ? '' : ' <span class="pill grey">موقوف</span>'}</td>
            <td>${esc(t.phone)}</td><td>${esc(roleAr[t.role] || t.role)}</td>
            <td>${t.open_orders}</td><td>${t.total_orders}</td>
            <td><button class="btn sm soft" data-act="admin-staff-toggle" data-id="${t.id}" data-active="${t.active ? 0 : 1}">${t.active ? 'إيقاف' : 'تشغيل'}</button></td>
          </tr>`).join('')}</tbody>
        </table>
        ${!staff.length ? '<p class="small muted">مفيش موظفين غيرك لسه.</p>' : ''}
      </div>
    `);
  });
  WC.forms['admin-staff'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await api('/api/admin/staff', { method: 'POST', body: d });
      toast('تمت إضافة الموظف', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['admin-staff-toggle'] = async (d) => {
    try {
      await api(`/api/admin/staff/${d.id}`, { method: 'PATCH', body: { active: d.active === '1' } });
      toast('تم التحديث', 'ok'); WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };

  /* ---------------------------------------------------------------- parts */
  route('/admin/parts', async () => {
    const g = adminGuard(); if (g) return g;
    const { parts } = await api('/api/admin/parts');
    return adminShell('/admin/parts', 'المخزون', `${parts.length} قطعة`, `
      <form class="card form-grid" data-form="admin-part">
        <b class="small">إضافة قطعة</b>
        <div class="form-grid three">
          <div class="field"><label>الاسم</label><input class="input" name="name" required></div>
          <div class="field"><label>SKU</label><input class="input" name="sku"></div>
          <div class="field"><label>الكمية</label><input class="input" name="qty" inputmode="numeric" value="0"></div>
          <div class="field"><label>حد التنبيه</label><input class="input" name="low_stock_at" inputmode="numeric" value="3"></div>
          <div class="field"><label>سعر التكلفة</label><input class="input" name="cost_price" inputmode="numeric" value="0"></div>
          <div class="field"><label>سعر البيع</label><input class="input" name="sale_price" inputmode="numeric" value="0"></div>
        </div>
        <button class="btn" type="submit">إضافة</button>
      </form>
      <div class="card table-scroll">
        <table class="data-table">
          <thead><tr><th>القطعة</th><th>SKU</th><th>الكمية</th><th>تكلفة</th><th>بيع</th><th></th></tr></thead>
          <tbody>${parts.map((p) => `<tr>
            <td>${esc(p.name)}</td><td class="muted">${esc(p.sku || '')}</td>
            <td style="${p.qty <= p.low_stock_at ? 'color:var(--danger);font-weight:800' : ''}">${p.qty}</td>
            <td>${money(p.cost_price)}</td><td>${money(p.sale_price)}</td>
            <td><button class="btn sm soft" data-act="admin-part-edit" data-id="${p.id}" data-name="${esc(p.name)}" data-qty="${p.qty}">تعديل</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>
    `);
  });
  WC.forms['admin-part'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await api('/api/admin/parts', { method: 'POST', body: d });
      toast('تمت الإضافة', 'ok'); WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['admin-part-edit'] = (d) => {
    openSheet(`<h3>تعديل ${esc(d.name)}</h3>
      <form class="stack" data-form="admin-part-update" data-id="${d.id}">
        <div class="field"><label>الكمية</label><input class="input" name="qty" inputmode="numeric" value="${d.qty}"></div>
        <div class="field"><label>حد التنبيه</label><input class="input" name="low_stock_at" inputmode="numeric" placeholder="3"></div>
        <button class="btn" type="submit">حفظ</button>
      </form>`);
  };
  WC.forms['admin-part-update'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    if (d.low_stock_at === '') delete d.low_stock_at;
    try {
      await api(`/api/admin/parts/${form.dataset.id}`, { method: 'PATCH', body: d });
      closeSheet(); toast('تم التحديث', 'ok'); WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };

  /* -------------------------------------------------------------- finance */
  route('/admin/finance', async () => {
    const g = adminGuard(); if (g) return g;
    const [{ summary, ledger }, { requests }, overview] = await Promise.all([
      api('/api/admin/ledger'), api('/api/admin/buy-requests'), api('/api/admin/overview'),
    ]);
    const catAr = {
      labor: 'أجرة إصلاح', repair: 'أجرة إصلاح', parts_sale: 'بيع قطع غيار', fees: 'استلام وتسليم',
      commission: 'عمولة بيع', parts_cost: 'تكلفة قطع', other_revenue: 'إيراد آخر', other_expense: 'مصروف آخر',
      order_payment: 'تحصيل على طلب', refund: 'استرداد للعميل',
    };
    const catLabel = (c) => catAr[c] || c;
    return adminShell('/admin/finance', 'المالية', 'إيرادات ومصروفات وأرباح', `
      <div class="kpi-grid">
        <div class="kpi"><div class="k">محصّل</div><div class="v">${money(summary.revenue)}</div></div>
        <div class="kpi"><div class="k">مصروفات</div><div class="v">${money(summary.expense)}</div></div>
        <div class="kpi gold"><div class="k">الصافي من المحصّل</div><div class="v">${money(summary.profit)}</div></div>
        <div class="kpi navy"><div class="k">مستحق على العملاء</div><div class="v">${money(overview.finance.outstanding)}</div></div>
      </div>
      <p class="tiny muted" style="margin:-4px 2px 10px">${overview.finance.unpaid_orders} طلب عليهم فلوس لسه. الإيراد بيتسجل وقت التحصيل، مش وقت التسليم.</p>

      <div class="card stack">
        <b class="small">تصدير للمحاسب</b>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <a class="btn sm soft" href="/api/admin/export/orders.csv">الطلبات</a>
          <a class="btn sm soft" href="/api/admin/export/customers.csv">العملاء</a>
          <a class="btn sm soft" href="/api/admin/export/ledger.csv">المالية</a>
        </div>
        <p class="tiny muted">ملفات CSV بتفتح في Excel بالعربي.</p>
      </div>

      <form class="card form-grid" data-form="admin-ledger">
        <b class="small">تسجيل حركة مالية</b>
        <div class="form-grid three">
          <div class="field"><label>النوع</label><select class="select" name="kind"><option value="revenue">إيراد</option><option value="expense">مصروف</option></select></div>
          <div class="field"><label>البند</label><select class="select" name="category">
            <option value="other_revenue">إيراد آخر</option><option value="labor">أجرة إصلاح</option><option value="parts_sale">بيع قطع غيار</option>
            <option value="fees">استلام وتسليم</option><option value="commission">عمولة بيع</option><option value="parts_cost">تكلفة قطع</option><option value="other_expense">مصروف آخر</option>
          </select></div>
          <div class="field"><label>المبلغ</label><input class="input" name="amount" inputmode="numeric" required></div>
        </div>
        <div class="field"><label>ملاحظة</label><input class="input" name="note"></div>
        <button class="btn" type="submit">تسجيل</button>
      </form>

      <div class="card">
        <b class="small">توزيع البنود</b>
        <div style="display:grid;gap:4px;margin-top:8px">
          ${summary.by_category.map((c) => `<div class="row-between small"><span>${esc(catLabel(c.category))} <span class="tiny muted">(${c.kind === 'revenue' ? 'إيراد' : 'مصروف'})</span></span><b style="color:${c.kind === 'revenue' ? 'var(--ok)' : 'var(--danger)'}">${money(c.total)}</b></div>`).join('')}
        </div>
      </div>

      <div class="card table-scroll">
        <b class="small">آخر الحركات</b>
        <table class="data-table" style="margin-top:8px">
          <thead><tr><th>التاريخ</th><th>البند</th><th>المبلغ</th><th>ملاحظة</th></tr></thead>
          <tbody>${ledger.slice(0, 40).map((l) => `<tr>
            <td class="muted">${dateFmt(l.created_at)}</td>
            <td>${esc(catLabel(l.category))}</td>
            <td style="font-weight:700;color:${l.kind === 'revenue' ? 'var(--ok)' : 'var(--danger)'}">${l.kind === 'revenue' ? '+' : '-'}${money(l.amount)}</td>
            <td class="muted">${esc(l.note || '')}</td>
          </tr>`).join('')}</tbody>
        </table>
        ${!ledger.length ? '<p class="small muted">مفيش حركات لسه. أول طلب بيتسلم هيتسجل تلقائي.</p>' : ''}
      </div>

      <div class="card table-scroll">
        <b class="small">طلبات شراء الساعات</b>
        <table class="data-table" style="margin-top:8px">
          <thead><tr><th>الساعة</th><th>العميل</th><th>الموبايل</th><th>الحالة</th><th></th></tr></thead>
          <tbody>${requests.map((r) => `<tr>
            <td>${esc(r.brand)} ${esc(r.model || '')}</td><td>${esc(r.name || '')}</td>
            <td><a href="tel:${esc(r.phone || '')}" style="color:var(--gold-dark);font-weight:700">${esc(r.phone || '')}</a></td>
            <td>${r.status === 'new' ? '<span class="pill warn">جديد</span>' : r.status === 'contacted' ? '<span class="pill">تم التواصل</span>' : '<span class="pill grey">مقفول</span>'}</td>
            <td><button class="btn sm soft" data-act="admin-buyreq" data-id="${r.id}" data-status="${r.status === 'new' ? 'contacted' : 'closed'}">${r.status === 'new' ? 'تم التواصل' : 'إغلاق'}</button></td>
          </tr>`).join('')}</tbody>
        </table>
        ${!requests.length ? '<p class="small muted">مفيش طلبات شراء لسه.</p>' : ''}
      </div>
    `);
  });
  WC.forms['admin-ledger'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await api('/api/admin/ledger', { method: 'POST', body: d });
      toast('تم تسجيل الحركة', 'ok'); WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['admin-buyreq'] = (d) => {
    api(`/api/admin/buy-requests/${d.id}`, { method: 'PATCH', body: { status: d.status } })
      .then(() => { toast('تم التحديث', 'ok'); WC.render(); }).catch((e) => toast(e.message, 'err'));
  };

  /* ------------------------------------------------------- settings + warranty */
  route('/admin/settings', async () => {
    const g = adminGuard(); if (g) return g;
    const [{ settings }, { serviceTypes }, { reviews }] = await Promise.all([
      api('/api/admin/settings'), api('/api/admin/service-types'), api('/api/admin/reviews'),
    ]);
    return adminShell('/admin/settings', 'الضمان والإعدادات', 'الأسعار، مدة الضمان، الشروط', `
      <div class="help-note info">مدة الضمان بتتحدد لكل نوع خدمة لوحده، وبتتنسخ على الطلب وقت الإصدار. تقدر تعدلها لكل طلب من صفحته.</div>

      <div class="stack">
        ${serviceTypes.map((s) => `
          <form class="card form-grid" data-form="admin-service" data-id="${s.id}">
            <div class="row-between"><b class="small">${esc(s.name_ar)}</b>${s.active ? '<span class="pill ok">مفعّلة</span>' : '<span class="pill grey">موقوفة</span>'}</div>
            <div class="form-grid three">
              <div class="field"><label>أقل تقدير</label><input class="input" name="estimate_min" inputmode="numeric" value="${s.estimate_min}"></div>
              <div class="field"><label>أعلى تقدير</label><input class="input" name="estimate_max" inputmode="numeric" value="${s.estimate_max}"></div>
              <div class="field"><label>مدة الضمان (يوم)</label><input class="input" name="warranty_days" inputmode="numeric" value="${s.warranty_days}"></div>
            </div>
            <div class="field"><label>شروط الضمان</label><textarea class="textarea" name="warranty_terms">${esc(s.warranty_terms || '')}</textarea></div>
            <div class="field"><label>الوصف</label><input class="input" name="description" value="${esc(s.description || '')}"></div>
            <div class="row" style="gap:10px">
              <button class="btn sm" type="submit">حفظ</button>
              <label class="switch"><input type="checkbox" name="active" ${s.active ? 'checked' : ''} data-act="admin-service-toggle" data-id="${s.id}"> مفعّلة في التطبيق</label>
            </div>
          </form>`).join('')}
      </div>

      <form class="card form-grid" data-form="admin-settings">
        <b class="small">رسوم وعمولات</b>
        <div class="form-grid three">
          <div class="field"><label>رسوم الاستلام من البيت</label><input class="input" name="pickup_fee" inputmode="numeric" value="${esc(settings.pickup_fee)}"></div>
          <div class="field"><label>رسوم التسليم</label><input class="input" name="delivery_fee" inputmode="numeric" value="${esc(settings.delivery_fee)}"></div>
          <div class="field"><label>عمولة بيع الساعات (%)</label><input class="input" name="commission_rate" inputmode="numeric" value="${esc(settings.commission_rate)}"></div>
          <div class="field"><label>اسم المتجر</label><input class="input" name="shop_name" value="${esc(settings.shop_name)}"></div>
          <div class="field"><label>رقم التواصل</label><input class="input" name="shop_phone" value="${esc(settings.shop_phone)}"></div>
          <div class="field"><label>المدينة</label><input class="input" name="city" value="${esc(settings.city)}"></div>
        </div>
        <button class="btn" type="submit">حفظ الإعدادات</button>
      </form>

      <div class="card stack">
        <b class="small">الدفع والرسائل</b>
        <div class="quote-line"><span>الدفع الأونلاين</span><span class="pill grey">${settings.online_payment === 'disabled' ? 'غير مربوط' : esc(settings.online_payment)}</span></div>
        <div class="quote-line"><span>رسائل SMS</span><span class="pill grey">${settings.sms_provider === 'none' ? 'غير مربوط' : esc(settings.sms_provider)}</span></div>
        <p class="tiny muted">الدولتين دول محتاجين حساب مزود خدمة (بوابة دفع / شركة SMS) قبل ما يشتغلوا. الإشعارات جوه التطبيق شغالة عادي.</p>
      </div>

      <div class="card">
        <b class="small">تقييمات العملاء (${reviews.length})</b>
        ${!reviews.length ? '<p class="small muted">مفيش تقييمات لسه. التقييمات بتظهر بعد التسليم ومراجعتها.</p>' : reviews.map((r) => `
          <div class="stack" style="border-top:1px solid #f0ece3;padding-top:8px;margin-top:8px">
            <div class="row-between"><b class="small">${esc(r.customer)} · ${'★'.repeat(r.rating)}</b>
              ${r.status === 'published' ? '<span class="pill ok">منشور</span>' : '<span class="pill warn">مخفي</span>'}</div>
            <p class="small muted">${esc(r.text || '')}</p>
            <button class="btn sm soft" data-act="admin-review" data-id="${r.id}" data-status="${r.status === 'published' ? 'hidden' : 'published'}">${r.status === 'published' ? 'إخفاء' : 'نشر'}</button>
          </div>`).join('')}
      </div>
    `);
  });
  WC.forms['admin-service'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    d.active = form.querySelector('[name=active]').checked;
    try {
      await api(`/api/admin/service-types/${form.dataset.id}`, { method: 'PATCH', body: d });
      toast('تم الحفظ', 'ok'); WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['admin-service-toggle'] = () => {};
  WC.forms['admin-settings'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await api('/api/admin/settings', { method: 'PATCH', body: d });
      toast('تم حفظ الإعدادات', 'ok');
      WC.S.catalog = await api('/api/catalog');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['admin-review'] = (d) => {
    api(`/api/admin/reviews/${d.id}`, { method: 'PATCH', body: { status: d.status } })
      .then(() => { toast('تم التحديث', 'ok'); WC.render(); }).catch((e) => toast(e.message, 'err'));
  };

  /* ------------------------------------------------------------ technician */
  route('/tech', async () => {
    if (!WC.S.user) return { redirect: '/login' };
    if (WC.S.user.role === 'admin') return { redirect: '/admin' };
    if (WC.S.user.role !== 'technician') return { redirect: '/' };
    const { orders } = await api('/api/orders');
    return `
      <div class="admin-shell">
        <main class="admin-main">
          <div class="admin-top">
            <img src="/img/logo.svg" alt="" style="width:30px;height:30px;border-radius:9px">
            <div class="grow"><h1>شاشة الفني</h1><div class="tiny" style="color:rgba(255,255,255,.6)">${esc(WC.S.user.name)}</div></div>
            <button class="icon-btn" data-act="logout" aria-label="خروج">${icon('logout', 18)}</button>
          </div>
          <div class="admin-body">
            ${!orders.length ? emptyState('wrench', 'مفيش طلبات مسندة ليك', 'لما الإدارة تسندلك طلب هيظهر هنا.') : ''}
            <div class="stack">
              ${orders.map((o) => `
                <a class="admin-order-row" href="#/tech/${o.id}">
                  <div class="l1"><span class="no">${esc(o.order_no)}</span><span style="display:flex;gap:6px">${statusPill(o.status)}</span></div>
                  <div class="brand">${esc(o.brand)} ${esc(o.model || '')}</div>
                  <div class="row-between"><span class="tiny muted">${esc(o.service || '')}</span><span class="tiny muted">${dateFmt(o.created_at)}</span></div>
                </a>`).join('')}
            </div>
          </div>
        </main>
      </div>`;
  });

  route('/tech/:id', async (m) => {
    if (!WC.S.user) return { redirect: '/login' };
    const [{ order: o }, { parts }] = await Promise.all([api(`/api/orders/${m.id}`), api('/api/parts')]);
    return `
      <div class="admin-shell">
        <main class="admin-main">
          <div class="admin-top">
            <a class="icon-btn" href="#/tech" aria-label="رجوع">${icon('back', 18)}</a>
            <div class="grow"><h1>${esc(o.brand)} · ${esc(o.order_no)}</h1><div class="tiny" style="color:rgba(255,255,255,.6)">${esc(o.service || '')}</div></div>
            ${statusPill(o.status)}
          </div>
          <div class="admin-body">
            <div class="card stack">
              <b class="small">بيانات الساعة</b>
              <div class="quote-line"><span>الماركة</span><span>${esc(o.brand)} ${esc(o.model || '')}</span></div>
              <div class="quote-line"><span>المشكلة</span><span>${esc((WC.S.catalog.problems.find((p) => p.code === o.problem) || {}).ar || o.problem)}</span></div>
              <p class="small muted">${esc(o.description || '')}</p>
              ${o.photos.length ? `<div class="photo-grid">${o.photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : ''}
            </div>
            <form class="card form-grid" data-form="tech-report" data-id="${o.id}">
              <b class="small">تقرير الفحص</b>
              <div class="field"><label>التشخيص</label><textarea class="textarea" name="diagnosis">${esc((o.report || {}).diagnosis || '')}</textarea></div>
              <div class="field"><label>الشغل اللي اتعمل</label><textarea class="textarea" name="work_done">${esc((o.report || {}).work_done || '')}</textarea></div>
              <div class="field"><label>قطع غيار استخدمتها (بتتخصم من المخزون)</label>
                <div class="stack" id="parts-rows">
                  <div class="row parts-row" style="gap:8px">
                    <select class="select" data-part-select>
                      <option value="">اختار قطعة</option>
                      ${parts.map((pt) => `<option value="${pt.id}">${esc(pt.name)} (${pt.qty} متاح)</option>`).join('')}
                    </select>
                    <input class="input" data-part-qty inputmode="numeric" value="1" style="max-width:90px" aria-label="الكمية">
                  </div>
                </div>
                <button class="btn sm soft" type="button" data-act="tech-add-part">+ قطعة تانية</button>
              </div>
              <div class="field"><label>ملاحظة قطع (اختياري)</label><input class="input" name="parts_used" value="${esc((o.report || {}).parts_used || '')}"></div>
              <button class="btn" type="submit">حفظ التقرير</button>
              <p class="tiny muted">حفظ التقرير بيخصم القطع من المخزون ويجهّز سعرها في عرض السعر.</p>
            </form>

            <div class="card stack">
              <b class="small">صور بعد الإصلاح</b>
              <input type="file" accept="image/*" multiple data-photo-input data-id="${o.id}" data-stage="after">
              ${(o.after_photos || []).length ? `<div class="photo-grid">${o.after_photos.map((p) => `<img src="${esc(p)}" alt="">`).join('')}</div>` : '<p class="tiny muted">ارفع صور الساعة بعد ما خلصت.</p>'}
            </div>
            <div class="card stack">
              <b class="small">تحديث سريع</b>
              <div class="row" style="gap:8px;flex-wrap:wrap">
                <button class="btn sm soft" data-act="tech-status" data-id="${o.id}" data-status="received">تم استلام الساعة</button>
                <button class="btn sm soft" data-act="tech-status" data-id="${o.id}" data-status="inspecting">جاري الفحص</button>
                <button class="btn sm gold" data-act="tech-status" data-id="${o.id}" data-status="repaired">تم الإصلاح</button>
              </div>
              <p class="tiny muted">إرسال عرض السعر وتسجيل موافقة العميل وتسليم الساعة بيتعمل من لوحة الإدارة.</p>
            </div>
          </div>
        </main>
      </div>`;
  });
  WC.forms['tech-report'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    const rows = [...form.querySelectorAll('.parts-row')];
    const parts = rows.map((row) => ({
      part_id: row.querySelector('[data-part-select]').value,
      qty: Number(row.querySelector('[data-part-qty]').value || 0),
    })).filter((x) => x.part_id && x.qty > 0);
    try {
      await api(`/api/admin/orders/${form.dataset.id}/report`, { method: 'POST', body: { ...d, parts } });
      toast(parts.length ? 'تم حفظ التقرير وخصم القطع من المخزون' : 'تم حفظ التقرير', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['tech-add-part'] = (d, el) => {
    const wrap = el.closest('.field').querySelector('#parts-rows');
    const first = wrap.querySelector('.parts-row');
    if (!first) return;
    const clone = first.cloneNode(true);
    clone.querySelector('[data-part-qty]').value = '1';
    clone.querySelector('[data-part-select]').value = '';
    wrap.appendChild(clone);
  };
  WC.actions['tech-status'] = (d) => {
    api(`/api/admin/orders/${d.id}`, { method: 'PATCH', body: { status: d.status } })
      .then(() => { toast('تم التحديث', 'ok'); WC.render(); }).catch((e) => toast(e.message, 'err'));
  };
})();
