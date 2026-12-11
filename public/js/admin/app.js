// لوحة إدارة نَسَق — واجهة عربية متجاوبة. كل صلاحية يُعاد فحصها على الخادم.
import { esc, money, state as storeState, safeHex, safeUrl, formatIn } from '../store/core.js';
import { CARRIERS } from '../shared/carriers.js';
import { t, lang, LANGS, langInfo, setLang, applyDocument, dateLocale, numLocale } from '../shared/i18n.js';

const A = { csrf: null, me: null, catalog: {} };
const root = document.getElementById('root');
const PERM_NAV = [
  ['overview', '/admin', t('نظرة عامة'), '◧', null],
  ['products', '/admin/products', t('المنتجات والمخزون'), '▦', 'products'],
  ['galleries', '/admin/galleries', t('الأقسام والمعارض'), '◫', 'galleries'],
  ['orders', '/admin/orders', t('الطلبات'), '☰', 'orders'],
  ['settings', '/admin/settings', t('إعدادات المتجر'), '⚙', 'settings'],
  ['rates', '/admin/rates', t('أسعار الصرف'), '¤', 'settings'],
  ['users', '/admin/users', t('المستخدمون والصلاحيات'), '👥', 'users'],
  ['audit', '/admin/audit', t('سجل التدقيق والأمان'), '⛨', 'audit'],
  ['security', '/admin/security', t('حسابي والأمان'), '🔒', null],
];
const STATUS = { pending_payment: t('بانتظار الدفع'), confirmed: t('مؤكد'), processing: t('قيد التجهيز'), shipped: t('تم الشحن'), delivered: t('تم التسليم'), cancelled: t('ملغي') };
const NEXT = { pending_payment: ['cancelled'], confirmed: ['processing', 'shipped', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [] };
const PAY = { unpaid: t('غير مدفوع'), pending: t('قيد الدفع'), paid: t('مدفوع'), failed: t('فشل'), refunded: t('مسترد') };
const CATS = { clothing: t('الملابس'), shoes: t('الأحذية'), accessories: t('الإكسسوارات') };
const can = (p) => !p || A.me?.user.role === 'owner' || A.me?.user.permissions.includes(p);
const minorF = () => 10 ** (storeState.settings?.store?.minor_units ?? 2);
const toMinor = (v) => (v === '' || v == null ? null : Math.round(Number(v) * minorF()));
const toMajor = (v) => (v == null ? '' : v / minorF());
const badge = (s) => `<span class="badge ${s === 'cancelled' || s === 'failed' ? 'err' : s === 'delivered' || s === 'paid' || s === 'published' ? 'ok' : s === 'pending_payment' || s === 'draft' ? 'warn' : ''}">${esc(STATUS[s] || PAY[s] || { published: t('منشور'), draft: t('مسودة'), archived: t('مؤرشف') }[s] || s)}</span>`;
const fmtDate = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '');

class ApiErr extends Error { constructor(m, s, d) { super(m); this.status = s; this.data = d; } }
async function api(path, { method = 'GET', body, form } = {}) {
  const headers = { Accept: 'application/json', 'Accept-Language': lang };
  if (method !== 'GET' && A.csrf) headers['X-CSRF-Token'] = A.csrf;
  let payload;
  if (form) payload = form; else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(path, { method, headers, body: payload, credentials: 'same-origin' });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && !path.endsWith('/login') && !path.endsWith('/mfa/verify')) { go('/admin/login'); }
    if (data?.code === 'MFA_SETUP_REQUIRED' && location.pathname !== '/admin/security') go('/admin/security');
    throw new ApiErr(data?.error || t('حدث خطأ.'), res.status, data);
  }
  return data;
}
let tt;
function toast(msg, kind = '') { const tv = document.getElementById('toast'); tv.textContent = msg; tv.className = `toast show ${kind}`; clearTimeout(tt); tt = setTimeout(() => (tv.className = 'toast'), 3200); }
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, 'err'); } };

function go(path, replace = false) { replace ? history.replaceState({}, '', path) : history.pushState({}, '', path); route(); }
window.addEventListener('popstate', () => route());
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/admin"]');
  if (!a || a.target || e.metaKey || e.ctrlKey) return;
  e.preventDefault(); go(a.getAttribute('href'));
  document.querySelector('.a-shell')?.classList.remove('open');
});

/* ═════════ اللغة ═════════ */
const langPicker = () => `<div class="a-langs" role="group" aria-label="${t('اللغة')}">${LANGS.map((l) => `<button type="button" data-lang="${l.code}" lang="${l.code}" aria-pressed="${l.code === lang}">${esc(l.label)}</button>`).join('')}</div>`;
document.addEventListener('click', (e) => { const b = e.target.closest?.('.a-langs [data-lang]'); if (b) { e.preventDefault(); setLang(b.dataset.lang); } });
applyDocument();
document.title = `${t('لوحة الإدارة')} — NASEQ`;

/* ═════════ الدخول ═════════ */
function loginScreen(step = 'pw', msg = '') {
  const brand = storeState.settings?.brand || {};
  root.innerHTML = `
    <div class="login-wrap"><form class="login-card stack" id="lf" novalidate>
      <img class="logo" src="${esc(safeUrl(brand.logo_url) || safeUrl(brand.mark_url) || '/brand/mark.svg')}" alt="" width="90" height="60">
      <h1 style="font-size:1.4rem;text-align:center">${step === 'pw' ? t('دخول لوحة الإدارة') : t('التحقق الإضافي')}</h1>
      ${step === 'pw' ? `
        <div class="field"><label for="le">${t('البريد الإلكتروني')}</label><input class="input" id="le" type="email" autocomplete="username" dir="ltr" required></div>
        <div class="field"><label for="lp">${t('كلمة المرور')}</label><input class="input" id="lp" type="password" autocomplete="current-password" dir="ltr" required></div>`
      : `<p class="muted" style="text-align:center">${t('أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة.')}</p>
        <div class="field"><label for="lc" class="sr">${t('رمز التحقق')}</label><input class="input" id="lc" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr" style="text-align:center;font-size:1.4rem;letter-spacing:.4em" required></div>`}
      <p class="error-msg" role="alert">${esc(msg)}</p>
      <button class="btn block" type="submit">${step === 'pw' ? t('دخول') : t('تحقّق')}</button>
      <a class="small muted" href="/" style="text-align:center;display:block">${t('العودة للمتجر')}</a>
      ${langPicker()}
    </form></div>`;
  const f = root.querySelector('#lf');
  f.querySelector('input').focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = f.querySelector('button'); b.disabled = true;
    try {
      if (step === 'pw') {
        const r = await api('/api/admin/login', { method: 'POST', body: { email: f.querySelector('#le').value, password: f.querySelector('#lp').value } });
        A.csrf = r.csrf;
        if (r.mfa) return loginScreen('mfa');
        await boot(r.mfa_setup_required ? '/admin/security' : null);
      } else {
        const r = await api('/api/admin/mfa/verify', { method: 'POST', body: { code: f.querySelector('#lc').value } });
        A.csrf = r.csrf; await boot();
      }
    } catch (ex) { b.disabled = false; f.querySelector('.error-msg').textContent = ex.message; }
  });
}

/* ═════════ الهيكل ═════════ */
function shell(active, title, actions = '') {
  const s = storeState.settings || {};
  root.innerHTML = `
    <div class="a-shell">
      <aside class="a-side" aria-label="${t('القائمة')}">
        <a class="a-brand" href="/admin"><img src="${esc(safeUrl(s.brand?.mark_light_url) || '/brand/mark-light.svg')}" alt="" width="46" height="30"><span><b>${esc(s.store?.name || '')}</b><small>${t('لوحة الإدارة')}</small></span></a>
        <nav class="a-nav">${PERM_NAV.filter(([k, , , , p]) => (k === 'users' ? A.me.user.role === 'owner' : can(p))).map(([k, href, label, ico]) => `<a href="${href}" ${k === active ? 'aria-current="page"' : ''}><span class="ico" aria-hidden="true">${ico}</span>${label}</a>`).join('')}</nav>
        <div class="foot">${esc(A.me.user.name || A.me.user.email)}<br><span>${A.me.user.role === 'owner' ? t('المالك') : t('موظف')}</span> · ${A.me.env === 'demo' ? ('<span class="badge warn">' + t('بيئة العرض') + '</span>') : ('<span class="badge ok">' + t('تجاري') + '</span>')}${langPicker()}</div>
      </aside>
      <div class="a-main">
        <header class="a-top"><button class="icon-btn menu-btn btn ghost sm" id="menu" aria-label="${t('القائمة')}">☰</button><h1>${esc(title)}</h1><span class="spacer"></span>${actions}<a class="btn ghost sm" href="/" target="_blank" rel="noopener">${t('عرض المتجر')} ↗</a><button class="btn ghost sm" id="logout">${t('خروج')}</button></header>
        <div class="a-body" id="body"><div class="skeleton" style="height:200px"></div></div>
      </div>
    </div>`;
  root.querySelector('#menu').onclick = () => root.querySelector('.a-shell').classList.toggle('open');
  root.querySelector('#logout').onclick = guard(async () => { await api('/api/admin/logout', { method: 'POST' }); A.me = null; loginScreen(); history.replaceState({}, '', '/admin/login'); });
  return root.querySelector('#body');
}

/* ═════════ نظرة عامة ═════════ */
async function overview(days = 30) {
  const b = shell('overview', t('نظرة عامة'), `<label class="sr" for="days">${t('الفترة')}</label><select class="select" id="days" style="width:auto;min-height:38px">${[7, 30, 90, 365].map((d) => `<option value="${d}" ${d === days ? 'selected' : ''}>${t('آخر {n} يومًا', { n: d })}</option>`).join('')}</select>`);
  root.querySelector('#days').onchange = (e) => overview(Number(e.target.value));
  const o = await api(`/api/admin/overview?days=${days}`);
  const max = Math.max(1, ...o.daily.map((d) => d.paid));
  b.innerHTML = `
    <div class="stats">
      <div class="stat"><div class="k">${t('طلبات جديدة')}</div><div class="v">${o.stats.new_orders}</div></div>
      <div class="stat"><div class="k">${t('المبيعات المدفوعة')}</div><div class="v" style="font-size:1.35rem">${money(o.stats.paid_sales)}</div></div>
      <div class="stat"><div class="k">${t('كل الطلبات')}</div><div class="v">${o.stats.orders}</div></div>
      <div class="stat"><div class="k">${t('قريب من النفاد')}</div><div class="v">${o.low_stock.length}</div></div>
    </div>
    <div class="cols-2">
      <div class="panel"><h2>${t('المبيعات المدفوعة يوميًا')}</h2>${o.daily.length ? `<div class="bars">${o.daily.map((d) => `<span style="height:${(d.paid / max) * 100}%" data-t="${esc(d.day)}: ${(d.paid / minorF()).toFixed(0)}"></span>`).join('')}</div><p class="small muted">${esc(o.daily[0].day)} ← ${esc(o.daily.at(-1).day)}</p>` : ('<p class="muted">' + t('لا توجد مبيعات في هذه الفترة.') + '</p>')}</div>
      <div class="panel"><h2>${t('منتجات قريبة من النفاد')}</h2>${o.low_stock.length ? `<div class="tbl-wrap"><table class="tbl"><tr><th>${t('المنتج')}</th><th>${t('اللون/المقاس')}</th><th>${t('المتبقي')}</th></tr>${o.low_stock.map((v) => `<tr><td>${can('products') ? `<a href="/admin/products/${v.product_id}">${esc(v.name)}</a>` : esc(v.name)}</td><td>${esc(v.color)} / ${esc(v.size)}</td><td>${v.stock ? `<span class="badge warn">${v.stock}</span>` : ('<span class="badge err">' + t('نفد') + '</span>')}</td></tr>`).join('')}</table></div>` : ('<p class="muted">' + t('المخزون بحالة جيدة.') + '</p>')}</div>
    </div>
    <div class="panel"><h2>${t('آخر الطلبات')}</h2><div class="tbl-wrap"><table class="tbl"><tr><th>${t('الرقم')}</th><th>${t('العميل')}</th><th>${t('المبلغ')}</th><th>${t('الحالة')}</th><th>${t('الدفع')}</th><th>${t('التاريخ')}</th></tr>
      ${o.latest.map((x) => `<tr><td>${can('orders') ? `<a href="/admin/orders/${x.id}">${esc(x.number)}</a>` : esc(x.number)}</td><td>${esc(x.name)}</td><td>${money(x.total)}</td><td>${badge(x.status)}</td><td>${badge(x.payment_status)}</td><td class="small">${fmtDate(x.created_at)}</td></tr>`).join('')}</table></div></div>`;
}

/* ═════════ المنتجات ═════════ */
async function productsList() {
  const b = shell('products', t('المنتجات والمخزون'), ('<a class="btn ghost sm" href="/admin/products/import">⇪ ' + t('استيراد من كتالوج') + '</a><a class="btn sm" href="/admin/products/new">+ ' + t('منتج جديد') + '</a>'));
  const qs = new URLSearchParams(location.search);
  b.innerHTML = `<form class="row" id="pf" style="margin-bottom:1rem">
      <input class="input" name="q" placeholder="${t('بحث بالاسم أو الرمز أو الرابط')}" style="max-width:260px" value="${esc(qs.get('q') || '')}">
      <select class="select" name="origin" style="width:auto" aria-label="${t('المصدر')}"><option value="">${t('كل المنتجات')}</option><option value="real" ${qs.get('origin') === 'real' ? 'selected' : ''}>${t('منتجات المحل')}</option><option value="demo" ${qs.get('origin') === 'demo' ? 'selected' : ''}>${t('تجريبية')}</option></select>
      <select class="select" name="category" style="width:auto"><option value="">${t('كل الأقسام')}</option>${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${qs.get('category') === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select class="select" name="status" style="width:auto"><option value="">${t('المنشور والمسودات')}</option><option value="published">${t('منشور')}</option><option value="draft">${t('مسودة')}</option><option value="archived">${t('مؤرشف')}</option></select>
      <button class="btn ghost sm">${t('تصفية')}</button></form><div class="panel" id="list" style="margin-top:0"><div class="skeleton" style="height:200px"></div></div>`;
  const f = b.querySelector('#pf');
  if (qs.get('status')) f.status.value = qs.get('status');
  const load = guard(async () => {
    const p = new URLSearchParams(new FormData(f)); [...p.keys()].forEach((k) => !p.get(k) && p.delete(k));
    history.replaceState({}, '', `/admin/products${p.toString() ? '?' + p : ''}`);
    const rows = await api(`/api/admin/products?${p}`);
    b.querySelector('#list').innerHTML = rows.length ? `<div class="tbl-wrap"><table class="tbl"><tr><th></th><th>${t('المنتج')}</th><th>${t('القسم')}</th><th>${t('السعر')}</th><th>${t('المخزون')}</th><th>${t('الحالة')}</th><th></th></tr>
      ${rows.map((r) => `<tr><td>${r.image ? `<img class="th" src="${esc(safeUrl(r.image))}" alt="" loading="lazy">` : ''}</td><td><b>${esc(r.name)}</b>${r.is_demo ? (' <span class="badge">' + t('تجريبي') + '</span>') : ''}<br><span class="small muted" dir="ltr">${esc(r.code || r.slug)}</span>${r.pending.length ? `<br><span class="small" style="color:var(--warn-ink,#8a5a00)">${t('ينقصه: {items}', { items: esc(r.pending.map((x) => t(x.label)).join(t('،') + ' ')) })}</span>` : ''}</td><td>${CATS[r.category]}</td><td>${r.price ? money(r.price) : ('<span class="badge warn">' + t('بلا سعر') + '</span>')}</td><td>${r.stock}${r.sold_out ? ` <span class="badge err">${t('{n} نفد', { n: r.sold_out })}</span>` : ''}</td><td>${badge(r.status)}${r.featured ? (' <span class="badge">' + t('في المعرض') + '</span>') : ''}</td><td><a class="btn ghost sm" href="/admin/products/${r.id}">${t('تعديل')}</a></td></tr>`).join('')}</table></div>` : ('<p class="muted">' + t('لا توجد منتجات.') + '</p>');
  });
  f.addEventListener('submit', (e) => { e.preventDefault(); load(); });
  f.addEventListener('change', load);
  await load();
}

/* ═════════ استيراد من كتالوج المحل أو المورد ═════════ */
const PENDING_SHORT = { price: t('السعر'), stock: t('المخزون'), images: t('صور مصرّح بها'), color_hex: t('درجة اللون'), variants: t('المقاسات') };
async function productsImport() {
  const b = shell('products', t('استيراد منتجات من كتالوج'), ('<a class="btn ghost sm" href="/admin/products">← ' + t('المنتجات') + '</a>'));
  const cur = storeState.settings?.store || {};
  b.innerHTML = `
    ${cur.currency !== 'TRY' ? `<div class="panel" style="margin-top:0;border-color:var(--warn)"><b>${t('عملة المتجر الحالية {cur}.', { cur: esc(cur.currency || '') })}</b> ${t('الأسعار المستوردة بالليرة التركية؛ غيّر العملة إلى {code} من {link} قبل الاستيراد.', { code: '<code dir="ltr">TRY</code> «₺»', link: `<a href="/admin/settings">${t('إعدادات المتجر')}</a>` })}</div>` : ''}
    <div class="cols-2">
      <div class="panel" style="margin-top:0"><h2>${t('١. جهّز الملف')}</h2>
        <ol class="small" style="margin:0;padding-inline-start:1.2rem;line-height:1.9">
          <li>${t('نزّل')} <a href="/api/admin/import/template.csv" download>${t('قالب الاستيراد (CSV)')}</a> ${t('وافتحه في Excel أو Google Sheets.')}</li>
          <li>${t('صف لكل لون × مقاس. الاسم والرمز والألوان والمقاسات والصور من كتالوج المصدر.')}</li>
          <li>${t('السعر بالليرة في')} <code dir="ltr">price_try</code> ${t('والمخزون في')} <code dir="ltr">stock</code>: ${t('اتركهما فارغين إن لم تحددهما بعد — يُحفظ المنتج مسودة.')}</li>
          <li>${t('اكتب أسماء ملفات الصور في')} <code dir="ltr">images</code> ${t('(القطعة وحدها) و')}<code dir="ltr">model_images</code> ${t('(صور المصدر على عارض)، مفصولة بـ')} <code>|</code>${t('، وبيان التصريح في')} <code dir="ltr">image_license</code>. ${t('الصور بلا تصريح لا تُرفق.')}</li>
          <li>${t('احفظه بصيغة «CSV UTF-8». الفاصلة أو الفاصلة المنقوطة مقبولتان.')}</li>
        </ol>
      </div>
      <form class="panel stack" id="imf" style="margin-top:0"><h2>${t('٢. ارفع الملف والصور')}</h2>
        <div class="field"><label for="imcsv">${t('ملف CSV')}</label><input type="file" id="imcsv" accept=".csv,text/csv" required></div>
        <div class="field"><label for="imimg">${t('الصور (حتى 60 صورة، 12 ميغابايت للصورة)')}</label><input type="file" id="imimg" accept="image/jpeg,image/png,image/webp,image/avif" multiple><span class="hint">${t('تُطابق بالاسم مع أعمدة الصور، ويُعاد ترميزها وتُحذف بياناتها الوصفية.')}</span></div>
        <div class="row"><button class="btn" id="imPrev">${t('معاينة')}</button><button type="button" class="btn burgundy" id="imApply" disabled>${t('استيراد كمسودات')}</button></div>
        <p class="small muted">${t('الاستيراد لا ينشر ولا يحذف شيئًا. إعادة رفع الملف نفسه تحدّث المنتجات بالرمز نفسه ولا تكرر الصور، والخانة الفارغة لا تمسح ما حددته.')}</p>
      </form>
    </div>
    <div id="imOut"></div>`;
  const f = b.querySelector('#imf'), out = b.querySelector('#imOut'), applyBtn = b.querySelector('#imApply');
  const files = () => [...b.querySelector('#imimg').files];
  const list = (arr, cls) => (arr.length ? `<ul class="small ${cls}" style="margin:.3rem 0">${arr.slice(0, 40).map((e) => `<li>${e.line ? `${t('سطر {n}', { n: e.line })}: ` : ''}${esc(e.msg)}</li>`).join('')}</ul>` : '');
  const paintPlan = (pl) => {
    out.innerHTML = `<div class="panel"><h2>${t('المعاينة')}</h2>
      ${pl.errors.length ? `<p class="error-msg"><b>${t('أخطاء تمنع الاستيراد:')}</b></p>${list(pl.errors, 'error-msg')}` : ''}
      ${pl.warnings.length ? `<p><b>${t('تنبيهات:')}</b></p>${list(pl.warnings, 'muted')}` : ''}
      ${pl.products.length ? `<p class="small">${pl.summary.create} ${t('جديد')} · ${pl.summary.update} ${t('تحديث')} · ${pl.summary.variants} ${t('لون×مقاس')} · ${pl.summary.images} ${t('صورة')} · <b>${pl.summary.needs_review} ${t('ينتظر مراجعتك')}</b></p>
      <div class="tbl-wrap"><table class="tbl"><tr><th>${t('الرمز')}</th><th>${t('المنتج')}</th><th>${t('القسم')}</th><th>${t('الألوان والصور')}</th><th>${t('المقاسات')}</th><th>${t('السعر')}</th><th>${t('ينتظر')}</th></tr>
        ${pl.products.map((x) => `<tr><td dir="ltr" class="small">${esc(x.code)}</td><td><b>${esc(x.name)}</b><br><span class="badge ${x.action === 'create' ? '' : 'dark'}">${x.action === 'create' ? t('جديد') : t('تحديث')}</span>${x.notes.length ? `<ul class="small muted" style="margin:.2rem 0">${x.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</td><td>${CATS[x.category]}</td>
          <td>${x.colors.map((c) => `<div class="small"><span style="display:inline-block;width:.75rem;height:.75rem;border-radius:50%;border:1px solid rgba(0,0,0,.15);vertical-align:middle;background:${safeHex(c.hex || '#9A968F')}"></span> ${esc(c.name)} — ${t('{n} وحدها', { n: c.images.length })}${c.model_images.length ? ` · ${t('{n} على العارض', { n: c.model_images.length })}` : ''}${c.missing_files.length ? ` · <span class="error-msg">${t('{n} غير مرفقة', { n: c.missing_files.length })}</span>` : ''}</div>`).join('')}</td>
          <td class="small">${esc(x.sizes.join((t('،') + ' ')))}</td><td>${x.price ? money(x.price) : '—'}</td><td>${x.pending.length ? x.pending.map((k) => `<span class="badge warn">${PENDING_SHORT[k] || k}</span>`).join(' ') : ('<span class="badge ok">' + t('جاهز للمراجعة') + '</span>')}</td></tr>`).join('')}
      </table></div>` : ''}</div>`;
  };
  f.addEventListener('submit', guard(async (e) => {
    e.preventDefault();
    const csv = b.querySelector('#imcsv').files[0]; if (!csv) return toast(t('اختر ملف CSV.'), 'err');
    if (files().length > 60) return toast(t('الحد الأقصى 60 صورة في الدفعة؛ قسّم الملف.'), 'err');
    const fd = new FormData(); fd.append('csv', csv); fd.append('file_names', JSON.stringify(files().map((x) => x.name)));
    const pl = await api('/api/admin/import/preview', { method: 'POST', form: fd });
    paintPlan(pl); applyBtn.disabled = !pl.ok;
  }));
  b.querySelectorAll('#imcsv, #imimg').forEach((i) => i.addEventListener('change', () => (applyBtn.disabled = true)));
  applyBtn.onclick = guard(async () => {
    const fd = new FormData(); fd.append('csv', b.querySelector('#imcsv').files[0]); files().forEach((x) => fd.append('images', x, x.name));
    applyBtn.disabled = true; applyBtn.textContent = t('جارٍ الاستيراد ومعالجة الصور…');
    try {
      const r = await api('/api/admin/import/apply', { method: 'POST', form: fd });
      out.innerHTML = `<div class="panel"><h2>${t('تم الاستيراد')}</h2><p class="small">${t('كل المنتجات محفوظة')} <b>${t('مسودات')}</b>. ${t('راجع كل منتج، أكمل ما ينقصه، ثم انشره واختره للمعرض من «الأقسام والمعارض».')}</p>
        <div class="tbl-wrap"><table class="tbl"><tr><th>${t('المنتج')}</th><th>${t('العملية')}</th><th>${t('الصور المضافة')}</th><th>${t('ينقصه')}</th><th></th></tr>
        ${r.results.map((x) => `<tr><td><b>${esc(x.name)}</b><br><span class="small muted" dir="ltr">${esc(x.code)}</span></td><td>${x.action === 'create' ? t('إنشاء') : t('تحديث')}${x.unpublished ? (' <span class="badge warn">' + t('أُعيد مسودة') + '</span>') : ''}</td><td>${x.images_added}${x.image_errors.length ? `<br><span class="small error-msg">${esc(x.image_errors.join(' | '))}</span>` : ''}</td><td class="small">${esc(x.pending.join((t('،') + ' ')) || '—')}</td><td><a class="btn ghost sm" href="/admin/products/${x.product_id}">${t('مراجعة')}</a></td></tr>`).join('')}
        </table></div></div>`;
    } catch (ex) { if (ex.data?.plan) paintPlan(ex.data.plan); throw ex; } finally { applyBtn.textContent = t('استيراد كمسودات'); }
  });
}

const blankProduct = () => ({ id: null, name: '', slug: '', category: 'clothing', type: '', subtitle: '', description: '', size_guide: '', price: 0, compare_price: null, status: 'draft', featured: false, colors: [{ key: 'n0', name: '', hex: '#191918', stage_bg: null, price: null }], variants: [], sizes: [], media: [], model3d_url: null });

async function productEdit(id) {
  const isNew = id === 'new';
  const b = shell('products', isNew ? t('منتج جديد') : t('تعديل منتج'), ('<a class="btn ghost sm" href="/admin/products">← ' + t('المنتجات') + '</a>'));
  let p = isNew ? blankProduct() : await api(`/api/admin/products/${id}`);
  p.colors = p.colors.map((c) => ({ ...c, key: String(c.id) }));
  let sizes = p.sizes?.length ? [...p.sizes] : [];
  const stock = {}; const skus = {};
  for (const v of p.variants || []) { stock[`${v.color_id}|${v.size}`] = v.stock; skus[`${v.color_id}|${v.size}`] = v.sku; }
  const skuPrefix = () => (p.slug || 'SKU').split('-').map((w) => w[0]).join('').toUpperCase().slice(0, 4) || 'SKU';

  function render() {
    b.innerHTML = `
      <form id="pe" novalidate>
        ${p.is_demo ? ('<div class="panel" style="margin-top:0"><span class="badge">' + t('تجريبي') + '</span> ' + t('منتج من بيانات العرض. يمكن إخفاء كل المنتجات التجريبية من «إعدادات المتجر › الكتالوج».') + '</div>') : ''}
        ${p.readiness && !p.readiness.ready ? `<div class="panel" style="margin-top:0;border-color:var(--warn)" role="status"><b>${t('قبل النشر أكمل:')}</b><ul style="margin:.4rem 0 0">${p.readiness.issues.map((i) => `<li>${esc(i.label)}${i.colors?.length ? ` — ${esc(i.colors.join((t('،') + ' ')))}` : ''}</li>`).join('')}</ul><p class="small muted" style="margin:.4rem 0 0">${t('حفظ النموذج يعني اعتماد المخزون ودرجات الألوان الظاهرة فيه. المنتج يبقى مسودة حتى تكتمل البنود.')}</p></div>` : ''}
        <div class="cols-2">
          <div class="panel" style="margin-top:0"><h2>${t('البيانات الأساسية')}</h2><div class="stack">
            <div class="field"><label for="n">${t('اسم المنتج')}</label><input class="input" id="n" name="name" required maxlength="120" value="${esc(p.name)}"></div>
            <div class="grid-2">
              <div class="field"><label for="sl">${t('الرابط المختصر (لاتيني)')}</label><input class="input" id="sl" name="slug" dir="ltr" required pattern="[a-z0-9-]+" maxlength="80" value="${esc(p.slug)}" placeholder="suede-jacket"><span class="hint">${t('أحرف إنجليزية صغيرة وأرقام وشرطات')}</span></div>
              <div class="field"><label for="ct">${t('القسم')}</label><select class="select" id="ct" name="category">${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${p.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
            </div>
            <div class="grid-2">
              <div class="field"><label for="pc">${t('رمز المنتج (من الكتالوج)')}</label><input class="input" id="pc" name="code" dir="ltr" maxlength="60" pattern="[A-Za-z0-9][A-Za-z0-9._/-]*" value="${esc(p.code || '')}" placeholder="LNS-2041"><span class="hint">${t('كما في كتالوج المحل أو المورد. يختلف عن SKU لكل لون ومقاس.')}</span></div>
              <div class="field"><label for="srcn">${t('مصدر البيانات')}</label><input class="input" id="srcn" name="source_name" maxlength="120" value="${esc(p.source_name || '')}" placeholder="${t('اسم المورد / المحل')}"></div>
            </div>
            <div class="field"><label for="srcu">${t('رابط المصدر (اختياري)')}</label><input class="input" id="srcu" name="source_url" dir="ltr" type="url" maxlength="300" value="${esc(p.source_url || '')}" placeholder="https://"></div>
            <div class="field"><label for="st">${t('وصف مختصر')}</label><input class="input" id="st" name="subtitle" maxlength="160" value="${esc(p.subtitle)}"></div>
            <div class="field"><label for="ds">${t('الوصف')}</label><textarea class="textarea" id="ds" name="description" maxlength="4000">${esc(p.description)}</textarea><span class="hint">${t('نص عادي. افصل الفقرات بسطر فارغ، واستخدم **نص** للخط الغامق.')}</span></div>
            <div class="field"><label for="sg">${t('دليل المقاسات')}</label><textarea class="textarea" id="sg" name="size_guide" maxlength="2000" style="min-height:80px">${esc(p.size_guide)}</textarea></div>
          </div></div>
          <div class="panel" style="margin-top:0"><h2>${t('السعر والنشر')}</h2><div class="stack">
            <div class="grid-2">
              <div class="field"><label for="pr">${t('السعر')} (${esc(storeState.settings.store.currency_label)})</label><input class="input" id="pr" name="price" type="number" min="0" step="0.01" required value="${toMajor(p.price)}"></div>
              <div class="field"><label for="cp">${t('السعر قبل الخصم (اختياري)')}</label><input class="input" id="cp" name="compare_price" type="number" min="0" step="0.01" value="${toMajor(p.compare_price)}"></div>
            </div>
            <div class="grid-2">
              <div class="field"><label for="ss">${t('الحالة')}</label><select class="select" id="ss" name="status">${[['draft', t('مسودة')], ['published', t('منشور')], ['archived', t('مؤرشف')]].map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
              <div class="field"><label for="ty">${t('النوع (اختياري)')}</label><input class="input" id="ty" name="type" dir="ltr" maxlength="30" value="${esc(p.type || '')}" placeholder="jacket"></div>
            </div>
            <label class="row"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}> ${t('عرضه ضمن القطع المميزة في مشهد القسم')}</label>
            ${!isNew ? `<div class="row"><a class="btn ghost sm" href="/p/${esc(p.slug)}" target="_blank" rel="noopener">${t('فتح في المتجر')} ↗</a><span class="small muted">${t('صفحة المتجر تظهر بعد النشر فقط؛ استخدم المعاينة أدناه للمسودة.')}</span></div>` : ''}
          </div></div>
        </div>
        <div class="panel"><h2>${t('الألوان')}</h2>
          <div id="colors">${p.colors.map((c, i) => `
            <div class="color-row" data-i="${i}">
              <input class="input" data-f="name" placeholder="${t('اسم اللون (مثل: رملي)')}" maxlength="40" value="${esc(c.name)}" aria-label="${t('اسم اللون')}">
              <input type="color" data-f="hex" value="${safeHex(c.hex)}" aria-label="${t('لون المنتج')}" title="${t('لون المنتج')}">
              <input type="color" data-f="stage_bg" value="${safeHex(c.stage_bg || c.hex)}" aria-label="${t('خلفية العرض')}" title="${t('لون خلفية مشهد الإكسسوارات')}">
              <input class="input" data-f="price" type="number" min="0" step="0.01" placeholder="${t('سعر مختلف (اختياري)')}" value="${toMajor(c.price)}" aria-label="${t('سعر هذا اللون')}">
              <button type="button" class="btn ghost sm" data-del-color="${i}" ${p.colors.length < 2 ? 'disabled' : ''} aria-label="${t('حذف اللون')}">${t('حذف')}</button>
            </div>`).join('')}</div>
          <button type="button" class="btn ghost sm" id="addColor">+ ${t('لون')}</button> <span class="hint">${t('اللون الأول: لون المنتج. الثاني: خلفية مشهد الإكسسوارات.')}</span>
        </div>
        <div class="panel"><h2>${t('المقاسات والمخزون')}</h2>
          <div class="row" style="margin-bottom:1rem"><label for="sz" class="label">${t('المقاسات')}</label><input class="input" id="sz" style="max-width:360px" value="${esc(sizes.join((t('،') + ' ')))}" placeholder="${t('S، M، L، XL')}"><button type="button" class="btn ghost sm" id="applySizes">${t('تطبيق')}</button><span class="hint">${t('افصل بفاصلة. للإكسسوارات: «مقاس واحد».')}</span></div>
          ${sizes.length ? `<div class="tbl-wrap"><table class="tbl matrix"><tr><th>${t('اللون')} \\ ${t('المقاس')}</th>${sizes.map((s) => `<th>${esc(s)}</th>`).join('')}</tr>
            ${p.colors.map((c) => `<tr><td><span class="dot" style="display:inline-block;background:${safeHex(c.hex)};vertical-align:middle"></span> ${esc(c.name || '—')}</td>${sizes.map((s) => { const k = `${c.key}|${s}`; return `<td><input class="input" type="number" min="0" max="100000" data-stock="${esc(k)}" value="${stock[k] ?? 0}" aria-label="${t('كمية {color} {size}', { color: esc(c.name), size: esc(s) })}"><input class="input sku" data-sku="${esc(k)}" value="${esc(skus[k] || '')}" placeholder="SKU" aria-label="SKU" style="margin-top:4px"></td>`; }).join('')}</tr>`).join('')}
          </table></div>` : ('<p class="muted">' + t('أدخل المقاسات ثم اضغط «تطبيق» لإنشاء جدول المخزون لكل لون ومقاس.') + '</p>')}
        </div>
        ${isNew ? ('<p class="muted">' + t('احفظ المنتج أولًا لرفع الصور والنموذج ثلاثي الأبعاد.') + '</p>') : `
        <div class="panel"><h2>${t('صور المنتج')}</h2>
          <div class="drop" id="up">
            <div class="row">
              <input type="file" id="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="${t('اختر صورة')}">
              <select class="select" id="role" style="width:auto"><option value="alone">${t('القطعة وحدها')}</option><option value="model">${t('على العارض / قيد الاستخدام')}</option><option value="detail">${t('صورة تفصيلية')}</option></select>
              <select class="select" id="mcolor" style="width:auto"><option value="">${t('لكل الألوان')}</option>${p.colors.filter((c) => c.id).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
              <select class="select" id="mkind" style="width:auto" aria-label="${t('مصدر الصورة')}"><option value="photo">${t('تصوير حقيقي (المحل / المورد)')}</option><option value="ai">${t('مولّدة بالذكاء الاصطناعي — تُوسم «صورة توضيحية»')}</option></select>
            </div>
            <div class="stack" id="aiBox" hidden style="--gap:.5rem;border:1px dashed var(--line);border-radius:12px;padding:.7rem">
              <span class="small"><b>${t('صورة العارض المولّدة تُبنى على صورة القطعة الأصلية وتُراجع مقابلها.')}</b> ${t('اختر الأصلية وسجّل نتيجة المطابقة.')}</span>
              <div class="row" id="refPick">${p.media.filter((m) => m.role === 'alone' && m.kind !== 'ai').map((m) => `<label class="row small" style="gap:.3rem"><input type="radio" name="mref" value="${m.id}" data-color="${m.color_id ?? ''}"><img src="${esc(safeUrl(m.url_sm))}" alt="" style="width:44px;height:55px;object-fit:contain;background:var(--tint);border-radius:6px">${esc(p.colors.find((c) => c.id === m.color_id)?.name || t('كل الألوان'))}</label>`).join('') || ('<span class="small error-msg">' + t('ارفع صورة «القطعة وحدها» الأصلية أولًا.') + '</span>')}</div>
              <input class="input" id="mreview" maxlength="300" placeholder="${t('نتيجة المراجعة: اللون مطابق، الطول حتى منتصف الفخذ كالأصل، القَصّة واسعة كالأصل…')}">
            </div>
            <div class="row"><input class="input" id="msrc" placeholder="${t('المصدر (مثل: تصوير المحل / المورد / Adobe Firefly)')}" maxlength="160" style="flex:1"><input class="input" id="mlic" placeholder="${t('الترخيص / حق الاستخدام')}" maxlength="160" style="flex:1"><button type="button" class="btn sm" id="upload">${t('رفع الصورة')}</button></div>
            <span class="hint">${t('تُعاد معالجة الصورة على الخادم إلى WebP وAVIF بمقاسات للجوال والكمبيوتر، وتُحذف بيانات EXIF.')}</span>
          </div>
          <div class="media-grid" style="margin-top:1rem">${p.media.map((m, i) => `
            <div class="media-card ${m.is_primary ? 'primary' : ''}">
              <img src="${esc(safeUrl(m.url_sm))}" alt="" loading="lazy">
              <select class="select" data-mrole="${m.id}" aria-label="${t('نوع الصورة')}"><option value="alone" ${m.role === 'alone' ? 'selected' : ''}>${t('وحدها')}</option><option value="model" ${m.role === 'model' ? 'selected' : ''}>${t('على العارض')}</option><option value="detail" ${m.role === 'detail' ? 'selected' : ''}>${t('تفصيلية')}</option></select>
              <select class="select" data-mcolor="${m.id}" aria-label="${t('لون الصورة')}"><option value="">${t('كل الألوان')}</option>${p.colors.filter((c) => c.id).map((c) => `<option value="${c.id}" ${m.color_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
              <div class="row" style="gap:.3rem">${m.kind === 'ai' ? `<span class="badge warn" title="${esc(m.review_note || '')}">${t('مولّدة · توضيحية')}</span>${m.ref_media_id ? `<span class="small muted">${t('مرجعها')} #${m.ref_media_id}</span>` : ''}` : m.kind === 'drawing' ? ('<span class="badge">' + t('رسم') + '</span>') : `<span class="badge ok">${t('أصلية')} #${m.id}</span>`}${!m.license && m.kind === 'photo' ? ('<span class="badge err" title="' + t('أضف بيان الترخيص') + '">' + t('بلا ترخيص') + '</span>') : ''}${m.is_primary ? ('<span class="badge dark">' + t('رئيسية') + '</span>') : `<button type="button" class="link-btn" data-mprimary="${m.id}">${t('اجعلها رئيسية')}</button>`}</div>
              <div class="row" style="gap:.3rem"><button type="button" class="btn ghost sm" data-mup="${i}" ${i === 0 ? 'disabled' : ''} aria-label="${t('تقديم')}">↑</button><button type="button" class="btn ghost sm" data-mdown="${i}" ${i === p.media.length - 1 ? 'disabled' : ''} aria-label="${t('تأخير')}">↓</button><button type="button" class="btn ghost sm" data-mdel="${m.id}">${t('حذف')}</button></div>
            </div>`).join('') || ('<p class="muted">' + t('لا توجد صور بعد.') + '</p>')}</div>
        </div>
        <div class="panel"><h2>${t('معاينة المنتج قبل النشر')}</h2>
          <div class="row" style="margin-bottom:.8rem">${p.colors.filter((c) => c.id).map((c, i) => `<button type="button" class="chip" data-prev="${c.id}" aria-pressed="${i === 0}"><span class="dot" style="background:${safeHex(c.hex)}"></span>${esc(c.name)}</button>`).join('')}</div>
          <div class="preview-box" id="prev"></div>
        </div>
        <div class="panel"><h2>${t('نموذج ثلاثي الأبعاد (اختياري)')}</h2>
          ${p.model3d_url ? `<p>${t('النموذج الحالي:')} <code dir="ltr">${esc(p.model3d_url)}</code> <button type="button" class="btn ghost sm" id="del3d">${t('إزالة')}</button></p>` : ('<p class="muted">' + t('لا يوجد نموذج. سيظهر زر «استعراض ثلاثي الأبعاد» عند رفع ملف GLB مطابق للمنتج.') + '</p>')}
          <div class="row"><input type="file" id="glb" accept=".glb,model/gltf-binary" aria-label="${t('ملف GLB')}"><button type="button" class="btn ghost sm" id="up3d">${t('رفع GLB')}</button></div>
        </div>`}
        <div class="sticky-save"><button class="btn" type="submit" id="save">${t('حفظ المنتج')}</button>${!isNew && p.status !== 'published' ? ('<button type="button" class="btn burgundy" id="publish">' + t('حفظ ونشر') + '</button>') : ''}${!isNew && p.status !== 'archived' ? ('<button type="button" class="btn ghost" id="archive">' + t('أرشفة') + '</button>') : ''}<span class="error-msg" id="perr" role="alert"></span></div>
      </form>`;
    bind();
    if (!isNew) paintPreview(p.colors.find((c) => c.id)?.id);
  }
  function paintPreview(colorId) {
    const box = b.querySelector('#prev'); if (!box) return;
    const pick = (role) => p.media.find((m) => m.color_id === colorId && m.role === role) || p.media.find((m) => m.role === role && !m.color_id);
    const a = pick('alone'), w = pick('model');
    box.innerHTML = `<figure style="margin:0">${a ? `<img src="${esc(safeUrl(a.url_sm))}" alt="">` : '<div class="skeleton" style="aspect-ratio:4/5;animation:none"></div>'}<figcaption class="small muted">${t('القطعة وحدها')}${a ? '' : (' — ' + t('لا توجد صورة'))}</figcaption></figure><figure style="margin:0">${w ? `<img src="${esc(safeUrl(w.url_sm))}" alt="">` : '<div class="skeleton" style="aspect-ratio:4/5;animation:none"></div>'}<figcaption class="small muted">${t('على العارض')}${w ? '' : (' — ' + t('لا توجد صورة'))}</figcaption></figure>`;
    b.querySelectorAll('[data-prev]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.prev) === colorId)));
  }
  function collect() {
    const f = b.querySelector('#pe');
    b.querySelectorAll('.color-row').forEach((row) => {
      const c = p.colors[Number(row.dataset.i)];
      c.name = row.querySelector('[data-f=name]').value.trim(); c.hex = row.querySelector('[data-f=hex]').value;
      c.stage_bg = row.querySelector('[data-f=stage_bg]').value; c.price = toMinor(row.querySelector('[data-f=price]').value);
    });
    b.querySelectorAll('[data-stock]').forEach((i) => (stock[i.dataset.stock] = Number(i.value) || 0));
    b.querySelectorAll('[data-sku]').forEach((i) => (skus[i.dataset.sku] = i.value.trim()));
    Object.assign(p, { code: f.code.value.trim(), source_name: f.source_name.value.trim(), source_url: f.source_url.value.trim(), name: f.name.value.trim(), slug: f.slug.value.trim(), category: f.category.value, subtitle: f.subtitle.value, description: f.description.value, size_guide: f.size_guide.value, price: toMinor(f.price.value) ?? 0, compare_price: toMinor(f.compare_price.value), status: f.status.value, type: f.type.value.trim(), featured: f.featured.checked });
  }
  function payload(statusOverride) {
    collect();
    const variants = [];
    p.colors.forEach((c, ci) => sizes.forEach((s, si) => {
      const k = `${c.key}|${s}`;
      variants.push({ color_key: c.key, size: s, stock: stock[k] ?? 0, sku: skus[k] || `${skuPrefix()}-${Date.now().toString(36).slice(-4).toUpperCase()}-${ci + 1}${si + 1}` });
    }));
    return { ...p, status: statusOverride || p.status, colors: p.colors.map((c) => ({ id: c.id || null, key: c.key, name: c.name, hex: c.hex.toUpperCase(), stage_bg: p.category === 'accessories' ? c.stage_bg?.toUpperCase() : null, price: c.price })), variants };
  }
  async function save(statusOverride) {
    const err = b.querySelector('#perr'); err.textContent = '';
    const body = payload(statusOverride);
    if (!sizes.length) { err.textContent = t('أضف مقاسًا واحدًا على الأقل.'); return; }
    try {
      const saved = await api(isNew ? '/api/admin/products' : `/api/admin/products/${p.id}`, { method: isNew ? 'POST' : 'PUT', body });
      toast(t('حُفظ المنتج.'));
      if (isNew) return go(`/admin/products/${saved.id}`, true);
      productEdit(saved.id);
    } catch (ex) { err.textContent = ex.message; }
  }
  function bind() {
    const f = b.querySelector('#pe');
    f.addEventListener('submit', (e) => { e.preventDefault(); save(); });
    b.querySelector('#publish')?.addEventListener('click', () => save('published'));
    b.querySelector('#archive')?.addEventListener('click', guard(async () => { if (!confirm(t('أرشفة المنتج؟ سيختفي من المتجر.'))) return; await api(`/api/admin/products/${p.id}/status`, { method: 'POST', body: { status: 'archived' } }); toast(t('أُرشف المنتج.')); go('/admin/products'); }));
    b.querySelector('#addColor').onclick = () => { collect(); p.colors.push({ key: 'n' + Date.now(), name: '', hex: '#CAB39A', stage_bg: '#CAB39A', price: null }); render(); };
    b.querySelectorAll('[data-del-color]').forEach((x) => (x.onclick = () => { collect(); p.colors.splice(Number(x.dataset.delColor), 1); render(); }));
    b.querySelector('#applySizes').onclick = () => { collect(); sizes = [...new Set(b.querySelector('#sz').value.split(/[,،]/).map((s) => s.trim()).filter(Boolean))].slice(0, 20); render(); };
    b.querySelectorAll('[data-prev]').forEach((x) => (x.onclick = () => paintPreview(Number(x.dataset.prev))));
    const syncAi = () => { const box = b.querySelector('#aiBox'); if (box) box.hidden = !(b.querySelector('#mkind').value === 'ai' && b.querySelector('#role').value === 'model'); };
    b.querySelector('#mkind')?.addEventListener('change', syncAi); b.querySelector('#role')?.addEventListener('change', syncAi);
    // اختيار اللون يحدد مرجعه تلقائيًا إن وُجدت صورة أصلية لهذا اللون
    b.querySelector('#mcolor')?.addEventListener('change', (e) => { const r = b.querySelector(`[name=mref][data-color="${e.target.value}"]`); if (r) r.checked = true; });
    b.querySelector('#upload')?.addEventListener('click', guard(async () => {
      const file = b.querySelector('#file').files[0]; if (!file) return toast(t('اختر صورة أولًا.'), 'err');
      const kind = b.querySelector('#mkind').value, role = b.querySelector('#role').value;
      const fd = new FormData(); fd.append('file', file); fd.append('role', role); fd.append('color_id', b.querySelector('#mcolor').value);
      fd.append('kind', kind); fd.append('source', b.querySelector('#msrc').value); fd.append('license', b.querySelector('#mlic').value); fd.append('alt', `${p.name}`);
      if (kind === 'ai' && role === 'model') {
        const ref = b.querySelector('[name=mref]:checked'); if (!ref) return toast(t('اختر الصورة الأصلية المرجعية.'), 'err');
        fd.append('ref_media_id', ref.value); fd.append('review_note', b.querySelector('#mreview').value);
      }
      const btn = b.querySelector('#upload'); btn.disabled = true; btn.textContent = t('جارٍ الرفع…');
      try { await api(`/api/admin/products/${p.id}/media`, { method: 'POST', form: fd }); toast(t('رُفعت الصورة.')); collect(); const fresh = await api(`/api/admin/products/${p.id}`); p.media = fresh.media; render(); } finally { btn.disabled = false; }
    }));
    const patchMedia = guard(async (id, body) => { await api(`/api/admin/media/${id}`, { method: 'PATCH', body }); collect(); p.media = (await api(`/api/admin/products/${p.id}`)).media; render(); });
    b.querySelectorAll('[data-mrole]').forEach((s) => (s.onchange = () => patchMedia(s.dataset.mrole, { role: s.value })));
    b.querySelectorAll('[data-mcolor]').forEach((s) => (s.onchange = () => patchMedia(s.dataset.mcolor, { color_id: s.value || null })));
    b.querySelectorAll('[data-mprimary]').forEach((s) => (s.onclick = () => patchMedia(s.dataset.mprimary, { is_primary: true })));
    b.querySelectorAll('[data-mdel]').forEach((s) => (s.onclick = guard(async () => { if (!confirm(t('حذف الصورة؟'))) return; await api(`/api/admin/media/${s.dataset.mdel}`, { method: 'DELETE' }); collect(); p.media = p.media.filter((m) => m.id !== Number(s.dataset.mdel)); render(); })));
    const move = guard(async (i, d) => { collect(); const arr = [...p.media]; [arr[i], arr[i + d]] = [arr[i + d], arr[i]]; await api(`/api/admin/products/${p.id}/media-order`, { method: 'POST', body: { ids: arr.map((m) => m.id) } }); p.media = arr; render(); });
    b.querySelectorAll('[data-mup]').forEach((s) => (s.onclick = () => move(Number(s.dataset.mup), -1)));
    b.querySelectorAll('[data-mdown]').forEach((s) => (s.onclick = () => move(Number(s.dataset.mdown), 1)));
    b.querySelector('#up3d')?.addEventListener('click', guard(async () => { const file = b.querySelector('#glb').files[0]; if (!file) return toast(t('اختر ملف GLB.'), 'err'); const fd = new FormData(); fd.append('file', file); const r = await api(`/api/admin/products/${p.id}/model`, { method: 'POST', form: fd }); collect(); p.model3d_url = r.model3d_url; toast(t('رُفع النموذج.')); render(); }));
    b.querySelector('#del3d')?.addEventListener('click', guard(async () => { await api(`/api/admin/products/${p.id}/model`, { method: 'DELETE' }); collect(); p.model3d_url = null; render(); }));
  }
  render();
}

/* ═════════ المعارض ═════════ */
async function galleries(tab = 'clothing') {
  const b = shell('galleries', t('الأقسام والمعارض'));
  const g = await api('/api/admin/galleries');
  const tabs = `<div class="tabs">${[['home', t('بطاقات الرئيسية')], ...Object.entries(CATS)].map(([k, v]) => `<button class="chip" data-tab="${k}" aria-pressed="${k === tab}">${v}</button>`).join('')}</div>`;
  if (tab === 'home') {
    const cards = g.home.cards || [];
    b.innerHTML = `${tabs}<form id="hf"><div class="panel" style="margin-top:0"><div class="field"><label for="hn">${t('نص الترحيب')}</label><input class="input" id="hn" name="hero_note" maxlength="160" value="${esc(g.home.hero_note || '')}"></div></div>
      <div class="cols-2" style="grid-template-columns:repeat(3,1fr)">${cards.map((c, i) => `<div class="panel stack" data-card="${i}"><h3>${CATS[c.category]}</h3><img src="${esc(safeUrl(c.image))}" alt="" style="aspect-ratio:4/5;object-fit:cover;border-radius:14px;width:100%">
        <div class="field"><label>${t('العنوان')}</label><input class="input" data-f="title" maxlength="40" value="${esc(c.title)}"></div>
        <div class="field"><label>${t('الوصف')}</label><input class="input" data-f="subtitle" maxlength="120" value="${esc(c.subtitle)}"></div>
        <div class="field"><label>${t('تغيير الصورة')}</label><input type="file" data-f="file" accept="image/jpeg,image/png,image/webp,image/avif"></div></div>`).join('')}</div>
      <div class="sticky-save"><button class="btn">${t('حفظ بطاقات الرئيسية')}</button></div></form>`;
    b.querySelector('#hf').addEventListener('submit', guard(async (e) => {
      e.preventDefault();
      for (const [i, el] of [...b.querySelectorAll('[data-card]')].entries()) {
        const file = el.querySelector('[data-f=file]').files[0];
        cards[i].title = el.querySelector('[data-f=title]').value; cards[i].subtitle = el.querySelector('[data-f=subtitle]').value;
        if (file) { const fd = new FormData(); fd.append('file', file); fd.append('purpose', 'home'); cards[i].image = (await api('/api/admin/uploads', { method: 'POST', form: fd })).url; }
      }
      await api('/api/admin/home', { method: 'PUT', body: { cards, hero_note: b.querySelector('#hn').value } });
      toast(t('حُفظت الرئيسية.')); galleries('home');
    }));
  } else {
    let list = g.products.filter((p) => p.category === tab);
    let featured = list.filter((p) => p.featured).sort((a, c) => a.featured_sort - c.featured_sort).map((p) => p.id);
    const scene = g.galleries[tab] || {};
    const paint = () => {
      b.innerHTML = `${tabs}
        ${!g.show_demo && featured.length && featured.every((id) => list.find((x) => x.id === id)?.is_demo) ? ('<div class="panel" style="margin-top:0;border-color:var(--warn)">' + t('المنتجات التجريبية مخفية، وكل قطع هذا المعرض تجريبية؛ أضف منتجات المحل المنشورة حتى لا يظهر المعرض فارغًا.') + '</div>') : ''}
        <div class="panel" style="margin-top:0"><h2>${t('نص المشهد')}</h2><div class="grid-2"><div class="field"><label for="gt">${t('العنوان')}</label><input class="input" id="gt" maxlength="80" value="${esc(scene.title || '')}"></div><div class="field"><label for="gs">${t('الوصف')}</label><input class="input" id="gs" maxlength="160" value="${esc(scene.subtitle || '')}"></div></div></div>
        <div class="cols-2">
          <div class="panel"><h2>${tab === 'clothing' ? t('القطع حول العارض') : tab === 'shoes' ? t('الأحذية على الرفوف') : t('الإكسسوارات المميزة')} ${t('(بالترتيب)')}</h2>
            ${featured.length ? featured.map((id, i) => { const p = list.find((x) => x.id === id); return `<div class="row" style="padding:.4rem 0;border-bottom:1px solid var(--line)"><b>${i + 1}</b>${p.image ? `<img src="${esc(safeUrl(p.image))}" alt="" style="width:40px;height:50px;object-fit:contain;background:var(--tint);border-radius:8px">` : ''}<span style="flex:1">${esc(p.name)}${p.is_demo ? ` <span class="badge">${g.show_demo ? t('تجريبي') : t('تجريبي · مخفي')}</span>` : ''}</span><button class="btn ghost sm" data-up="${i}" ${i ? '' : 'disabled'} aria-label="${t('تقديم')}">↑</button><button class="btn ghost sm" data-down="${i}" ${i < featured.length - 1 ? '' : 'disabled'} aria-label="${t('تأخير')}">↓</button><button class="btn ghost sm" data-rm="${id}">${t('إزالة')}</button></div>`; }).join('') : ('<p class="muted">' + t('لم تُختر قطع بعد.') + '</p>')}
          </div>
          <div class="panel"><h2>${t('منتجات منشورة متاحة')}</h2>${list.filter((p) => !featured.includes(p.id)).map((p) => `<div class="row" style="padding:.4rem 0;border-bottom:1px solid var(--line)">${p.image ? `<img src="${esc(safeUrl(p.image))}" alt="" style="width:40px;height:50px;object-fit:contain;background:var(--tint);border-radius:8px">` : ''}<span style="flex:1">${esc(p.name)}${p.is_demo ? ` <span class="badge">${g.show_demo ? t('تجريبي') : t('تجريبي · مخفي')}</span>` : ''}</span><button class="btn ghost sm" data-add="${p.id}" ${featured.length >= 12 ? 'disabled' : ''}>+ ${t('إضافة')}</button></div>`).join('') || ('<p class="muted">' + t('كل المنتجات المنشورة مضافة.') + '</p>')}</div>
        </div>
        ${tab === 'accessories' ? `<div class="panel"><h2>${t('لون خلفية العرض لكل خيار')}</h2><div class="perm-grid">${g.accessory_colors.map((c) => `<label><input type="color" data-stage="${c.id}" value="${safeHex(c.stage_bg || c.hex)}"> ${esc(list.find((p) => p.id === c.product_id)?.name || '')} — ${esc(c.name)}</label>`).join('')}</div></div>` : ''}
        <div class="sticky-save"><button class="btn" id="gsave">${t('حفظ المعرض')}</button><a class="btn ghost" href="/c/${tab}" target="_blank" rel="noopener">${t('معاينة المشهد')} ↗</a></div>`;
      b.querySelectorAll('[data-tab]').forEach((x) => (x.onclick = () => galleries(x.dataset.tab)));
      b.querySelectorAll('[data-add]').forEach((x) => (x.onclick = () => { featured.push(Number(x.dataset.add)); keep(); paint(); }));
      b.querySelectorAll('[data-rm]').forEach((x) => (x.onclick = () => { featured = featured.filter((id) => id !== Number(x.dataset.rm)); keep(); paint(); }));
      b.querySelectorAll('[data-up]').forEach((x) => (x.onclick = () => { const i = Number(x.dataset.up); [featured[i - 1], featured[i]] = [featured[i], featured[i - 1]]; keep(); paint(); }));
      b.querySelectorAll('[data-down]').forEach((x) => (x.onclick = () => { const i = Number(x.dataset.down); [featured[i + 1], featured[i]] = [featured[i], featured[i + 1]]; keep(); paint(); }));
      b.querySelector('#gsave').onclick = guard(async () => {
        keep();
        const stage_colors = [...b.querySelectorAll('[data-stage]')].map((i) => ({ id: Number(i.dataset.stage), stage_bg: i.value.toUpperCase() }));
        await api(`/api/admin/galleries/${tab}`, { method: 'PUT', body: { product_ids: featured, scene, stage_colors } });
        toast(t('حُفظ المعرض.'));
      });
    };
    const keep = () => { const tv = b.querySelector('#gt'), s = b.querySelector('#gs'); if (tv) { scene.title = tv.value; scene.subtitle = s.value; } };
    paint();
    return;
  }
  b.querySelectorAll('[data-tab]').forEach((x) => (x.onclick = () => galleries(x.dataset.tab)));
}

/* ═════════ الطلبات ═════════ */
async function ordersList() {
  const b = shell('orders', t('الطلبات'));
  const qs = new URLSearchParams(location.search);
  b.innerHTML = `<form class="row" id="of" style="margin-bottom:1rem"><input class="input" name="q" placeholder="${t('رقم الطلب أو اسم/بريد/جوال العميل')}" style="max-width:320px" value="${esc(qs.get('q') || '')}"><select class="select" name="status" style="width:auto"><option value="">${t('كل الحالات')}</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${qs.get('status') === k ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn ghost sm">${t('بحث')}</button></form><div class="panel" id="ol" style="margin-top:0"></div>`;
  const f = b.querySelector('#of');
  let page = Number(qs.get('page') || 1);
  const load = guard(async () => {
    const p = new URLSearchParams(new FormData(f)); [...p.keys()].forEach((k) => !p.get(k) && p.delete(k)); if (page > 1) p.set('page', page);
    history.replaceState({}, '', `/admin/orders${p.toString() ? '?' + p : ''}`);
    const r = await api(`/api/admin/orders?${p}`);
    b.querySelector('#ol').innerHTML = `<div class="tbl-wrap"><table class="tbl"><tr><th>${t('الرقم')}</th><th>${t('العميل')}</th><th>${t('المبلغ')}</th><th>${t('الحالة')}</th><th>${t('الدفع')}</th><th>${t('التاريخ')}</th></tr>${r.items.map((o) => `<tr><td><a href="/admin/orders/${o.id}"><b>${esc(o.number)}</b></a></td><td>${esc(o.name)}<br><span class="small muted" dir="ltr">${esc(o.email)}</span></td><td>${money(o.total)}</td><td>${badge(o.status)}</td><td>${badge(o.payment_status)} <span class="small muted">${o.payment_method === 'cod' ? t('عند الاستلام') : t('بطاقة')}</span></td><td class="small">${fmtDate(o.created_at)}</td></tr>`).join('') || ('<tr><td colspan="6" class="muted">' + t('لا توجد طلبات.') + '</td></tr>')}</table></div>
      <div class="row" style="margin-top:1rem"><span class="muted small">${t('{n} طلب — صفحة {page} من {pages}', { n: r.total, page: r.page, pages: r.pages })}</span><span class="spacer"></span><button class="btn ghost sm" id="prev" ${r.page <= 1 ? 'disabled' : ''}>${t('السابق')}</button><button class="btn ghost sm" id="next" ${r.page >= r.pages ? 'disabled' : ''}>${t('التالي')}</button></div>`;
    b.querySelector('#prev').onclick = () => { page--; load(); };
    b.querySelector('#next').onclick = () => { page++; load(); };
  });
  f.addEventListener('submit', (e) => { e.preventDefault(); page = 1; load(); });
  f.addEventListener('change', () => { page = 1; load(); });
  await load();
}
async function orderDetail(id) {
  const b = shell('orders', t('تفاصيل الطلب'), ('<a class="btn ghost sm" href="/admin/orders">← ' + t('الطلبات') + '</a>'));
  const o = await api(`/api/admin/orders/${id}`);
  const next = NEXT[o.status];
  b.innerHTML = `
    <div class="row" style="margin-bottom:1rem"><h2 style="margin:0">${esc(o.number)}</h2>${badge(o.status)} ${badge(o.payment_status)}<span class="spacer"></span><span class="small muted">${fmtDate(o.created_at)}</span></div>
    <div class="cols-2">
      <div class="panel" style="margin-top:0"><h3>${t('البنود')}</h3><div class="tbl-wrap"><table class="tbl"><tr><th>${t('المنتج')}</th><th>SKU</th><th>${t('الكمية')}</th><th>${t('السعر')}</th></tr>${o.items.map((i) => `<tr><td>${esc(i.name)}<br><span class="small muted">${esc(i.color)} / ${esc(i.size)}</span></td><td dir="ltr" class="small">${esc(i.sku)}</td><td>${i.qty}</td><td>${money(i.unit_price * i.qty)}</td></tr>`).join('')}</table></div>
        <dl class="kv" style="margin-top:1rem"><dt>${t('المجموع الفرعي')}</dt><dd>${money(o.subtotal)}</dd><dt>${t('الشحن')}</dt><dd>${money(o.shipping)}</dd><dt><b>${t('الإجمالي')}</b></dt><dd><b>${money(o.total)}</b></dd>${o.display_currency && o.display_currency !== o.currency ? `<dt>${t('عملة العرض (للمراجعة)')}</dt><dd>${t('{cur} بسعر {rate} ₺', { cur: esc(o.display_currency), rate: (o.display_rate / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 }) })} — ${o.display_total != null ? formatIn(o.display_currency, o.display_total) : ''}</dd>` : ''}<dt>${t('طريقة الدفع')}</dt><dd>${o.payment_method === 'cod' ? t('الدفع عند الاستلام') : t('بطاقة (تجريبي)')}</dd><dt>${t('المخزون')}</dt><dd>${o.stock_reserved ? t('مخصوم من المخزون لهذا الطلب') : t('أُعيد إلى المخزون')}</dd></dl>
        ${o.payments.length ? `<h3 style="margin-top:1rem">${t('عمليات الدفع')}</h3>${o.payments.map((p) => `<div class="small"><code dir="ltr">${esc(p.intent_id)}</code> — ${esc(p.status)} — ${money(p.amount)}</div>`).join('')}` : ''}
        ${o.notes ? `<p class="small" style="margin-top:1rem"><b>${t('ملاحظات النظام:')}</b> ${esc(o.notes)}</p>` : ''}
      </div>
      <div class="panel" style="margin-top:0"><h3>${t('العميل والعنوان')}</h3>
        <dl class="kv"><dt>${t('الاسم')}</dt><dd>${esc(o.name)}</dd><dt>${t('البريد')}</dt><dd dir="ltr" style="text-align:right">${esc(o.email)}</dd><dt>${t('الجوال')}</dt><dd dir="ltr" style="text-align:right">${esc(o.phone)}</dd><dt>${t('العنوان')}</dt><dd>${esc(o.address.city)} — ${esc(o.address.district)}<br>${esc(o.address.street)}${o.address.notes ? `<br><span class="muted">${esc(o.address.notes)}</span>` : ''}</dd><dt>${t('رابط التتبع')}</dt><dd><a href="${esc(new URL(o.track_url).pathname)}" target="_blank" rel="noopener" class="small">${t('صفحة العميل')} ↗</a></dd></dl>
        <h3 style="margin-top:1.4rem">${t('تحديث الشحن والحالة')}</h3>
        <form id="sf" class="stack">
          <div class="grid-2"><div class="field"><label for="car">${t('شركة الشحن')}</label><input class="input" id="car" name="carrier" maxlength="60" list="carrierList" autocomplete="off" value="${esc(o.carrier)}"><datalist id="carrierList">${CARRIERS.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist></div><div class="field"><label for="trk">${t('رقم التتبع')}</label><input class="input" id="trk" name="tracking_number" dir="ltr" maxlength="60" pattern="[A-Za-z0-9-]*" value="${esc(o.tracking_number)}"></div></div>
          <div class="field"><label for="ns">${t('الحالة الجديدة')}</label><select class="select" id="ns" name="status"><option value="">${t('بدون تغيير')} (${esc(STATUS[o.status])})</option>${next.map((s) => `<option value="${s}">${STATUS[s]}</option>`).join('')}</select>${next.includes('cancelled') ? ('<span class="hint">' + t('الإلغاء يعيد الكميات إلى المخزون.') + '</span>') : ''}</div>
          <p class="error-msg" id="serr" role="alert"></p>
          <button class="btn">${t('حفظ التحديث')}</button>
        </form>
      </div>
    </div>
    <div class="panel"><h3>${t('سجل الطلب')}</h3>${o.history.length ? `<div class="tbl-wrap"><table class="tbl"><tr><th>${t('الوقت')}</th><th>${t('بواسطة')}</th><th>${t('التغيير')}</th></tr>${o.history.map((h) => `<tr><td class="small">${fmtDate(h.at)}</td><td class="small" dir="ltr">${esc(h.actor_email)}</td><td><pre class="json">${esc(h.details)}</pre></td></tr>`).join('')}</table></div>` : ('<p class="muted">' + t('لا تغييرات بعد.') + '</p>')}</div>`;
  b.querySelector('#sf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (f.get('status') === 'cancelled' && !confirm(t('إلغاء الطلب وإعادة الكميات للمخزون؟'))) return;
    try { await api(`/api/admin/orders/${id}`, { method: 'PATCH', body: { status: f.get('status') || undefined, carrier: f.get('carrier'), tracking_number: f.get('tracking_number') } }); toast(t('حُدّث الطلب.')); orderDetail(id); }
    catch (ex) { b.querySelector('#serr').textContent = ex.message; }
  });
}

/* ═════════ إعدادات المتجر ═════════ */
async function settings() {
  const b = shell('settings', t('إعدادات المتجر'));
  const s = await api('/api/admin/settings');
  const z = s.shipping.zones || [];
  const field = (id, label, val, attrs = '') => `<div class="field"><label for="${id}">${label}</label><input class="input" id="${id}" name="${id}" value="${esc(val ?? '')}" ${attrs}></div>`;
  const cc = s.catalog || { show_demo: true, counts: [] };
  const emptyIfHidden = cc.counts.filter((x) => !x.real_featured).map((x) => CATS[x.category]);
  b.innerHTML = `
    <form class="panel stack" data-sec="catalog" style="margin-top:0"><h2>${t('الكتالوج: منتجات المحل والمنتجات التجريبية')}</h2>
      <div class="tbl-wrap"><table class="tbl"><tr><th>${t('القسم')}</th><th>${t('منتجات المحل المنشورة')}</th><th>${t('منها في المعرض')}</th><th>${t('مسودات تنتظر المراجعة')}</th><th>${t('تجريبية منشورة')}</th></tr>
        ${cc.counts.map((x) => `<tr><td>${CATS[x.category]}</td><td>${x.real || 0}</td><td>${x.real_featured || 0}</td><td>${x.real_drafts ? `<a href="/admin/products?origin=real&status=draft&category=${x.category}">${x.real_drafts}</a>` : 0}</td><td>${x.demo || 0}</td></tr>`).join('')}</table></div>
      <label class="row"><input type="checkbox" name="show_demo" ${cc.show_demo ? 'checked' : ''}> ${t('إظهار المنتجات التجريبية في المتجر (الكتالوج والمعارض والبحث والسلة)')}</label>
      ${emptyIfHidden.length ? `<p class="hint">${t('عند الإخفاء الآن ستظهر معارض {list} فارغة؛ انشر منتجات المحل واخترها من «الأقسام والمعارض» أولًا.', { list: esc(emptyIfHidden.join(' ' + t('و') + ' ')) })}</p>` : ''}
      <button class="btn">${t('حفظ')}</button></form>
    <form class="panel stack" data-sec="store"><h2>${t('هوية المتجر والعملة')}</h2>
      <div class="grid-2">${field('name', t('اسم المتجر'), s.store.name, 'maxlength="40" required')}${field('name_en', t('الاسم اللاتيني'), s.store.name_en, 'maxlength="40" dir="ltr"')}</div>
      ${field('tagline', t('الشعار النصي'), s.store.tagline, 'maxlength="120"')}
      <div class="grid-2">${field('currency', t('رمز العملة (ISO)'), s.store.currency, 'maxlength="3" dir="ltr" pattern="[A-Z]{3}"')}${field('currency_label', t('اسم العملة المعروض'), s.store.currency_label, 'maxlength="12"')}</div>
      ${field('minor_units', t('الخانات العشرية للعملة'), s.store.minor_units ?? 2, 'type="number" min="0" max="3"')}
      <span class="hint">${t('تغيير الخانات العشرية لا يحوّل الأسعار المحفوظة؛ راجع الأسعار بعد تغيير العملة.')}</span>
      <div class="field"><label for="phc">${t('أرقام جوال العملاء')}</label><select class="select" id="phc" name="phone_country">${[['TR', (t('تركيا') + ' — ‎+90 5XX XXX XX XX‎')], ['SA', t('السعودية — 05XXXXXXXX')], ['INTL', t('أي رقم دولي')]].map(([k, l]) => `<option value="${k}" ${(s.store.phone_country || 'INTL') === k ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="hint">${t('يتحقق الخادم من الرقم ويحفظه بصيغة موحّدة.')}</span></div>
      ${field('demo_notice', t('نص شريط نسخة العرض (يظهر في بيئة العرض فقط)'), s.store.demo_notice || '', 'maxlength="160"')}
      <button class="btn">${t('حفظ')}</button></form>
    <form class="panel stack" data-sec="brand"><h2>${t('الشعار والألوان')}</h2>
      <div class="row">${['ivory', 'charcoal', 'sand', 'burgundy', 'olive'].map((k) => `<label class="field" style="text-align:center"><span class="label">${{ ivory: t('العاجي'), charcoal: t('الفحمي'), sand: t('الرملي'), burgundy: t('العنابي'), olive: t('الزيتوني') }[k]}</span><input type="color" name="c_${k}" value="${safeHex(s.brand.colors?.[k])}" style="width:70px;height:48px"></label>`).join('')}</div>
      ${field('wordmark', t('الاسم أسفل الشعار'), s.brand.wordmark, 'maxlength="30" dir="ltr"')}
      <div class="grid-2">
        <div class="field"><span class="label">${t('الشعار الكامل / الرمز (فاتح الخلفية)')}</span><img src="${esc(safeUrl(s.brand.logo_url) || safeUrl(s.brand.mark_url) || '/brand/mark.svg')}" alt="" style="height:60px;width:auto;background:var(--ivory);padding:.4rem;border-radius:10px"><input type="file" name="logo_file" accept="image/png,image/webp,image/jpeg,image/svg+xml"></div>
        <div class="field"><span class="label">${t('الرمز للخلفيات الداكنة')}</span><img src="${esc(safeUrl(s.brand.mark_light_url) || '/brand/mark-light.svg')}" alt="" style="height:60px;width:auto;background:var(--charcoal);padding:.4rem;border-radius:10px"><input type="file" name="mark_light_file" accept="image/png,image/webp,image/jpeg,image/svg+xml"></div>
      </div>
      <input type="hidden" name="logo_url" value="${esc(s.brand.logo_url || '')}"><input type="hidden" name="mark_url" value="${esc(s.brand.mark_url || '')}"><input type="hidden" name="mark_light_url" value="${esc(s.brand.mark_light_url || '')}">
      <div class="row"><button class="btn">${t('حفظ الهوية')}</button><button type="button" class="btn ghost sm" id="resetBrand">${t('استعادة هوية نَسَق')}</button></div></form>
    <form class="panel stack" data-sec="contact"><h2>${t('بيانات التواصل')}</h2>
      <div class="grid-2">${field('phone', t('الهاتف'), s.contact.phone, 'dir="ltr" maxlength="20"')}${field('whatsapp', t('واتساب'), s.contact.whatsapp, 'dir="ltr" maxlength="20"')}</div>
      <div class="grid-2">${field('email', t('البريد'), s.contact.email, 'dir="ltr" type="email"')}${field('instagram', t('إنستغرام (بدون @)'), s.contact.instagram, 'dir="ltr" maxlength="60"')}</div>
      <div class="grid-2">${field('address', t('العنوان'), s.contact.address, 'maxlength="200"')}${field('hours', t('ساعات العمل'), s.contact.hours, 'maxlength="80"')}</div>
      <button class="btn">${t('حفظ')}</button></form>
    <form class="panel stack" data-sec="shipping"><h2>${t('مناطق الشحن وتكاليفه')}</h2>
      <div class="tbl-wrap"><table class="tbl" id="zones"><tr><th>${t('المعرّف')}</th><th>${t('الاسم')}</th><th>${t('الرسوم')}</th><th>${t('مجاني فوق')}</th><th>${t('المدة')}</th><th>${t('مفعّلة')}</th><th></th></tr>
        ${z.map((x, i) => `<tr data-z="${i}"><td><input class="input" data-k="id" dir="ltr" value="${esc(x.id)}" style="width:110px"></td><td><input class="input" data-k="name" value="${esc(x.name)}"></td><td><input class="input" data-k="fee" type="number" min="0" step="0.01" value="${toMajor(x.fee)}" style="width:90px"></td><td><input class="input" data-k="free_over" type="number" min="0" step="0.01" value="${toMajor(x.free_over)}" style="width:100px"></td><td><input class="input" data-k="eta" value="${esc(x.eta || '')}"></td><td><input type="checkbox" data-k="active" ${x.active !== false ? 'checked' : ''}></td><td><button type="button" class="btn ghost sm" data-zdel="${i}">${t('حذف')}</button></td></tr>`).join('')}
      </table></div><div class="row"><button type="button" class="btn ghost sm" id="addZone">+ ${t('منطقة')}</button><button class="btn">${t('حفظ الشحن')}</button></div></form>
    ${s.payments ? `<form class="panel stack" data-sec="payments"><h2>${t('طرق الدفع')}</h2>
      <label class="row"><input type="checkbox" name="cod_enabled" ${s.payments.cod_enabled ? 'checked' : ''}> ${t('تفعيل الدفع عند الاستلام')}</label>
      <label class="row"><input type="checkbox" name="test_enabled" ${s.payments.test_enabled ? 'checked' : ''}> ${t('تفعيل الدفع التجريبي (يُعطَّل تلقائيًا في التشغيل التجاري)')}</label>
      ${field('provider_name', t('مزوّد الدفع التجاري المخطط'), s.payments.provider_name, ('maxlength="40" placeholder="' + t('يُحدد بعد معرفة بلد التاجر وعملته') + '"'))}
      <p class="hint">${t('ربط المزوّد التجاري يتطلب مفاتيح المزوّد في إعدادات الخادم (لا تُدخل هنا). راجع دليل التشغيل.')}</p>
      <button class="btn">${t('حفظ')}</button></form>` : ''}
    <form class="panel stack" data-sec="policies"><h2>${t('السياسات')}</h2>
      ${[['shipping', t('الشحن والتوصيل')], ['returns', t('الاستبدال والاسترجاع')], ['privacy', t('الخصوصية')]].map(([k, l]) => `<div class="field"><label for="pol_${k}">${l}</label><textarea class="textarea" id="pol_${k}" name="${k}" maxlength="6000">${esc(s.policies[k] || '')}</textarea></div>`).join('')}
      <button class="btn">${t('حفظ السياسات')}</button></form>`;
  const zones = z.map((x) => ({ ...x }));
  const readZones = () => b.querySelectorAll('[data-z]').forEach((tr) => { const x = zones[Number(tr.dataset.z)]; tr.querySelectorAll('[data-k]').forEach((i) => (x[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value)); });
  const zoneRow = (x, i) => `<tr data-z="${i}"><td><input class="input" data-k="id" dir="ltr" value="${esc(x.id)}" style="width:110px"></td><td><input class="input" data-k="name" value="${esc(x.name)}"></td><td><input class="input" data-k="fee" type="number" min="0" step="0.01" value="${toMajor(x.fee)}" style="width:90px"></td><td><input class="input" data-k="free_over" type="number" min="0" step="0.01" value="${toMajor(x.free_over)}" style="width:100px"></td><td><input class="input" data-k="eta" value="${esc(x.eta || '')}"></td><td><input type="checkbox" data-k="active" ${x.active !== false ? 'checked' : ''}></td><td><button type="button" class="btn ghost sm" data-zdel="${i}">${t('حذف')}</button></td></tr>`;
  b.querySelector('#addZone').onclick = () => { const x = { id: 'zone-' + (zones.length + 1), name: '', fee: 0, free_over: null, eta: '', active: true }; zones.push(x); b.querySelector('#zones tbody, #zones').insertAdjacentHTML('beforeend', zoneRow(x, zones.length - 1)); };
  b.querySelectorAll('[data-zdel]').forEach((x) => (x.onclick = guard(async () => { readZones(); zones.splice(Number(x.dataset.zdel), 1); await api('/api/admin/settings/shipping', { method: 'PUT', body: { zones: zones.map((q) => ({ ...q, fee: toMinor(q.fee) ?? 0, free_over: toMinor(q.free_over) })) } }); settings(); })));
  b.querySelector('#resetBrand').onclick = guard(async () => {
    await api('/api/admin/settings/brand', { method: 'PUT', body: { colors: { ivory: '#F4EFE7', charcoal: '#191918', sand: '#CAB39A', burgundy: '#69323E', olive: '#545B46' }, logo_url: '', mark_url: '/brand/mark.svg', mark_light_url: '/brand/mark-light.svg', wordmark: 'NASEQ' } });
    toast(t('استُعيدت هوية نَسَق.')); await refreshPublic(); settings();
  });
  b.querySelectorAll('form[data-sec]').forEach((form) => form.addEventListener('submit', guard(async (e) => {
    e.preventDefault();
    const sec = form.dataset.sec, f = new FormData(form);
    let body = Object.fromEntries([...f.entries()].filter(([, v]) => !(v instanceof File)));
    if (sec === 'store') body.minor_units = Number(body.minor_units);
    if (sec === 'brand') {
      const up = async (name, key) => { const file = f.get(name); if (file && file.size) { const fd = new FormData(); fd.append('file', file); fd.append('purpose', 'logo'); body[key] = (await api('/api/admin/uploads', { method: 'POST', form: fd })).url; } };
      await up('logo_file', 'logo_url'); await up('mark_light_file', 'mark_light_url');
      body = { colors: Object.fromEntries(['ivory', 'charcoal', 'sand', 'burgundy', 'olive'].map((k) => [k, body[`c_${k}`].toUpperCase()])), logo_url: body.logo_url, mark_url: body.mark_url, mark_light_url: body.mark_light_url, wordmark: body.wordmark };
    }
    if (sec === 'shipping') { readZones(); body = { zones: zones.map((x) => ({ ...x, fee: toMinor(x.fee) ?? 0, free_over: toMinor(x.free_over) })) }; }
    if (sec === 'catalog') body = { show_demo: f.has('show_demo') };
    if (sec === 'payments') body = { cod_enabled: f.has('cod_enabled'), test_enabled: f.has('test_enabled'), provider_name: body.provider_name };
    await api(`/api/admin/settings/${sec}`, { method: 'PUT', body });
    toast(t('حُفظت الإعدادات.'));
    await refreshPublic();
    if (sec === 'brand' || sec === 'store' || sec === 'catalog') settings();
  })));
}

/* ═════════ المستخدمون ═════════ */
async function users() {
  const b = shell('users', t('المستخدمون والصلاحيات'));
  const list = await api('/api/admin/users');
  const cat = A.me.permissions_catalog;
  b.innerHTML = `
    <div class="panel" style="margin-top:0"><h2>${t('الحسابات')}</h2><div class="tbl-wrap"><table class="tbl"><tr><th>${t('الحساب')}</th><th>${t('الدور')}</th><th>${t('الصلاحيات')}</th><th>${t('التحقق الإضافي')}</th><th>${t('الحالة')}</th><th></th></tr>
      ${list.map((u) => `<tr><td><b>${esc(u.name)}</b><br><span class="small muted" dir="ltr">${esc(u.email)}</span>${u.is_demo ? (' <span class="badge warn">' + t('تجريبي') + '</span>') : ''}</td><td>${u.role === 'owner' ? ('<span class="badge dark">' + t('مالك') + '</span>') : t('موظف')}</td>
        <td>${u.role === 'owner' ? ('<span class="small muted">' + t('كل الصلاحيات') + '</span>') : `<div class="perm-grid">${Object.entries(cat).map(([k, v]) => `<label><input type="checkbox" data-perm="${u.id}" value="${k}" ${u.permissions.includes(k) ? 'checked' : ''} ${k === 'users' ? ('disabled title="' + t('إدارة المستخدمين للمالك فقط') + '"') : ''}> ${esc(t(v))}</label>`).join('')}</div>`}</td>
        <td>${u.totp_enabled ? ('<span class="badge ok">' + t('مفعّل') + '</span>') : ('<span class="badge warn">' + t('غير مفعّل') + '</span>')}</td><td>${u.active ? t('فعّال') : ('<span class="badge err">' + t('موقوف') + '</span>')}</td>
        <td>${u.id !== A.me.user.id ? `<div class="stack" style="--gap:.3rem">${u.role === 'staff' ? `<button class="btn sm" data-save="${u.id}">${t('حفظ الصلاحيات')}</button>` : ''}<button class="btn ghost sm" data-active="${u.id}" data-v="${u.active ? 0 : 1}">${u.active ? t('إيقاف') : t('تفعيل')}</button>${u.totp_enabled ? `<button class="btn ghost sm" data-resetmfa="${u.id}">${t('إعادة ضبط التحقق')}</button>` : ''}<button class="btn ghost sm" data-pw="${u.id}">${t('كلمة مرور جديدة')}</button></div>` : ('<span class="small muted">' + t('حسابك') + '</span>')}</td></tr>`).join('')}
    </table></div></div>
    <form class="panel stack" id="nu"><h2>${t('إضافة موظف')}</h2>
      <div class="grid-2"><div class="field"><label for="un">${t('الاسم')}</label><input class="input" id="un" name="name" required maxlength="80"></div><div class="field"><label for="ue">${t('البريد')}</label><input class="input" id="ue" name="email" type="email" dir="ltr" required></div></div>
      <div class="field"><label for="up">${t('كلمة مرور مؤقتة (10 أحرف على الأقل)')}</label><input class="input" id="up" name="password" type="password" dir="ltr" minlength="10" required autocomplete="new-password"></div>
      <div class="perm-grid">${Object.entries(cat).filter(([k]) => k !== 'users').map(([k, v]) => `<label><input type="checkbox" name="perm" value="${k}"> ${esc(t(v))}</label>`).join('')}</div>
      <p class="error-msg" id="uerr" role="alert"></p><button class="btn">${t('إضافة')}</button></form>`;
  b.querySelectorAll('[data-save]').forEach((x) => (x.onclick = guard(async () => { const id = x.dataset.save; const permissions = [...b.querySelectorAll(`[data-perm="${id}"]:checked`)].map((i) => i.value); await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { permissions } }); toast(t('حُفظت الصلاحيات.')); users(); })));
  b.querySelectorAll('[data-active]').forEach((x) => (x.onclick = guard(async () => { await api(`/api/admin/users/${x.dataset.active}`, { method: 'PATCH', body: { active: x.dataset.v === '1' } }); users(); })));
  b.querySelectorAll('[data-resetmfa]').forEach((x) => (x.onclick = guard(async () => { if (!confirm(t('إعادة ضبط التحقق الإضافي لهذا الحساب؟'))) return; await api(`/api/admin/users/${x.dataset.resetmfa}`, { method: 'PATCH', body: { reset_mfa: true } }); users(); })));
  b.querySelectorAll('[data-pw]').forEach((x) => (x.onclick = guard(async () => { const pw = prompt(t('كلمة المرور الجديدة (10 أحرف على الأقل):')); if (!pw) return; await api(`/api/admin/users/${x.dataset.pw}`, { method: 'PATCH', body: { password: pw } }); toast(t('تم تعيين كلمة المرور وإنهاء جلسات الحساب.')); })));
  b.querySelector('#nu').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await api('/api/admin/users', { method: 'POST', body: { name: f.get('name'), email: f.get('email'), password: f.get('password'), permissions: f.getAll('perm') } }); toast(t('أُضيف الموظف.')); users(); }
    catch (ex) { b.querySelector('#uerr').textContent = ex.message; }
  });
}

/* ═════════ سجل التدقيق ═════════ */
async function audit(kind = 'audit') {
  const b = shell('audit', t('سجل التدقيق والأمان'));
  const rows = await api(`/api/admin/audit?kind=${kind}`);
  b.innerHTML = `<div class="tabs"><button class="chip" data-k="audit" aria-pressed="${kind === 'audit'}">${t('سجل التدقيق')}</button><button class="chip" data-k="security" aria-pressed="${kind === 'security'}">${t('سجل الأمان')}</button></div>
    <p class="small muted">${t('لا يُسجَّل أي من: كلمات المرور، رموز التحقق، المفاتيح السرية، بيانات البطاقات (تُستبدل بـ [REDACTED]).')}</p>
    <div class="panel" style="margin-top:0"><div class="tbl-wrap"><table class="tbl"><tr><th>${t('الوقت')}</th><th>${kind === 'audit' ? t('المنفّذ') : t('البريد / IP')}</th><th>${kind === 'audit' ? t('العملية') : t('النوع')}</th><th>${kind === 'audit' ? t('العنصر') : t('المسار')}</th><th>${t('التفاصيل')}</th></tr>
      ${rows.map((r) => kind === 'audit' ? `<tr><td class="small">${fmtDate(r.at)}</td><td class="small" dir="ltr">${esc(r.actor_email || '')}</td><td><b>${esc(r.action)}</b></td><td class="small">${esc(r.entity)} ${esc(r.entity_id)}</td><td><pre class="json">${esc(JSON.stringify(r.details, null, 1))}</pre></td></tr>`
        : `<tr><td class="small">${fmtDate(r.at)}</td><td class="small" dir="ltr">${esc(r.email || '')}<br>${esc(r.ip)}</td><td><span class="badge ${/failed|denied|rejected|bad/.test(r.type) ? 'err' : 'warn'}">${esc(r.type)}</span></td><td class="small" dir="ltr">${esc(r.path)}</td><td><pre class="json">${esc(JSON.stringify(r.details))}</pre></td></tr>`).join('') || ('<tr><td colspan="5" class="muted">' + t('لا توجد سجلات.') + '</td></tr>')}
    </table></div></div>`;
  b.querySelectorAll('[data-k]').forEach((x) => (x.onclick = () => audit(x.dataset.k)));
}

/* ═════════ حسابي والأمان ═════════ */
async function security() {
  const b = shell('security', t('حسابي والأمان'));
  const me = A.me.user;
  b.innerHTML = `
    ${A.me.mfa_required && !me.totp_enabled ? ('<div class="panel" style="margin-top:0;border-color:var(--warn)"><b>' + t('مطلوب:') + '</b> ' + t('فعّل التحقق متعدد العوامل لحسابك للوصول إلى لوحة الإدارة في التشغيل التجاري.') + '</div>') : ''}
    <div class="cols-2">
      <div class="panel"><h2>${t('التحقق متعدد العوامل (TOTP)')}</h2>
        ${me.totp_enabled ? ('<p><span class="badge ok">' + t('مفعّل') + '</span> ' + t('يُطلب رمز من تطبيق المصادقة عند كل دخول.') + '</p>') : `<p class="muted">${t('استخدم تطبيق مصادقة (Google Authenticator أو Microsoft Authenticator أو 1Password) لمسح الرمز.')}</p><button class="btn" id="mfaStart">${t('بدء التفعيل')}</button><div id="mfaBox"></div>`}
      </div>
      <form class="panel stack" id="pw"><h2>${t('تغيير كلمة المرور')}</h2>
        <div class="field"><label for="cur">${t('الحالية')}</label><input class="input" id="cur" name="current" type="password" dir="ltr" autocomplete="current-password" required></div>
        <div class="field"><label for="nw">${t('الجديدة (10 أحرف على الأقل)')}</label><input class="input" id="nw" name="next" type="password" dir="ltr" minlength="10" autocomplete="new-password" required></div>
        <button class="btn">${t('تغيير')}</button></form>
    </div>`;
  b.querySelector('#mfaStart')?.addEventListener('click', guard(async () => {
    const r = await api('/api/admin/mfa/setup', { method: 'POST' });
    b.querySelector('#mfaBox').innerHTML = `<div class="stack" style="margin-top:1rem"><img src="${r.qr.startsWith('data:image/png') ? r.qr : ''}" alt="${t('رمز QR للتفعيل')}" width="220" height="220" style="background:#fff;border-radius:12px;padding:6px"><p class="small">${t('أو أدخل المفتاح يدويًا:')} <code dir="ltr" style="user-select:all">${esc(r.secret)}</code></p>
      <form id="mfaEn" class="row"><input class="input" name="code" inputmode="numeric" maxlength="6" dir="ltr" placeholder="000000" style="max-width:160px;text-align:center" required><button class="btn">${t('تأكيد التفعيل')}</button></form></div>`;
    b.querySelector('#mfaEn').addEventListener('submit', guard(async (e) => { e.preventDefault(); await api('/api/admin/mfa/enable', { method: 'POST', body: { code: new FormData(e.target).get('code') } }); toast(t('فُعّل التحقق الإضافي.')); A.me = await api('/api/admin/me'); security(); }));
  }));
  b.querySelector('#pw').addEventListener('submit', guard(async (e) => { e.preventDefault(); const f = new FormData(e.target); await api('/api/admin/password', { method: 'POST', body: { current: f.get('current'), next: f.get('next') } }); toast(t('تم تغيير كلمة المرور.')); e.target.reset(); }));
}

/* ═════════ أسعار الصرف (عرض تقريبي فقط؛ المحاسبة والدفع بالليرة) ═════════ */
async function rates() {
  const b = shell('rates', t('أسعار الصرف'));
  const r = await api('/api/admin/exchange-rates');
  const when = (tv) => new Date(tv).toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  const SRC = { base: t('عملة الأساس'), manual: t('يدوي'), auto: t('تلقائي') };
  b.innerHTML = `
    <div class="panel stack" style="margin-top:0">
      <h2>${t('عملات العرض')}</h2>
      <p class="hint">${t('الليرة التركية عملة الأساس والمحاسبة والدفع. الدولار والريال يظهران للعميل كأسعار تقريبية بعلامة «≈»، ويُحاسَب الطلب دائمًا بالليرة. كل تعديل يُسجَّل في سجل التدقيق، والتغيّر الأكبر من 25% دفعة واحدة يحتاج تأكيدًا.')}</p>
      <div class="tbl-wrap"><table class="tbl"><tr><th>${t('العملة')}</th><th>${t('السعر (كم ليرة تساوي وحدة واحدة)')}</th><th>${t('المصدر')}</th><th>${t('آخر تحديث')}</th></tr>
      ${r.currencies.map((c) => `<tr><td><b>${esc(t(c.label))}</b> ${esc(t(c.name))} <span class="small muted" dir="ltr">${esc(c.code)}</span></td>
        <td>${c.code === 'TRY' ? '1' : `<form class="row fx-row" data-code="${esc(c.code)}"><label class="sr" for="fx-${esc(c.code)}">${t('سعر {name}', { name: esc(t(c.name)) })}</label><input class="input" id="fx-${esc(c.code)}" name="rate" inputmode="decimal" dir="ltr" value="${esc(c.rate)}" style="max-width:150px" required pattern="[0-9]+([.,][0-9]{1,6})?"><span>₺</span><button class="btn sm">${t('حفظ')}</button></form>`}</td>
        <td>${SRC[c.source] || esc(c.source)}</td><td class="small">${when(c.updated_at)}</td></tr>`).join('')}
      </table></div>
      <div class="row"><button class="btn ghost sm" id="fxAuto" ${r.auto_enabled ? '' : 'disabled aria-disabled="true"'}>${t('تحديث تلقائي من مزوّد الأسعار')}</button>
      <span class="hint">${r.auto_enabled ? t('يجلب الأسعار الحالية ويعرض أي تغيّر شاذ للتأكيد قبل الحفظ.') : t('معطّل: اضبط RATES_API_KEY في بيئة الخادم لتفعيله. التعديل اليدوي هو الافتراضي.')}</span></div>
      <p class="hint">${t('مثال: إذا كان الدولار = 42,50 ₺ فإن منتجًا بسعر 3.299 ₺ يظهر للعميل ≈ $77.62.')}</p>
    </div>`;
  const save = async (url, method, body) => {
    try { await api(url, { method, body }); toast(t('حُفظ سعر الصرف.')); return rates(); } catch (e) {
      if (e.data?.code !== 'RATE_JUMP') throw e;
      if (!confirm(`${e.message}\n${t('من {from} إلى {to} ₺ (تغيّر {pct}%).', { from: e.data.from, to: e.data.to, pct: e.data.change_pct })}\n${t('هل القيمة صحيحة؟')}`)) return;
      await api(url, { method, body: { ...body, confirm: true } }); toast(t('حُفظ سعر الصرف بعد التأكيد.')); return rates();
    }
  };
  b.querySelectorAll('.fx-row').forEach((f) => f.addEventListener('submit', guard(async (e) => { e.preventDefault(); await save(`/api/admin/exchange-rates/${f.dataset.code}`, 'PUT', { rate: f.rate.value }); })));
  b.querySelector('#fxAuto').addEventListener('click', guard(async () => { await save('/api/admin/exchange-rates/refresh', 'POST', {}); }));
}

/* ═════════ التوجيه ═════════ */
function denied(title) { const b = shell('', title); b.innerHTML = ('<div class="panel empty" style="margin-top:0"><h2>' + t('ليست لديك صلاحية لهذه الشاشة') + '</h2><p>' + t('اطلب من مالك المتجر منحك الصلاحية.') + '</p></div>'); }
async function route() {
  const path = location.pathname.replace(/\/$/, '') || '/admin';
  if (path === '/admin/login') { if (A.me) return go('/admin', true); return loginScreen(); }
  if (!A.me) return go('/admin/login', true);
  try {
    if (path === '/admin') return await overview();
    if (path === '/admin/products') return can('products') ? await productsList() : denied(t('المنتجات'));
    if (path === '/admin/products/import') return can('products') ? await productsImport() : denied(t('المنتجات'));
    let m = path.match(/^\/admin\/products\/(new|\d+)$/);
    if (m) return can('products') ? await productEdit(m[1]) : denied(t('المنتجات'));
    if (path === '/admin/galleries') return can('galleries') ? await galleries() : denied(t('المعارض'));
    if (path === '/admin/orders') return can('orders') ? await ordersList() : denied(t('الطلبات'));
    m = path.match(/^\/admin\/orders\/(\d+)$/);
    if (m) return can('orders') ? await orderDetail(m[1]) : denied(t('الطلبات'));
    if (path === '/admin/settings') return can('settings') ? await settings() : denied(t('الإعدادات'));
    if (path === '/admin/rates') return can('settings') ? await rates() : denied(t('أسعار الصرف'));
    if (path === '/admin/users') return A.me.user.role === 'owner' ? await users() : denied(t('المستخدمون'));
    if (path === '/admin/audit') return can('audit') ? await audit() : denied(t('السجل'));
    if (path === '/admin/security') return await security();
    shell('', t('غير موجود')).innerHTML = ('<p>' + t('الصفحة غير موجودة.') + '</p>');
  } catch (e) { if (e.status !== 401) { const b = document.getElementById('body') || shell('', t('خطأ')); b.innerHTML = `<div class="panel"><p class="error-msg">${esc(e.message)}</p></div>`; } }
}
async function refreshPublic() {
  const s = await (await fetch('/api/session', { credentials: 'same-origin', headers: { 'Accept-Language': 'ar' } })).json(); // بيانات المتجر الأصلية (العربية) للإدارة
  storeState.settings = s.settings;
  for (const [k, v] of Object.entries(s.settings.brand?.colors || {})) document.documentElement.style.setProperty(`--${k}`, safeHex(v));
}
async function boot(target) {
  await refreshPublic();
  let st = { signed_in: false };
  try { st = await api('/api/admin/status'); } catch { /* يظهر شاشة الدخول */ }
  try { A.me = st.signed_in ? await api('/api/admin/me') : null; if (A.me) A.csrf = A.me.csrf; } catch { A.me = null; }
  if (target) history.replaceState({}, '', target);
  if (A.me && location.pathname === '/admin/login') history.replaceState({}, '', '/admin');
  route();
}
boot();
