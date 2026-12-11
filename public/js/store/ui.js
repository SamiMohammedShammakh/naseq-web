// طبقة الواجهة: الترويسة (شفافة فوق الهيرو ← زجاجية عند التمرير)، قائمة الجوال، البحث المتوسّع،
// سلة جانبية للاطلاع السريع، ونقاط الألوان في بطاقات المنتجات.
// لا منطق عمل هنا: السلة تُقرأ وتُعدَّل بـ cart نفسه وتُسعَّر من الخادم (/api/cart/quote) كما في صفحة السلة.
import { esc, money, safeUrl, cart, state } from './core.js';
import { getQuote } from './views/checkout.js';
import { t, pieces } from '../shared/i18n.js';

const header = document.getElementById('siteHeader');
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───── الترويسة ───── */
let ticking = false;
function paintHeader() {
  ticking = false;
  const y = scrollY;
  header.classList.toggle('is-scrolled', y > 8);
  const hero = document.querySelector('.hero');
  const over = !!hero && document.body.classList.contains('has-hero') && y < hero.offsetHeight - header.offsetHeight - 8;
  header.classList.toggle('over-hero', over);
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(paintHeader); } }, { passive: true });
addEventListener('naseq:render', paintHeader);
paintHeader();

/* ───── قائمة الجوال بملء الشاشة ───── */
const menu = document.getElementById('mobileMenu');
const toggle = document.getElementById('menuToggle');
function setMenu(open) {
  if (open === !menu.hidden) return;
  toggle.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('menu-open', open);
  if (open) {
    menu.hidden = false;
    requestAnimationFrame(() => menu.classList.add('open'));
    menu.querySelector('a')?.focus({ preventScroll: true });
  } else {
    menu.classList.remove('open');
    const done = () => { if (!menu.classList.contains('open')) menu.hidden = true; };
    reduce() ? done() : setTimeout(done, 320);
    if (menu.contains(document.activeElement)) toggle.focus({ preventScroll: true });
  }
}
toggle.addEventListener('click', () => setMenu(menu.hidden));
menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) setMenu(false); });
addEventListener('naseq:render', () => {
  setMenu(false);
  const path = location.pathname;
  menu.querySelectorAll('.mm-nav a').forEach((a) => (path.startsWith(a.getAttribute('href')) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
});
matchMedia('(min-width: 901px)').addEventListener('change', (e) => e.matches && setMenu(false));

/* ───── البحث المتوسّع: الزر يفتح الحقل إن كان فارغًا، والبحث نفسه في app.js دون تغيير ───── */
const search = document.getElementById('searchForm');
const sInput = document.getElementById('searchInput');
search.addEventListener('submit', (e) => {
  if (!sInput.value.trim()) { e.preventDefault(); e.stopImmediatePropagation(); search.classList.add('open'); sInput.focus(); }
}, true);
search.addEventListener('focusin', (e) => { if (e.target === sInput) search.classList.add('open'); });
// الضغط على زر البحث والحقل فارغ: يفتح الحقل ويركّز عليه (على اللمس قد لا يصل حدث الإرسال)
search.querySelector('button').addEventListener('pointerdown', (e) => { if (!sInput.value.trim()) { e.preventDefault(); search.classList.add('open'); requestAnimationFrame(() => sInput.focus()); } });
search.querySelector('button').addEventListener('click', (e) => { if (!sInput.value.trim()) { e.preventDefault(); search.classList.add('open'); sInput.focus(); } });
const narrow = matchMedia('(max-width: 900px)');
const collapse = () => { if (!search.contains(document.activeElement) && (!sInput.value.trim() || narrow.matches)) search.classList.remove('open'); };
search.addEventListener('focusout', () => setTimeout(collapse, 120));
addEventListener('naseq:render', () => { if (document.activeElement === sInput) sInput.blur(); search.classList.remove('open'); });
sInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') { sInput.value = ''; sInput.blur(); } });

/* ───── سلة جانبية (اطلاع سريع) — زر السلة يفتحها، وصفحة /cart تبقى كما هي ───── */
const ZONE_KEY = 'naseq_zone';
let drawer = null, lastFocus = null;
function closeDrawer() {
  if (!drawer) return;
  const d = drawer; drawer = null;
  d.classList.remove('open');
  document.body.classList.remove('drawer-open');
  document.removeEventListener('keydown', onDrawerKey);
  setTimeout(() => d.remove(), reduce() ? 0 : 380);
  lastFocus?.focus?.({ preventScroll: true });
}
function onDrawerKey(e) {
  if (e.key === 'Escape') { closeDrawer(); return; }
  if (e.key !== 'Tab' || !drawer) return;
  const f = [...drawer.querySelectorAll('a[href], button:not([disabled])')];
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
  else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
}
// الإجمالي يتغيّر بعدّ متحرك (عرض فقط؛ القيمة النهائية من الخادم كما هي)
function countMoney(el, to) {
  const from = Number(el.dataset.v ?? to);
  el.dataset.v = to;
  if (from === to || reduce()) { el.innerHTML = money(to); return; }
  const t0 = performance.now(), dur = 450, step = 10 ** (0); // نعدّ بالوحدة الصغرى ثم نقرّب
  const frame = (now) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.innerHTML = money(k < 1 ? Math.round((from + (to - from) * e) / step) * step : to);
    if (k < 1 && el.dataset.v === String(to)) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
async function paintDrawer() {
  if (!drawer) return;
  const body = drawer.querySelector('.cd-body');
  const zone = sessionStorage.getItem(ZONE_KEY) || '';
  let qt = null;
  try { qt = await getQuote(zone); } catch { body.innerHTML = ('<p class="error-msg">' + t('تعذّر تحميل السلة. حاول مجددًا.') + '</p>'); return; }
  if (!drawer) return;
  drawer.querySelector('.cd-count').textContent = cart.count() ? pieces(cart.count()) : '';
  if (!qt || !qt.lines.length) {
    body.innerHTML = `<div class="cd-empty"><svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true"><path d="M10 16h28l-2.4 24H12.4L10 16Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M18 16v-3a6 6 0 0 1 12 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg><h3>${t('سلتك فارغة')}</h3><p class="muted">${t('قطعتك القادمة في أحد المعارض.')}</p><a class="btn" href="/shop" data-link>${t('تصفّح المنتجات')}</a></div>`;
    drawer.querySelector('.cd-foot').hidden = true;
    return;
  }
  body.innerHTML = qt.lines.map((l) => `
    <div class="cd-line">
      <img src="${safeUrl(l.image) || '/brand/mark.svg'}" alt="" width="72" height="90" loading="lazy">
      <div class="cd-info">
        <b>${l.slug ? `<a href="/p/${esc(l.slug)}" data-link>${esc(l.name)}</a>` : esc(l.name || t('منتج غير متاح'))}</b>
        <span class="muted small">${esc(l.color || '')}${l.size && l.size !== 'مقاس واحد' ? ` · ${esc(l.size)}` : ''}</span>
        ${l.unavailable ? ('<span class="error-msg small">' + t('غير متوفر بهذه الكمية') + '</span>') : ''}
        <div class="qty sm" role="group" aria-label="${t('الكمية')}"><button type="button" data-dec="${l.variant_id}" aria-label="${t('إنقاص')}">−</button><span>${l.qty}</span><button type="button" data-inc="${l.variant_id}" aria-label="${t('زيادة')}">+</button></div>
      </div>
      <div class="cd-side"><span class="price">${money(l.line_total)}</span><button type="button" class="link-btn small" data-del="${l.variant_id}">${t('حذف')}</button></div>
    </div>`).join('');
  const foot = drawer.querySelector('.cd-foot');
  foot.hidden = false;
  countMoney(foot.querySelector('.cd-sub'), qt.subtotal);
  const blocked = qt.lines.some((l) => l.unavailable);
  foot.querySelector('.cd-go').toggleAttribute('aria-disabled', blocked);
}
function openDrawer() {
  if (drawer) return;
  lastFocus = document.activeElement;
  drawer = document.createElement('div');
  drawer.className = 'cart-drawer';
  drawer.innerHTML = `
    <div class="cd-scrim" data-close></div>
    <aside class="cd-panel" role="dialog" aria-modal="true" aria-labelledby="cdTitle" tabindex="-1">
      <header class="cd-head"><h2 id="cdTitle">${t('السلة')} <span class="cd-count muted small"></span></h2><button type="button" class="icon-btn" data-close aria-label="${t('إغلاق السلة')}"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></header>
      <div class="cd-body"><div class="skeleton" style="height:90px"></div><div class="skeleton" style="height:90px;margin-top:12px"></div></div>
      <footer class="cd-foot" hidden>
        <div class="sum-row total"><span>${t('المجموع الفرعي')}</span><span class="cd-sub"></span></div>
        <p class="small muted">${t('الشحن يُحسب حسب المنطقة في الخطوة التالية.')}</p>
        <a class="btn block cd-go" href="/checkout" data-link>${t('إتمام الطلب')}</a>
        <a class="btn ghost block" href="/cart" data-link>${t('عرض السلة كاملة')}</a>
      </footer>
    </aside>`;
  document.body.appendChild(drawer);
  document.body.classList.add('drawer-open');
  document.addEventListener('keydown', onDrawerKey);
  drawer.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { closeDrawer(); return; }
    if (e.target.closest('a[href]')) { if (e.target.closest('[aria-disabled]')) e.preventDefault(); else closeDrawer(); return; }
    const b = e.target.closest('[data-inc],[data-dec],[data-del]');
    if (!b) return;
    const id = Number(b.dataset.inc || b.dataset.dec || b.dataset.del);
    const it = cart.read().find((i) => i.variant_id === id);
    if (!it) return;
    cart.set(id, b.dataset.del ? 0 : Math.min(10, Math.max(0, it.qty + (b.dataset.inc ? 1 : -1))));
    paintDrawer();
  });
  requestAnimationFrame(() => { drawer?.classList.add('open'); drawer?.querySelector('.cd-panel').focus({ preventScroll: true }); });
  paintDrawer();
}
document.querySelector('.cart-btn').addEventListener('click', (e) => {
  // في صفحتي السلة والدفع يبقى الرابط عاديًا
  if (/^\/(cart|checkout)\/?$/.test(location.pathname) || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); e.stopPropagation();
  openDrawer();
});
addEventListener('naseq:render', closeDrawer);

/* ───── نقاط الألوان في بطاقة المنتج: المرور عليها يعرض صورة اللون ───── */
function onDotOver(e) {
  const dot = e.target.closest?.('.pcard .dot[data-img]');
  if (!dot || e.pointerType === 'touch') return;
  const card = dot.closest('.pcard');
  const img = card.querySelector('.pc-img > img, .pc-img > picture img');
  if (!img) return;
  if (!img.dataset.orig) img.dataset.orig = img.getAttribute('src');
  card.classList.add('swatching');
  card.querySelectorAll('.dot').forEach((d) => d.classList.toggle('on', d === dot));
  if (img.getAttribute('src') !== dot.dataset.img) img.src = dot.dataset.img;
}
document.addEventListener('pointerover', onDotOver);
// مؤشر كان فوق نقطة لون قبل تحميل هذه الطبقة
const hovered = document.querySelector('.pcard .dot[data-img]:hover');
if (hovered) onDotOver({ target: hovered, pointerType: 'mouse' });
document.addEventListener('pointerout', (e) => {
  const card = e.target.closest?.('.pcard.swatching');
  if (!card || card.contains(e.relatedTarget)) return;
  card.classList.remove('swatching');
  card.querySelectorAll('.dot.on').forEach((d) => d.classList.remove('on'));
  const img = card.querySelector('.pc-img > img, .pc-img > picture img');
  if (img?.dataset.orig) img.src = img.dataset.orig;
});

/* ───── مبدّل عملة العرض (الرمز فقط ₺ $ ر.س) ───── */
const fxBtn = document.getElementById('fxToggle'), fxMenu = document.getElementById('fxMenu');
function paintFx() {
  const list = state.settings?.fx?.currencies || [];
  fxMenu.innerHTML = list.map((c) => `<li role="option" tabindex="-1" data-fx="${esc(c.code)}" aria-selected="${c.code === state.displayCurrency}"><span class="fx-sym">${esc(c.label)}</span><span>${esc(c.name)}</span><small dir="ltr">${esc(c.code)}</small></li>`).join('')
    + ('<li class="fx-note" role="presentation">' + t('الأسعار بغير الليرة تقريبية، والدفع بالليرة التركية.') + '</li>');
}
function setFx(open) {
  if (open === !fxMenu.hidden) return;
  fxBtn.setAttribute('aria-expanded', String(open));
  if (open) { paintFx(); fxMenu.hidden = false; requestAnimationFrame(() => fxMenu.classList.add('open')); (fxMenu.querySelector('[aria-selected="true"]') || fxMenu.querySelector('[data-fx]'))?.focus(); }
  else { fxMenu.classList.remove('open'); fxMenu.hidden = true; }
}
fxBtn?.addEventListener('click', () => setFx(fxMenu.hidden));
fxMenu?.addEventListener('click', (e) => { const o = e.target.closest('[data-fx]'); if (!o) return; setFx(false); fxBtn.focus(); window.naseqSetCurrency?.(o.dataset.fx); });
fxMenu?.addEventListener('keydown', (e) => {
  const opts = [...fxMenu.querySelectorAll('[data-fx]')], i = opts.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); opts[(i + 1) % opts.length].focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus(); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.activeElement?.click(); }
  else if (e.key === 'Escape') { setFx(false); fxBtn.focus(); }
});
document.addEventListener('click', (e) => { if (fxMenu && !fxMenu.hidden && !e.target.closest('#fxSwitch')) setFx(false); });
addEventListener('naseq:render', () => setFx(false));
