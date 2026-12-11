// نَسَق — طبقة الحركات (المرحلة 2). تُحمَّل مع ui.js بعد ظهور الصورة الرئيسية، ولا تغيّر أي منطق:
// تستمع لأحداث الواجهة وتضيف حركات transform/opacity فقط. المرجع: web/docs/MOTION.md
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = () => matchMedia('(pointer: fine) and (min-width: 901px)').matches;
const EASE = 'cubic-bezier(.22,.61,.36,1)';
const EMPH = 'cubic-bezier(.16,1,.3,1)';
const root = () => document.getElementById('main');

/* ───── 1) ظهور عند التمرير: لمرة واحدة، للعناصر التي تحت الشاشة فقط (ما يظهر أولًا لا يُخفى: LCP) ───── */
const REVEAL = '.section-head, .grid > .pcard, .cat-card, .value, .look-hero, .look-item, .look-total, .pdp-details, .catalog-head, .empty-state, .page-head, .checkout-form > fieldset, .cart-line, .foot-grid > div, .foot-bottom, .timeline';
const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    io.unobserve(e.target);
    e.target.classList.add('in');
    if (e.target.dataset.count !== undefined) countUp(e.target);
  }
}, { rootMargin: '0px 0px -4% 0px', threshold: 0 }) : null;
function tagReveal(scope) {
  if (!io || reduce()) return;
  const fold = innerHeight * 0.96;
  scope.querySelectorAll(REVEAL).forEach((el) => {
    if (el.dataset.rv) return;
    el.dataset.rv = '1';
    if (el.getBoundingClientRect().top < fold) return; // ظاهر عند التحميل: يبقى كما هو
    const sib = el.parentElement ? [...el.parentElement.children].filter((x) => x.matches(REVEAL)) : [];
    el.style.setProperty('--i', String(Math.max(0, sib.indexOf(el)) % 6));
    el.classList.add('rv');
    io.observe(el);
  });
}

/* ───── 2) الصور الكسولة: تلاشٍ من نسخة مكبّرة قليلًا عند وصولها ───── */
function tagImages(scope) {
  if (reduce()) return;
  scope.querySelectorAll('img[loading="lazy"]:not(.lz)').forEach((img) => {
    if (img.complete && img.naturalWidth) return;
    img.classList.add('lz');
    const done = () => img.classList.add('ld');
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  });
}

/* ───── 3) العدّ التصاعدي للأرقام الصغيرة (عدد القطع، أيام الاستبدال…) ───── */
function countUp(el) {
  const to = Number(el.dataset.count);
  if (!Number.isFinite(to) || el.dataset.counted) return;
  el.dataset.counted = '1';
  if (reduce() || to < 2) { el.textContent = String(to); return; }
  const t0 = performance.now(), dur = 700;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = String(Math.round(to * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function tagCounts(scope) {
  scope.querySelectorAll('[data-count]').forEach((el) => {
    if (el.dataset.counted || el.dataset.count === '' || el.dataset.cw) return;
    el.dataset.cw = '1';
    if (io && !reduce()) { el.textContent = '0'; io.observe(el); } else countUp(el);
  });
}

/* ───── 4) parallax خفيف جدًا لصورة الهيرو (كمبيوتر فقط) ───── */
let parTick = false;
addEventListener('scroll', () => {
  if (parTick) return; parTick = true;
  requestAnimationFrame(() => {
    parTick = false;
    // أمان: عنصر تجاوزه تمرير سريع دون أن يُرصد يظهر فورًا
    document.querySelectorAll('.rv:not(.in)').forEach((el) => { if (el.getBoundingClientRect().top < innerHeight) { io?.unobserve(el); el.classList.add('in'); } });
    const media = document.querySelector('.hero-media');
    if (!media || reduce() || !fine()) return;
    const y = Math.min(scrollY, innerHeight);
    media.style.setProperty('--par', `${(y * 0.1).toFixed(1)}px`);
  });
}, { passive: true });

/* ───── 5) «طيران» المنتج إلى أيقونة السلة + تأكيد على زر الإضافة ───── */
const SOURCES = ['#gImg', '#clModel .layer.is-front', '#shFig .layer.is-front', '#accFig .layer.is-front'];
addEventListener('naseq:added', () => {
  const btn = document.querySelector('#main #add:not([disabled])') || document.querySelector('#main #bbAdd');
  if (btn) { btn.classList.remove('added'); void btn.offsetWidth; btn.classList.add('added'); setTimeout(() => btn.classList.remove('added'), 750); }
  const target = document.querySelector('.cart-btn');
  const src = SOURCES.map((s) => document.querySelector(s)).find((x) => x && x.getBoundingClientRect().width > 0);
  if (!target || !src || reduce()) return;
  const a = src.getBoundingClientRect(), b = target.getBoundingClientRect();
  const size = Math.min(a.width, a.height, 220);
  const clone = document.createElement('img');
  clone.src = src.currentSrc || src.src; clone.alt = ''; clone.className = 'fly-to-cart';
  Object.assign(clone.style, { width: `${size}px`, height: `${size}px`, left: `${a.left + a.width / 2 - size / 2}px`, top: `${a.top + a.height / 2 - size / 2}px` });
  document.body.appendChild(clone);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const s = 28 / size;
  clone.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 0.95 },
    { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 90}px) scale(${0.5 + s / 2})`, opacity: 0.9, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0.2 },
  ], { duration: 700, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }).finished.finally(() => {
    clone.remove();
    target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 360, easing: EMPH });
  });
});

/* ───── 6) المقاس غير المتاح أو غير المختار: اهتزاز خفيف ───── */
function nudge(el) { if (!el || reduce()) return; el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge'); el.addEventListener('animationend', () => el.classList.remove('nudge'), { once: true }); }
addEventListener('naseq:add-fail', () => nudge([...document.querySelectorAll('#main .sizes')].find((x) => x.getBoundingClientRect().height > 0)));
document.addEventListener('pointerdown', (e) => { const s = e.target.closest?.('.size[disabled]'); if (s) nudge(s); }, true);

/* ───── 7) المعارض: بطاقة معلومات الملابس تتبدّل بانزلاق، ولون خلفية المشهد يتبع القطعة، والحذاء يطفو ───── */
function clothingInfo(scope) {
  const info = scope.querySelector('#clInfo');
  if (!info || info.dataset.mo) return;
  info.dataset.mo = '1';
  const scene = scope.querySelector('.scene-clothing');
  new MutationObserver(() => {
    const hex = info.querySelector('.swatch[aria-pressed="true"]')?.style.background;
    if (scene && hex) scene.style.backgroundColor = `color-mix(in srgb, ${hex} 16%, #d9c3a6)`;
    if (reduce()) return;
    [...info.children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 350, delay: i * 35, easing: EASE, fill: 'backwards' }));
  }).observe(info, { childList: true });
}
// طفو الحذاء المختار: خاصية translate (لا Animation) تتوقف أثناء أي انتقال أو طيران فلا تتداخل مع حركات المشهد
let floatRaf = 0;
function shoeFloat() {
  cancelAnimationFrame(floatRaf);
  const fig = document.getElementById('shFig'), scene = document.getElementById('shScene');
  if (!fig || !scene || reduce()) return;
  let y = 0;
  const tick = (now) => {
    if (!fig.isConnected) { fig.style.translate = ''; return; }
    const busy = scene.dataset.mode !== 'focus' || document.querySelector('.sh-flyer') || fig.getAnimations({ subtree: true }).some((a) => a.playState === 'running');
    const want = busy ? 0 : Math.sin(now / 900) * 6;
    y += (want - y) * (busy ? 0.35 : 0.08);
    fig.style.translate = Math.abs(y) < 0.05 ? '' : `0 ${y.toFixed(2)}px`;
    floatRaf = requestAnimationFrame(tick);
  };
  floatRaf = requestAnimationFrame(tick);
}

/* ───── التشغيل: كل صفحة جديدة ───── */
function scan() {
  const m = root();
  if (!m) return;
  tagReveal(m); tagImages(m); tagCounts(m); clothingInfo(m);
  const fig = document.getElementById('shFig');
  if (fig && !fig.dataset.fl) { fig.dataset.fl = '1'; shoeFloat(); }
}
let mo = null;
function attach() {
  mo?.disconnect();
  const m = root();
  if (!m) return;
  let queued = false;
  mo = new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; scan(); }); });
  mo.observe(m, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-count'] });
  scan();
}
addEventListener('naseq:render', () => requestAnimationFrame(attach));
tagReveal(document.getElementById('siteFooter') || document.body);
attach();
