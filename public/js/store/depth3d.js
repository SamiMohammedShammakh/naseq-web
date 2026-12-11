// نَسَق — طبقة العمق ثلاثي الأبعاد. تُحمَّل بعد ظهور الصورة الرئيسية مع ui.js وmotion.js، ولا تغيّر أي منطق:
// تكتب متغيرات CSS فقط (--rx --ry --gx --gy --px --py --hx --hy) والشكل كله في depth3d.css. المرجع: web/docs/MOTION.md
import { apply, isOn, forced, sessionOff, syncToggle } from './flags3d.js';

const fine = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const MAX = 9; // أقصى ميلان لبطاقات المنتجات (درجة)
const q = (s, r = document) => r.querySelector(s);
apply();

/* ───── حارس الأداء: إن نزل متوسط الإطارات عن ~35 أثناء التفاعل تتوقف الطبقة لهذه الجلسة ───── */
let guardRunning = false, guardDone = false;
function guard() {
  if (guardRunning || guardDone || forced()) return;
  guardRunning = true;
  let last = performance.now(), n = 0, sum = 0, total = 0, slow = 0;
  const tick = (now) => {
    const dt = now - last; last = now;
    if (!document.hidden && dt < 1500) { n++; total++; sum += dt; } // التبويب المخفي أو المعلّق لا يُحسب
    if (n >= 20) {
      const avg = sum / n;
      slow = avg > 29 ? slow + 1 : 0;
      if (slow >= 2 || avg > 120) { sessionOff(); guardDone = true; guardRunning = false; return; }
      if (total >= 120) { guardDone = true; guardRunning = false; return; } // أداء سليم: نتوقف عن القياس
      sum = 0; n = 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ───── مساعد: كتابة متغيرات الميلان على عنصر ───── */
function setTilt(el, nx, ny, k = 1) {
  el.style.setProperty('--ry', `${(nx * MAX * k).toFixed(2)}deg`);
  el.style.setProperty('--rx', `${(-ny * MAX * k).toFixed(2)}deg`);
  el.style.setProperty('--gx', `${((nx + 1) * 50).toFixed(1)}%`);
  el.style.setProperty('--gy', `${((ny + 1) * 50).toFixed(1)}%`);
  el.style.setProperty('--px', `${(-nx * 5).toFixed(2)}px`);
  el.style.setProperty('--py', `${(-ny * 5).toFixed(2)}px`);
}
function clearTilt(el) { ['--rx', '--ry', '--gx', '--gy', '--px', '--py'].forEach((p) => el.style.removeProperty(p)); }

/* ───── 1) بطاقات المنتجات + بطاقات الأقسام: ميلان ولمعة وعمق طبقات (فأرة فقط) ───── */
const TILT_SEL = '.pcard .pc-img, .cat-card';
let cur = null, host = null, raf = 0, ev = null;
function frame() {
  raf = 0;
  if (!cur || !ev || !host.isConnected) return;
  const r = host.getBoundingClientRect(); // المضيف غير مائل: يمنع ارتجاج القياس
  if (!r.width || !r.height) return;
  setTilt(cur, Math.max(-1, Math.min(1, ((ev.clientX - r.left) / r.width) * 2 - 1)), Math.max(-1, Math.min(1, ((ev.clientY - r.top) / r.height) * 2 - 1)), cur.matches('.cat-card') ? 0.6 : 1);
}
function release(el, instant) {
  if (!el) return;
  el.classList.remove('t3d-live');
  if (instant) { el.style.transition = 'none'; clearTilt(el); void el.offsetWidth; el.style.transition = ''; } else clearTilt(el);
}
addEventListener('pointermove', (e) => {
  if (!isOn() || e.pointerType !== 'mouse' || !fine()) return;
  const t = e.target.closest?.(TILT_SEL) || null;
  if (t !== cur) { release(cur); cur = t; host = t ? (t.closest('.pcard') || t) : null; if (t) { t.classList.add('t3d-live'); guard(); } }
  if (!cur) return;
  ev = e;
  if (!raf) raf = requestAnimationFrame(frame);
}, { passive: true });
document.addEventListener('pointerleave', () => { release(cur); cur = null; }, true);
// عند النقر تُصفَّر الزاوية فورًا حتى لا يلتقط انتقال الصفحة صورة مائلة
addEventListener('pointerdown', (e) => { const t = e.target.closest?.(TILT_SEL); if (t) { release(t, true); if (t === cur) cur = null; } }, true);
addEventListener('pagehide', () => release(cur, true));

/* ───── 2) الهيرو: طبقات بعمق تتبع المؤشر (كمبيوتر) ───── */
let hero = null, hraf = 0, hev = null;
function heroFrame() {
  hraf = 0;
  if (!hero || !hev || !hero.isConnected) return;
  const r = hero.getBoundingClientRect();
  const nx = Math.max(-1, Math.min(1, ((hev.clientX - r.left) / r.width) * 2 - 1));
  const ny = Math.max(-1, Math.min(1, ((hev.clientY - r.top) / r.height) * 2 - 1));
  hero.style.setProperty('--hx', nx.toFixed(3));
  hero.style.setProperty('--hy', ny.toFixed(3));
  hero.style.setProperty('--gx', `${((nx + 1) * 50).toFixed(1)}%`);
  hero.style.setProperty('--gy', `${((ny + 1) * 50).toFixed(1)}%`);
}
addEventListener('pointermove', (e) => {
  if (!isOn() || e.pointerType !== 'mouse' || !fine()) return;
  const h = e.target.closest?.('.hero');
  if (!h) { if (hero) { ['--hx', '--hy'].forEach((p) => hero.style.removeProperty(p)); hero.classList.remove('h3d-live'); hero = null; } return; }
  if (h !== hero) { hero = h; hero.classList.add('h3d-live'); guard(); }
  hev = e;
  if (!hraf) hraf = requestAnimationFrame(heroFrame);
}, { passive: true });
// الانجراف الذاتي على الجوال لا يعمل إلا والهيرو ظاهر
const vis = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((x) => x.target.classList.toggle('in-view', x.isIntersecting)), { threshold: 0.15 }) : null;
function watchHero(scope) { const h = q('.hero', scope); if (h && vis && !h.dataset.v3) { h.dataset.v3 = '1'; vis.observe(h); } }

/* ───── 3) الإكسسوارات: المنتج في المشهد يميل نحو المؤشر ───── */
let accEv = null, accRaf = 0;
function accFrame() {
  accRaf = 0;
  const fig = q('#accFig'), zone = q('#accFocus');
  if (!fig || !zone || !accEv) return;
  const r = zone.getBoundingClientRect();
  if (!r.width || !r.height) return;
  setTilt(fig, Math.max(-1, Math.min(1, ((accEv.clientX - r.left) / r.width) * 2 - 1)), Math.max(-1, Math.min(1, ((accEv.clientY - r.top) / r.height) * 2 - 1)), 0.9);
}
addEventListener('pointermove', (e) => {
  if (!isOn() || e.pointerType !== 'mouse' || !fine()) return;
  const z = e.target.closest?.('#accFocus');
  const fig = q('#accFig');
  if (!z) { if (fig && fig.style.getPropertyValue('--ry')) clearTilt(fig); return; }
  accEv = e; guard();
  if (!accRaf) accRaf = requestAnimationFrame(accFrame);
}, { passive: true });

/* ───── 4) السلة: عدّاد يقلب كلوح أرقام، والصورة الطائرة تدور، والأيقونة تدور عند الوصول ───── */
const cartCount = () => q('.cart-count');
let lastCount = cartCount()?.textContent;
function watchCount() {
  const el = cartCount();
  if (!el || el.dataset.f3) return;
  el.dataset.f3 = '1'; lastCount = el.textContent;
  new MutationObserver(() => {
    if (el.textContent === lastCount) return;
    lastCount = el.textContent;
    if (!isOn()) return;
    el.animate([{ transform: 'perspective(120px) rotateX(-95deg)', opacity: 0 }, { transform: 'perspective(120px) rotateX(0deg)', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
  }).observe(el, { childList: true, characterData: true, subtree: true });
}
addEventListener('naseq:added', () => {
  if (!isOn()) return;
  requestAnimationFrame(() => {
    const fly = q('.fly-to-cart');
    if (fly) fly.animate([{ rotate: 'y 0deg' }, { rotate: 'y 360deg' }], { duration: 700, easing: 'cubic-bezier(.5,0,.3,1)' });
    const icon = q('.cart-btn svg');
    if (icon) setTimeout(() => icon.animate([{ transform: 'perspective(160px) rotateY(0deg)' }, { transform: 'perspective(160px) rotateY(360deg)' }], { duration: 600, easing: 'cubic-bezier(.16,1,.3,1)' }), 640);
  });
});

function scan() { watchHero(document.getElementById('main') || document); watchCount(); syncToggle(); }
addEventListener('naseq:render', () => requestAnimationFrame(scan));
scan();
