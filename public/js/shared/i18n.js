// اللغات: العربية (الأصل) والتركية والإنجليزية.
// النص العربي في الشيفرة هو مفتاح الترجمة نفسه (أسلوب gettext): إن غابت ترجمة يظهر النص العربي بدل مفتاح فارغ.
// القواميس في js/i18n/tr.js و js/i18n/en.js، والاختبار tests/i18n.test.mjs يتحقق أن كل نص في الشيفرة مترجم.
export const LANGS = [
  { code: 'ar', label: 'العربية', short: 'ع', dir: 'rtl', locale: 'ar' },
  { code: 'tr', label: 'Türkçe', short: 'TR', dir: 'ltr', locale: 'tr-TR' },
  { code: 'en', label: 'English', short: 'EN', dir: 'ltr', locale: 'en-GB' },
];
export const LANG_KEY = 'naseq_lang';
const CODES = LANGS.map((l) => l.code);

function detect() {
  try {
    const u = new URL(location.href).searchParams.get('lang');
    if (CODES.includes(u)) { localStorage.setItem(LANG_KEY, u); return u; }
  } catch { /* بيئة بلا location */ }
  try { const s = localStorage.getItem(LANG_KEY); if (CODES.includes(s)) return s; } catch { /* التخزين غير متاح */ }
  // الافتراضي حسب لغة المتصفح، وإلا العربية
  const langs = (typeof navigator !== 'undefined' && (navigator.languages?.length ? navigator.languages : [navigator.language])) || [];
  for (const l of langs) { const c = String(l || '').slice(0, 2).toLowerCase(); if (CODES.includes(c)) return c; }
  return 'ar';
}

export const lang = detect();
export const langInfo = LANGS.find((l) => l.code === lang);
// لوحة الإدارة (data-i18n-scope="admin") تحمّل قاموسها الإضافي فوق قاموس المتجر
const scope = typeof document !== 'undefined' ? document.documentElement.dataset.i18nScope : '';
const DICT = lang === 'ar' ? {} : { ...(await import(`../i18n/${lang}.js`)).default, ...(scope === 'admin' ? (await import(`../i18n/admin-${lang}.js`)).default : {}) };

/** يترجم النص العربي إلى لغة الواجهة. {name} في النص تُستبدل بالقيم (بلا ترميز HTML: رمّز القيم قبل تمريرها عند الحاجة). */
export function t(ar, vars) {
  let s = DICT[ar] ?? ar;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

/** عدد القطع بصيغة صحيحة في كل لغة */
export const pieces = (n) => (n === 1 ? t('{n} قطعة', { n }) : n === 2 ? t('{n} قطعتان', { n }) : n > 2 && n < 11 ? t('{n} قطع', { n }) : t('{n} قطعةً', { n }));

/** يطبّق اللغة على الصفحة: lang/dir وترجمة النصوص الثابتة في HTML (نصوص العناصر وسمات الوصول) */
const AR = /[\u0600-\u06FF]/;
export function applyDocument(root = document.body) {
  document.documentElement.lang = lang;
  document.documentElement.dir = langInfo.dir;
  if (lang !== 'ar' && root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const v = n.nodeValue, k = v.trim();
      if (k && AR.test(k)) n.nodeValue = v.replace(k, t(k));
    }
    root.querySelectorAll('[aria-label],[placeholder],[title],[alt]').forEach((el) => {
      for (const a of ['aria-label', 'placeholder', 'title', 'alt']) { const v = el.getAttribute(a); if (v && AR.test(v)) el.setAttribute(a, t(v)); }
    });
  }
  document.documentElement.classList.add('i18n-ready');
}

/** تغيير اللغة: يُحفظ على الجهاز ثم تُعاد الصفحة (النصوص والمحتوى من الخادم يُطلبان باللغة الجديدة) */
export function setLang(code) {
  if (!CODES.includes(code) || code === lang) return;
  try { localStorage.setItem(LANG_KEY, code); } catch { /* يبقى للصفحة الحالية */ }
  const u = new URL(location.href); u.searchParams.delete('lang');
  location.replace(u.pathname + u.search + u.hash);
}

/** تنسيق رقم/تاريخ حسب اللغة (الأرقام لاتينية في كل اللغات) */
export const numLocale = () => (lang === 'ar' ? 'ar-SA-u-nu-latn' : langInfo.locale);
export const dateLocale = () => (lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : langInfo.locale);
