import { apply as apply3d, toggle as toggle3d, isOn as is3d } from './flags3d.js';
import { state, esc, loadSession, cart, safeUrl, safeHex, toast, prefetch, fxCurrency } from './core.js';
import { t, lang, LANGS, langInfo, setLang, applyDocument } from '../shared/i18n.js';
applyDocument(); // قبل أي عرض: الاتجاه واللغة ونصوص الترويسة الثابتة

// كل صفحة تُحمَّل وحدتها عند الحاجة فقط: الصفحة الأولى لا تنتظر شيفرة الصفحات الأخرى (LCP أسرع على الجوال)
// تبعيات كل وحدة تُطلب معها بالتوازي (بدل سلسلة استيراد متتالية)
const all = (...mods) => { mods.slice(1).forEach((m) => m.catch(() => {})); return mods[0]; };
const V = {
  browse: () => import('./views/browse.js'),
  scenes: () => all(import('./views/scenes.js'), import('./views/gallery-kit.js')),
  product: () => all(import('./views/product.js'), import('./views/scenes.js'), import('./views/gallery-kit.js'), import('./views/browse.js')),
  checkout: () => all(import('./views/checkout.js'), import('../shared/carriers.js')),
  account: () => all(import('./views/account.js'), import('../shared/carriers.js')),
};
const lazy = (mod, fn) => Object.assign(async (...a) => (await V[mod]())[fn](...a), { mod });
const homeView = lazy('browse', 'homeView'), catalogView = lazy('browse', 'catalogView'), pageView = lazy('browse', 'pageView');
const on = (mod, fn) => Object.assign(fn, { mod }); // يربط مسارًا مركّبًا بوحدته لبدء تحميلها مبكرًا
const routes = [
  [/^\/$/, homeView],
  [/^\/c\/clothing\/?$/, lazy('scenes', 'clothingScene')],
  [/^\/c\/shoes\/?$/, lazy('scenes', 'shoesScene')],
  [/^\/c\/accessories\/?$/, lazy('scenes', 'accessoriesScene')],
  [/^\/shop\/?$/, on('browse', (m, q, main, alive) => catalogView(null, q, main, alive))],
  [/^\/shop\/(clothing|shoes|accessories)\/?$/, on('browse', (m, q, main, alive) => catalogView(m[1], q, main, alive))],
  [/^\/search\/?$/, on('browse', (m, q, main, alive) => catalogView(null, q, main, alive))],
  [/^\/p\/([a-z0-9-]+)\/?$/, lazy('product', 'productView')],
  [/^\/cart\/?$/, lazy('checkout', 'cartView')],
  [/^\/checkout\/?$/, lazy('checkout', 'checkoutView')],
  [/^\/pay\/test\/([A-Za-z0-9_-]+)\/?$/, lazy('checkout', 'payTestView')],
  [/^\/order\/([A-Za-z0-9_-]+)\/?$/, lazy('checkout', 'orderView')],
  [/^\/login\/?$/, on('account', (m, q) => lazy('account', 'loginView')(q))],
  [/^\/account\/?$/, lazy('account', 'accountView')],
  [/^\/pages\/(shipping|returns|privacy|contact)\/?$/, on('browse', (m, q, main) => pageView(m[1], main))],
];

let main = document.getElementById('main');
let navToken = 0;

export async function render() {
  const token = ++navToken;
  const url = new URL(location.href);
  // عنصر جديد لكل صفحة حتى لا تتراكم مستمعات الأحداث بين الصفحات
  const fresh = main.cloneNode(false); main.replaceWith(fresh); main = fresh;
  document.body.classList.remove('dark-scene', 'has-hero');
  document.querySelectorAll('.sh-flyer').forEach((n) => n.remove()); // نسخة حذاء طائرة من مشهد سابق
  document.querySelectorAll('.main-nav a').forEach((a) => (url.pathname.startsWith(a.getAttribute('href')) || url.pathname.startsWith(a.getAttribute('href').replace('/c/', '/shop/'))) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  for (const [re, view] of routes) {
    const m = url.pathname.match(re);
    if (m) {
      try {
        const done = view(m, url.searchParams, main, () => token === navToken);
        dispatchEvent(new Event('naseq:render')); // الترويسة والقائمة والسلة الجانبية تتبع الصفحة الجديدة فورًا
        await done;
      } catch (e) {
        if (token !== navToken) return;
        main.innerHTML = `<div class="wrap empty"><h2>${t('تعذّر عرض الصفحة')}</h2><p>${esc(e.message)}</p><a class="btn" href="/" data-link>${t('العودة للرئيسية')}</a></div>`;
      }
      return;
    }
  }
  dispatchEvent(new Event('naseq:render'));
  await lazy('browse', 'notFound')(main);
}

// انتقالات الصفحات: View Transitions حيث تُدعم (مع انتقال مشترك لصورة المنتج من البطاقة)، وإلا تلاشٍ بسيط.
// تقليل الحركة: تلاشٍ قصير جدًا فقط. المحتوى والمنطق كما هما؛ الانتقال لا ينتظر البيانات أكثر من 450ms.
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function navigate(href, { replace = false } = {}) {
  if (replace) history.replaceState({}, '', href); else history.pushState({}, '', href);
  const go = () => { window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' }); const p = render().then(() => main.focus({ preventScroll: true })); return p; };
  if (document.startViewTransition && !reduceMotion() && !document.hidden) {
    const vt = document.startViewTransition(() => Promise.race([go(), new Promise((r) => setTimeout(r, 450))]));
    vt.finished.finally(() => { document.querySelectorAll('[style*="view-transition-name"]').forEach((el) => el.style.removeProperty('view-transition-name')); }).catch(() => {});
    return;
  }
  go();
  main.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: reduceMotion() ? 120 : 260, easing: 'ease-out' });
}
// الصورة المشتركة: صورة البطاقة المضغوطة تنتقل إلى صورة صفحة المنتج
document.addEventListener('click', (e) => {
  const card = e.target.closest?.('a.pcard');
  if (!card || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || !document.startViewTransition) return;
  const img = card.querySelector('.pc-img img');
  if (img) { img.style.setProperty('view-transition-name', 'product-hero'); window.naseqHeroVT = true; }
}, true);
window.naseqNavigate = navigate;

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link], a[href^="/"]');
  if (a?.getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; }
  if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const href = a.getAttribute('href');
  if (!href || href.startsWith('/admin') || href.startsWith('/media') || a.hasAttribute('download')) return;
  e.preventDefault();
  navigate(href);
});
window.addEventListener('popstate', render);

document.getElementById('searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = new FormData(e.target).get('q')?.toString().trim();
  if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
});

// تطبيق الهوية من إعدادات المتجر (الاسم، الشعار، الألوان)
function applyBrand() {
  const { store = {}, brand = {}, contact = {}, env, payments: pay = {} } = state.settings;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(brand.colors || {})) root.setProperty(`--${k}`, safeHex(v));
  document.getElementById('brandName').textContent = store.name || '';
  document.getElementById('brandWord').textContent = brand.wordmark || store.name_en || '';
  const mark = document.getElementById('brandMark');
  const logo = safeUrl(brand.logo_url) || safeUrl(brand.mark_url) || '/brand/mark.svg';
  mark.src = logo;
  document.title = `${store.name || ''}${store.name_en ? ' | ' + store.name_en : ''} — ${store.tagline || ''}`;
  document.querySelector('meta[name=theme-color]').content = safeHex(brand.colors?.ivory);
  const ribbon = document.getElementById('demoRibbon');
  ribbon.hidden = env !== 'demo';
  if (store.demo_notice) ribbon.textContent = store.demo_notice;
  const y = new Date().getFullYear();
  const ico = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  document.getElementById('siteFooter').innerHTML = `
    <div class="wrap">
      <div class="foot-grid">
        <div class="foot-brand"><img src="${esc(safeUrl(brand.mark_light_url) || '/brand/mark-light.svg')}" alt="" width="70" height="46"><p>${esc(store.tagline || '')}</p>${contact.instagram ? `<a class="foot-social" href="https://instagram.com/${esc(contact.instagram)}" target="_blank" rel="noopener noreferrer" dir="ltr">${ico('M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM17.5 6.5h.01')}<span>@${esc(contact.instagram)}</span></a>` : ''}</div>
        <div><h4>${t('تسوّق')}</h4><a href="/shop/clothing">${t('الملابس')}</a><a href="/shop/shoes">${t('الأحذية')}</a><a href="/shop/accessories">${t('الإكسسوارات')}</a><a href="/shop">${t('كل المنتجات')}</a></div>
        <div><h4>${t('المساعدة')}</h4><a href="/pages/shipping">${t('الشحن والتوصيل')}</a><a href="/pages/returns">${t('الاستبدال والاسترجاع')}</a><a href="/account">${t('متابعة الطلبات')}</a><a href="/pages/privacy">${t('الخصوصية')}</a></div>
        <div><h4>${t('تواصل معنا')}</h4><a href="/pages/contact">${t('صفحة التواصل')}</a>${contact.phone ? `<a href="tel:${esc(contact.phone.replace(/\s/g, ''))}" dir="ltr" style="text-align:right">${esc(contact.phone)}</a>` : ''}${contact.email ? `<a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a>` : ''}${contact.hours ? `<span class="foot-note">${esc(contact.hours)}</span>` : ''}</div>
      </div>
      <div class="foot-bottom"><span>© ${y} ${esc(lang === 'ar' ? store.name || '' : store.name_en || store.name || '')} — ${t('جميع الحقوق محفوظة')}</span><span class="foot-pay">${pay.cod_enabled || pay.cod ? ('<span>' + t('الدفع عند الاستلام') + '</span>') : ''}${pay.test_enabled || pay.test ? ('<span>' + t('بطاقة') + '</span>') : ''}</span><span>${env === 'demo' ? t('نسخة عرض تدريبية · الصور التوضيحية مُعلَّمة') : ''}</span><button type="button" class="m3d-toggle" id="m3dToggle" aria-pressed="${is3d()}" title="${t('تشغيل أو إيقاف الحركات ثلاثية الأبعاد')}"><span class="sw" aria-hidden="true"></span>${t('حركات ثلاثية الأبعاد')}</button></div>
    </div>`;
}

/* ───── عملة العرض: محفوظة على الجهاز، والافتراضي حسب لغة/منطقة المتصفح، وإلا الليرة ───── */
const FX_KEY = 'naseq_currency';
function defaultCurrency() {
  if (lang === 'tr') return 'TRY'; // الواجهة التركية: الليرة دائمًا
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language || ''];
  for (const l of langs) {
    const region = (l.split('-')[1] || '').toUpperCase();
    if (region === 'SA') return 'SAR';
    if (region === 'US') return 'USD';
    if (region === 'TR') return 'TRY';
  }
  return 'TRY';
}
function initCurrency() {
  const fx = state.settings?.fx;
  let saved = null;
  try { saved = localStorage.getItem(FX_KEY); } catch { /* التخزين غير متاح: نستعمل الافتراضي */ }
  const want = saved || defaultCurrency();
  state.displayCurrency = fx?.enabled && fxCurrency(want) ? want : fx?.base || 'TRY';
  const sw = document.getElementById('fxSwitch');
  if (sw) { sw.hidden = !fx?.enabled || (fx.currencies || []).length < 2; document.getElementById('fxLabel').textContent = fxCurrency(state.displayCurrency)?.label || '₺'; }
}
export function setDisplayCurrency(code) {
  if (!fxCurrency(code) || code === state.displayCurrency) return;
  state.displayCurrency = code;
  try { localStorage.setItem(FX_KEY, code); } catch { /* يبقى للجلسة الحالية فقط */ }
  document.getElementById('fxLabel').textContent = fxCurrency(code).label;
  dispatchEvent(new CustomEvent('naseq:currency', { detail: code }));
  render(); // الأسعار نفسها من الخادم، تُعاد كتابتها بالعملة المختارة
}
window.naseqSetCurrency = setDisplayCurrency;
addEventListener('storage', (e) => { if (e.key === FX_KEY && e.newValue && e.newValue !== state.displayCurrency && fxCurrency(e.newValue)) setDisplayCurrency(e.newValue); });

/* ───── مبدّل اللغة: في الترويسة (قائمة) وفي قائمة الجوال (أزرار) ───── */
function initLang() {
  const btn = document.getElementById('langToggle'), menu = document.getElementById('langMenu'), label = document.getElementById('langLabel');
  if (label) label.textContent = langInfo.short;
  if (btn) btn.title = langInfo.label;
  const items = LANGS.map((l) => `<li role="option" tabindex="-1" data-lang="${l.code}" lang="${l.code}" dir="${l.dir}" aria-selected="${l.code === lang}"><span class="fx-sym">${esc(l.short)}</span><span>${esc(l.label)}</span></li>`).join('');
  if (menu) menu.innerHTML = items;
  const mm = document.getElementById('mmLangs');
  if (mm) mm.innerHTML = LANGS.map((l) => `<button type="button" data-lang="${l.code}" lang="${l.code}" aria-pressed="${l.code === lang}">${esc(l.label)}</button>`).join('');
  const set = (open) => { if (!menu || open === !menu.hidden) return; btn.setAttribute('aria-expanded', String(open)); menu.hidden = !open; if (open) { requestAnimationFrame(() => menu.classList.add('open')); (menu.querySelector('[aria-selected="true"]'))?.focus(); } else menu.classList.remove('open'); };
  btn?.addEventListener('click', (e) => { e.stopPropagation(); set(menu.hidden); });
  document.addEventListener('click', (e) => {
    const o = e.target.closest?.('[data-lang]');
    if (o) { setLang(o.dataset.lang); return; }
    if (menu && !menu.hidden && !e.target.closest('#langSwitch')) set(false);
  });
  menu?.addEventListener('keydown', (e) => {
    const opts = [...menu.querySelectorAll('[data-lang]')], i = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); opts[(i + 1) % opts.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.activeElement?.click(); }
    else if (e.key === 'Escape') { set(false); btn.focus(); }
  });
  addEventListener('naseq:render', () => set(false));
}
initLang();

(async function boot() {
  // وحدة الصفحة الأولى تُطلب فورًا بالتوازي مع بيانات الجلسة
  const first = routes.find(([re]) => re.test(location.pathname));
  V[first ? first[1].mod : 'browse']?.().catch(() => {});
  const pm = location.pathname.match(/^\/p\/([a-z0-9-]+)\/?$/);
  if (pm) prefetch(`/api/products/${encodeURIComponent(pm[1])}`);
  cart.badge();
  apply3d();
  document.addEventListener('click', (e) => { if (e.target.closest?.('#m3dToggle')) toggle3d(); });
  try { await loadSession(); applyBrand(); initCurrency(); } catch (e) { toast(e.message, 'err'); }
  // في المعارض (تنتظر بيانات المعرض قبل صورها): إطار واحد قبل بناء المشهد فتُرسم الترويسة والشريط بالهوية فورًا
  if (first?.[1].mod === 'scenes' && !document.hidden) await new Promise((r) => requestAnimationFrame(() => r()));
  await render();
  // طبقة الواجهة (الترويسة المتحولة، قائمة الجوال، السلة الجانبية…) تُحمَّل بعد ظهور الصورة الرئيسية للصفحة،
  // أو فور أول تفاعل — فلا تنافس صورة LCP على الشبكة. وحدات الصفحات الأخرى تُجلب عند أول تفاعل فقط.
  let started = false;
  let pending = null; // ضغطة على زر في الترويسة قبل تحميل طبقة الواجهة: تُعاد بعد التحميل
  const early = (e) => {
    const b = e.target.closest?.('#menuToggle, #fxToggle, .cart-btn');
    if (!b || started2) return;
    pending = b;
    if (b.matches('.cart-btn') && !/^\/(cart|checkout)\/?$/.test(location.pathname) && !(e.metaKey || e.ctrlKey || e.shiftKey)) {
      // السلة الجانبية تُفتح بعد تحميل طبقة الواجهة؛ وإن تأخرت أكثر من ثانية ونصف نفتح صفحة السلة كما كان
      e.preventDefault(); e.stopPropagation();
      setTimeout(() => { if (!started2 && pending === b) { pending = null; navigate('/cart'); } }, 1500);
    }
  };
  let started2 = false;
  addEventListener('click', early, true);
  const go = (e) => {
    if (!started) { started = true; Promise.all([import('./ui.js'), import('./motion.js'), import('./depth3d.js')]).then(() => { started2 = true; removeEventListener('click', early, true); dispatchEvent(new Event('naseq:render')); if (pending) { pending.click(); pending = null; } }).catch(() => {}); }
    if (e?.type === 'pointerdown' || e?.type === 'keydown') { ['pointerdown', 'pointermove', 'keydown', 'focusin', 'touchstart'].forEach((tv) => removeEventListener(tv, go, true)); Object.values(V).forEach((f) => f().catch(() => {})); }
  };
  ['pointerdown', 'pointermove', 'keydown', 'focusin', 'touchstart'].forEach((tv) => addEventListener(tv, go, { capture: true, passive: true }));
  const hero = main.querySelector('img[fetchpriority="high"]');
  const heroReady = !hero || hero.complete ? Promise.resolve() : new Promise((r) => { hero.addEventListener('load', r, { once: true }); hero.addEventListener('error', r, { once: true }); setTimeout(r, 4000); });
  heroReady.then(() => ('requestIdleCallback' in window ? requestIdleCallback(() => go(), { timeout: 1500 }) : setTimeout(go, 300)));
})();
