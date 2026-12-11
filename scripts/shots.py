"""لقطات قبل/بعد لكل صفحة رئيسية (Playwright + Chrome) على 1366 و390، مع فحص أخطاء console.

الاستخدام:
  python3 web/scripts/shots.py --base http://localhost:3000 --out docs/screenshots/before
  python3 web/scripts/shots.py --base http://localhost:3000 --out docs/screenshots/after --full
  python3 web/scripts/shots.py --base http://localhost:3000 --out docs/screenshots/tr --lang tr   ← بالتركية (أو en)

يخرج برمز 1 عند أي خطأ console أو استثناء أو طلب فاشل. لا يغيّر بيانات (لا يتم طلبًا).
"""
import argparse, io, json, os, sys, time, urllib.request
from PIL import Image
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
ap.add_argument('--admin-password', default=os.environ.get('ADMIN_PASSWORD', 'Naseq@Owner2026'))
ap.add_argument('--full', action='store_true', help='لقطة الصفحة كاملة بدل الشاشة الأولى')
ap.add_argument('--only', default='', help='أسماء لقطات مفصولة بفواصل')
ap.add_argument('--lang', default='ar', choices=['ar', 'tr', 'en'], help='لغة الواجهة في اللقطات')
args = ap.parse_args()
B = args.base.rstrip('/')
os.makedirs(args.out, exist_ok=True)
problems = []


def shot(page, name):
    # WebP بجودة عالية: نفس الوضوح بحجم أصغر بكثير من PNG (مناسب للمستودع)
    Image.open(io.BytesIO(page.screenshot(full_page=args.full))).convert('RGB').save(f'{args.out}/{name}.webp', 'WEBP', quality=86, method=6)


_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open


def api(path):
    with _open(B + path, timeout=15) as r:
        return json.load(r)


items = api('/api/products?limit=24')['items']
by_cat = {c: next((p for p in items if p['category'] == c), None) for c in ('clothing', 'shoes', 'accessories')}
shoe = api('/api/products/' + by_cat['shoes']['slug'])
variant = next(v for v in shoe['variants'] if v['stock'] >= 2)

PAGES = [
    ('01-home', '/', 'main section'),
    ('02-catalog', '/shop', '.pcard'),
    ('03-product-shoe', '/p/' + by_cat['shoes']['slug'], '#gImg'),
    ('04-product-clothing', '/p/' + by_cat['clothing']['slug'], '#gImg'),
    ('05-product-bag', '/p/' + by_cat['accessories']['slug'], '#gImg'),
    ('06-scene-clothing', '/c/clothing', '#clModel .layer.is-front'),
    ('07-scene-shoes', '/c/shoes', '.shelf-item img'),
    ('08-scene-accessories', '/c/accessories', '.acc-card img'),
    ('09-cart', '/cart', 'main h1'),
    ('10-checkout', '/checkout', '#placeOrder'),
    ('11-admin-login', '/admin/login', '#lf'),
]
only = set(filter(None, args.only.split(',')))
VIEWPORTS = [('desktop', {'width': 1366, 'height': 860}, 1), ('mobile', {'width': 390, 'height': 844}, 2)]


def settle(page, sel):
    page.wait_for_selector(sel, state='visible', timeout=15000)
    try:
        page.wait_for_load_state('networkidle', timeout=8000)
    except Exception:  # noqa: BLE001
        pass
    page.evaluate("""Promise.race([new Promise(r => setTimeout(r, 6000)), Promise.all([...document.images]
      .filter(i => !i.complete && i.getBoundingClientRect().top < innerHeight)
      .map(i => new Promise(r => { i.addEventListener('load', r); i.addEventListener('error', r); })))])""")
    page.evaluate('document.fonts.ready')
    if args.full:  # الصور الكسولة: مرور على الصفحة كلها ثم العودة للأعلى
        page.evaluate('''async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight * .8) { scrollTo(0, y); await new Promise(r => setTimeout(r, 160)); } scrollTo(0, 0); }''')
        try:
            page.wait_for_load_state('networkidle', timeout=6000)
        except Exception:  # noqa: BLE001
            pass
    time.sleep(1.2)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server', '--disable-background-networking', '--no-first-run'])
    for vname, vp, scale in VIEWPORTS:
        ctx = browser.new_context(viewport=vp, device_scale_factor=scale, locale=args.lang, is_mobile=vname == 'mobile', has_touch=vname == 'mobile')
        page = ctx.new_page()
        cur = {'p': ''}
        page.on('console', lambda m: m.type == 'error' and problems.append(f'console {vname} {cur["p"]}: {m.text}'))
        page.on('pageerror', lambda e: problems.append(f'pageerror {vname} {cur["p"]}: {e}'))
        page.on('response', lambda r: r.status >= 400 and problems.append(f'HTTP {r.status} {vname} {cur["p"]}: {r.url}'))
        page.goto(B + '/?lang=' + args.lang)
        page.evaluate(f"localStorage.setItem('naseq_cart_v1', JSON.stringify([{{variant_id: {variant['id']}, qty: 1, name: {json.dumps(shoe['name'])}}}]))")
        for name, path, sel in PAGES:
            if only and name not in only:
                continue
            cur['p'] = path
            page.goto(B + path)
            try:
                settle(page, sel)
            except Exception as e:  # noqa: BLE001
                problems.append(f'timeout {vname} {path}: {e}')
            shot(page, f'{name}-{vname}')
            print('✓', name, vname, flush=True)
        if not only or '12-admin-dashboard' in only:
            cur['p'] = '/admin'
            page.goto(B + '/admin/login')
            page.wait_for_selector('#le')
            page.fill('#le', 'owner@naseq.demo')
            page.fill('#lp', args.admin_password)
            page.click('#lf button[type=submit]')
            page.wait_for_selector('.admin-nav, nav, main', timeout=15000)
            settle(page, 'body')
            shot(page, f'12-admin-dashboard-{vname}')
            print('✓ 12-admin-dashboard', vname, flush=True)
        ctx.close()
    browser.close()

if problems:
    print('\n'.join(['✗ ' + x for x in problems]))
    sys.exit(1)
print('✓ كل الصفحات بلا أخطاء console')
