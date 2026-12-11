// أدوات مشتركة لمعارض نَسَق الثلاثة: التنقّل (نقر، سابق/تالٍ، أسهم لوحة المفاتيح، سحب أفقي)،
// والتلاشي المتداخل بين صورتين، والطيران من الرف إلى المنصة، مع احترام «تقليل الحركة» واتجاه الصفحة.
import { safeUrl } from '../core.js';
import { t } from '../../shared/i18n.js';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isRtl = (el = document.documentElement) => getComputedStyle(el).direction === 'rtl';
const ms = (v, fallback) => { const n = parseFloat(v); return Number.isFinite(n) ? (String(v).trim().endsWith('ms') ? n : n * 1000) : fallback; };
/** مدة الانتقال من متغير CSS ‎--xf (صفر عند تقليل الحركة) */
export const xfDuration = (el) => (reducedMotion() ? 0 : ms(getComputedStyle(el).getPropertyValue('--xf'), 650));

const ARROW = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** زرّا السابق والتالي. السهم ينقلب مع الاتجاه في CSS (‎.g-nav.prev يشير إلى بداية السطر) */
export const navButtons = (label = '') => `
  <button type="button" class="g-nav prev" data-nav="prev" aria-label="${t('السابق')}${label ? ' — ' + label : ''}">${ARROW}</button>
  <button type="button" class="g-nav next" data-nav="next" aria-label="${t('التالي')}${label ? ' — ' + label : ''}">${ARROW}</button>`;

/**
 * يربط تنقّل المعرض: أزرار [data-nav]، وأسهم لوحة المفاتيح عند التركيز داخل root،
 * والسحب الأفقي على swipeEl (العمودي يبقى لتمرير الصفحة عبر touch-action: pan-y في CSS).
 * في RTL: السهم الأيسر والسحب نحو اليمين = التالي. في LTR العكس.
 */
export function bindNav(root, { prev, next, swipeEl = root }) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]');
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    (b.dataset.nav === 'next' ? next : prev)();
  });
  root.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea, [contenteditable]') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const forward = (e.key === 'ArrowLeft') === isRtl(root);
    (forward ? next : prev)();
  });
  let sx = null, sy = 0, pid = null, swiped = false;
  swipeEl.addEventListener('pointerdown', (e) => { if (e.button > 0) return; sx = e.clientX; sy = e.clientY; pid = e.pointerId; swiped = false; });
  const end = (e) => {
    if (sx == null || e.pointerId !== pid) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    swiped = true;
    const forward = isRtl(root) ? dx > 0 : dx < 0;
    (forward ? next : prev)();
  };
  swipeEl.addEventListener('pointerup', end);
  swipeEl.addEventListener('pointercancel', () => { sx = null; });
  // نقرة تأتي بعد سحب لا تُحتسب اختيارًا
  swipeEl.addEventListener('click', (e) => { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);
  swipeEl.addEventListener('dragstart', (e) => e.preventDefault());
}

/** تحميل وفك ترميز صورة قبل عرضها (يمنع الوميض أثناء التلاشي) */
export function preload(src) {
  return new Promise((res) => {
    if (!src) return res(false);
    const im = new Image();
    im.decoding = 'async';
    im.src = src;
    (im.decode ? im.decode() : new Promise((r, j) => { im.onload = r; im.onerror = j; })).then(() => res(true), () => res(false));
  });
}

/**
 * تلاشٍ متداخل بين طبقتين <img class="layer"> داخل figure:
 * تُجهَّز الصورة التالية في الطبقة الخلفية، ثم تظهر بينما تختفي الحالية في الوقت نفسه.
 * الضغط السريع: كل طلب يحمل رقمًا، والطلبات الأقدم تُهمل؛ فيستقر المشهد على آخر اختيار.
 * يعيد وعدًا يتحقق عند بدء الانتقال (لتزامن الاسم والسعر معه) أو false إن أُلغي.
 */
export function makeCrossfader(figure) {
  let token = 0;
  const layers = [...figure.querySelectorAll('img.layer')];
  return {
    get front() { return layers.find((l) => l.classList.contains('is-front')) || layers[0]; },
    async show(media, { kind = media?.kind || 'drawing', alt = media?.alt || '' } = {}) {
      const my = ++token;
      const src = safeUrl(media?.url_lg);
      const front = this.front;
      if (front.getAttribute('src') === src) { front.dataset.kind = kind; return true; }
      await preload(src);
      if (my !== token) return false;
      const back = layers.find((l) => l !== front) || front;
      back.src = src;
      back.alt = alt;
      back.dataset.kind = kind;
      void back.offsetWidth; // ابدأ الانتقال من الحالة الحالية
      back.classList.add('is-front');
      if (back !== front) front.classList.remove('is-front');
      figure.dataset.kind = kind;
      return true;
    },
    cancel() { token++; },
  };
}

/** يجهّز الصورة التالية في المعرض حتى يكون التبديل فوريًا */
export const warm = (urls) => urls.filter(Boolean).slice(0, 3).forEach((u) => { const i = new Image(); i.decoding = 'async'; i.src = safeUrl(u); });

/**
 * تبديل بين طبقتين بحركة محددة (مطابقة للمراجع):
 *  wipe  — الملابس: القطعة الجديدة «تُلبَس» من الأعلى إلى الأسفل مع خط ضوء عند حافة المسح
 *  slide — الأحذية والإكسسوارات: الجديد يدخل من جهة التقدّم والحالي يخرج من الجهة الأخرى (يراعي RTL)
 * الضغط السريع: الحركة الجارية تُنهى فورًا على حالتها الأخيرة، والطلبات الأقدم تُهمل؛ فيستقر العرض على آخر اختيار.
 */
export function makeSwapper(figure, { mode = 'slide' } = {}) {
  let token = 0, running = [];
  const layers = [...figure.querySelectorAll('img.layer')];
  const front = () => layers.find((l) => l.classList.contains('is-front')) || layers[0];
  const settle = () => { running.forEach((a) => { try { a.finish(); } catch {} }); running = []; };
  figure.classList.add('swap-js');
  return {
    get front() { return front(); },
    get busy() { return running.some((a) => a.playState === 'running'); },
    async show(media, { dir = 1, kind = media?.kind || 'drawing', alt = media?.alt || '', instant = false, onStart } = {}) {
      const my = ++token;
      const src = safeUrl(media?.url_lg);
      const f = front();
      if (f.getAttribute('src') === src) { f.dataset.kind = kind; figure.dataset.kind = kind; onStart?.(); return true; }
      await preload(src);
      if (my !== token) return false;
      settle();
      // كل ما يتبع الاختيار (الاسم، السعر، البطاقات، الخلفية) يبدأ في اللحظة نفسها مع الحركة
      onStart?.();
      const b = layers.find((l) => l !== f) || f;
      b.src = src; b.alt = alt; b.dataset.kind = kind;
      b.classList.add('is-front');
      if (b !== f) f.classList.remove('is-front');
      figure.dataset.kind = kind;
      const dur = instant ? 0 : xfDuration(figure);
      if (!dur || b === f) return true;
      const easing = 'cubic-bezier(.45,0,.2,1)';
      if (mode === 'wipe') {
        running.push(b.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], { duration: dur, easing }));
        running.push(f.animate([{ opacity: 1 }, { opacity: 1 }], { duration: dur }));
        const line = figure.querySelector('.wipe-line');
        if (line) running.push(line.animate([{ top: '0%', opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.88 }, { top: '100%', opacity: 0 }], { duration: dur, easing }));
      } else {
        // التقدّم يدخل من جهة نهاية السطر: اليسار في العربية، واليمين في LTR
        const sign = (isRtl(figure) ? -1 : 1) * (dir >= 0 ? 1 : -1);
        running.push(b.animate([{ transform: `translateX(${sign * 55}%) scale(.92)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: dur, easing }));
        running.push(f.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${-sign * 55}%) scale(.92)`, opacity: 0 }], { duration: dur, easing }));
      }
      return true;
    },
    settle,
    cancel() { token++; settle(); },
  };
}

/**
 * ينقل صورة من مكانها إلى مكان آخر على الشاشة (FLIP): نسخة ثابتة تبدأ من مستطيل fromRect وتكبر حتى toRect.
 * يُستخدم لخروج الحذاء من الرف إلى المنصة، ولتقريب لون الإكسسوار من النظرة العامة إلى المشهد.
 */
export function flyImage(img, fromRect, toRect, { duration, arc = 0, className = 'sh-flyer' } = {}) {
  if (!duration || !fromRect?.width || !toRect?.width) return { done: Promise.resolve(true), cancel() {} };
  const clone = img.cloneNode();
  clone.removeAttribute('loading');
  clone.removeAttribute('id');
  clone.className = className;
  Object.assign(clone.style, { left: `${fromRect.left}px`, top: `${fromRect.top}px`, width: `${fromRect.width}px`, height: `${fromRect.height}px` });
  document.body.appendChild(clone);
  const s = Math.min(toRect.width / fromRect.width, toRect.height / fromRect.height);
  const dx = toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2);
  const dy = toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2);
  const frames = [{ transform: 'translate(0,0) scale(1)' }];
  if (arc) frames.push({ transform: `translate(${dx * 0.5}px, ${dy * 0.5 - arc}px) scale(${1 + (s - 1) * 0.5})`, offset: 0.5 });
  frames.push({ transform: `translate(${dx}px, ${dy}px) scale(${s})` });
  const anim = clone.animate(frames, { duration, easing: 'cubic-bezier(.22,.8,.24,1)', fill: 'forwards' });
  return {
    clone,
    done: anim.finished.then(() => true, () => false),
    cancel() { try { anim.cancel(); } catch {} clone.remove(); },
  };
}

/* ───── ألوان المشهد ───── */
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const luminance = (h) => { const [r, g, b] = hexRgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const toHsl = (hex) => {
  const [r, g, b] = hexRgb(hex); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};
const fromHsl = (h, s, l) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
};
/** خلفية بدرجة من لون المنتج نفسه (مشهد أحادي اللون كما في المرجع): أعمق قليلًا للألوان المتوسطة والداكنة، وأفتح للألوان الفاتحة */
export function toneFor(hex) {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex || '')) return '#5A4A3E';
  const [h, s, l] = toHsl(hex);
  if (l > 0.72) return fromHsl(h, Math.min(s, 0.18), Math.max(l - 0.12, 0.62));
  if (l < 0.22) return fromHsl(h, Math.min(s * 1.05, 0.6), l + 0.1);
  return fromHsl(h, Math.min(s * 0.92, 0.62), Math.max(l * 0.68, 0.16));
}
/**
 * خلفية مشهد الإكسسوار لكل لون: ما حدده المالك (stage_bg) إن لم يكن مطابقًا للون المنتج حدّ الاختفاء،
 * وإلا درجة من لون المنتج نفسه.
 */
export function stageColorFor(color) {
  const valid = (h) => /^#[0-9A-Fa-f]{6}$/.test(h || '');
  const product = valid(color?.hex) ? color.hex : '#888888';
  if (valid(color?.stage_bg) && contrast(color.stage_bg, product) >= 1.15) return color.stage_bg;
  return toneFor(product);
}
