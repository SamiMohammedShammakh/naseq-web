import { api, esc, money, safeUrl, richText, mediaFor, wornLabel, addToCartFromProduct, variantFor, picture, originalOf, takePrefetched } from '../core.js';
import { swatchesHtml, sizesHtml, firstInStockColor, openViewer, closeViewer } from './scenes.js';
import { productCard } from './browse.js';
import { t } from '../../shared/i18n.js';

const CAT = { clothing: t('الملابس'), shoes: t('الأحذية'), accessories: t('الإكسسوارات') };

export async function productView(m, q, main, alive) {
  const slug = m[1];
  main.innerHTML = '<section class="wrap pdp"><div class="skeleton" style="aspect-ratio:4/5"></div><div><div class="skeleton" style="height:40px;width:60%"></div><div class="skeleton" style="height:20px;width:30%;margin-top:1rem"></div></div></section>';
  let p;
  const path = `/api/products/${encodeURIComponent(slug)}`;
  try { p = await (takePrefetched(path) || api(path)); } catch (e) {
    if (e.status === 404) { main.innerHTML = ('<div class="wrap empty"><h1>' + t('المنتج غير متوفر') + '</h1><p>' + t('ربما أُزيل أو لم يُنشر بعد.') + '</p><a class="btn" href="/shop" data-link>' + t('تصفّح المنتجات') + '</a></div>'); return; }
    throw e;
  }
  if (!alive()) return;
  const params = new URLSearchParams(location.search);
  let colorId = p.colors.some((c) => String(c.id) === params.get('color')) ? Number(params.get('color')) : firstInStockColor(p);
  let size = p.sizes.length === 1 ? p.sizes[0] : null;
  // «على العارض» مباشرة عند القدوم من المعرض (?view=model) إن وُجدت صورة ملبوسة لهذا اللون
  let view = params.get('view') === 'model' && mediaFor(p, colorId, 'model') ? 'model' : 'alone', qty = 1, activeMedia = null;
  document.title = `${p.name} — ${t('نَسَق')}`;

  main.innerHTML = `
    <section class="wrap">
      <nav class="small muted" style="padding-top:1.2rem" aria-label="${t('مسار التصفح')}"><a href="/" data-link>${t('الرئيسية')}</a> / <a href="/shop/${esc(p.category)}" data-link>${CAT[p.category]}</a> / <span>${esc(p.name)}</span></nav>
      <div class="pdp">
        <div class="gallery">
          <div class="g-main" id="gMain" data-fit="contain" role="button" tabindex="0" aria-label="${t('تكبير الصورة')}">
            <div class="tags" id="gTags"></div>
            <img id="gImg" alt="" width="1000" height="1250" fetchpriority="high">
            <button type="button" class="orig-inset" id="gOrig" hidden aria-label="${t('عرض الصورة الأصلية للقطعة')}"></button>
            <div class="view-toggle" role="group" aria-label="${t('طريقة العرض')}">
              <button type="button" data-view="alone" aria-pressed="${view === 'alone'}">${t('القطعة وحدها')}</button>
              <button type="button" data-view="model" aria-pressed="${view === 'model'}">${esc(wornLabel(p))}</button>
            </div>
          </div>
          <div class="thumbs" id="thumbs" role="group" aria-label="${t('صور المنتج')}" hidden></div>
          ${p.model3d_url ? ('<button class="btn ghost block" id="open3d" style="margin-top:.8rem" type="button">' + t('استعراض ثلاثي الأبعاد — اسحب للتدوير') + '</button>') : ''}
        </div>
        <div class="pdp-info">
         <div class="buy-box">
          <p class="eyebrow">${CAT[p.category]}${p.code ? ` · <span dir="ltr">${esc(p.code)}</span>` : ''}</p>
          <h1>${esc(p.name)}</h1>
          <p class="muted pdp-sub">${esc(p.subtitle || '')}</p>
          <div class="price" id="price"></div>
          <div class="opt"><div class="opt-head"><span>${t('اللون:')} <span id="colorName"></span></span></div><div id="swatches"></div></div>
          <div class="opt" id="sizeBlock" ${p.sizes.length === 1 && p.sizes[0] === 'مقاس واحد' ? 'hidden' : ''}><div class="opt-head"><span>${t('المقاس')}</span><a href="#guide" class="small link-btn" id="guideLink">${t('دليل المقاسات')}</a></div><div id="sizes"></div></div>
          <div class="stock-line" id="stock" aria-live="polite"></div>
          <div class="row" style="margin-top:1.2rem">
            <div class="qty" role="group" aria-label="${t('الكمية')}"><button type="button" id="qMinus" aria-label="${t('إنقاص')}">−</button><span id="qVal">1</span><button type="button" id="qPlus" aria-label="${t('زيادة')}">+</button></div>
            <button class="btn" id="add" style="flex:1">${t('أضف إلى السلة')}</button>
          </div>
          <ul class="buy-perks">
            <li><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>${t('يُشحن خلال يوم عمل')}</li>
            <li><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>${t('استبدال خلال ١٤ يومًا')}</li>
          </ul>
         </div>
        </div>
        <div class="pdp-details">
            <details class="acc" open><summary>${t('الوصف')}</summary><div class="prose" style="margin-top:.6rem">${richText(p.description)}</div></details>
            ${p.size_guide ? `<details class="acc" id="guide"><summary>${t('دليل المقاسات')}</summary><div class="prose" style="margin-top:.6rem">${richText(p.size_guide)}</div></details>` : ''}
            <details class="acc"><summary>${t('الشحن والاستبدال')}</summary><p style="margin-top:.6rem">${t('يُشحن خلال يوم عمل. استبدال واسترجاع خلال ١٤ يومًا.')} <a href="/pages/returns" data-link>${t('التفاصيل')}</a></p></details>
        </div>
      </div>
      <div id="lookSec"></div>
      <div class="section-head"><div><p class="eyebrow">${t('من القسم نفسه')}</p><h2>${t('منتجات مشابهة')}</h2></div><a class="btn ghost sm" href="/shop/${esc(p.category)}" data-link>${t('كل {cat}', { cat: CAT[p.category] })}</a></div>
      <div id="related"></div>
    </section>
    <div class="buy-bar" id="buyBar" aria-hidden="true">
      <div class="bb-info"><b>${esc(p.name)}</b><span class="price" id="bbPrice"></span></div>
      <button class="btn" type="button" id="bbAdd" tabindex="-1">${t('أضف إلى السلة')}</button>
    </div>`;

  const $ = (s) => main.querySelector(s);
  const img = $('#gImg');
  if (window.naseqHeroVT) { window.naseqHeroVT = false; img.style.setProperty('view-transition-name', 'product-hero'); } // يكمل انتقال صورة البطاقة
  // شريط المصغّرات: كل صور المنتج، صور اللون المختار أولًا
  const allMedia = () => [...(p.media || [])].sort((a, b) => (b.color_id === colorId) - (a.color_id === colorId) || (a.color_id ?? 0) - (b.color_id ?? 0) || (a.sort ?? 0) - (b.sort ?? 0));
  // ملاءمة الصورة: القطع المفرّغة (الأحذية والحقائب والإكسسوارات) تُعرض كاملة، وصور الملابس الفوتوغرافية تملأ الإطار
  const fitFor = (m) => (p.category === 'clothing' && (m?.kind === 'ai' || m?.kind === 'photo') ? 'cover' : 'contain');
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let swapN = 0;
  // تبديل ناعم: تلاشٍ قصير للخارج، ثم الصورة الجديدة بعد فك ترميزها، ثم تلاشٍ للداخل
  function showMedia(m, animate = true) {
    if (!m) return;
    activeMedia = m;
    const src = safeUrl(m.url_lg);
    const gm = $('#gMain');
    // صور متجاوبة: النسخة الصغيرة (520px) تكفي للقطع المفرّغة على الجوال، والكبيرة للشاشات الأعرض والكثافة العالية
    const sm = safeUrl(m.url_sm), fit = fitFor(m);
    const apply = () => {
      gm.dataset.kind = m.kind || 'drawing'; gm.dataset.fit = fit;
      if (sm && m.width) { img.srcset = `${sm} 520w, ${src} ${m.width}w`; img.sizes = fit === 'contain' ? '(max-width: 860px) 74vw, 42vw' : '(max-width: 860px) 92vw, 52vw'; } else { img.removeAttribute('srcset'); img.removeAttribute('sizes'); }
      img.src = src; img.alt = m.alt || p.name;
    };
    const n = ++swapN;
    if (!animate || !img.getAttribute('src') || img.getAttribute('src') === src || reduce() || !img.animate) { img.getAnimations?.().forEach((a) => a.cancel()); apply(); return; }
    const pre = new Image(); pre.src = src;
    const out = img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
    Promise.all([out.finished.catch(() => {}), (pre.decode ? pre.decode() : Promise.resolve()).catch(() => {})]).then(() => {
      if (n !== swapN) return;
      apply();
      img.getAnimations().forEach((a) => a.cancel()); // أي تلاشٍ سابق لم يكتمل (ضغطات متتالية)
      img.animate([{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22,.61,.36,1)' });
    });
  }
  function paintThumbs(currentId) {
    const ms = allMedia();
    const th = $('#thumbs');
    th.hidden = ms.length < 2;
    th.innerHTML = ms.length < 2 ? '' : ms.map((x) => `<button type="button" data-mid="${x.id}" data-fit="${fitFor(x)}" aria-pressed="${x.id === currentId}" aria-label="${esc(x.alt || t('صورة'))}">${picture(x, { alt: '' })}</button>`).join('');
  }
  function paintGallery(swap = true) {
    const preferred = mediaFor(p, colorId, view) || mediaFor(p, colorId, 'alone');
    showMedia(preferred, swap);
    main.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    const hasWorn = !!mediaFor(p, colorId, 'model');
    main.querySelector('.view-toggle').hidden = !hasWorn;
    $('#gTags').innerHTML = preferred?.illustrative ? `<span class="badge illus">${preferred.kind === 'ai' ? t('صورة توضيحية (مولّدة)') : t('صورة توضيحية')}</span>` : '';
    const orig = originalOf(p, preferred);
    $('#gOrig').hidden = !orig;
    if (orig) $('#gOrig').innerHTML = `<img src="${safeUrl(orig.url_sm)}" alt="" width="200" height="250"><span>${t('الصورة الأصلية')}</span>`;
    paintThumbs(preferred?.id);
  }
  function paintOptions() {
    const c = p.colors.find((x) => x.id === colorId);
    $('#colorName').textContent = c?.name || '';
    $('#swatches').innerHTML = swatchesHtml(p, colorId);
    $('#sizes').innerHTML = sizesHtml(p, colorId, size);
    $('#price').innerHTML = `${money(c?.price ?? p.price)}${p.compare_price ? `<s>${money(p.compare_price)}</s>` : ''}`;
    $('#bbPrice').innerHTML = money(c?.price ?? p.price);
    const v = size ? variantFor(p, colorId, size) : null;
    const st = $('#stock');
    const colorStock = p.variants.filter((x) => x.color_id === colorId).reduce((s, x) => s + x.stock, 0);
    if (!colorStock) { st.className = 'stock-line out'; st.textContent = t('هذا اللون نفد من المخزون.'); }
    else if (!v) { st.className = 'stock-line muted'; st.textContent = p.sizes.length > 1 ? t('اختر المقاس لمعرفة التوفر.') : ''; }
    else if (v.stock < 1) { st.className = 'stock-line out'; st.textContent = t('هذا المقاس نفد.'); }
    else if (v.stock <= 3) { st.className = 'stock-line low'; st.textContent = t('متبقٍ {n} فقط — اطلبه الآن.', { n: v.stock }); }
    else { st.className = 'stock-line'; st.textContent = t('متوفر ويُشحن خلال يوم عمل.'); }
    $('#add').disabled = !colorStock || (v && v.stock < 1);
    if (v) qty = Math.min(qty, Math.max(1, v.stock));
    $('#qVal').textContent = qty;
  }
  main.addEventListener('click', async (e) => {
    const tv = e.target;
    if (tv.closest('#gOrig')) { e.stopPropagation(); view = 'alone'; paintGallery(); return; }
    const vb = tv.closest('[data-view]');
    if (vb) { e.stopPropagation(); view = vb.dataset.view; paintGallery(); return; }
    const th = tv.closest('[data-mid]');
    if (th) {
      const mm = p.media.find((x) => x.id === Number(th.dataset.mid));
      if (!mm) return;
      view = mm.role === 'model' ? 'model' : 'alone';
      // صورة من لون آخر: تختار ذلك اللون كما لو ضُغط مربع اللون
      if (mm.color_id && mm.color_id !== colorId) { colorId = mm.color_id; if (size && !(variantFor(p, colorId, size)?.stock > 0) && p.sizes.length > 1) size = null; history.replaceState({}, '', `?color=${colorId}${view === 'model' ? '&view=model' : ''}`); closeViewer($('#gMain')); paintGallery(); paintOptions(); }
      showMedia(mm);
      main.querySelectorAll('[data-mid]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mid === String(mm.id))));
      main.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
      $('#gTags').innerHTML = mm.illustrative ? `<span class="badge illus">${mm.kind === 'ai' ? t('صورة توضيحية (مولّدة)') : t('صورة توضيحية')}</span>` : '';
      return;
    }
    const sw = tv.closest('.swatch');
    if (sw) { colorId = Number(sw.dataset.color); if (size && !(variantFor(p, colorId, size)?.stock > 0) && p.sizes.length > 1) size = null; history.replaceState({}, '', `?color=${colorId}${view === 'model' ? '&view=model' : ''}`); closeViewer($('#gMain')); paintGallery(); paintOptions(); return; }
    const sz = tv.closest('.size');
    if (sz && !sz.disabled) { size = sz.dataset.size; paintOptions(); return; }
    if (tv.closest('#qMinus')) { qty = Math.max(1, qty - 1); $('#qVal').textContent = qty; return; }
    if (tv.closest('#qPlus')) { const v = size && variantFor(p, colorId, size); qty = Math.min(v ? v.stock : 10, 10, qty + 1); $('#qVal').textContent = qty; return; }
    if (tv.closest('#add')) { addToCartFromProduct(p, colorId, size, qty); return; }
    if (tv.closest('#bbAdd')) { const sb = $('#sizeBlock'); if (!size && p.sizes.length > 1) { sb.scrollIntoView({ behavior: 'smooth', block: 'center' }); } $('#add').click(); return; }
    if (tv.closest('#guideLink')) { e.preventDefault(); const d = $('#guide'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); } return; }
    if (tv.closest('#open3d')) { await openViewer($('#gMain'), p); return; }
    if (tv.closest('#gMain') && !tv.closest('.viewer3d-host')) openLightbox(activeMedia);
  });
  $('#gMain').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'gMain') { e.preventDefault(); openLightbox(activeMedia); } });
  paintGallery(false); paintOptions();
  import('./look.js').then((m) => m.mountLook($('#lookSec'), p, () => ({ colorId, size }), alive)).catch(() => {});
  // شريط الشراء السفلي على الجوال: يظهر حين يخرج زر الإضافة من الشاشة
  const bar = $('#buyBar');
  let raf = 0;
  const paintBar = () => { raf = 0; const show = $('#add').getBoundingClientRect().bottom < 0; if (show === bar.classList.contains('show')) return; bar.classList.toggle('show', show); bar.setAttribute('aria-hidden', String(!show)); $('#bbAdd').tabIndex = show ? 0 : -1; $('#bbAdd').disabled = $('#add').disabled; };
  const onScroll = () => { if (!main.isConnected) { removeEventListener('scroll', onScroll); return; } if (!raf) raf = requestAnimationFrame(paintBar); };
  addEventListener('scroll', onScroll, { passive: true });

  api(`/api/products?category=${p.category}&limit=5`).then((r) => {
    if (!alive()) return;
    const rel = r.items.filter((x) => x.id !== p.id).slice(0, 4);
    $('#related').innerHTML = rel.length ? `<div class="grid">${rel.map(productCard).join('')}</div>` : '';
  }).catch(() => {});
}

function openLightbox(m) {
  if (!m) return;
  const lb = document.createElement('div');
  lb.className = 'lightbox'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-label', t('صورة مكبّرة')); lb.tabIndex = -1;
  lb.innerHTML = `${picture(m, { sizes: 'lg', eager: true })}<button class="btn light sm" style="position:absolute;top:1rem;inset-inline-end:1rem">${t('إغلاق')}</button>`;
  const close = () => { lb.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => e.key === 'Escape' && close();
  lb.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.appendChild(lb); lb.focus();
}
