import { state, api, esc, money, safeUrl, safeHex, mediaFor, addToCartFromProduct, variantFor, originalOf } from '../core.js';
import { bindNav, navButtons, makeSwapper, flyImage, preload, warm, reducedMotion, xfDuration, stageColorFor, luminance, isRtl } from './gallery-kit.js';
import { t } from '../../shared/i18n.js';

export function swatchesHtml(p, colorId, { label = true } = {}) {
  return `<div class="swatches" role="group" aria-label="${t('الألوان')}">${p.colors.map((c) => `<button type="button" class="swatch ${c.in_stock ? '' : 'soldout'}" data-color="${c.id}" style="background:${safeHex(c.hex)}" aria-pressed="${c.id === colorId}" aria-label="${esc(c.name)}${c.in_stock ? '' : (' — ' + t('نفد'))}" title="${esc(c.name)}"></button>`).join('')}</div>`;
}
export function sizesHtml(p, colorId, size) {
  if (p.sizes.length === 1 && p.sizes[0] === 'مقاس واحد') return '';
  return `<div class="sizes" role="group" aria-label="${t('المقاسات')}">${p.sizes.map((s) => { const v = variantFor(p, colorId, s); const out = !v || v.stock < 1; return `<button type="button" class="size" data-size="${esc(s)}" aria-pressed="${s === size}" ${out ? 'disabled aria-label="' + esc(s) + (' — ' + t('نفد') + '"') : ''}>${esc(s)}</button>`; }).join('')}</div>`;
}
export const firstInStockColor = (p) => (p.colors.find((c) => c.in_stock) || p.colors[0])?.id;
export const autoSize = (p, colorId) => (p.sizes.length === 1 ? p.sizes[0] : null) && variantFor(p, colorId, p.sizes[0])?.stock > 0 ? p.sizes[0] : null;
const priceFor = (p, colorId) => p.colors.find((c) => c.id === colorId)?.price ?? p.price;
const oneSize = (p) => p.sizes.length === 1;
/** المقاس يبقى إن كان متاحًا للمنتج/اللون الجديد، وإلا يُعاد ضبطه (والمقاس الواحد يُختار تلقائيًا) */
const keepSize = (p, colorId, size) => (oneSize(p) ? p.sizes[0] : size && variantFor(p, colorId, size)?.stock > 0 ? size : null);
const detailsHref = (p, colorId, view) => `/p/${esc(p.slug)}?color=${colorId}${view ? `&view=${view}` : ''}`;
const illusBadge = (m) => (m?.illustrative ? `<span class="badge illus">${m.kind === 'ai' ? t('صورة توضيحية (مولّدة)') : t('صورة توضيحية')}</span>` : '');

function emptyScene(main, cat, label) {
  main.innerHTML = `<div class="wrap empty"><h2>${t('لا توجد قطع مميزة في {cat} حاليًا', { cat: label })}</h2><a class="btn" href="/shop/${cat}" data-link>${t('تصفّح كل {cat}', { cat: label })}</a></div>`;
}

/* ═════════ الملابس — كما في المرجع: العارض في الوسط، والقطع حوله كدوّارة (الأقرب أكبر وأوضح)،
   والتبديل «إلباس» من الأعلى إلى الأسفل بخط ضوء، والبطاقات تنزلق في اللحظة نفسها ═════════ */
const pad2 = (n) => String(n).padStart(2, '0');
/** يجعل أعلى المشهد ظاهرًا تحت الهيدر الثابت قبل الحركة، ويعيد true إن تحركت الصفحة */
function revealTop(el) {
  const head = document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0;
  const top = el.getBoundingClientRect().top;
  if (top >= head - 2 && top <= head + 40) return false;
  window.scrollTo({ top: scrollY + top - head, behavior: 'instant' });
  return true;
}
export async function clothingScene(m, q, main, alive) {
  main.innerHTML = '<section class="scene-clothing" aria-busy="true"><div class="scene-title"><h1>&nbsp;</h1></div></section>';
  const g = await api('/api/gallery/clothing');
  if (!alive()) return;
  if (!g.items.length) return emptyScene(main, 'clothing', t('الملابس'));
  const items = g.items, n = items.length;
  let idx = 0, colorId = firstInStockColor(items[0]), size = null;
  const modelOf = (p, c) => mediaFor(p, c, 'model') || mediaFor(p, c, 'alone');
  // موضع كل قطعة نسبةً إلى القطعة على العارض: 0 = عليه، ±1 بجانبه، ±2 أبعد (الموجب = التالي)
  const offset = (i, at = idx) => { let d = (((i - at) % n) + n) % n; if (d > n / 2) d -= n; return d; };
  const posOf = (i, at) => { const d = offset(i, at); return Math.abs(d) <= 2 ? String(d) : 'x'; };
  const card = (p, i) => `<button type="button" class="cl-card" data-i="${i}" data-pos="${posOf(i, 0)}" aria-label="${esc(p.name)}"><span class="cl-card-img"><img src="${safeUrl(mediaFor(p, firstInStockColor(p), 'alone')?.url_sm)}" alt="" width="200" height="250" draggable="false"></span><span class="cl-card-name">${esc(p.name)}</span><span class="cl-card-price">${money(p.price)}</span></button>`;
  const first = modelOf(items[0], colorId);
  main.innerHTML = `
    <section class="scene-clothing entering" aria-label="${t('معرض الملابس')}">
      <div class="cl-wall" aria-hidden="true"></div><div class="cl-floor" aria-hidden="true"></div><div class="curtain" aria-hidden="true"></div>
      <div class="scene-title"><h1>${esc(g.scene.title || t('معرض الملابس'))}</h1><p>${esc(g.scene.subtitle || t('اختر قطعة وشاهدها على العارض مباشرة'))}</p></div>
      <div class="cl-stage" id="clStage" tabindex="0" aria-roledescription="معرض" aria-label="${t('العارض — استخدم الأسهم أو اسحب للتنقّل بين القطع')}">
        <div class="cl-cards" role="group" aria-label="${t('قطع المعرض')}">${items.map(card).join('')}</div>
        <div class="cl-figwrap">
          <figure class="cl-model" id="clModel" data-kind="${esc(first?.kind || 'drawing')}">
            <img class="layer is-front" src="${safeUrl(first?.url_lg)}" alt="${esc(first?.alt || '')}" data-kind="${esc(first?.kind || 'drawing')}" width="1000" height="1250" fetchpriority="high" draggable="false">
            <img class="layer" alt="" width="1000" height="1250" draggable="false">
            <span class="wipe-line" aria-hidden="true"></span>
          </figure>
          <div class="cl-shadow" aria-hidden="true"></div>
          <div class="cl-badge" id="clBadge"></div>
          <a class="orig-inset" id="clOrig" hidden data-link></a>
        </div>
        ${navButtons(t('القطعة'))}
      </div>
      <div class="cl-bar" id="clInfo" aria-live="polite"></div>
    </section>`;
  const section = main.querySelector('.scene-clothing');
  const stage = main.querySelector('#clStage');
  const swap = makeSwapper(main.querySelector('#clModel'), { mode: 'wipe' });
  const info = main.querySelector('#clInfo');
  const badge = main.querySelector('#clBadge');
  const origEl = main.querySelector('#clOrig');
  const cards = [...main.querySelectorAll('.cl-card')];

  function paintInfo() {
    const p = items[idx];
    const mm = modelOf(p, colorId);
    badge.innerHTML = illusBadge(mm);
    const orig = originalOf(p, mm);
    origEl.hidden = !orig;
    if (orig) { origEl.href = detailsHref(p, colorId, ''); origEl.setAttribute('aria-label', t('الصورة الأصلية: {name}', { name: p.name })); origEl.innerHTML = `<img src="${safeUrl(orig.url_sm)}" alt="" width="200" height="250" draggable="false"><span>${t('الصورة الأصلية')}</span>`; }
    info.innerHTML = `
      <img class="cl-thumb" src="${safeUrl(mediaFor(p, colorId, 'alone')?.url_sm)}" alt="" width="96" height="120">
      <div class="cl-name"><h2>${esc(p.name)}</h2><span class="price">${money(priceFor(p, colorId))}</span></div>
      <span class="cl-count" dir="ltr" aria-label="${t('القطعة {i} من {n}', { i: idx + 1, n })}">${pad2(idx + 1)} / ${pad2(n)}</span>
      ${swatchesHtml(p, colorId)}
      ${sizesHtml(p, colorId, size)}
      <div class="cl-actions"><button class="btn" id="add" type="button">${t('أضف إلى السلة')}</button><a class="btn ghost" id="details" href="${detailsHref(p, colorId, mm?.role === 'model' ? 'model' : '')}" data-link>${t('عرض التفاصيل')}</a></div>`;
  }
  // البطاقات تنزلق إلى مواضعها الجديدة؛ القطعة التي تعبر من طرف إلى آخر تختفي وتظهر في مكانها بلا عبور فوق العارض
  function place(prevAt) {
    cards.forEach((c, i) => {
      const before = c.dataset.pos, after = posOf(i);
      c.setAttribute('aria-pressed', String(i === idx));
      c.tabIndex = after === '0' ? -1 : 0;
      if (before === after) return;
      const jump = before === 'x' || after === 'x' || Math.abs(Number(before) - Number(after)) > 1;
      if (jump && !reducedMotion()) {
        c.classList.add('no-move');
        c.dataset.pos = after;
        void c.offsetWidth;
        c.classList.remove('no-move');
        if (after !== 'x' && after !== '0') c.animate([{ opacity: 0 }, { opacity: getComputedStyle(c).opacity }], { duration: xfDuration(stage), easing: 'ease-out' });
      } else c.dataset.pos = after;
    });
  }
  async function select(i, { color, dir } = {}) {
    const from = idx;
    const target = ((i % n) + n) % n;
    const d = dir ?? (offset(target, from) >= 0 ? 1 : -1);
    const p = items[target];
    const c = color ?? firstInStockColor(p);
    info.classList.add('syncing');
    const ok = await swap.show(modelOf(p, c), { dir: d, onStart: () => { idx = target; colorId = c; size = keepSize(p, colorId, size); place(from); paintInfo(); } });
    if (!ok || !alive()) return;
    info.classList.remove('syncing');
    warm([modelOf(items[(idx + 1) % n], firstInStockColor(items[(idx + 1) % n]))?.url_lg, modelOf(items[(idx - 1 + n) % n], firstInStockColor(items[(idx - 1 + n) % n]))?.url_lg]);
  }
  let want = 0; // آخر قطعة طلبها المستخدم (للأسهم السريعة المتتالية قبل بدء الحركة)
  const go = (i, o) => { want = ((i % n) + n) % n; select(want, o); };
  bindNav(stage, { prev: () => go(want - 1, { dir: -1 }), next: () => go(want + 1, { dir: 1 }) });
  main.addEventListener('click', (e) => {
    const tv = e.target.closest('.cl-card');
    if (tv) { if (tv.dataset.pos !== '0') go(Number(tv.dataset.i)); return; }
    const sw = e.target.closest('.swatch');
    if (sw) { select(idx, { color: Number(sw.dataset.color), dir: 1 }); return; }
    const sz = e.target.closest('.size');
    if (sz && !sz.disabled) { size = sz.dataset.size; paintInfo(); return; }
    if (e.target.closest('#add')) addToCartFromProduct(items[idx], colorId, size);
  });
  paintInfo();
  cards.forEach((c, i) => { c.setAttribute('aria-pressed', String(i === 0)); c.tabIndex = i === 0 ? -1 : 0; });
  // الدخول: البطاقات تخرج من خلف العارض إلى مواضعها
  requestAnimationFrame(() => requestAnimationFrame(() => section.classList.remove('entering')));
  warm([modelOf(items[1 % n], firstInStockColor(items[1 % n]))?.url_lg, modelOf(items[(n - 1) % n], firstInStockColor(items[(n - 1) % n]))?.url_lg]);
}

/* ═════════ الأحذية — كما في المرجع: جدار رفوف مضاءة أولًا (ضوء لكل زوج، بلا اختيار مسبق)،
   والاختيار يُخرج الحذاء من رفّه إلى المنصة ويكبر بينما يتغبّش الجدار ولوحة التفاصيل تنزلق،
   والتنقّل داخل المنصة انزلاق جانبي، و«العودة إلى الرف» تعيده إلى مكانه ═════════ */
const BACK_ICON = '<svg class="back-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export async function shoesScene(m, q, main, alive) {
  document.body.classList.add('dark-scene');
  main.innerHTML = '<section class="shop-dark" aria-busy="true"></section>';
  const g = await api('/api/gallery/shoes');
  if (!alive()) return;
  document.body.classList.add('dark-scene');
  if (!g.items.length) return emptyScene(main, 'shoes', t('الأحذية'));
  const items = g.items, n = items.length;
  let idx = -1, colorId = null, size = null, angle = 'alone', token = 0, flight = null, mode = 'wall';
  main.innerHTML = `
    <section class="shop-dark sh-scene" id="shScene" data-mode="wall" aria-label="${t('رف الأحذية')}">
      <div class="sh-wall-layer" id="shWallLayer">
        <div class="wrap sh-top">
          <div><h1 class="sh-title">${esc(g.scene.title || t('رفّ الأحذية'))}</h1><p class="small sh-sub">${esc(g.scene.subtitle || t('اختر زوجًا ليخرج من الرف إلى المنصة'))}</p></div>
          <a class="btn light" href="/shop/shoes" data-link>${t('كل الأحذية')}</a>
        </div>
        <div class="wrap"><div class="sh-wall" id="shWall" role="group" aria-label="${t('الأحذية على الرف')}">
          ${items.map((p, i) => `<button type="button" class="shelf-item" data-i="${i}" aria-pressed="false" aria-label="${esc(p.name)} — ${t('اعرضه على المنصة')}"><span class="niche-light" aria-hidden="true"></span><img src="${safeUrl(mediaFor(p, firstInStockColor(p), 'alone')?.url_lg)}" alt="" width="1000" height="600" loading="eager" draggable="false"><span class="shelf-glass" aria-hidden="true"></span><span class="lbl"><b>${esc(p.name)}</b><span>${money(p.price)}</span></span></button>`).join('')}
        </div><p class="sh-hint small">${n === 1 ? t('{n} زوج، ضوء لكل زوج — اختر واحدًا', { n }) : n === 2 ? t('{n} زوجان، ضوء لكل زوج — اختر واحدًا', { n }) : n < 11 ? t('{n} أزواج، ضوء لكل زوج — اختر واحدًا', { n }) : t('{n} زوجًا، ضوء لكل زوج — اختر واحدًا', { n })}</p></div>
      </div>
      <div class="sh-focus" id="shFocus" aria-hidden="true">
        <div class="wrap sh-focus-top"><button type="button" class="btn ghost sm sh-back" id="shBack">${BACK_ICON}<span>${t('العودة إلى الرف')}</span></button><span class="sh-count" id="shCount" dir="ltr"></span></div>
        <div class="sh-focus-body">
          <div class="sh-podium" id="shStage" tabindex="0" aria-roledescription="منصة العرض" aria-label="${t('منصة العرض — استخدم الأسهم أو اسحب للتنقّل بين الأحذية، وEsc للعودة إلى الرف')}">
            <div class="sh-ghost" id="shGhost" aria-hidden="true"></div>
            <div class="spot" id="spot"><span class="sh-ring" aria-hidden="true"></span><figure class="sh-fig" id="shFig"><img class="layer is-front" alt="" width="1000" height="600" draggable="false"><img class="layer" alt="" width="1000" height="600" draggable="false"></figure></div>
            ${navButtons(t('الحذاء'))}
            <div class="sh-angles" id="shAngles" role="group" aria-label="${t('زوايا الصورة')}"></div>
          </div>
          <aside class="shoe-info" id="shoeInfo" aria-live="polite"></aside>
        </div>
      </div>
    </section>`;
  const scene = main.querySelector('#shScene');
  const focusEl = main.querySelector('#shFocus');
  const stage = main.querySelector('#shStage');
  const spot = main.querySelector('#spot');
  const fig = main.querySelector('#shFig');
  const swap = makeSwapper(fig, { mode: 'slide' });
  const infoEl = main.querySelector('#shoeInfo');
  const anglesEl = main.querySelector('#shAngles');
  const shelf = (i) => main.querySelector(`.shelf-item[data-i="${i}"]`);
  const ANGLE_LABEL = { alone: t('جانبية'), model: t('على القدم'), detail: t('تفصيل') };

  function setMode(m) {
    mode = m;
    scene.dataset.mode = m;
    focusEl.setAttribute('aria-hidden', String(m !== 'focus'));
    main.querySelector('#shWallLayer').inert = m === 'focus';
    focusEl.inert = m !== 'focus';
  }
  function paintMeta() {
    const p = items[idx];
    main.querySelector('#shCount').textContent = `${pad2(idx + 1)} / ${pad2(n)}`;
    main.querySelector('#shGhost').textContent = p.name;
    main.querySelectorAll('.shelf-item').forEach((tv) => tv.setAttribute('aria-pressed', String(Number(tv.dataset.i) === idx)));
  }
  function paintInfo() {
    const p = items[idx];
    const mm = mediaFor(p, colorId, angle) || mediaFor(p, colorId, 'alone');
    infoEl.innerHTML = `
      <div class="kicker small">${esc(p.subtitle || '')}</div>
      <h2>${esc(p.name)}</h2>
      <p class="price sh-price">${money(priceFor(p, colorId))}</p>
      <div class="opt">${swatchesHtml(p, colorId)}</div>
      <div class="opt"><div class="opt-head"><span>${t('المقاس')}</span><span class="small sh-sub">${t('المقاسات المتاحة')}</span></div>${sizesHtml(p, colorId, size)}</div>
      <div class="sh-actions"><button class="btn light" id="add" type="button">${t('أضف إلى السلة')}</button><a class="btn ghost" id="details" href="${detailsHref(p, colorId)}" data-link>${t('عرض التفاصيل')}</a>${p.has3d ? ('<button class="btn ghost" id="view3d" type="button">' + t('استعراض ثلاثي الأبعاد') + '</button>') : ''}</div>
      ${mm?.illustrative ? `<p class="small sh-sub" style="margin-top:.8rem">${mm.kind === 'ai' ? t('صورة توضيحية (مولّدة)') : t('صورة توضيحية')}</p>` : ''}`;
    const views = (p.media || []).filter((x) => (x.color_id === colorId || x.color_id == null) && ANGLE_LABEL[x.role]);
    anglesEl.innerHTML = views.length > 1 ? views.map((x) => `<button type="button" data-angle="${esc(x.role)}" aria-pressed="${x.role === angle}"><img src="${safeUrl(x.url_sm)}" alt="" width="104" height="62" draggable="false"><span>${ANGLE_LABEL[x.role]}</span></button>`).join('') : '';
  }
  const choose = (i, color) => { idx = ((i % n) + n) % n; const p = items[idx]; colorId = color ?? firstInStockColor(p); size = keepSize(p, colorId, size); angle = 'alone'; };

  // من الرف إلى المنصة: نسخة الصورة تخرج من مكانها على الرف وتكبر حتى موضعها على المنصة
  async function open(i) {
    const my = ++token;
    const btn = shelf(i);
    const img = btn.querySelector('img');
    const from = img.getBoundingClientRect();
    flight?.cancel(); flight = null;
    closeViewer(spot);
    choose(i);
    const media = mediaFor(items[idx], colorId, 'alone');
    infoEl.classList.add('syncing');
    setMode('focus');
    paintMeta();
    const fromNow = revealTop(scene) ? img.getBoundingClientRect() : from;
    await preload(safeUrl(media?.url_lg));
    if (my !== token || !alive()) return;
    btn.classList.add('lifted');
    fig.classList.add('hold');
    await swap.show(media, { instant: true });
    const to = swap.front.getBoundingClientRect();
    flight = flyImage(img, fromNow, to, { duration: xfDuration(stage) * 1.15, arc: 50 });
    paintInfo();
    infoEl.classList.remove('syncing');
    const ok = await flight.done;
    if (my !== token || !alive()) return;
    fig.classList.remove('hold');
    requestAnimationFrame(() => { if (my === token) { flight?.cancel(); flight = null; } });
    if (!ok) return;
    stage.focus({ preventScroll: true });
  }
  // داخل المنصة: انزلاق جانبي إلى الحذاء التالي/السابق
  async function step(d, { color } = {}) {
    if (mode !== 'focus') return;
    const my = ++token;
    flight?.cancel(); flight = null; fig.classList.remove('hold');
    closeViewer(spot);
    const prevIdx = idx;
    choose(color == null ? idx + d : idx, color);
    paintMeta();
    main.querySelectorAll('.shelf-item.lifted').forEach((b) => b.classList.toggle('lifted', Number(b.dataset.i) === idx));
    infoEl.classList.add('syncing');
    const ok = await swap.show(mediaFor(items[idx], colorId, 'alone'), { dir: d, onStart: () => { if (my === token) paintInfo(); } });
    if (!ok || my !== token || !alive()) return;
    infoEl.classList.remove('syncing');
    if (prevIdx !== idx) warm([mediaFor(items[(idx + d + n) % n], firstInStockColor(items[(idx + d + n) % n]), 'alone')?.url_lg]);
  }
  // العودة: الحذاء يرجع إلى مكانه على الرف والجدار يتّضح
  async function close() {
    if (mode !== 'focus') return;
    const my = ++token;
    flight?.cancel(); flight = null;
    closeViewer(spot);
    swap.settle();
    const img = swap.front;
    const from = img.getBoundingClientRect();
    const btn = shelf(idx);
    setMode('wall');
    main.querySelectorAll('.shelf-item').forEach((tv) => tv.setAttribute('aria-pressed', 'false'));
    const to = btn.querySelector('img').getBoundingClientRect();
    const back = flyImage(img, from, to, { duration: xfDuration(stage) * 0.9 });
    await back.done;
    back.cancel();
    if (my !== token) return;
    btn.classList.remove('lifted');
    btn.focus({ preventScroll: true });
  }

  bindNav(stage, { prev: () => step(-1), next: () => step(1) });
  main.querySelector('#shWall').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const cur = e.target.closest('.shelf-item'); if (!cur) return;
    e.preventDefault();
    const forward = (e.key === 'ArrowLeft') === isRtl(scene);
    shelf((Number(cur.dataset.i) + (forward ? 1 : -1) + n) % n)?.focus();
  });
  scene.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode === 'focus') { e.preventDefault(); close(); } });
  main.addEventListener('click', async (e) => {
    const tv = e.target.closest('.shelf-item');
    if (tv) { if (mode === 'wall') open(Number(tv.dataset.i)); return; }
    if (e.target.closest('#shBack')) { close(); return; }
    const a = e.target.closest('[data-angle]');
    if (a) { angle = a.dataset.angle; closeViewer(spot); swap.show(mediaFor(items[idx], colorId, angle), { dir: 1 }); anglesEl.querySelectorAll('[data-angle]').forEach((b) => b.setAttribute('aria-pressed', String(b === a))); return; }
    const sw = e.target.closest('.swatch');
    if (sw) { step(1, { color: Number(sw.dataset.color) }); return; }
    const sz = e.target.closest('.size');
    if (sz && !sz.disabled) { size = sz.dataset.size; paintInfo(); return; }
    if (e.target.closest('#add')) addToCartFromProduct(items[idx], colorId, size);
    if (e.target.closest('#view3d')) {
      const full = await api(`/api/products/${encodeURIComponent(items[idx].slug)}`);
      openViewer(spot, full);
    }
  });
  setMode('wall');
  warm(items.map((p) => mediaFor(p, firstInStockColor(p), 'alone')?.url_lg));
}

/* عارض ثلاثي الأبعاد: يُحمَّل عند الطلب فقط */
let mvLoading;
export function loadModelViewer() {
  if (customElements.get('model-viewer')) return Promise.resolve();
  mvLoading ||= new Promise((res, rej) => { const s = document.createElement('script'); s.type = 'module'; s.src = '/vendor/model-viewer.min.js'; s.onload = res; s.onerror = () => rej(new Error(t('تعذّر تحميل العارض ثلاثي الأبعاد'))); document.head.appendChild(s); });
  return mvLoading;
}
export async function openViewer(container, p, { wrapCls = '' } = {}) {
  if (!p.model3d_url || !/^\/media\/[A-Za-z0-9/_.-]+\.glb$/.test(p.model3d_url)) return;
  closeViewer(container);
  const box = document.createElement('div');
  box.className = `viewer3d-host ${wrapCls}`;
  box.innerHTML = '<div class="spinner" style="position:absolute;top:50%;left:50%;z-index:3"></div>';
  container.appendChild(box);
  try { await loadModelViewer(); } catch (e) { box.remove(); return; }
  const mv = document.createElement('model-viewer');
  mv.setAttribute('src', safeUrl(p.model3d_url));
  mv.setAttribute('alt', t('نموذج ثلاثي الأبعاد: {name}', { name: p.name }));
  mv.setAttribute('camera-controls', '');
  mv.setAttribute('touch-action', 'pan-y');
  mv.setAttribute('auto-rotate', '');
  mv.setAttribute('shadow-intensity', '1');
  mv.setAttribute('camera-orbit', '30deg 75deg auto');
  mv.setAttribute('interaction-prompt', 'auto');
  box.replaceChildren(mv);
  container.classList.add('has-3d');
  container.querySelectorAll('img').forEach((i) => i.style.setProperty('opacity', '0'));
}
export function closeViewer(container) {
  if (!container) return;
  container.querySelectorAll('.viewer3d-host').forEach((n) => n.remove());
  container.classList.remove('has-3d');
  container.querySelectorAll('img').forEach((i) => i.style.removeProperty('opacity'));
}

/* ═════════ الإكسسوارات — كما في المرجع: نظرة عامة على كل الألوان بخلفية محايدة أولًا،
   واختيار لون يقرّبه إلى وسط المشهد وتتحول الخلفية إلى درجة من لونه، والتالي/السابق انزلاق أفقي
   تتبدّل معه الخلفية بالمدة نفسها، مع عدّاد «01 / 02» واسم اللون ═════════ */
const NEUTRAL = '#E9E4DC';
export async function accessoriesScene(m, q, main, alive) {
  main.innerHTML = `<section class="stage light" style="--stage:${NEUTRAL}" aria-busy="true"></section>`;
  const g = await api('/api/gallery/accessories');
  if (!alive()) return;
  if (!g.items.length) return emptyScene(main, 'accessories', t('الإكسسوارات'));
  const items = g.items;
  // كل «إطلالة» = منتج × لون؛ التنقّل يمر على ألوان المنتج ثم المنتج التالي
  const looks = items.flatMap((p) => p.colors.map((c) => ({ p, c })));
  const N = looks.length;
  let k = -1, size = null, token = 0, mode = 'overview', aim = null; // aim: آخر وجهة طلبها المستخدم قبل بدء الحركة
  const wordmark = state.settings.brand?.wordmark || state.settings.store?.name_en || '';
  main.innerHTML = `
    <section class="stage light acc-scene" id="stage" data-mode="overview" style="--stage:${NEUTRAL}" aria-label="${t('مشهد الإكسسوارات')}">
      <div class="wordmark" aria-hidden="true">${esc(wordmark)}</div>
      <div class="acc-overview" id="accOverview">
        <div class="wrap acc-head"><h1>${esc(g.scene.title || t('الإكسسوارات'))}</h1><p class="stage-sub">${esc(g.scene.subtitle || t('اختر اللون وشاهد المشهد يتغيّر معه'))}</p></div>
        <div class="acc-row" id="accRow" role="group" aria-label="${t('الألوان المتاحة')}">
          ${looks.map(({ p, c }, j) => `<button type="button" class="acc-card" data-k="${j}" aria-label="${esc(p.name)} — ${esc(c.name)}"><span class="acc-card-img"><img src="${safeUrl(mediaFor(p, c.id, 'alone')?.url_lg)}" alt="" width="900" height="900" draggable="false"></span><span class="acc-card-name">${esc(c.name)}</span><span class="acc-card-sub">${esc(p.name)}</span></button>`).join('')}
        </div>
        <div class="acc-foot"><span class="small stage-sub">${t('اختر لونًا لتراه في مشهده')}</span><a class="btn ghost sm" href="/shop/accessories" data-link>${t('كل الإكسسوارات')}</a></div>
      </div>
      <div class="acc-focus" id="accFocus" aria-hidden="true">
        <div class="wrap acc-focus-top"><button type="button" class="btn ghost sm acc-back" id="accBack">${BACK_ICON}<span>${t('كل الألوان')}</span></button><span class="acc-count" id="accCount" dir="ltr"></span></div>
        <div class="stage-product" id="accStage" tabindex="0" aria-roledescription="معرض الألوان" aria-label="${t('الإكسسوار — استخدم الأسهم أو اسحب لتبديل اللون، وEsc للعودة')}">
          <figure class="acc-fig" id="accFig"><img class="layer is-front" alt="" width="900" height="900" draggable="false"><img class="layer" alt="" width="900" height="900" draggable="false"></figure>
          ${navButtons(t('اللون'))}
        </div>
        <div class="wrap stage-bottom" id="stageInfo" aria-live="polite"></div>
      </div>
    </section>`;
  const stage = main.querySelector('#stage');
  const focusEl = main.querySelector('#accFocus');
  const accStage = main.querySelector('#accStage');
  const fig = main.querySelector('#accFig');
  const swap = makeSwapper(fig, { mode: 'slide' });
  const info = main.querySelector('#stageInfo');
  const look = () => looks[k];
  const cardOf = (j) => main.querySelector(`.acc-card[data-k="${j}"]`);

  function setMode(m) {
    mode = m;
    stage.dataset.mode = m;
    focusEl.setAttribute('aria-hidden', String(m !== 'focus'));
    focusEl.inert = m !== 'focus';
    main.querySelector('#accOverview').inert = m === 'focus';
  }
  function paintBg(hex) {
    stage.style.setProperty('--stage', safeHex(hex));
    stage.classList.toggle('light', luminance(hex) > 0.33);
  }
  function paintInfo() {
    const { p, c } = look();
    const media = mediaFor(p, c.id, 'alone');
    const v = size ? variantFor(p, c.id, size) : null;
    const anyStock = p.variants.some((x) => x.color_id === c.id && x.stock > 0);
    const light = stage.classList.contains('light');
    main.querySelector('#accCount').textContent = `${pad2(k + 1)} / ${pad2(N)}`;
    info.innerHTML = `
      <span class="acc-caption small">${esc(p.name)} · <bdi dir="ltr">${pad2(k + 1)} / ${pad2(N)}</bdi></span>
      <span class="color-name">${esc(c.name)}</span>
      <div class="acc-previews" role="group" aria-label="${t('ألوان {name}', { name: esc(p.name) })}">${p.colors.map((x) => `<button type="button" class="acc-prev ${x.in_stock ? '' : 'soldout'}" data-color="${x.id}" aria-pressed="${x.id === c.id}" aria-label="${esc(x.name)}${x.in_stock ? '' : (' — ' + t('نفد'))}" style="--sw:${safeHex(x.hex)}"><img src="${safeUrl(mediaFor(p, x.id, 'alone')?.url_sm)}" alt="" width="96" height="96" draggable="false"><span class="dot-sw" aria-hidden="true"></span></button>`).join('')}</div>
      <h2><span class="price">${money(priceFor(p, c.id))}</span></h2>
      ${sizesHtml(p, c.id, size)}
      <span class="small stage-sub">${anyStock ? (v && v.stock <= 2 ? t('متبقٍ {n} فقط', { n: v.stock }) : t('متوفر')) : t('نفد هذا اللون')}${media?.illustrative ? ` · ${media.kind === 'ai' ? t('صورة توضيحية (مولّدة)') : t('صورة توضيحية')}` : ''}</span>
      <div class="row" style="justify-content:center"><button class="btn ${light ? '' : 'light'}" id="add" type="button" ${anyStock ? '' : 'disabled'}>${t('أضف إلى السلة')}</button><a class="btn ghost" id="details" href="${detailsHref(p, c.id)}" data-link>${t('عرض التفاصيل')}</a></div>`;
  }
  const take = (j) => { k = ((j % N) + N) % N; const { p, c } = look(); size = keepSize(p, c.id, size); };

  // من النظرة العامة: اللون المختار يقترب إلى وسط المشهد، والخلفية تتحوّل إلى درجته
  async function open(j) {
    const my = ++token;
    const card = cardOf(j);
    const img = card.querySelector('img');
    const from = img.getBoundingClientRect();
    take(j);
    const { p, c } = look();
    const media = mediaFor(p, c.id, 'alone');
    await preload(safeUrl(media?.url_lg));
    if (my !== token || !alive()) return;
    setMode('focus');
    const moved = revealTop(stage);
    paintBg(stageColorFor(c));
    paintInfo();
    fig.classList.add('hold');
    await swap.show(media, { instant: true });
    const fl = flyImage(img, moved ? img.getBoundingClientRect() : from, swap.front.getBoundingClientRect(), { duration: xfDuration(stage), className: 'acc-flyer' });
    const ok = await fl.done;
    fig.classList.remove('hold');
    requestAnimationFrame(() => fl.cancel());
    if (my !== token || !ok) return;
    accStage.focus({ preventScroll: true });
    warm([mediaFor(looks[(k + 1) % N].p, looks[(k + 1) % N].c.id, 'alone')?.url_lg]);
  }
  // التالي/السابق: انزلاق أفقي، والخلفية والاسم والعدّاد تتبدّل في اللحظة نفسها
  async function step(d, toK) {
    if (mode !== 'focus') return;
    const my = ++token;
    const nk = ((((toK ?? (aim ?? k) + d)) % N) + N) % N;
    aim = nk;
    const { p, c } = looks[nk];
    const ok = await swap.show(mediaFor(p, c.id, 'alone'), { dir: d, onStart: () => { if (my !== token) return; aim = null; take(nk); paintBg(stageColorFor(c)); paintInfo(); } });
    if (!ok || my !== token || !alive()) return;
    warm([mediaFor(looks[(k + d + N) % N].p, looks[(k + d + N) % N].c.id, 'alone')?.url_lg]);
  }
  function close() {
    if (mode !== 'focus') return;
    token++; aim = null;
    swap.settle();
    const j = k;
    setMode('overview');
    paintBg(NEUTRAL);
    cardOf(j)?.focus({ preventScroll: true });
  }
  bindNav(accStage, { prev: () => step(-1), next: () => step(1) });
  main.querySelector('#accRow').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const cur = e.target.closest('.acc-card'); if (!cur) return;
    e.preventDefault();
    const forward = (e.key === 'ArrowLeft') === isRtl(stage);
    cardOf((Number(cur.dataset.k) + (forward ? 1 : -1) + N) % N)?.focus();
  });
  stage.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode === 'focus') { e.preventDefault(); close(); } });
  main.addEventListener('click', (e) => {
    const card = e.target.closest('.acc-card');
    if (card) { if (mode === 'overview') open(Number(card.dataset.k)); return; }
    if (e.target.closest('#accBack')) { close(); return; }
    const cb = e.target.closest('.acc-prev[data-color]');
    if (cb) { const j = looks.findIndex((l) => l.p === look().p && l.c.id === Number(cb.dataset.color)); if (j !== k) step(j > k ? 1 : -1, j); return; }
    const sz = e.target.closest('.size');
    if (sz && !sz.disabled) { size = sz.dataset.size; paintInfo(); return; }
    if (e.target.closest('#add')) addToCartFromProduct(look().p, look().c.id, size);
  });
  setMode('overview');
}
