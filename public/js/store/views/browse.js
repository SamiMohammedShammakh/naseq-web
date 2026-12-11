import { state, api, esc, money, picture, safeUrl, safeHex, richText, skeletonGrid, mediaFor, fxActive, fxCurrency } from '../core.js';
import { t, lang } from '../../shared/i18n.js';

const CAT_NAMES = { clothing: t('الملابس'), shoes: t('الأحذية'), accessories: t('الإكسسوارات') };
const arrow = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function productCard(p, opts) {
  const eager = typeof opts === 'object' && opts?.eager; // الصفوف الأولى في الكتالوج: تحميل فوري بأولوية (LCP)
  const first = p.colors?.[0];
  const alone = p.image || mediaFor(p, first?.id, 'alone');
  const worn = mediaFor(p, alone?.color_id ?? first?.id, 'model');
  const illus = alone?.illustrative;
  return `<a class="pcard" href="/p/${esc(p.slug)}" data-link>
    <div class="pc-img" data-fit="${p.category === 'clothing' && (alone?.kind === 'ai' || alone?.kind === 'photo') ? 'cover' : 'contain'}">
      ${picture(alone, { alt: p.name, eager })}
      ${worn ? picture(worn, { alt: '', cls: 'alt' }) : ''}
      <div class="tags">${illus ? ('<span class="badge illus mini" role="img" aria-label="' + t('صورة توضيحية') + '" title="' + t('صورة توضيحية') + '"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" fill="currentColor"/></svg></span>') : ''}${!p.in_stock ? ('<span class="badge dark">' + t('نفد') + '</span>') : ''}${p.compare_price ? ('<span class="badge" style="background:var(--burgundy);color:var(--ivory)">' + t('تخفيض') + '</span>') : ''}</div>
    </div>
    <div class="pc-body">
      <h3>${esc(p.name)}</h3>
      <div class="pc-sub">${esc(p.subtitle || '')}</div>
      <div class="pc-row"><span class="price">${money(p.price)}${p.compare_price ? `<s>${money(p.compare_price)}</s>` : ''}</span>
      <span class="dots" aria-label="${p.colors.length} ${t('ألوان')}">${p.colors.slice(0, 5).map((c) => { const cm = mediaFor(p, c.id, 'alone'); const u = cm && cm.color_id === c.id ? safeUrl(cm.url_sm) : ''; return `<span class="dot" style="background:${safeHex(c.hex)}" title="${esc(c.name)}"${u && p.colors.length > 1 ? ` data-img="${u}"` : ''}></span>`; }).join('')}</span></div>
    </div>
  </a>`;
}

const icon = (d, size = 26) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICONS = {
  leather: 'M12 3c3 2 6 2.4 8 2.2-.2 7.2-2.9 12.4-8 15.8C6.9 17.6 4.2 12.4 4 5.2 6 5.4 9 5 12 3zM9 11.5l2 2 4-4.5',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-.1M17 19a2 2 0 1 0 0-.1',
  swap: 'M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4',
};

export async function homeView(m, q, main, alive) {
  const { home = {}, store = {} } = state.settings;
  const cards = home.cards || [];
  const heroImg = safeUrl(cards[0]?.image);
  document.body.classList.add('has-hero');
  main.innerHTML = `
    <section class="hero" aria-labelledby="heroTitle">
      <div class="hero-bg" aria-hidden="true"></div>
      <div class="wrap hero-grid">
        <div class="hero-copy">
          <p class="eyebrow">${esc(store.name_en || 'NASEQ')} · ${t('مجموعة الموسم')}</p>
          <h1 id="heroTitle" class="hero-title">${esc(home.hero_note || store.tagline || store.name || '')}</h1>
          <p class="hero-lead">${esc(home.hero_note && store.tagline ? store.tagline : t('قطع مختارة تُعرض كما تُرتدى'))}. ${t('شاهد كل قطعة على العارض، وكل زوج تحت ضوئه، وكل لون في مشهده.')}</p>
          <div class="hero-cta"><a class="btn light lg" href="/shop" data-link>${t('تسوّق المجموعة')}</a><a class="btn ghost-light lg" href="/c/clothing" data-link>${t('ادخل المعرض')}</a></div>
          <dl class="hero-stats">
            <div><dt>${t('معارض تفاعلية')}</dt><dd><span class="num" data-count="3">3</span></dd></div>
            <div><dt>${t('قطعة مختارة')}</dt><dd><span class="num" id="heroCount" data-count="">—</span></dd></div>
            <div><dt>${t('يومًا للاستبدال')}</dt><dd><span class="num" data-count="14">14</span></dd></div>
          </dl>
        </div>
        <div class="hero-media">
          ${heroImg ? `<div class="hero-arch"><img src="${heroImg}" alt="" width="1000" height="1250" fetchpriority="high" decoding="async"></div>` : ''}
          <a class="hero-float hf-1" id="heroF1" href="/c/shoes" data-link aria-label="${t('الأحذية')}" tabindex="-1"></a>
          <a class="hero-float hf-2" id="heroF2" href="/c/accessories" data-link aria-label="${t('الإكسسوارات')}" tabindex="-1"></a>
        </div>
      </div>
      <a class="hero-scroll" href="#cats" aria-label="${t('انتقل إلى الأقسام')}"><span></span></a>
    </section>

    <section class="wrap home-sec" id="cats" aria-labelledby="catsTitle">
      <div class="section-head"><div><p class="eyebrow">${t('ثلاثة معارض')}</p><h2 id="catsTitle">${t('تسوّق حسب القسم')}</h2></div><a class="btn ghost sm" href="/shop" data-link>${t('كل المنتجات')}</a></div>
      <div class="cat-cards" data-reveal-group>
        ${cards.map((c, i) => `<a class="cat-card" href="/c/${esc(c.category)}" data-link aria-label="${esc(c.title)} — ${esc(c.subtitle)}">
          <img src="${esc(safeUrl(c.image))}" alt="" width="1000" height="1250" ${i === 0 ? '' : 'loading="lazy"'} decoding="async">
          <div class="cc-body"><div><span class="cc-index num">0${i + 1}</span><h2>${esc(c.title)}</h2><p>${esc(c.subtitle || '')}</p></div><span class="arrow">${arrow}</span></div>
        </a>`).join('')}
      </div>
    </section>

    <section class="wrap home-sec" aria-labelledby="latestTitle">
      <div class="section-head"><div><p class="eyebrow">${t('جديد المتجر')}</p><h2 id="latestTitle">${t('وصل حديثًا')}</h2></div><a class="btn ghost sm" href="/shop" data-link>${t('عرض الكل')}</a></div>
      <div id="latest" class="latest">${skeletonGrid(4)}</div>
    </section>

    <section class="values" aria-label="${t('قيم المتجر')}">
      <div class="wrap values-grid" data-reveal-group>
        <a href="/pages/returns" data-link class="value">${icon(ICONS.leather)}<b>${t('جلد طبيعي وخامات مختارة')}</b><span>${t('قطع تُصنع لتدوم، بخياطة مدروسة وتشطيب يدوي.')}</span></a>
        <a href="/pages/shipping" data-link class="value">${icon(ICONS.truck)}<b>${t('شحن خلال يوم عمل')}</b><span>${t('توصيل لكل الولايات، ومجاني فوق حدّ كل منطقة.')}</span></a>
        <a href="/pages/returns" data-link class="value">${icon(ICONS.swap)}<b>${t('استبدال خلال ١٤ يومًا')}</b><span>${t('إن لم تناسبك القطعة، استبدلها أو استرجعها بسهولة.')}</span></a>
      </div>
    </section>

    <section class="wrap home-sec" id="lookSec" aria-labelledby="lookTitle" hidden>
      <div class="section-head"><div><p class="eyebrow">${t('تنسيق مقترح')}</p><h2 id="lookTitle">${t('أكمل الإطلالة')}</h2></div></div>
      <div class="look" id="look"></div>
    </section>`;
  const [{ latest }, all] = await Promise.all([api('/api/home'), api('/api/products?limit=1').catch(() => null)]);
  if (!alive()) return;
  document.getElementById('latest').innerHTML = latest.length ? `<div class="grid">${latest.slice(0, 4).map(productCard).join('')}</div>` : ('<p class="muted">' + t('لا توجد منتجات بعد.') + '</p>');
  const count = all?.total ?? latest.length;
  const hc = document.getElementById('heroCount'); hc.textContent = count; hc.dataset.count = count;
  // قطعتان مفرّغتان تطفوان بجانب صورة الهيرو (مساحتهما محجوزة مسبقًا فلا قفز)
  const pick = (cat) => latest.find((p) => p.category === cat);
  const floatImg = (p) => { const im = p && mediaFor(p, p.colors?.[0]?.id, 'alone'); return im ? `<img src="${safeUrl(im.url_sm)}" alt="" width="${im.width || 400}" height="${im.height || 400}" decoding="async">` : ''; };
  const shoe = pick('shoes'), bag = pick('accessories'), cloth = latest.find((p) => p.category === 'clothing' && mediaFor(p, p.colors?.[0]?.id, 'model'));
  const f1 = document.getElementById('heroF1'), f2 = document.getElementById('heroF2');
  if (shoe) { f1.innerHTML = floatImg(shoe); f1.href = `/p/${shoe.slug}`; f1.setAttribute('aria-label', shoe.name); }
  if (bag) { f2.innerHTML = floatImg(bag); f2.href = `/p/${bag.slug}`; f2.setAttribute('aria-label', bag.name); }
  // «أكمل الإطلالة»: واجهة فقط من القطع الموجودة — قطعة على العارض + حذاء + حقيبة
  if (cloth && shoe && bag) {
    const worn = mediaFor(cloth, cloth.colors[0].id, 'model');
    const total = [cloth, shoe, bag].reduce((s, p) => s + (p.price || 0), 0);
    const item = (p, i) => `<a class="look-item" href="/p/${esc(p.slug)}" data-link><span class="look-thumb">${picture(mediaFor(p, p.colors?.[0]?.id, 'alone'), { alt: '' })}</span><span class="look-meta"><span class="look-n num">0${i}</span><b>${esc(p.name)}</b><span class="price">${money(p.price)}</span></span></a>`;
    document.getElementById('look').innerHTML = `
      <a class="look-hero" href="/p/${esc(cloth.slug)}?view=model" data-link aria-label="${esc(cloth.name)} ${t('على العارض')}">${picture(worn, { sizes: 'lg', alt: '' })}<span class="badge illus">${worn.kind === 'ai' ? t('صورة توضيحية (مولّدة)') : t('صورة توضيحية')}</span></a>
      <div class="look-list">
        ${item(cloth, 1)}${item(shoe, 2)}${item(bag, 3)}
        <div class="look-total"><span>${t('قيمة الإطلالة كاملة')}</span><span class="price">${money(total)}</span></div>
        <a class="btn block" href="/p/${esc(cloth.slug)}?view=model" data-link>${t('ابدأ بالقطعة الأولى')}</a>
      </div>`;
    document.getElementById('lookSec').hidden = false;
  }
}

/* ───── الكتالوج: فلاتر محفوظة في الرابط + جلب على دفعات ───── */
export async function catalogView(category, params, main, alive) {
  const qs = new URLSearchParams(params);
  const search = qs.get('q') || '';
  const title = search ? t('نتائج البحث: «{q}»', { q: esc(search) }) : category ? t('كل {cat}', { cat: CAT_NAMES[category] }) : t('كل المنتجات');
  main.innerHTML = `
    <section class="catalog-page">
     <div class="wrap">
      <div class="catalog-head">
        <div><h1>${title}</h1><p class="muted" id="count" aria-live="polite">&nbsp;</p><p class="illus-legend small muted"><span class="badge illus mini" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" fill="currentColor"/></svg></span> ${t('صور المنتجات توضيحية (مولّدة بالذكاء الاصطناعي)')}</p></div>
        <nav class="cat-tabs" aria-label="${t('الأقسام')}">
          <a class="chip" href="/shop${search ? `?q=${encodeURIComponent(search)}` : ''}" ${!category ? 'aria-current="page"' : ''}>${t('الكل')}</a>
          ${Object.entries(CAT_NAMES).map(([k, n]) => `<a class="chip" href="/shop/${k}${search ? `?q=${encodeURIComponent(search)}` : ''}" ${category === k ? 'aria-current="page"' : ''}>${n}</a>`).join('')}
        </nav>
      </div>
      <div class="cat-tools">
        <form class="cat-search" id="catSearch" role="search"><label class="sr" for="cat-q">${t('بحث في المنتجات')}</label><input class="input" id="cat-q" name="q" type="search" value="${esc(search)}" placeholder="${t('ابحث في {where}…', { where: category ? CAT_NAMES[category] : t('كل المنتجات') })}" maxlength="60" autocomplete="off"><button class="icon-btn" aria-label="${t('بحث')}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></form>
        <button type="button" class="btn ghost sm filters-toggle" id="filtersToggle" aria-expanded="false" aria-controls="filters"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg> ${t('الفلاتر')} <span class="f-count" id="fCount" hidden></span></button>
      </div>
      <div class="filters-scrim" id="filtersScrim" hidden></div>
      <div class="catalog-body">
      <form class="filters" id="filters" aria-label="${t('تصفية المنتجات')}">
        <p class="filters-title" aria-hidden="true">${t('تصفية')}</p>
        <div class="filters-sheet-head"><b>${t('تصفية المنتجات')}</b><button type="button" class="link-btn" id="filtersClose">${t('إغلاق')}</button></div>
        <label class="sr f-label" for="f-size">${t('المقاس')}</label><select class="select" id="f-size" name="size"><option value="">${t('كل المقاسات')}</option></select>
        <label class="sr f-label" for="f-color">${t('اللون')}</label><select class="select" id="f-color" name="color"><option value="">${t('كل الألوان')}</option></select>
        ${fxActive() ? `<p class="f-note small muted">${t('الفلتر بالليرة (₺). الأسعار المعروضة بـ {cur} تقريبية.', { cur: esc(fxCurrency(state.displayCurrency)?.label || state.displayCurrency) })}</p>` : ''}
        <label class="sr f-label" for="f-min">${t('السعر من')} (₺)</label><input class="input" id="f-min" name="min" type="number" min="0" inputmode="numeric" placeholder="${t('من')} (₺)">
        <label class="sr f-label" for="f-max">${t('إلى')}</label><input class="input" id="f-max" name="max" type="number" min="0" inputmode="numeric" placeholder="${t('إلى')} (₺)">
        <label class="sr f-label" for="f-sort">${t('الترتيب')}</label><select class="select" id="f-sort" name="sort"><option value="new">${t('الأحدث')}</option><option value="price_asc">${t('السعر: من الأقل')}</option><option value="price_desc">${t('السعر: من الأعلى')}</option></select>
        <span class="spacer"></span><button type="button" class="link-btn small" id="f-reset">${t('مسح الفلاتر')}</button>
        <button type="button" class="btn block filters-apply" id="filtersApply">${t('عرض النتائج')}</button>
      </form>
      <div class="results-col">
      <div id="results">${skeletonGrid(6)}</div>
      <div class="load-more"><button class="btn ghost" id="more" hidden>${t('عرض المزيد')}</button></div>
      </div>
      </div>
     </div>
    </section>`;
  const form = main.querySelector('#filters');
  const minor = 10 ** (state.settings.store?.minor_units ?? 2);
  // الصفحة الأولى من المنتجات تُطلب بالتوازي مع خيارات الفلاتر، بنفس معاملات الرابط التي كانت تُقرأ من النموذج
  const firstQs = new URLSearchParams();
  if (search) firstQs.set('q', search);
  for (const k of ['size', 'color']) if (qs.get(k)) firstQs.set(k, qs.get(k));
  if (qs.get('sort') && qs.get('sort') !== 'new') firstQs.set('sort', qs.get('sort'));
  for (const k of ['min', 'max']) if (qs.get(k)) firstQs.set(k, qs.get(k));
  if (category) firstQs.set('category', category);
  firstQs.set('page', 1); firstQs.set('limit', 12);
  let firstPage = api(`/api/products?${firstQs}`); firstPage.catch(() => {});
  const opts = await api(`/api/filters${category ? `?category=${category}` : ''}`);
  if (!alive()) return;
  form.size.insertAdjacentHTML('beforeend', opts.sizes.map((s) => `<option value="${esc(s)}">${esc(opts.size_labels?.[s] || s)}</option>`).join(''));
  form.color.insertAdjacentHTML('beforeend', opts.colors.map((c) => `<option value="${esc(c.name)}">${esc(c.label || c.name)}</option>`).join(''));
  for (const k of ['size', 'color', 'sort']) if (qs.get(k)) form[k].value = qs.get(k);
  if (qs.get('min')) form.min.value = Number(qs.get('min')) / minor;
  if (qs.get('max')) form.max.value = Number(qs.get('max')) / minor;

  // لوحة الفلاتر على الجوال (ورقة سفلية) — على الكمبيوتر تبقى شريطًا ظاهرًا
  const toggle = main.querySelector('#filtersToggle'), scrim = main.querySelector('#filtersScrim');
  const setOpen = (open) => { form.classList.toggle('open', open); scrim.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('sheet-open', open); if (open) form.querySelector('select')?.focus(); else if (document.activeElement && form.contains(document.activeElement)) toggle.focus(); };
  toggle.addEventListener('click', () => setOpen(!form.classList.contains('open')));
  scrim.addEventListener('click', () => setOpen(false));
  main.querySelector('#filtersClose').addEventListener('click', () => setOpen(false));
  main.querySelector('#filtersApply').addEventListener('click', () => setOpen(false));
  form.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  const paintCount = () => { const n = ['size', 'color', 'min', 'max'].filter((k) => form[k].value).length + (form.sort.value !== 'new' ? 1 : 0); const b = main.querySelector('#fCount'); b.textContent = n; b.hidden = !n; };
  main.querySelector('#catSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = main.querySelector('#cat-q').value.trim();
    const target = v ? `${category ? `/shop/${category}` : '/search'}?q=${encodeURIComponent(v)}` : (category ? `/shop/${category}` : '/shop');
    window.naseqNavigate(target);
  });

  let page = 1, items = [];
  const buildQuery = () => {
    const p = new URLSearchParams();
    if (search) p.set('q', search);
    for (const k of ['size', 'color']) if (form[k].value) p.set(k, form[k].value);
    if (form.sort.value !== 'new') p.set('sort', form.sort.value);
    if (form.min.value) p.set('min', Math.round(form.min.value * minor));
    if (form.max.value) p.set('max', Math.round(form.max.value * minor));
    return p;
  };
  async function load(reset) {
    const p = buildQuery();
    if (reset) { page = 1; items = []; history.replaceState({}, '', `${location.pathname}${p.toString() ? '?' + p : ''}`); }
    if (category) p.set('category', category);
    p.set('page', page); p.set('limit', 12);
    const pre = !reset && page === 1 && firstPage && p.toString() === firstQs.toString() && firstPage; firstPage = null; // نستعمل الطلب المبكر فقط إن طابق ما كان سيُطلب
    const r = await (pre && pre.then ? pre : api(`/api/products?${p}`));
    if (!alive()) return;
    items = items.concat(r.items);
    main.querySelector('#results').innerHTML = items.length ? `<div class="grid">${items.map((x, i) => productCard(x, { eager: i < 2 })).join('')}</div>` : ('<div class="empty empty-state"><svg viewBox="0 0 64 64" width="72" height="72" aria-hidden="true"><circle cx="28" cy="28" r="16" fill="none" stroke="currentColor" stroke-width="2"/><path d="m40 40 12 12M22 28h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><h3>' + t('لا توجد نتائج مطابقة') + '</h3><p>' + t('جرّب تغيير الفلاتر أو البحث بكلمة أخرى.') + '</p><button type="button" class="btn ghost sm" data-reset-filters>' + t('مسح الفلاتر') + '</button></div>');
    main.querySelector('#count').textContent = t('{n} منتج', { n: r.total });
    main.querySelector('#more').hidden = r.page >= r.pages;
  }
  form.addEventListener('change', () => { paintCount(); load(true); });
  form.addEventListener('submit', (e) => { e.preventDefault(); load(true); });
  main.querySelector('#f-reset').addEventListener('click', () => { form.reset(); paintCount(); load(true); });
  main.querySelector('#results').addEventListener('click', (e) => { if (e.target.closest('[data-reset-filters]')) main.querySelector('#f-reset').click(); });
  paintCount();
  main.querySelector('#more').addEventListener('click', async (e) => { e.target.disabled = true; page++; await load(false); e.target.disabled = false; });
  await load(false);
}

export function pageView(kind, main) {
  main = main || document.getElementById('main');
  const { policies = {}, contact = {}, store = {} } = state.settings;
  const titles = { shipping: t('الشحن والتوصيل'), returns: t('الاستبدال والاسترجاع'), privacy: t('سياسة الخصوصية'), contact: t('تواصل معنا') };
  let body = '';
  if (kind === 'contact') {
    body = `<div class="grid-2">
      ${contact.phone ? `<div class="card"><h3>${t('الهاتف')}</h3><p dir="ltr" style="text-align:right">${esc(contact.phone)}</p></div>` : ''}
      ${contact.whatsapp ? `<div class="card"><h3>${t('واتساب')}</h3><p><a href="https://wa.me/${esc(contact.whatsapp.replace(/\D/g, ''))}" target="_blank" rel="noopener noreferrer" dir="ltr">${esc(contact.whatsapp)}</a></p></div>` : ''}
      ${contact.email ? `<div class="card"><h3>${t('البريد')}</h3><p><a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a></p></div>` : ''}
      ${contact.address ? `<div class="card"><h3>${t('العنوان')}</h3><p>${esc(contact.address)}</p></div>` : ''}
      ${contact.hours ? `<div class="card"><h3>${t('ساعات العمل')}</h3><p>${esc(contact.hours)}</p></div>` : ''}
      ${contact.instagram ? `<div class="card"><h3>${t('إنستغرام')}</h3><p><a href="https://instagram.com/${esc(contact.instagram)}" target="_blank" rel="noopener noreferrer" dir="ltr">@${esc(contact.instagram)}</a></p></div>` : ''}
    </div>`;
  } else {
    body = `<div class="card prose">${richText(policies[kind] || t('لم تُضف هذه السياسة بعد.'))}</div>`;
    if (kind === 'shipping') body += `<h2 style="margin-top:2rem">${t('مناطق الشحن')}</h2><div class="card"><table style="width:100%;border-collapse:collapse">${(state.settings.shipping?.zones || []).map((z) => `<tr style="border-bottom:1px solid var(--line)"><td style="padding:.6rem 0"><b>${esc(z.name)}</b><br><span class="muted small">${esc(z.eta || '')}</span></td><td>${money(z.fee)}</td><td class="muted small">${z.free_over ? t('مجاني فوق {amount}', { amount: money(z.free_over) }) : ''}</td></tr>`).join('')}</table></div>`;
  }
  main.innerHTML = `<section class="wrap" style="max-width:820px"><div class="page-head"><h1>${titles[kind]}</h1><p class="muted">${esc(lang === 'ar' ? store.name || '' : store.name_en || store.name || '')}</p></div>${body}</section>`;
}
export const notFound = (main) => { main.innerHTML = ('<div class="wrap empty"><h1>' + t('الصفحة غير موجودة') + '</h1><p>' + t('ربما تغيّر الرابط.') + '</p><a class="btn" href="/" data-link>' + t('العودة للرئيسية') + '</a></div>'); };
