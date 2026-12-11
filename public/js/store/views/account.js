import { trackingUrl } from '../../shared/carriers.js';
import { state, api, esc, money, toast, loadSession, bindPhoneInput } from '../core.js';
import { t, lang } from '../../shared/i18n.js';

const navigate = (h, o) => window.naseqNavigate(h, o);
const mailIco = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="#fff" stroke-width="1.7"/><path d="m4 7 8 6 8-6" fill="none" stroke="#fff" stroke-width="1.7"/></svg>';
const safeNext = (n) => (n && /^\/[A-Za-z0-9/_?=&.-]*$/.test(n) && !n.startsWith('//') ? n : '/account');

/* ═════════ الدخول/التسجيل بالبريد برمز من 6 أرقام — واجهة زجاجية ═════════
   البريد ← رمز يصل فعليًا ← (حساب جديد: الاسم والموافقة على الخصوصية) ← دخول. الأمان كله على الخادم. */
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export async function loginView(params, main) {
  main = main || document.getElementById('main');
  const next = safeNext(params?.get?.('next'));
  if (state.user) return navigate(next, { replace: true });
  let email = '', mode = params?.get?.('mode') === 'signup' ? 'signup' : 'login', name = '', consent = false, timers = [];
  const stop = () => { timers.forEach(clearInterval); timers = []; };
  main.innerHTML = '<section class="otp-scene"><div class="glass" id="glass"></div></section>';
  const glass = main.querySelector('#glass');
  const profileFields = () => `
    <div class="g-field"><label for="nm">${t('الاسم الكامل')}</label><input class="input" id="nm" autocomplete="name" maxlength="80" required value="${esc(name)}" placeholder="${t('الاسم كما يظهر في الطلبات')}"></div>
    <label class="g-consent"><input type="checkbox" id="kv" ${consent ? 'checked' : ''} required> <span>${t('أوافق على')} <a href="/pages/privacy" target="_blank" rel="noopener">${t('سياسة الخصوصية وحماية البيانات (KVKK)')}</a> ${t('وعلى استعمال بريدي لتسجيل الدخول ومتابعة الطلبات.')}</span></label>`;
  const readProfile = () => { name = (glass.querySelector('#nm')?.value || '').trim(); consent = !!glass.querySelector('#kv')?.checked; if (name.length < 2) return t('اكتب اسمك (حرفان على الأقل).'); if (!consent) return t('الموافقة على سياسة الخصوصية مطلوبة لإنشاء الحساب.'); return ''; };
  const ERR = { DAILY_LIMIT: null, MAIL_FAILED: null, MAIL_NOT_CONFIGURED: null, RATE_LIMIT: null }; // رسائل الخادم مفهومة كما هي

  function stepEmail(msg = '') {
    stop();
    glass.innerHTML = `
      <div class="g-ico">${mailIco}</div>
      <div class="g-tabs" role="tablist" aria-label="${t('نوع الدخول')}">
        <button type="button" role="tab" id="tLogin" aria-selected="${mode === 'login'}">${t('تسجيل الدخول')}</button>
        <button type="button" role="tab" id="tSignup" aria-selected="${mode === 'signup'}">${t('حساب جديد')}</button>
      </div>
      <h1>${mode === 'signup' ? t('أنشئ حسابك') : t('تسجيل الدخول')}</h1>
      <p class="muted">${mode === 'signup' ? t('أدخل بريدك واسمك، وسنرسل لك رمز تأكيد من 6 أرقام.') : t('أدخل بريدك وسنرسل لك رمز دخول من 6 أرقام. لا حاجة لكلمة مرور.')}</p>
      <form id="ef" novalidate class="g-form">
        <div class="g-field"><label for="em">${t('البريد الإلكتروني')}</label>
        <input class="input" id="em" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" required maxlength="160" placeholder="name@example.com" value="${esc(email)}"></div>
        ${mode === 'signup' ? profileFields() : ''}
        <p class="err" role="alert">${esc(msg)}</p>
        <button class="btn" type="submit">${mode === 'signup' ? t('أرسل رمز التأكيد') : t('أرسل الرمز')}</button>
      </form>`;
    glass.querySelector('#tLogin').onclick = () => { mode = 'login'; email = glass.querySelector('#em').value; stepEmail(); };
    glass.querySelector('#tSignup').onclick = () => { mode = 'signup'; email = glass.querySelector('#em').value; stepEmail(); };
    const f = glass.querySelector('#ef');
    glass.querySelector('#em').focus();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = glass.querySelector('.err');
      email = glass.querySelector('#em').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { errEl.textContent = t('اكتب بريدًا إلكترونيًا صحيحًا.'); return; }
      if (mode === 'signup') { const pe = readProfile(); if (pe) { errEl.textContent = pe; return; } }
      const b = f.querySelector('button[type=submit]'); b.disabled = true; b.innerHTML = ('<span class="spinner"></span> ' + t('جارٍ الإرسال…'));
      try { const r = await api('/api/auth/otp/request', { method: 'POST', body: { email, lang } }); stepCode(r); }
      catch (ex) {
        if (ex.data?.code === 'RESEND_COOLDOWN') return stepCode({ resend_after: ex.data.retry_after, expires_in: 600, max_attempts: 5, dev_mailbox: state.settings.env === 'demo', cooldown: true });
        b.disabled = false; b.textContent = mode === 'signup' ? t('أرسل رمز التأكيد') : t('أرسل الرمز'); errEl.textContent = ex.message;
      }
    });
  }

  function stepCode(r) {
    stop();
    glass.innerHTML = `
      <div class="g-ico">${mailIco}</div>
      <h1>${t('تحقّق من بريدك')}</h1>
      <p class="muted" id="sentTo">${r.cooldown ? t('أُرسل رمز قبل قليل إلى') : t('تم إرسال الكود إلى')}<br><span class="email-pill">${esc(email)}</span></p>
      <form id="cf" novalidate>
        <div class="otp-boxes" id="boxes" role="group" aria-label="${t('رمز التحقق من 6 أرقام')}">
          ${Array.from({ length: 6 }, (_, i) => `<input inputmode="numeric" autocomplete="${i === 0 ? 'one-time-code' : 'off'}" maxlength="${i === 0 ? 6 : 1}" pattern="[0-9]*" aria-label="${t('الرقم {n}', { n: i + 1 })}">`).join('')}
        </div>
        <div class="g-meta"><span id="exp" aria-live="off"></span><span id="tries" aria-live="polite"></span></div>
        <div id="prof" hidden></div>
        <p class="err" role="alert" id="cerr"></p>
        <button class="btn" id="verify" type="submit" disabled>${t('تحقّق')}</button>
      </form>
      <div class="row-small"><button class="link-btn" id="resend" type="button" disabled>${t('إعادة الإرسال')}</button><span id="cd" aria-live="off"></span></div>
      <div class="row-small"><button class="link-btn" id="chg" type="button">${t('غيّر البريد')}</button><span>${t('الرمز يُستعمل مرة واحدة')}</span></div>
      ${r.dev_mailbox ? ('<div class="dev-mail" id="dev"><b>' + t('صندوق بريد العرض') + '</b> — ' + t('في نسخة العرض لا يُرسل بريد فعلي.') + ' <button class="link-btn" id="peek" type="button">' + t('اعرض الرمز') + '</button><div id="peekOut"></div></div>') : ''}`;
    const boxes = [...glass.querySelectorAll('#boxes input')];
    const btn = glass.querySelector('#verify'), cerr = glass.querySelector('#cerr'), triesEl = glass.querySelector('#tries'), expEl = glass.querySelector('#exp'), prof = glass.querySelector('#prof');
    boxes[0].focus();
    const code = () => boxes.map((b) => b.value).join('');
    const fill = (digits) => { digits.slice(0, 6).split('').forEach((d, i) => (boxes[i].value = d)); boxes[Math.min(digits.length, 5)].focus(); sync(); };
    function sync() { btn.disabled = code().length !== 6 || expired; if (code().length === 6 && !expired && prof.hidden) submit(); }
    boxes.forEach((b, i) => {
      b.addEventListener('input', () => {
        const d = b.value.replace(/\D/g, '');
        if (d.length > 1) { fill(d); return; } // الملء التلقائي من رسالة الجوال يضع الرمز كاملًا في الخانة الأولى
        b.value = d.slice(-1); if (b.value && i < 5) boxes[i + 1].focus(); sync();
      });
      b.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !b.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; } if (e.key === 'ArrowLeft' && i < 5) boxes[i + 1].focus(); if (e.key === 'ArrowRight' && i > 0) boxes[i - 1].focus(); });
      b.addEventListener('paste', (e) => { const tv = (e.clipboardData.getData('text') || '').replace(/\D/g, ''); if (tv) { e.preventDefault(); fill(tv); } });
    });
    // انتهاء الصلاحية
    let expired = false, expLeft = r.expires_in || 600;
    const paintExp = () => { expEl.textContent = expLeft > 0 ? t('ينتهي الرمز خلال {time}', { time: fmtClock(expLeft) }) : ''; };
    paintExp();
    timers.push(setInterval(() => { expLeft--; paintExp(); if (expLeft <= 0 && !expired) { expired = true; btn.disabled = true; cerr.textContent = t('انتهت صلاحية الرمز. اطلب رمزًا جديدًا.'); resend.disabled = false; cd.textContent = ''; } }, 1000));
    if (r.max_attempts) triesEl.textContent = t('المحاولات المتاحة: {n}', { n: r.max_attempts });
    let sending = false;
    async function submit() {
      if (sending || expired) return; sending = true;
      const body = { email, code: code() };
      if (!prof.hidden || (mode === 'signup' && name)) { const pe = prof.hidden ? '' : readProfile(); if (pe) { cerr.textContent = pe; sending = false; return; } Object.assign(body, { name, consent }); }
      btn.disabled = true; btn.className = 'btn verifying'; btn.innerHTML = ('<span class="spinner"></span> ' + t('جارٍ التحقق…')); cerr.textContent = '';
      try {
        const v = await api('/api/auth/otp/verify', { method: 'POST', body });
        if (v.profile_required) {
          // بريد جديد: نكمل الاسم والموافقة، والرمز يبقى صالحًا
          sending = false; btn.className = 'btn'; btn.disabled = false; btn.textContent = t('أنشئ حسابي وادخل');
          prof.innerHTML = `<p class="g-note">${t('هذا البريد جديد لدينا. أكمل بياناتك لإنشاء حسابك.')}</p>${profileFields()}`; prof.hidden = false;
          prof.querySelector('#nm').focus();
          return;
        }
        glass.querySelector('#boxes').classList.add('ok');
        btn.className = 'btn success'; btn.textContent = ('✓ ' + t('تم التحقق'));
        stop();
        await loadSession();
        setTimeout(() => {
          glass.innerHTML = `<div class="success-badge"><svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path d="m5 12 5 5 9-10" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div><h1>${v.created ? t('أهلًا بك في نَسَق') : t('تم التحقق')}</h1><p class="muted">${v.created ? (t('أُنشئ حسابك.') + ' ') : ''}${t('نعيدك الآن إلى حيث كنت…')}</p><button class="btn" id="cont">${t('متابعة')}</button>`;
          glass.querySelector('#cont').onclick = () => navigate(next, { replace: true });
          setTimeout(() => location.pathname === '/login' && navigate(next, { replace: true }), 1400);
        }, 500);
      } catch (ex) {
        sending = false;
        btn.className = 'btn'; btn.textContent = prof.hidden ? t('تحقّق') : t('أنشئ حسابي وادخل');
        cerr.textContent = ex.message;
        if (typeof ex.data?.attempts_left === 'number') triesEl.textContent = ex.data.attempts_left > 0 ? t('المحاولات المتبقية: {n}', { n: ex.data.attempts_left }) : '';
        if (ex.data?.expired || ex.data?.attempts_left === 0) { expired = true; resend.disabled = false; cd.textContent = ''; }
        const g = glass.querySelector('#boxes'); g.classList.remove('shake'); void g.offsetWidth; g.classList.add('shake');
        if (prof.hidden) { boxes.forEach((b) => (b.value = '')); boxes[0].focus(); }
        btn.disabled = expired || code().length !== 6;
      }
    }
    glass.querySelector('#cf').addEventListener('submit', (e) => { e.preventDefault(); if (code().length === 6) submit(); });
    glass.querySelector('#chg').onclick = () => stepEmail();
    const resend = glass.querySelector('#resend'), cd = glass.querySelector('#cd');
    let left = r.resend_after || 60;
    cd.textContent = t('إعادة الإرسال بعد {n} ث', { n: left });
    timers.push(setInterval(() => { left--; if (left > 0) cd.textContent = t('إعادة الإرسال بعد {n} ث', { n: left }); else { cd.textContent = ''; resend.disabled = false; } }, 1000));
    resend.onclick = async () => {
      resend.disabled = true; cerr.textContent = '';
      try { const r2 = await api('/api/auth/otp/request', { method: 'POST', body: { email, lang } }); toast(t('أُرسل رمز جديد، والرمز السابق لم يعد صالحًا.')); stepCode(r2); }
      catch (ex) { cerr.textContent = ex.message; if (ex.data?.code === 'RESEND_COOLDOWN') { left = ex.data.retry_after; } else resend.disabled = false; }
    };
    const peek = glass.querySelector('#peek');
    if (peek) peek.onclick = async () => { const box = await api(`/api/dev/mailbox?email=${encodeURIComponent(email)}`); const c = box[0]?.text?.match(/\b(\d{6})\b/)?.[1]; glass.querySelector('#peekOut').innerHTML = c ? `<div style="margin-top:.4rem">${esc(box[0].subject)} — ${t('الرمز:')} <b dir="ltr">${esc(c)}</b></div>` : t('لا يوجد بريد بعد.'); };
  }
  stepEmail();
  const off = () => { if (!main.isConnected) { stop(); removeEventListener('naseq:render', off); } };
  addEventListener('naseq:render', off);
}

/* ═════════ الحساب: طلبات العميل فقط ═════════ */
export async function accountView(m, q, main, alive) {
  if (!state.user) return navigate('/login?next=/account', { replace: true });
  const orders = await api('/api/account/orders');
  if (!alive()) return;
  const u = state.user;
  main.innerHTML = `
    <section class="wrap" style="max-width:980px">
      <div class="page-head row"><div><h1>${t('حسابي')}</h1><p class="muted" style="margin:0" dir="ltr" align="right">${esc(u.email)}</p></div><span class="spacer"></span><button class="btn ghost sm" id="logout">${t('تسجيل الخروج')}</button></div>
      <div class="cart-layout">
        <div>
          <h2>${t('طلباتي')}</h2>
          ${orders.length ? orders.map((o) => `
            <details class="card" style="margin-bottom:.8rem">
              <summary class="row" style="cursor:pointer;list-style:none"><b class="num">${esc(o.number)}</b><span class="badge ${o.status === 'cancelled' ? 'err' : o.status === 'delivered' ? 'ok' : ''}">${esc(o.status_label)}</span><span class="muted small">${esc(o.created_at.slice(0, 10))}</span><span class="spacer"></span><span class="price">${money(o.total, { official: true })}</span></summary>
              <div style="margin-top:.8rem">${o.items.map((i) => `<div class="small">${esc(i.name)} — ${esc(i.color)}${i.size !== 'مقاس واحد' ? ` / ${esc(i.size)}` : ''} × ${i.qty}</div>`).join('')}
              ${o.tracking_number ? `<p class="small" style="margin-top:.5rem"><b>${t('رقم التتبع:')}</b> ${esc(o.carrier)} <bdi class="num">${esc(o.tracking_number)}</bdi>${trackingUrl(o.carrier, o.tracking_number) ? ` · <a href="${esc(trackingUrl(o.carrier, o.tracking_number))}" target="_blank" rel="noopener noreferrer">${t('تتبّع')}</a>` : ''}</p>` : ''}</div>
            </details>`).join('') : ('<div class="card empty" style="padding:2rem"><p>' + t('لا توجد طلبات بعد.') + '</p><a class="btn" href="/" data-link>' + t('ابدأ التسوق') + '</a></div>')}
        </div>
        <aside class="card">
          <h3>${t('بياناتي')}</h3>
          <form id="pf" style="display:grid;gap:.8rem">
            <div class="field"><label for="pn">${t('الاسم')}</label><input class="input" id="pn" name="name" maxlength="80" value="${esc(u.name || '')}"></div>
            <div class="field"><label for="pp">${t('الجوال')}</label><input class="input" id="pp" name="phone" dir="ltr" inputmode="tel" autocomplete="tel" maxlength="24" value="${esc(u.phone || '')}"></div>
            <button class="btn" type="submit">${t('حفظ')}</button>
          </form>
        </aside>
      </div>
    </section>`;
  main.querySelector('#logout').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); await loadSession(); navigate('/'); };
  bindPhoneInput(main.querySelector('#pp'));
  main.querySelector('#pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { await api('/api/account/profile', { method: 'PUT', body: { name: f.get('name'), phone: f.get('phone') } }); await loadSession(); toast(t('حُفظت بياناتك.')); } catch (ex) { toast(ex.message, 'err'); }
  });
}
