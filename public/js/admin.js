/* Qasas admin dashboard + technician screen (Arabic, responsive). */
(function () {
  'use strict';
  const WC = window.WC;
  if (!WC) return;
  const { route, api, esc, money, dateFmt, icon, emptyState, statusPill, demoBadge, openSheet, closeSheet, toast } = WC;

  const NAV = [
    { to: '/admin', label: 'نظرة عامة', ico: 'grid', exact: true },
    { to: '/admin/orders', label: 'الطلبات', ico: 'orders' },
    { to: '/admin/listings', label: 'عروض البيع', ico: 'tag' },
    { to: '/admin/shop', label: 'المتجر', ico: 'shop' },
    { to: '/admin/customers', label: 'العملاء', ico: 'users' },
    { to: '/admin/technicians', label: 'الفنيين', ico: 'wrench' },
    { to: '/admin/parts', label: 'المخزون', ico: 'box' },
    { to: '/admin/finance', label: 'المالية', ico: 'money' },
    { to: '/admin/settings', label: 'الضمان والإعدادات', ico: 'settings' },
  ];

  function adminShell(active, title, sub, body, right = '') {
    return `
      <div class="admin-shell">
        <aside class="admin-side">
          <div class="brand"><img src="/img/logo.svg" alt=""><div><b>Qasas</b><span>لوحة الإدارة</span></div></div>
          ${NAV.map((n) => `<a href="#${n.to}" class="${active === n.to ? 'active' : ''}">${n.label}</a>`).join('')}
          <a href="#/" style="margin-top:10px;color:rgba(255,255,255,.55)">← رجوع للتطبيق</a>
        </aside>
        <main class="admin-main">
          <div class="admin-top">
            <img src="/img/logo.svg" alt="" style="width:30px;height:30px;border-radius:9px">
            <div class="grow"><h1>${esc(title)}</h1>${sub ? `<div class="tiny" style="color:rgba(255,255,255,.6)">${esc(sub)}</div>` : ''}</div>
            ${right}
            <a class="icon-btn" href="#/" aria-label="التطبيق">${icon('phone', 18)}</a>
          </div>
          <nav class="admin-tabs">
            ${NAV.map((n) => `<a href="#${n.to}" class="${active === n.to ? 'active' : ''}">${n.label}</a>`).join('')}
          </nav>
          <div class="admin-body">${body}</div>
        </main>
      </div>`;
  }
  const guard = () => {
    if (!WC.S.user) return { redirect: '/login' };
    if (WC.S.user.role !== 'admin') return { redirect: '/tech' };
    return null;
  };

  /* ------------------------------------------------------------- overview */
  route('/admin', async () => {
    const g = guard(); if (g) return g;
    const o = await api('/api/admin/overview');
    const f = o.finance;
    return adminShell('/admin', 'نظرة عامة', 'كل حاجة بتحصل في Qasas', `
      <div class="kpi-grid">
        <div class="kpi navy"><div class="k">طلبات شغالة</div><div class="v">${o.orders.open}</div></div>
        <div class="kpi"><div class="k">في انتظار موافقة العميل</div><div class="v">${o.orders.awaiting_approval}</div></div>
        <div class="kpi"><div class="k">إجمالي الطلبات</div><div class="v">${o.orders.total}</div></div>
        <div class="kpi gold"><div class="k">صافي الربح</div><div class="v">${money(f.profit)}</div></div>
      </div>

      ${o.demo_rows.orders || o.demo_rows.shop ? `<div class="help-note demo">فيه ${o.demo_rows.orders} طلب و${o.demo_rows.shop} ساعة بعلامة «بيانات تجريبية» — دي أمثلة للعرض بس ومش محسوبة كطلبات حقيقية. امسحها من قاعدة البيانات لو هتبدأ شغل حقيقي.</div>` : ''}

      <div class="card">
        <div class="section-title" style="margin-bottom:10px"><h2 style="font-size:15px">المالية</h2><a class="link" href="#/admin/finance">التفاصيل</a></div>
        <div class="quote-line"><span>إيرادات</span><b>${money(f.revenue)}</b></div>
        <div class="quote-line"><span>مصروفات</span><b>${money(f.expense)}</b></div>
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
    const mid = Math.round(((o.estimate_min || 0) + (o.estimate_max || 0)) / 2);
    return adminShell('/admin/orders', `طلب ${o.order_no}`, `${o.brand} · ${o.service}`, `
      <div class="detail-grid">
      <div class="row" style="gap:8px;flex-wrap:wrap;grid-column:1/-1">
        ${statusPill(o.status)}${demoBadge(o.is_demo)}
        <a class="btn sm soft" href="#/admin/orders">كل الطلبات</a>
      </div>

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
          <div class="field"><label>قطع الغيار (بيع)</label><input class="input" name="parts_sale" inputmode="numeric" value="${q.parts_sale || 0}"></div>
          <div class="field"><label>تكلفة القطع (علينا)</label><input class="input" name="parts_cost" inputmode="numeric" value="${q.parts_cost || 0}"></div>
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
  WC.forms['admin-warranty'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      const r = await api(`/api/admin/orders/${form.dataset.id}/warranty`, { method: 'POST', body: d });
      toast(`تم إصدار الضمان ${r.warranty.warranty_no}`, 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };

  /* ------------------------------------------------------------- listings */
  route('/admin/listings', async () => {
    const g = guard(); if (g) return g;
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
    const g = guard(); if (g) return g;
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
    const { customers } = await api('/api/admin/customers');
    return adminShell('/admin/customers', 'العملاء', `${customers.length} عميل`, `
      <div class="card table-scroll">
        <table class="data-table">
          <thead><tr><th>الاسم</th><th>الموبايل</th><th>طلبات</th><th>إجمالي المدفوع</th><th>عروض بيع</th><th>تاريخ التسجيل</th></tr></thead>
          <tbody>
            ${customers.map((c) => `<tr>
              <td>${esc(c.name)}${c.is_demo ? ' <span class="pill demo">تجريبي</span>' : ''}</td>
              <td><a href="tel:${esc(c.phone)}" style="color:var(--gold-dark);font-weight:700">${esc(c.phone)}</a></td>
              <td>${c.orders_count}</td><td>${money(c.spend)}</td><td>${c.listings_count}</td>
              <td class="muted">${dateFmt(c.created_at)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
        ${!customers.length ? '<p class="small muted">مفيش عملاء لسه.</p>' : ''}
      </div>
    `);
  });

  /* ---------------------------------------------------------- technicians */
  route('/admin/technicians', async () => {
    const g = guard(); if (g) return g;
    const { technicians } = await api('/api/admin/technicians');
    return adminShell('/admin/technicians', 'الفنيين', `${technicians.length} فني`, `
      <form class="card form-grid" data-form="admin-technician">
        <b class="small">إضافة فني</b>
        <div class="form-grid three">
          <div class="field"><label>الاسم</label><input class="input" name="name" required></div>
          <div class="field"><label>الموبايل</label><input class="input" name="phone" inputmode="tel" required placeholder="01xxxxxxxxx"></div>
          <div class="field"><label>باسورد مؤقت</label><input class="input" name="password" type="text" required placeholder="6 حروف على الأقل"></div>
        </div>
        <button class="btn" type="submit">إضافة الفني</button>
        <p class="tiny muted">الفني بيدخل من نفس التطبيق ويشوف الطلبات المسندة له بس.</p>
      </form>
      <div class="card table-scroll">
        <table class="data-table">
          <thead><tr><th>الاسم</th><th>الموبايل</th><th>طلبات شغالة</th><th>إجمالي</th></tr></thead>
          <tbody>${technicians.map((t) => `<tr><td>${esc(t.name)}</td><td>${esc(t.phone)}</td><td>${t.open_orders}</td><td>${t.total_orders}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    `);
  });
  WC.forms['admin-technician'] = async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await api('/api/admin/technicians', { method: 'POST', body: d });
      toast('تمت إضافة الفني', 'ok');
      WC.render();
    } catch (e) { toast(e.message, 'err'); }
  };

  /* ---------------------------------------------------------------- parts */
  route('/admin/parts', async () => {
    const g = guard(); if (g) return g;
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
    const g = guard(); if (g) return g;
    const [{ summary, ledger }, { requests }] = await Promise.all([api('/api/admin/ledger'), api('/api/admin/buy-requests')]);
    const catAr = {
      labor: 'أجرة إصلاح', repair: 'أجرة إصلاح', parts_sale: 'بيع قطع غيار', fees: 'استلام وتسليم',
      commission: 'عمولة بيع', parts_cost: 'تكلفة قطع', other_revenue: 'إيراد آخر', other_expense: 'مصروف آخر',
    };
    const catLabel = (c) => catAr[c] || c;
    return adminShell('/admin/finance', 'المالية', 'إيرادات ومصروفات وأرباح', `
      <div class="kpi-grid">
        <div class="kpi"><div class="k">إيرادات</div><div class="v">${money(summary.revenue)}</div></div>
        <div class="kpi"><div class="k">مصروفات</div><div class="v">${money(summary.expense)}</div></div>
        <div class="kpi gold"><div class="k">صافي الربح</div><div class="v">${money(summary.profit)}</div></div>
        <div class="kpi navy"><div class="k">عدد الحركات</div><div class="v">${ledger.length}</div></div>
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
    const g = guard(); if (g) return g;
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
    const { order: o } = await api(`/api/orders/${m.id}`);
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
              <div class="field"><label>قطع مستخدمة</label><input class="input" name="parts_used" value="${esc((o.report || {}).parts_used || '')}"></div>
              <button class="btn" type="submit">حفظ التقرير</button>
            </form>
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
    try {
      await api(`/api/admin/orders/${form.dataset.id}/report`, { method: 'POST', body: d });
      toast('تم حفظ التقرير', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
  WC.actions['tech-status'] = (d) => {
    api(`/api/admin/orders/${d.id}`, { method: 'PATCH', body: { status: d.status } })
      .then(() => { toast('تم التحديث', 'ok'); WC.render(); }).catch((e) => toast(e.message, 'err'));
  };
})();
