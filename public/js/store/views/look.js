// نَسَق — «أكمل الإطلالة»: طقم كامل بضغطة. يُحمَّل كسولًا من صفحة المنتج، ولا يغيّر السلة ولا التسعير:
// يضيف عبر cart.add كما يفعل زر الإضافة العادي، والخادم يسعّر ويتحقق من المخزون عند الطلب كالمعتاد.
import { api, esc, money, picture, mediaFor, cart, variantFor, toast } from '../core.js';
import { pickLook, lookTotal } from './look-logic.js';
import { t, pieces } from '../../shared/i18n.js';

const CAT = { clothing: t('ملابس'), shoes: t('أحذية'), accessories: t('إكسسوارات') };

export async function mountLook(host, p, getCtx, alive) {
  if (!host) return;
  let items;
  try { items = (await api('/api/products?limit=24')).items; } catch { return; }
  if (!alive() || !host.isConnected) return;

  let lines = [];          // القطع المقترحة مع تفاصيلها
  let token = 0;

  async function build() {
    const mine = ++token;
    const ctx = getCtx();
    const ref = p.colors.find((c) => c.id === ctx.colorId)?.hex;
    const picks = pickLook(p, ref, items);
    // تفاصيل كل قطعة (المتغيرات والمخزون) تُجلب مرة واحدة
    const details = await Promise.all(picks.map((k) => api(`/api/products/${encodeURIComponent(k.item.slug)}`).catch(() => null)));
    if (mine !== token || !alive() || !host.isConnected) return;
    lines = picks.map((k, i) => ({ pick: k, d: details[i], size: null, on: true })).filter((l) => l.d);
    paint();
  }

  const sizesFor = (l) => [...new Set(l.d.variants.filter((v) => v.color_id === l.pick.color.id && v.stock > 0).map((v) => v.size))];
  const priceOf = (l) => l.pick.color.price ?? l.d.price;

  function paint() {
    if (!lines.length) { host.innerHTML = ''; return; }
    const ctx = getCtx();
    const me = p.colors.find((c) => c.id === ctx.colorId) || p.colors[0];
    // قطعة واحدة بمقاس واحد تُحدَّد تلقائيًا
    lines.forEach((l) => { const s = sizesFor(l); if (l.size && !s.includes(l.size)) l.size = null; if (!l.size && s.length === 1) l.size = s[0]; });
    const myPrice = me?.price ?? p.price;
    const total = lookTotal([{ price: myPrice }, ...lines.filter((l) => l.on).map((l) => ({ price: priceOf(l) }))]);
    const count = 1 + lines.filter((l) => l.on).length;
    host.innerHTML = `
      <section class="kit" aria-labelledby="lookTitle">
        <div class="section-head"><div><p class="eyebrow">${t('تنسيق جاهز')}</p><h2 id="lookTitle">${t('أكمل الإطلالة')}</h2></div></div>
        <div class="kit-grid">
          <article class="kit-item kit-me">
            <div class="kit-img">${picture(mediaFor(p, me?.id, 'alone') || p.image, { alt: p.name })}</div>
            <div class="kit-body"><span class="kit-cat">${t('هذه القطعة')}</span><b>${esc(p.name)}</b>
              <span class="kit-meta"><i class="dot" style="background:${esc(me?.hex || '#999')}"></i>${esc(me?.name || '')}${ctx.size ? ` · ${esc(ctx.size)}` : ''}</span>
              <span class="kit-price">${money(myPrice)}</span></div>
          </article>
          ${lines.map((l, i) => {
            const sizes = sizesFor(l), single = sizes.length === 1 && sizes[0] === 'مقاس واحد';
            return `<article class="kit-item ${l.on ? '' : 'off'}" data-i="${i}">
              <label class="kit-check"><input type="checkbox" ${l.on ? 'checked' : ''} data-act="toggle" aria-label="${t('تضمين {name} في الإطلالة', { name: esc(l.d.name) })}"><span aria-hidden="true"></span></label>
              <a class="kit-img" href="/p/${esc(l.d.slug)}?color=${l.pick.color.id}" data-link>${picture(mediaFor(l.d, l.pick.color.id, 'alone') || l.d.image, { alt: l.d.name })}</a>
              <div class="kit-body"><span class="kit-cat">${CAT[l.d.category] || ''}</span><b>${esc(l.d.name)}</b>
                <span class="kit-meta"><i class="dot" style="background:${esc(l.pick.color.hex)}"></i>${esc(l.pick.color.name)}</span>
                <span class="kit-price">${money(priceOf(l))}</span>
                ${single ? '' : `<select class="select kit-size${l.err ? ' err' : ''}" data-act="size" aria-label="${t('مقاس {name}', { name: esc(l.d.name) })}" ${l.on ? '' : 'disabled'}><option value="">${t('اختر المقاس')}</option>${sizes.map((s) => `<option value="${esc(s)}" ${l.size === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`}
              </div></article>`;
          }).join('')}
        </div>
        <div class="kit-bar">
          <div class="kit-total"><span class="muted small">${t('إجمالي الإطلالة')} (${pieces(count)})</span><b>${money(total)}</b></div>
          <button class="btn" type="button" data-act="add" ${lines.some((l) => l.on) ? '' : 'disabled'}>${t('أضف الإطلالة إلى السلة')}</button>
        </div>
      </section>`;
  }

  host.addEventListener('change', (e) => {
    const row = e.target.closest('.kit-item[data-i]'); if (!row) return;
    const l = lines[Number(row.dataset.i)];
    if (e.target.dataset.act === 'toggle') { l.on = e.target.checked; l.err = false; paint(); }
    else if (e.target.dataset.act === 'size') { l.size = e.target.value || null; l.err = false; paint(); }
  });
  host.addEventListener('click', (e) => {
    if (!e.target.closest('[data-act="add"]')) return;
    const ctx = getCtx();
    const need = p.sizes.length > 1 && !ctx.size;
    const wanted = lines.filter((l) => l.on);
    wanted.forEach((l) => { l.err = !l.size; });
    if (need || wanted.some((l) => l.err)) {
      paint();
      toast(need ? t('اختر مقاس هذه القطعة أولًا من أعلى الصفحة.') : t('اختر مقاس كل قطعة في الإطلالة.'), 'err');
      dispatchEvent(new Event('naseq:add-fail'));
      if (need) document.getElementById('sizeBlock')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      else host.querySelector('.kit-size.err')?.focus();
      return;
    }
    const mine = variantFor(p, ctx.colorId, ctx.size || p.sizes[0]);
    const chosen = wanted.map((l) => ({ l, v: variantFor(l.d, l.pick.color.id, l.size) }));
    if (!mine || mine.stock < 1 || chosen.some((c) => !c.v || c.v.stock < 1)) { toast(t('إحدى القطع نفد مقاسها. اختر مقاسًا آخر.'), 'err'); dispatchEvent(new Event('naseq:add-fail')); build(); return; }
    // الإضافة كلها أو لا شيء: تُتحقق كل القطع قبل لمس السلة
    cart.add(mine.id, 1, { name: p.name });
    chosen.forEach((c) => cart.add(c.v.id, 1, { name: c.l.d.name }));
    toast(t('أُضيفت الإطلالة ({n} قطع) إلى السلة.', { n: 1 + chosen.length }));
    dispatchEvent(new Event('naseq:added'));
  });
  // تغيّر لون القطعة الحالية أو مقاسها ← تحديث الاقتراح والملخص
  const sync = () => setTimeout(() => { if (!host.isConnected) return; const c = getCtx(); if (c.colorId !== build.lastColor) { build.lastColor = c.colorId; build(); } else paint(); }, 0);
  const root = host.closest('main') || document;
  const onRoot = (e) => { if (!host.isConnected) { root.removeEventListener('click', onRoot); return; } if (e.target.closest('.swatch, .size')) sync(); };
  root.addEventListener('click', onRoot);
  build.lastColor = getCtx().colorId;
  await build();
}
