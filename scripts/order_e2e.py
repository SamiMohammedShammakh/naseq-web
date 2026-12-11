"""طلب كامل من الكتالوج حتى ظهوره في لوحة الإدارة — نسخة العرض التركية (TRY، شحن تركي، جوال +90).

  python3 scripts/order_e2e.py --base http://localhost:3000                  # فحص (كمبيوتر + جوال)
  python3 scripts/order_e2e.py --base http://localhost:3000 --record DIR     # تسجيل بإيقاع هادئ

الكمبيوتر: «كل المنتجات» ← بطاقة التيشيرت ← المقاس M ← السلة ← إتمام الطلب (أنقرة، جوال يُكتب 0532…)
الجوال:    الكتالوج ← اللوفر مقاس 42 ← إتمام الطلب (إسطنبول، جوال يُكتب 5331112233)
ثم لوحة الإدارة: الطلبان في قائمة الطلبات، وتفاصيلهما بالمنتج والمقاس والجوال بصيغة +90 والإجمالي بالليرة.
"""
import argparse, json, os, sys, time, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--record', default='')
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
ap.add_argument('--admin-password', default=os.environ.get('ADMIN_PASSWORD', 'Naseq@Owner2026'))
args = ap.parse_args()
B = args.base.rstrip('/')
REC = bool(args.record)
fails, passes, errors = [], [], []
_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open


def api(path):
    with _open(B + path, timeout=15) as r:
        return json.load(r)


def check(cond, label):
    (passes if cond else fails).append(label)
    print(('  ✓ ' if cond else '  ✗ ') + label, flush=True)


def pause(s):
    time.sleep(s if REC else min(s, 0.1))


SETTINGS = api('/api/session')['settings']
ZONES = {z['id']: z for z in SETTINGS['shipping']['zones']}


def lira(minor):
    """نفس تنسيق الواجهة: 999,80 أو 6.499"""
    v = minor / 100
    whole, frac = int(v), round((v - int(v)) * 100)
    w = f'{whole:,}'.replace(',', '.')
    return f'{w},{frac:02d}' if frac else w


def order_flow(page, mobile, slug, size, zone, phone_typed, customer):
    label = 'جوال' if mobile else 'كمبيوتر'
    print(f'— طلب من الكتالوج ({label})', flush=True)
    full = api(f'/api/products/{slug}')
    page.goto(B + '/shop')
    page.wait_for_selector('.pcard img')
    pause(1.6)
    card = page.locator(f'.pcard[href="/p/{slug}"]')
    card.scroll_into_view_if_needed()
    pause(0.8)
    card.click()
    page.wait_for_selector('#gImg[src]')
    check(page.locator('h1').first.inner_text().strip() == full['name'], f'{label}: بطاقة الكتالوج تفتح «{full["name"]}»')
    check('توضيحية' in page.locator('#gTags').inner_text(), f'{label}: الصورة موسومة «صورة توضيحية (مولّدة)»')
    pause(1.4)
    page.locator(f'#sizes .size[data-size="{size}"]').click()
    pause(0.8)
    page.evaluate("localStorage.removeItem('naseq_cart_v1')")
    page.locator('#add').click()
    pause(1.2)
    page.goto(B + '/cart')
    page.wait_for_selector('a[href="/checkout"]')
    pause(1.4)
    page.locator('a[href="/checkout"]').click()
    page.wait_for_selector('#placeOrder')
    pause(0.8)
    page.fill('#name', customer['name'])
    page.locator('#phone').click()
    check(page.input_value('#phone').startswith('+90'), f'{label}: حقل الجوال يبدأ بـ +90')
    page.keyboard.type(phone_typed, delay=40 if REC else 0)
    page.fill('#email', customer['email'])
    check(page.input_value('#phone') == customer['phone'], f'{label}: الجوال يُنسَّق إلى {customer["phone"]}')
    page.select_option('#zone', zone)
    page.wait_for_timeout(500)
    variant = next(v for v in full['variants'] if v['size'] == size)
    color = next(c for c in full['colors'] if c['id'] == variant['color_id'])
    subtotal = color.get('price') or full['price']
    z = ZONES[zone]
    shipping = 0 if z.get('free_over') and subtotal >= z['free_over'] else z['fee']
    summary = page.locator('#coSum').inner_text().replace('\xa0', ' ')
    check(f'{lira(shipping)} ₺' in summary if shipping else 'مجاني' in summary, f'{label}: شحن «{z["name"]}» = {lira(shipping) + " ₺" if shipping else "مجاني"}')
    check(f'{lira(subtotal + shipping)} ₺' in summary, f'{label}: الإجمالي {lira(subtotal + shipping)} ₺')
    page.fill('#city', customer['city'])
    page.fill('#district', customer['district'])
    page.fill('#street', customer['street'])
    page.check('input[name="payment_method"][value="cod"]')
    pause(1.0)
    page.click('#placeOrder')
    page.wait_for_url('**/order/**', timeout=15000)
    page.wait_for_selector('main h1')
    token = page.url.rstrip('/').split('/')[-1]
    o = api(f'/api/orders/track/{token}')
    check(o['total'] == subtotal + shipping and o['currency'] == 'TRY', f'{label}: الطلب {o["number"]} بالليرة ({lira(o["total"])} ₺)')
    pause(2.0)
    return {'number': o['number'], 'name': full['name'], 'size': size, 'color': color['name'], 'total': subtotal + shipping, 'phone': customer['phone'], 'zone': z['name']}


def admin_check(page, placed):
    print('— لوحة الإدارة', flush=True)
    page.goto(B + '/admin/login')
    page.wait_for_selector('#le')
    page.fill('#le', 'owner@naseq.demo')
    page.fill('#lp', args.admin_password)
    page.keyboard.press('Enter')
    page.wait_for_url('**/admin**', timeout=15000)
    page.goto(B + '/admin/orders')
    page.wait_for_selector('#ol table')
    pause(1.6)
    table = page.locator('#ol table').inner_text()
    for o in placed:
        check(o['number'] in table, f'الطلب {o["number"]} ظاهر في قائمة الطلبات')
    for o in placed:
        page.locator(f'#ol a:has-text("{o["number"]}")').click()
        page.wait_for_selector('#sf')
        body = page.locator('body').inner_text().replace('\xa0', ' ')
        check(o['name'] in body and o['size'] in body and o['color'] in body, f'{o["number"]}: المنتج «{o["name"]}» ({o["color"]} / {o["size"]})')
        check(o['phone'] in body, f'{o["number"]}: الجوال {o["phone"]}')
        check(f'{lira(o["total"])} ₺' in body, f'{o["number"]}: الإجمالي {lira(o["total"])} ₺')
        pause(2.2)
        page.goto(B + '/admin/orders')
        page.wait_for_selector('#ol table')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server', '--disable-background-networking'])
    placed = []
    runs = [
        (False, 'essential-cotton-tee', 'M', 'tr-metro', '0532 555 12 34', {'name': 'عائشة دمير', 'email': 'ayse@example.com', 'phone': '+90 532 555 12 34', 'city': 'Ankara', 'district': 'Çankaya / Kızılay', 'street': 'Atatürk Blv. No: 45'}),
        (True, 'polished-leather-loafer', '42', 'istanbul', '5331112233', {'name': 'محمد أوزتورك', 'email': 'mehmet@example.com', 'phone': '+90 533 111 22 33', 'city': 'İstanbul', 'district': 'Beşiktaş', 'street': 'Barbaros Blv. No: 12'}),
    ]
    for mobile, slug, size, zone, typed, customer in runs:
        vp = {'width': 390, 'height': 844} if mobile else {'width': 1366, 'height': 860}
        opts = dict(viewport=vp, device_scale_factor=2 if mobile else 1, locale='ar', is_mobile=mobile, has_touch=mobile)
        if REC:
            d = os.path.join(args.record, f'order-{"mobile" if mobile else "desktop"}')
            os.makedirs(d, exist_ok=True)
            opts.update(record_video_dir=d, record_video_size=vp)
        ctx = browser.new_context(**opts)
        page = ctx.new_page()
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        page.on('pageerror', lambda e: errors.append(str(e)))
        try:
            placed.append(order_flow(page, mobile, slug, size, zone, typed, customer))
        except Exception as e:  # noqa: BLE001
            fails.append(f'order ({"mobile" if mobile else "desktop"}): {e}')
            print('  ✗', e, flush=True)
        ctx.close()
    opts = dict(viewport={'width': 1366, 'height': 860}, locale='ar')
    if REC:
        d = os.path.join(args.record, 'order-admin')
        os.makedirs(d, exist_ok=True)
        opts.update(record_video_dir=d, record_video_size={'width': 1366, 'height': 860})
    ctx = browser.new_context(**opts)
    page = ctx.new_page()
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    try:
        admin_check(page, placed)
    except Exception as e:  # noqa: BLE001
        fails.append(f'admin: {e}')
        print('  ✗', e, flush=True)
    ctx.close()
    browser.close()

check(not errors, 'لا أخطاء في console' + ('' if not errors else ': ' + ' | '.join(errors[:4])))
print(f'\n{len(passes)} ناجح، {len(fails)} فاشل')
for f in fails:
    print('  ✗', f)
sys.exit(1 if fails else 0)
