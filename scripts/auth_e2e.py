"""الدخول/التسجيل بالبريد في متصفح حقيقي (1366 و390) مع إرسال فعلي إلى خادم SMTP وهمي محلي:
عميل جديد (تبويب «حساب جديد»)، وعميل قديم، وبريد جديد من تبويب الدخول (إكمال الاسم والموافقة)، ورمز خطأ مع عدّاد
المحاولات، وتغيير البريد، والعد التنازلي لإعادة الإرسال، والتركيز التلقائي والملء التلقائي — بلا أخطاء console.

  node scripts/dev-smtp.mjs 2525 2526 &
  MAIL_PROVIDER=smtp SMTP_URL=smtp://127.0.0.1:2525 npm start
  python3 web/scripts/auth_e2e.py --base http://localhost:3000 --mail http://127.0.0.1:2526 [--shots DIR]
"""
import argparse, json, os, re, sys, time, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--mail', required=True)
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
ap.add_argument('--shots', default='')
args = ap.parse_args()
B = args.base.rstrip('/')
fails, passes, errors = [], [], []
_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
RUN = str(int(time.time()))[-6:]


def check(cond, label):
    (passes if cond else fails).append(label)
    print(('  ✓ ' if cond else '  ✗ ') + label, flush=True)


def mail_code(email, after=0, timeout=8):
    t0 = time.time()
    while time.time() - t0 < timeout:
        with _open(f'{args.mail}/messages?to={urllib.parse.quote(email)}', timeout=5) as r:
            msgs = json.load(r)
        if len(msgs) > after:
            m = msgs[0]
            return re.search(r'\b(\d{6})\b', m['text']).group(1), m, len(msgs)
        time.sleep(0.2)
    raise RuntimeError('لم تصل رسالة إلى ' + email)


def count(email):
    with _open(f'{args.mail}/messages?to={urllib.parse.quote(email)}', timeout=5) as r:
        return len(json.load(r))


def shot(page, name):
    if args.shots:
        os.makedirs(args.shots, exist_ok=True)
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(args.shots, name + '.png'))


def type_code(page, code):
    page.locator('#boxes input').first.click()
    page.keyboard.type(code, delay=30)


import urllib.parse  # noqa: E402

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server'])
    for label, vp, mobile in [('كمبيوتر', {'width': 1366, 'height': 860}, False), ('جوال', {'width': 390, 'height': 844}, True)]:
        tag = 'm' if mobile else 'd'
        print(f'— {label}', flush=True)
        ctx = br.new_context(viewport=vp, locale='ar', is_mobile=mobile, has_touch=mobile)
        page = ctx.new_page()
        page.on('console', lambda m: m.type == 'error' and 'status of 400' not in m.text and errors.append(m.text))
        page.on('pageerror', lambda e: errors.append(str(e)))
        # 1) عميل جديد من تبويب «حساب جديد»
        email = f'new.{tag}.{RUN}@example.com'
        page.goto(B + '/login'); page.wait_for_selector('#em')
        check(page.evaluate("document.activeElement.id") == 'em', f'{label}: تركيز تلقائي على حقل البريد')
        page.click('#tSignup'); page.wait_for_selector('#nm')
        shot(page, f'login-signup-{"mobile" if mobile else "desktop"}')
        page.fill('#em', email.upper()); page.fill('#nm', 'عميلة جديدة')
        page.click('#ef button[type=submit]'); page.wait_for_timeout(200)
        check('الموافقة' in page.inner_text('.err'), f'{label}: الموافقة الصريحة على الخصوصية مطلوبة')
        page.check('#kv'); page.click('#ef button[type=submit]'); page.wait_for_selector('#boxes')
        check('تم إرسال الكود إلى' in page.inner_text('#sentTo') and email in page.inner_text('#sentTo'), f'{label}: «تم إرسال الكود إلى…» بالبريد مطبّعًا')
        check(page.evaluate("document.activeElement === document.querySelector('#boxes input')") and page.get_attribute('#boxes input >> nth=0', 'autocomplete') == 'one-time-code', f'{label}: تركيز على الخانة الأولى + autocomplete=one-time-code')
        check(page.is_disabled('#resend') and 'إعادة الإرسال بعد' in page.inner_text('#cd'), f'{label}: إعادة الإرسال معطّلة مع عد تنازلي')
        check('ينتهي الرمز خلال' in page.inner_text('#exp'), f'{label}: عرض مدة صلاحية الرمز')
        code, msg, n = mail_code(email)
        check(not re.search(r'\d{6}', msg['subject']) and 'dir="rtl"' in msg['html'], f'{label}: الرسالة وصلت فعليًا (HTML RTL، والموضوع بلا رمز)')
        shot(page, f'login-code-{"mobile" if mobile else "desktop"}')
        wrong = '000000' if code != '000000' else '111111'
        type_code(page, wrong); page.wait_for_selector('#cerr:has-text("غير صحيح")')
        check('المحاولات المتبقية: 4' in page.inner_text('#tries'), f'{label}: عدّاد المحاولات بعد رمز خطأ')
        type_code(page, code); page.wait_for_selector('.success-badge', timeout=8000)
        check('أهلًا بك' in page.inner_text('#glass'), f'{label}: حساب جديد أُنشئ بعد أول تحقق ناجح')
        page.wait_for_url('**/account', timeout=8000); page.wait_for_selector('#logout')
        check(email in page.inner_text('main'), f'{label}: الدخول إلى «حسابي»')
        page.click('#logout'); page.wait_for_timeout(800)
        # 2) عميل قديم (نفس البريد) من تبويب الدخول، مع «غيّر البريد»
        page.goto(B + '/login'); page.wait_for_selector('#em')
        page.fill('#em', f'typo.{tag}.{RUN}@example.com'); page.click('#ef button[type=submit]'); page.wait_for_selector('#boxes')
        page.click('#chg'); page.wait_for_selector('#em')
        check(page.input_value('#em') == f'typo.{tag}.{RUN}@example.com', f'{label}: «غيّر البريد» يعيد إلى الخطوة الأولى بالبريد السابق')
        old = 'khaled@example.com' if mobile else 'sara@example.com'  # حسابات العرض القائمة
        before = count(old)
        page.fill('#em', old); page.click('#ef button[type=submit]')
        page.wait_for_selector('#boxes')
        code2, _, _ = mail_code(old, before)
        type_code(page, code2); page.wait_for_selector('.success-badge', timeout=8000)
        check('تم التحقق' in page.inner_text('#glass'), f'{label}: عميل قديم يدخل بالرمز مباشرة')
        page.wait_for_url('**/account'); page.click('#logout'); page.wait_for_timeout(800)
        # 3) بريد جديد من تبويب الدخول: إكمال الاسم والموافقة بعد الرمز
        email3 = f'login.new.{tag}.{RUN}@example.com'
        page.goto(B + '/login'); page.wait_for_selector('#em')
        page.fill('#em', email3); page.click('#ef button[type=submit]'); page.wait_for_selector('#boxes')
        code3, _, _ = mail_code(email3)
        type_code(page, code3); page.wait_for_selector('#prof:not([hidden]) #nm')
        check('هذا البريد جديد' in page.inner_text('#prof'), f'{label}: بريد جديد من تبويب الدخول يطلب الاسم والموافقة')
        page.fill('#nm', 'عميل من الدخول'); page.check('#kv'); page.click('#verify'); page.wait_for_selector('.success-badge', timeout=8000)
        check('أهلًا بك' in page.inner_text('#glass'), f'{label}: الحساب أُنشئ بالرمز نفسه بعد الإكمال')
        ctx.close()
    # لقطة لرسالة البريد كما تصل
    if args.shots:
        ctx = br.new_context(viewport={'width': 700, 'height': 900}, locale='ar')
        p = ctx.new_page(); p.goto(f'{args.mail}/last.html'); p.wait_for_timeout(400)
        p.screenshot(path=os.path.join(args.shots, 'login-email-message.png'), full_page=True); ctx.close()
    br.close()

check(not errors, 'لا أخطاء في console' + ('' if not errors else ': ' + ' | '.join(errors[:3])))
print(f'\n{len(passes)} ناجح، {len(fails)} فاشل')
sys.exit(1 if fails else 0)
