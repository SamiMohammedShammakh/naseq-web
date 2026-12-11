import { trackingUrl } from '../../shared/carriers.js';
import { state, api, esc, money, safeUrl, cart, toast, bindPhoneInput, phoneCountry, fxActive, fxCurrency, formatIn } from '../core.js';
import { t, pieces, dateLocale } from '../../shared/i18n.js';

const navigate = (h, o) => window.naseqNavigate(h, o);
// مؤشر خطوات الشراء (عرض فقط): 1 السلة، 2 البيانات والدفع، 3 التأكيد
const STEPS = [t('السلة'), t('البيانات والشحن'), t('الدفع'), t('التأكيد')];
const stepsHtml = (at) => `<ol class="steps" aria-label="${t('خطوات الطلب')}">${STEPS.map((tv, i) => `<li class="${i < at ? 'done' : i === at ? 'current' : ''}" ${i === at ? 'aria-current="step"' : ''}><span class="st-dot num">${i < at ? '✓' : i + 1}</span><span class="st-label">${tv}</span></li>`).join('')}</ol>`;
const ZONE_KEY = 'naseq_zone';

function linesHtml(lines, editable, { official = false } = {}) {
  return lines.map((l) => `
    <div class="cart-line">
      <img src="${safeUrl(l.image) || '/brand/mark.svg'}" alt="" width="96" height="120" loading="lazy">
      <div>
        <h3>${l.slug ? `<a href="/p/${esc(l.slug)}" data-link>${esc(l.name)}</a>` : esc(l.name || t('منتج غير متاح'))}</h3>
        <div class="muted small">${esc(l.color || '')}${l.size && l.size !== 'مقاس واحد' ? ` · ${t('المقاس {size}', { size: esc(l.size) })}` : ''}</div>
        ${l.unavailable ? `<div class="warn">${l.available ? t('المتوفر {n} فقط — عدّل الكمية', { n: l.available }) : t('نفد من المخزون — احذفه للمتابعة')}</div>` : ''}
        ${editable ? `<div class="row" style="margin-top:.5rem"><div class="qty" role="group" aria-label="${t('الكمية')}"><button type="button" data-dec="${l.variant_id}" aria-label="${t('إنقاص')}">−</button><span>${l.qty}</span><button type="button" data-inc="${l.variant_id}" aria-label="${t('زيادة')}">+</button></div><button class="link-btn small" data-del="${l.variant_id}">${t('حذف')}</button></div>` : `<div class="small muted">${t('الكمية:')} ${l.qty}</div>`}
      </div>
      <div class="price">${l.line_total != null ? money(l.line_total, { official }) : ''}</div>
    </div>`).join('');
}
// المبلغ الرسمي بالليرة بخانتين (3.299,00 ₺) لإشعار المحاسبة
const officialTry = (minor) => formatIn('TRY', minor, { approx: false });
const summaryHtml = (qt, { official = false } = {}) => {
  const m = (x) => money(x, { official });
  return `
  <div class="sum-row"><span>${t('المجموع الفرعي')}</span><span>${m(qt.subtotal)}</span></div>
  <div class="sum-row"><span>${t('الشحن')}${qt.zone ? ` (${esc(qt.zone.name)})` : ''}</span><span>${qt.zone ? (qt.shipping ? m(qt.shipping) : t('مجاني')) : t('اختر المنطقة')}</span></div>
  <div class="sum-row total"><span>${t('الإجمالي')}</span><span>${m(qt.total)}</span></div>
  ${!official && fxActive() ? `<div class="sum-row official"><span>${t('يُحاسَب بالليرة التركية')}</span><span>${officialTry(qt.total)}</span></div>` : ''}`;
};
// عند عملة عرض غير الليرة: تنبيه واضح بأن السعر تقريبي والمحاسبة بالليرة
const fxNotice = (qt) => (fxActive() ? `<div class="fx-notice" role="note"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 8v5M12 16.5v.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><p>${t('السعر المعروض تقريبي. يُحاسَب طلبك بالليرة التركية:')} <b class="fx-official">${officialTry(qt.total)}</b></p></div>` : '');

export async function getQuote(zone) {
  const items = cart.read().map(({ variant_id, qty }) => ({ variant_id, qty }));
  if (!items.length) return null;
  return api('/api/cart/quote', { method: 'POST', body: { items, zone_id: zone } });
}

export async function cartView(m, q, main, alive) {
  main.innerHTML = ('<section class="wrap"><div class="page-head"><h1>' + t('السلة') + '</h1></div><div class="skeleton" style="height:240px"></div></section>');
  let zone = sessionStorage.getItem(ZONE_KEY) || state.settings.shipping?.zones?.[0]?.id || '';
  async function paint() {
    const qt = await getQuote(zone);
    if (!alive()) return;
    if (!qt) { main.innerHTML = ('<section class="wrap empty"><h1>' + t('سلتك فارغة') + '</h1><p>' + t('ابدأ من أحد الأقسام.') + '</p><div class="row" style="justify-content:center"><a class="btn" href="/c/clothing" data-link>' + t('الملابس') + '</a><a class="btn ghost" href="/c/shoes" data-link>' + t('الأحذية') + '</a><a class="btn ghost" href="/c/accessories" data-link>' + t('الإكسسوارات') + '</a></div></section>'); return; }
    const blocked = qt.lines.some((l) => l.unavailable);
    main.innerHTML = `
      <section class="wrap">
        ${stepsHtml(0)}
        <div class="page-head"><h1>${t('السلة')}</h1><p class="muted">${pieces(cart.count())}</p></div>
        <div class="cart-layout">
          <div>${linesHtml(qt.lines, true)}</div>
          <aside class="card summary">
            <div class="field" style="margin-bottom:1rem"><label for="zone">${t('منطقة الشحن')}</label><select class="select" id="zone">${qt.zones.map((z) => `<option value="${esc(z.id)}" ${z.id === zone ? 'selected' : ''}>${esc(z.name)} — ${esc(z.eta || '')}</option>`).join('')}</select></div>
            ${summaryHtml(qt)}
            ${qt.zone?.free_over && qt.subtotal < qt.zone.free_over ? `<p class="small muted">${t('أضف {amount} للحصول على شحن مجاني.', { amount: money(qt.zone.free_over - qt.subtotal) })}</p>` : ''}
            <a class="btn block" href="/checkout" data-link style="margin-top:1rem" ${blocked ? 'aria-disabled="true" tabindex="-1"' : ''}>${t('إتمام الطلب')}</a>
            ${blocked ? ('<p class="error-msg small">' + t('عدّل المنتجات غير المتوفرة للمتابعة.') + '</p>') : ''}
            <a class="btn ghost block" href="/shop" data-link style="margin-top:.6rem">${t('متابعة التسوق')}</a>
          </aside>
        </div>
      </section>`;
    main.querySelector('#zone').addEventListener('change', (e) => { zone = e.target.value; sessionStorage.setItem(ZONE_KEY, zone); paint(); });
  }
  main.onclick = (e) => {
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]'), del = e.target.closest('[data-del]');
    const id = Number((inc || dec || del)?.dataset.inc || (inc || dec || del)?.dataset.dec || (inc || dec || del)?.dataset.del);
    if (!id) return;
    const it = cart.read().find((i) => i.variant_id === id);
    if (!it) return;
    cart.set(id, del ? 0 : Math.min(10, Math.max(0, it.qty + (inc ? 1 : -1))));
    paint();
  };
  await paint();
}

/* ───── إتمام الطلب: منع التكرار بمفتاح ثابت لكل محاولة ───── */
const IDEM_KEY = 'naseq_checkout_key';
const idemKey = () => { let k = sessionStorage.getItem(IDEM_KEY); if (!k) { k = crypto.randomUUID().replace(/-/g, '') + Date.now().toString(36); sessionStorage.setItem(IDEM_KEY, k); } return k; };

export async function checkoutView(m, q, main, alive) {
  main.onclick = null;
  let zone = sessionStorage.getItem(ZONE_KEY) || state.settings.shipping?.zones?.[0]?.id || '';
  const qt = await getQuote(zone);
  if (!alive()) return;
  if (!qt) return navigate('/cart', { replace: true });
  const u = state.user || {};
  const pay = state.settings.payments || {};
  main.innerHTML = `
    <section class="wrap">
      ${stepsHtml(1)}
      <div class="page-head"><h1>${t('إتمام الطلب')}</h1>${!u.email ? ('<p class="muted">' + t('تشتري كضيف.') + ' <a href="/login?next=/checkout" data-link>' + t('سجّل الدخول') + '</a> ' + t('لمتابعة طلباتك من حسابك.') + '</p>') : `<p class="muted">${t('مسجّل باسم {email}', { email: esc(u.email) })}</p>`}</div>
      <div class="cart-layout">
        <form class="checkout-form" id="co" novalidate>
          <fieldset><legend>${t('بيانات التواصل')}</legend>
            <div class="grid-2">
              <div class="field"><label for="name">${t('الاسم الكامل')}</label><input class="input" id="name" name="name" required minlength="2" maxlength="80" autocomplete="name" value="${esc(u.name || '')}"></div>
              <div class="field"><label for="phone">${t('رقم الجوال')}</label><input class="input" id="phone" name="phone" required inputmode="tel" autocomplete="tel" dir="ltr" maxlength="24" value="${esc(u.phone || '')}" aria-describedby="phoneHint">${phoneCountry() === 'TR' ? ('<span class="hint" id="phoneHint">' + t('جوال تركي يبدأ بـ') + ' ‎+90 5‎</span>') : '<span id="phoneHint" hidden></span>'}</div>
            </div>
            <div class="field"><label for="email">${t('البريد الإلكتروني')}</label><input class="input" id="email" name="email" type="email" required autocomplete="email" dir="ltr" maxlength="160" value="${esc(u.email || '')}"><span class="hint">${t('نرسل لك رابط متابعة الطلب عليه.')}</span></div>
          </fieldset>
          <fieldset><legend>${t('عنوان الشحن')}</legend>
            <div class="field"><label for="zone">${t('منطقة الشحن')}</label><select class="select" id="zone" name="zone_id">${qt.zones.map((z) => `<option value="${esc(z.id)}" ${z.id === zone ? 'selected' : ''}>${esc(z.name)}</option>`).join('')}</select></div>
            <div class="grid-2">
              <div class="field"><label for="city">${phoneCountry() === 'TR' ? t('المدينة (İl)') : t('المدينة')}</label><input class="input" id="city" name="city" required maxlength="60" autocomplete="address-level2"></div>
              <div class="field"><label for="district">${phoneCountry() === 'TR' ? t('المنطقة / الحي (İlçe / Mahalle)') : t('الحي')}</label><input class="input" id="district" name="district" required maxlength="80"></div>
            </div>
            <div class="field"><label for="street">${t('الشارع ورقم المبنى')}</label><input class="input" id="street" name="street" required maxlength="160" autocomplete="street-address"></div>
            <div class="field"><label for="notes">${t('ملاحظات للمندوب (اختياري)')}</label><input class="input" id="notes" name="notes" maxlength="200"></div>
          </fieldset>
          <fieldset><legend>${t('طريقة الدفع')}</legend>
            <div class="pay-opts">
              ${pay.test ? ('<label class="pay-opt"><input type="radio" name="payment_method" value="test" checked> <span><b>' + t('بطاقة (دفع تجريبي)') + '</b><br><span class="small muted">' + t('صفحة دفع تجريبية تحاكي مزوّد الدفع — لا تُدخل بيانات بطاقة حقيقية') + '</span></span></label>') : ''}
              ${pay.cod ? `<label class="pay-opt"><input type="radio" name="payment_method" value="cod" ${!pay.test ? 'checked' : ''}> <span><b>${t('الدفع عند الاستلام')}</b><br><span class="small muted">${t('ادفع نقدًا أو بالشبكة عند وصول الطلب')}</span></span></label>` : ''}
              ${!pay.test && !pay.cod ? ('<p class="error-msg">' + t('لا توجد طريقة دفع مفعّلة حاليًا. تواصل مع المتجر.') + '</p>') : ''}
            </div>
          </fieldset>
          <p class="error-msg" id="coErr" role="alert"></p>
        </form>
        <aside class="card summary">
          <h3>${t('ملخص الطلب')}</h3>
          <div id="coLines">${linesHtml(qt.lines, false)}</div>
          <div id="coSum">${summaryHtml(qt)}${fxNotice(qt)}</div>
          <button class="btn block" id="placeOrder" form="co" type="submit" style="margin-top:1rem" ${!pay.test && !pay.cod ? 'disabled' : ''}>${t('تأكيد الطلب')}</button>
          <p class="small muted" style="margin-top:.8rem">${t('يُعاد احتساب الأسعار والمخزون على الخادم عند التأكيد.')}</p>
        </aside>
      </div>
    </section>`;
  const form = main.querySelector('#co'), btn = main.querySelector('#placeOrder'), err = main.querySelector('#coErr');
  bindPhoneInput(form.phone);
  form.zone_id.addEventListener('change', async (e) => {
    zone = e.target.value; sessionStorage.setItem(ZONE_KEY, zone);
    const nq = await getQuote(zone); main.querySelector('#coSum').innerHTML = summaryHtml(nq) + fxNotice(nq);
  });
  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return; // منع الضغط المزدوج
    err.textContent = '';
    form.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    const bad = [...form.querySelectorAll('[required]')].filter((x) => !x.value.trim() || (x.type === 'email' && !x.checkValidity()));
    if (bad.length) { bad.forEach((x) => x.setAttribute('aria-invalid', 'true')); bad[0].focus(); err.textContent = t('أكمل الحقول المطلوبة بشكل صحيح.'); return; }
    busy = true; btn.disabled = true; btn.innerHTML = ('<span class="spinner"></span> ' + t('جارٍ تأكيد الطلب…'));
    const f = new FormData(form);
    const body = {
      name: f.get('name'), email: f.get('email'), phone: f.get('phone'), zone_id: f.get('zone_id'), payment_method: f.get('payment_method'),
      address: { city: f.get('city'), district: f.get('district'), street: f.get('street'), notes: f.get('notes') },
      items: cart.read().map(({ variant_id, qty }) => ({ variant_id, qty })),
      // للمراجعة فقط: العملة التي يتصفح بها العميل (السعر وقت الطلب يقرؤه الخادم بنفسه)
      display_currency: fxActive() ? state.displayCurrency : 'TRY',
    };
    try {
      const r = await api('/api/checkout', { method: 'POST', body, headers: { 'Idempotency-Key': idemKey() } });
      cart.clear(); sessionStorage.removeItem(IDEM_KEY);
      navigate(r.next, { replace: true });
    } catch (ex) {
      busy = false; btn.disabled = false; btn.textContent = t('تأكيد الطلب');
      err.textContent = ex.message;
      if (ex.data?.code === 'OUT_OF_STOCK' || ex.data?.code === 'IDEMPOTENCY_MISMATCH') {
        sessionStorage.removeItem(IDEM_KEY);
        const nq = await getQuote(zone);
        if (nq) { main.querySelector('#coLines').innerHTML = linesHtml(nq.lines, false); main.querySelector('#coSum').innerHTML = summaryHtml(nq) + fxNotice(nq); }
        toast(t('حدّث سلتك: بعض الكميات تغيّرت.'), 'err');
      }
    }
  });
}

/* ───── صفحة الدفع التجريبي (تحاكي صفحة المزوّد) ───── */
export async function payTestView(m, q, main, alive) {
  const intent = m[1];
  const p = await api(`/api/pay/test/${encodeURIComponent(intent)}`);
  if (!alive()) return;
  main.innerHTML = `
    <section class="wrap paybox">
      <div class="card stack">
        <span class="badge test-tag">${t('وضع الدفع التجريبي')}</span>
        <h1 style="font-size:1.5rem">${t('الدفع للطلب {number}', { number: esc(p.number) })}</h1>
        <div class="sum-row total"><span>${t('المبلغ')}</span><span>${money(p.amount, { official: true })}</span></div>
        <p class="small muted">${t('هذه الصفحة تحاكي صفحة مزوّد الدفع. اختر نتيجة لتجربة المسار: يُرسل الخادم إشعارًا موقّعًا يُتحقق منه قبل تحديث الطلب.')}</p>
        ${p.status !== 'pending' ? `<p class="badge">${t('تمت معالجة هذه العملية: {status}', { status: esc(p.status) })}</p><a class="btn block" href="/order/${esc(p.track_token)}" data-link>${t('عرض الطلب')}</a>` : `
        <button class="btn block" data-outcome="succeeded">${t('محاكاة دفع ناجح')}</button>
        <button class="btn ghost block" data-outcome="failed">${t('محاكاة رفض البطاقة')}</button>
        <button class="link-btn" data-outcome="cancelled">${t('إلغاء الدفع والعودة')}</button>`}
      </div>
    </section>`;
  main.onclick = async (e) => {
    const b = e.target.closest('[data-outcome]');
    if (!b) return;
    main.querySelectorAll('[data-outcome]').forEach((x) => (x.disabled = true));
    try {
      const r = await api(`/api/pay/test/${encodeURIComponent(intent)}`, { method: 'POST', body: { outcome: b.dataset.outcome } });
      toast(r.result === 'paid' ? t('تم الدفع بنجاح.') : r.result === 'failed' ? t('رُفضت عملية الدفع وأُعيد المخزون.') : t('أُلغيت عملية الدفع.'), r.result === 'paid' ? '' : 'err');
      main.onclick = null;
      navigate(r.next, { replace: true });
    } catch (ex) { toast(ex.message, 'err'); main.querySelectorAll('[data-outcome]').forEach((x) => (x.disabled = false)); }
  };
}

/* ───── صفحة الطلب (تأكيد + تتبع) ───── */
export async function orderView(m, q, main, alive) {
  main.onclick = null;
  const o = await api(`/api/orders/track/${encodeURIComponent(m[1])}`);
  if (!alive()) return;
  main.innerHTML = (o.status === 'cancelled' ? '' : `<div class="wrap steps-wrap">${stepsHtml(o.status === 'pending_payment' ? 2 : 4)}</div>`) + orderHtml(o, { trackLink: location.href });
}
export function orderHtml(o, { trackLink } = {}) {
  const steps = [['confirmed', t('تم التأكيد')], ['processing', t('قيد التجهيز')], ['shipped', t('تم الشحن')], ['delivered', t('تم التسليم')]];
  const rank = { pending_payment: -1, confirmed: 0, processing: 1, shipped: 2, delivered: 3, cancelled: -2 }[o.status];
  const head = o.status === 'cancelled' ? (o.payment_status === 'failed' ? t('لم يكتمل الدفع وأُلغي الطلب') : t('أُلغي الطلب')) : o.status === 'pending_payment' ? t('بانتظار إتمام الدفع') : t('شكرًا لك! تم استلام طلبك');
  return `
    <section class="wrap" style="max-width:900px">
      <div class="page-head"><span class="badge ${o.status === 'cancelled' ? 'err' : o.status === 'delivered' ? 'ok' : ''}">${esc(o.status_label)}</span><h1 style="margin-top:.6rem">${head}</h1><p class="muted">${t('رقم الطلب')} <b class="num">${esc(o.number)}</b> · ${esc(new Date(o.created_at.replace(' ', 'T') + 'Z').toLocaleDateString(dateLocale(), { dateStyle: 'long' }))}</p></div>
      ${rank >= 0 ? `<ol class="timeline">${steps.map((s, i) => `<li class="${i <= rank ? 'done' : ''}">${s[1]}</li>`).join('')}</ol>` : ''}
      ${o.tracking_number ? `<div class="card" style="margin-bottom:1rem"><b>${t('شركة الشحن:')}</b> ${esc(o.carrier || '—')} · <b>${t('رقم التتبع:')}</b> <bdi class="num">${esc(o.tracking_number)}</bdi>${trackingUrl(o.carrier, o.tracking_number) ? ` · <a href="${esc(trackingUrl(o.carrier, o.tracking_number))}" target="_blank" rel="noopener noreferrer">${t('تتبّع الشحنة')}</a>` : ''}</div>` : ''}
      <div class="cart-layout">
        <div class="card">${linesHtml(o.items.map((i) => ({ ...i, line_total: i.unit_price * i.qty })), false, { official: true })}</div>
        <aside class="card">
          ${summaryHtml({ subtotal: o.subtotal, shipping: o.shipping, total: o.total, zone: { name: '' } }, { official: true }).replace(' ()', '')}
          ${o.display_currency && o.display_currency !== o.currency && o.display_total != null ? `<p class="small muted">${t('كنت تتصفح بـ{cur}:', { cur: esc(fxCurrency(o.display_currency)?.name || o.display_currency) })} ${formatIn(o.display_currency, o.display_total)} — ${t('للمعلومة فقط، والمبلغ المحاسَب بالليرة أعلاه.')}</p>` : ''}
          <p class="small" style="margin-top:1rem"><b>${t('الدفع:')}</b> ${o.payment_method === 'cod' ? t('عند الاستلام') : t('بطاقة')} — ${esc(o.payment_label)}</p>
          <p class="small"><b>${t('التوصيل إلى:')}</b> ${esc(o.name)}${t('،')} ${esc(o.address.city)} — ${esc(o.address.district)}${t('،')} ${esc(o.address.street)}</p>
          ${trackLink ? ('<p class="small muted">' + t('احفظ رابط هذه الصفحة لمتابعة طلبك. الرابط خاص بك فلا تشاركه.') + '</p>') : ''}
        </aside>
      </div>
      <div class="row" style="margin-top:1.5rem"><a class="btn" href="/" data-link>${t('متابعة التسوق')}</a><a class="btn ghost" href="/account" data-link>${t('طلباتي')}</a></div>
    </section>`;
}
