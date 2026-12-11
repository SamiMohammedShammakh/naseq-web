"""فحص المتصفح لواجهة Netlify ولقطات الشاشة (Playwright + Chrome).

الاستخدام:
  python3 scripts/e2e.py --base http://localhost:8888 --shots ../deliverables/web-screenshots
  python3 scripts/e2e.py --base http://localhost:8889 --label direct          # فحص الوضع المباشر بلا لقطات

يتحقق من: تحميل كل صفحة بلا أخطاء console ولا طلبات فاشلة، رحلة شراء كاملة (سلة ← دفع عند الاستلام ← صفحة الطلب)،
ودخول لوحة الإدارة عبر الوكيل. يخرج برمز 1 عند أي فشل.
"""
import argparse, json, os, sys, time, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--shots', default='')
ap.add_argument('--label', default='proxy')
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
ap.add_argument('--admin-password', default=os.environ.get('ADMIN_PASSWORD', 'Naseq@Owner2026'))
args = ap.parse_args()
B = args.base.rstrip('/')
problems = []


_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open  # الخادم محلي: لا وكيل


def api(path):
    with _open(B + path, timeout=15) as r:
        return json.load(r)


shoe = api('/api/products?category=shoes&limit=1')['items'][0]
detail = api('/api/products/' + shoe['slug'])
variant = next(v for v in detail['variants'] if v['stock'] >= 2)

PAGES = [
    ('web-01-home', '/', 'main'),
    ('web-02-clothing-scene', '/c/clothing', '#clModel .layer.is-front'),
    ('web-03-shoes-scene', '/c/shoes', '.shelf-item img'),
    ('web-04-product', '/p/' + shoe['slug'], '#gMain'),
    ('web-05-checkout', '/checkout', '#placeOrder'),
    ('web-06-catalog', '/shop', '.pcard'),
    ('web-07-accessories-scene', '/c/accessories', '.acc-card img'),
]
VIEWPORTS = [('', {'width': 1366, 'height': 860}, 1), ('-mobile', {'width': 390, 'height': 844}, 3)]


def watch(page, where):
    page.on('console', lambda m: m.type == 'error' and problems.append(f'[{args.label}] console {where()}: {m.text}'))
    page.on('pageerror', lambda e: problems.append(f'[{args.label}] pageerror {where()}: {e}'))
    page.on('requestfailed', lambda r: problems.append(f'[{args.label}] requestfailed {where()}: {r.url} {r.failure}'))
    page.on('response', lambda r: r.status >= 400 and problems.append(f'[{args.label}] HTTP {r.status} {where()}: {r.url}'))


def settle(page, sel):
    page.wait_for_selector(sel, state='visible', timeout=15000)
    try:
        page.wait_for_load_state('networkidle', timeout=8000)
    except Exception:  # noqa: BLE001
        pass
    # الصور الكسولة خارج الشاشة لا تُحمَّل أبدًا: ننتظر الظاهرة فقط وبحد أقصى 6 ثوانٍ
    page.evaluate("""Promise.race([new Promise(r => setTimeout(r, 6000)), Promise.all([...document.images]
      .filter(i => !i.complete && i.getBoundingClientRect().top < innerHeight)
      .map(i => new Promise(r => { i.addEventListener('load', r); i.addEventListener('error', r); })))])""")
    page.evaluate('document.fonts.ready')
    time.sleep(0.6)  # انتهاء الانتقالات


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run'])
    for suffix, vp, scale in VIEWPORTS:
        ctx = browser.new_context(viewport=vp, device_scale_factor=scale, locale='ar', is_mobile=bool(suffix), has_touch=bool(suffix))
        page = ctx.new_page()
        current = {'path': ''}
        watch(page, lambda: current['path'])
        page.goto(B + '/')
        page.evaluate(f"localStorage.setItem('naseq_cart_v1', JSON.stringify([{{variant_id: {variant['id']}, qty: 1, name: {json.dumps(shoe['name'])}}}]))")
        for name, path, sel in PAGES:
            current['path'] = path
            print(f'[{args.label}] {path}{suffix}', flush=True)
            page.goto(B + path)
            try:
                settle(page, sel)
            except Exception as e:  # noqa: BLE001
                problems.append(f'[{args.label}] {path} لم يكتمل: {e}')
            if args.shots:
                os.makedirs(args.shots, exist_ok=True)
                out = os.path.join(args.shots, f'{name}{suffix}.png')
                page.screenshot(path=out, full_page=False)
        # رحلة الشراء (مرة واحدة على الكمبيوتر): دفع عند الاستلام
        if not suffix:
            current['path'] = '/checkout (submit)'
            page.goto(B + '/checkout')
            settle(page, '#placeOrder')
            page.fill('#name', 'عميل الاختبار')
            page.fill('#phone', '05321234567')
            page.fill('#email', 'e2e@example.com')
            page.fill('#city', 'İstanbul')
            page.fill('#district', 'Kadıköy')
            page.fill('#street', 'Moda Cd. No: 10')
            page.check('input[name="payment_method"][value="cod"]')
            page.click('#placeOrder')
            try:
                page.wait_for_url('**/order/**', timeout=15000)
                settle(page, 'main h1, main h2')
                print(f'[{args.label}] ✓ طلب مكتمل:', page.url.replace(B, ''))
            except Exception as e:  # noqa: BLE001
                problems.append(f'[{args.label}] الطلب لم يكتمل: «{page.locator("#coErr").inner_text()}» {str(e)[:120]}')
            # لوحة الإدارة عبر الوكيل (كوكي SameSite=Strict من الطرف الأول)
            current['path'] = '/admin/login'
            page.goto(B + '/admin/login')
            page.wait_for_selector('#le', timeout=15000)
            page.fill('#le', 'owner@naseq.demo')
            page.fill('#lp', args.admin_password)
            page.keyboard.press('Enter')
            try:
                page.wait_for_selector('.a-brand', timeout=15000)
                print(f'[{args.label}] ✓ دخول لوحة الإدارة')
            except Exception as e:  # noqa: BLE001
                problems.append(f'[{args.label}] دخول الإدارة فشل: {e}')
            cookies = {c['name']: c for c in ctx.cookies()}
            print(f'[{args.label}] الكوكيز:', sorted((c['name'], c['domain'], c['sameSite'], c['secure']) for c in ctx.cookies()))
        ctx.close()
    browser.close()

if problems:
    print('\n'.join(problems))
    sys.exit(1)
print(f'[{args.label}] ✓ كل الصفحات بلا أخطاء console ولا طلبات فاشلة')
