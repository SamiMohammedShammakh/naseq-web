// أدوات مشتركة لواجهة المتجر: الاتصال بالخادم، الترميز الآمن، التنسيق، السلة.
import { API_BASE, MEDIA_BASE } from '../config.js';
import { convertMinor } from '../shared/currency.js';
import { t, lang, numLocale } from '../shared/i18n.js';
export const state = { csrf: null, user: null, settings: null, displayCurrency: null }; // displayCurrency: المتجر فقط (الإدارة تبقى بالليرة)

/* ترميز المخرجات: كل نص من الخادم يمر من هنا قبل وضعه في HTML */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"'`]/g, (c) => ESC[c]);
// تنسيق نصي محدود: فقرات + **غامق** — بعد الترميز، فلا يمكن تمرير وسوم
export const richText = (s) => esc(s).split(/\n{2,}/).map((p) => `<p>${p.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`).join('');
export const html = (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), '');
// يقبل فقط مسارات /media و/brand الداخلية. صور /media تُطلب من الخادم (MEDIA_BASE) عند فصل الواجهة عن الخادم.
export const safeUrl = (u) => (typeof u === 'string' && /^\/(media|brand)\/[A-Za-z0-9/_.-]+$/.test(u) && !u.includes('..') ? (u.startsWith('/media/') ? MEDIA_BASE + u : u) : '');
export const safeHex = (h) => (/^#[0-9a-fA-F]{6}$/.test(h || '') ? h : '#cccccc');

/* المال: القيم مخزّنة بالوحدة الصغرى. العرض بعملة أخرى تقريبي (≈) ويُحسب بدالة واحدة مشتركة مع الخادم،
   أما المبالغ الرسمية (الطلب، الحساب، الإدارة، إشعار الدفع) فبالليرة دائمًا: money(x, { official: true }) */
const FX_FMT = { USD: { loc: 'en-US', pre: '$' }, SAR: { loc: 'ar-SA-u-nu-latn', post: t('ر.س') }, TRY: { loc: 'tr-TR', post: '₺' } };
export const fxCurrency = (code) => state.settings?.fx?.currencies?.find((c) => c.code === code) || null;
/** هل العرض الحالي بعملة غير عملة المحاسبة؟ */
export const fxActive = () => { const c = state.displayCurrency; const fx = state.settings?.fx; return !!(c && fx?.enabled && c !== fx.base && fxCurrency(c)); };
/** مبلغ بعملة محددة (للعرض): من القرش إلى وحدة العملة الصغرى ثم تنسيقها */
export function formatIn(code, minorInCode, { approx = true } = {}) {
  const f = FX_FMT[code] || { loc: 'en-US', post: code };
  const txt = new Intl.NumberFormat(f.loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minorInCode / 100);
  const sign = approx ? ('<span class="fx-approx" title="' + t('سعر تقريبي') + '">≈</span>&nbsp;') : '';
  return f.pre ? `${sign}<bdi class="num" dir="ltr">${f.pre}${txt}</bdi>` : `${sign}<bdi class="num">${txt}</bdi>&nbsp;${f.post}`;
}
export function money(minor, { strike = false, official = false } = {}) {
  if (!official && fxActive()) { const c = fxCurrency(state.displayCurrency); return formatIn(c.code, convertMinor(Math.round(minor || 0), c.rate)); }
  const s = state.settings?.store || {};
  const d = s.minor_units ?? 2;
  const v = (minor || 0) / 10 ** d;
  // فواصل الأرقام حسب العملة: الليرة بالصيغة التركية (6.499,90)، وغيرها بالصيغة الحالية (6,499.90)
  const loc = { TRY: 'tr-TR' }[s.currency] || numLocale();
  const txt = new Intl.NumberFormat(loc, { minimumFractionDigits: v % 1 ? d : 0, maximumFractionDigits: d }).format(v);
  return `<bdi class="num">${txt}</bdi>&nbsp;${esc(s.currency_label || s.currency || '')}`;
}
export const lum = (hex) => { const n = parseInt(safeHex(hex).slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

/* الاتصال بالخادم */
export class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }
export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  // API_BASE فارغ = نفس النطاق. غير فارغ = الخادم على نطاق آخر: نرسل الكوكيز عبر CORS (النطاق مسموح على الخادم فقط)
  const opts = { method, headers: { Accept: 'application/json', 'Accept-Language': lang, ...headers }, credentials: API_BASE ? 'include' : 'same-origin' };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  if (method !== 'GET' && state.csrf) opts.headers['X-CSRF-Token'] = state.csrf;
  let res;
  try { res = await fetch(API_BASE + path, opts); } catch { throw new ApiError(t('تعذّر الاتصال. تحقّق من الإنترنت وحاول مجددًا.'), 0); }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    if (data?.code === 'CSRF' && !opts._retried) { await loadSession(); return api(path, { method, body, headers, _retried: true }); }
    throw new ApiError(data?.error || t('حدث خطأ. حاول مرة أخرى.'), res.status, data);
  }
  return data;
}
// جلب مبكر لبيانات الصفحة الأولى بالتوازي مع الجلسة (الطلب نفسه، يُستهلك مرة واحدة)
const early = new Map();
export function prefetch(path) { if (early.has(path)) return; const p = api(path); p.catch(() => {}); early.set(path, p); }
export function takePrefetched(path) { const p = early.get(path); early.delete(path); return p; }
export async function loadSession() {
  const s = await api('/api/session');
  state.csrf = s.csrf; state.user = s.user; state.settings = s.settings;
  return s;
}

/* إشعار قصير */
let toastT;
export function toast(msg, kind = '') {
  const tv = document.getElementById('toast');
  tv.textContent = msg; tv.className = `toast show ${kind}`;
  clearTimeout(toastT); toastT = setTimeout(() => (tv.className = 'toast'), 3200);
}

/* صورة مع AVIF/WebP ومساحة محجوزة لمنع اهتزاز الصفحة */
export function picture(m, { sizes = 'sm', alt = '', eager = false, cls = '' } = {}) {
  if (!m) return `<img class="${cls}" src="/brand/mark.svg" alt="" width="400" height="500" style="padding:30%;opacity:.15">`;
  const src = safeUrl(sizes === 'lg' ? m.url_lg : m.url_sm);
  const avif = sizes === 'lg' && safeUrl(m.url_avif);
  const img = `<img class="${cls}" src="${src}" alt="${esc(alt || m.alt || '')}" width="${m.width || 1000}" height="${m.height || 1250}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
  return avif ? `<picture><source srcset="${avif}" type="image/avif">${img}</picture>` : img;
}
// صورة للون محدد ودور محدد (وحدها/ملبوسة) مع رجوع منطقي
export function mediaFor(p, colorId, role = 'alone') {
  const ms = p.media || [];
  return ms.find((m) => m.color_id === colorId && m.role === role) || ms.find((m) => m.role === role && !m.color_id) || (role === 'alone' ? ms.find((m) => m.color_id === colorId) : null) || ms.find((m) => m.role === role) || null;
}
// الصورة الأصلية التي بُنيت عليها صورة مولّدة: المرجع المسجّل، وإلا صورة القطعة وحدها الحقيقية للّون نفسه
export function originalOf(p, m) {
  if (!m || m.kind !== 'ai') return null;
  const ms = p.media || [];
  return ms.find((x) => x.id === m.ref_media_id) || ms.find((x) => x.role === 'alone' && x.kind === 'photo' && x.color_id === m.color_id) || null;
}
// الجوال حسب بلد المتجر: تلميح الإدخال وتنسيق تلقائي (الخادم يتحقق ويوحّد الصيغة في كل الأحوال)
export const phoneCountry = () => state.settings?.store?.phone_country || 'INTL';
export const phonePlaceholder = () => ({ TR: '+90 5XX XXX XX XX', SA: '05XXXXXXXX' }[phoneCountry()] || '+XXXXXXXXXXX');
export function formatTrPhone(raw) {
  let n = String(raw || '').replace(/[\s\-().]/g, '');
  if (n.startsWith('+90')) n = n.slice(3); else if (n.startsWith('0090')) n = n.slice(4); else if (n.startsWith('90') && n.length === 12) n = n.slice(2);
  if (n.startsWith('0') && n.length === 11) n = n.slice(1);
  return /^5\d{9}$/.test(n) ? `+90 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6, 8)} ${n.slice(8)}` : raw;
}
export function bindPhoneInput(el) {
  if (!el) return;
  el.placeholder = phonePlaceholder();
  if (phoneCountry() !== 'TR') return;
  if (!el.value) el.value = '';
  el.addEventListener('focus', () => { if (!el.value.trim()) el.value = '+90 '; });
  el.addEventListener('blur', () => { el.value = el.value.trim() === '+90' ? '' : formatTrPhone(el.value); });
}
export const wornLabel = (p) => ({ clothing: t('على العارض'), shoes: t('على القدم') }[p.category] || { bag: t('على الكتف'), watch: t('على المعصم'), belt: t('على الخصر'), cardholder: t('مع البطاقات') }[p.type] || t('قيد الاستخدام'));

/* السلة: تُحفظ محليًا وتُسعَّر دائمًا على الخادم */
const CART_KEY = 'naseq_cart_v1';
export const cart = {
  read() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } },
  write(items) { try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch {} cart.badge(); },
  add(variant_id, qty = 1, meta = {}) {
    const items = cart.read();
    const it = items.find((i) => i.variant_id === variant_id);
    if (it) it.qty = Math.min(10, it.qty + qty); else items.push({ variant_id, qty, ...meta });
    cart.write(items);
    const b = document.getElementById('cartCount'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  },
  set(variant_id, qty) { cart.write(cart.read().map((i) => (i.variant_id === variant_id ? { ...i, qty } : i)).filter((i) => i.qty > 0)); },
  clear() { cart.write([]); },
  count() { return cart.read().reduce((s, i) => s + i.qty, 0); },
  badge() { const n = cart.count(); const b = document.getElementById('cartCount'); if (!b) return; b.textContent = n; b.hidden = !n; },
};
window.addEventListener('storage', (e) => e.key === CART_KEY && cart.badge());

export function variantFor(p, colorId, size) { return (p.variants || []).find((v) => v.color_id === colorId && v.size === size); }
export function addToCartFromProduct(p, colorId, size, qty = 1) {
  const v = variantFor(p, colorId, size);
  // أحداث للواجهة فقط (الحركات): لا تغيّر النتيجة
  if (!v) { toast(t('اختر المقاس أولًا.'), 'err'); dispatchEvent(new Event('naseq:add-fail')); return false; }
  if (v.stock < 1) { toast(t('هذا المقاس نفد من المخزون.'), 'err'); dispatchEvent(new Event('naseq:add-fail')); return false; }
  cart.add(v.id, qty, { name: p.name });
  toast(t('أُضيف «{name}» إلى السلة.', { name: p.name }));
  dispatchEvent(new Event('naseq:added'));
  return true;
}

// تبديل صورة بانتقال ناعم بعد تحميلها مسبقًا
export function swapImage(img, m, { size = 'lg', cls = 'entering' } = {}) {
  if (!img || !m) return;
  const src = safeUrl(size === 'lg' ? m.url_lg : m.url_sm);
  if (img.getAttribute('src') === src) return;
  const pre = new Image(); pre.src = src;
  const done = () => { if (!cls) { img.src = src; img.alt = m.alt || ''; return; } img.classList.add(cls); requestAnimationFrame(() => { img.src = src; img.alt = m.alt || ''; requestAnimationFrame(() => img.classList.remove(cls)); }); };
  pre.decode ? pre.decode().then(done, done) : (pre.onload = done);
}
export const skeletonGrid = (n = 8) => `<div class="grid">${Array.from({ length: n }, () => '<div><div class="skeleton" style="aspect-ratio:4/5"></div><div class="skeleton" style="height:18px;margin-top:10px;width:70%"></div></div>').join('')}</div>`;
