"""عملة العرض في متصفح حقيقي (1366 و390): المبدّل في الترويسة، الأسعار بالعملة المختارة في الكتالوج والمعارض
والمنتج والسلة، حفظ الاختيار، تنبيه الدفع بالمبلغ الرسمي بالليرة، طلب كامل بالدفع عند الاستلام بدولار معروض
يُحاسَب بالليرة، وصفحة أسعار الصرف في الإدارة.

  python3 web/scripts/currency_e2e.py --base http://localhost:3000
"""
import argparse, json, os, sys, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
ap.add_argument('--admin-password', default=os.environ.get('ADMIN_PASSWORD', 'Naseq@Owner2026'))
ap.add_argument('--shots', default='')
args = ap.parse_args()
B = args.base.rstrip('/')
fails, passes, errors = [], [], []
_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open


def api(path, body=None):
    req = urllib.request.Request(B + path, data=json.dumps(body).encode() if body is not None else None, headers={'content-type': 'application/json'})
    with _open(req, timeout=15) as r:
        return json.load(r)


def check(cond, label):
    (passes if cond else fails).append(label)
    print(('  ✓ ' if cond else '  ✗ ') + label, flush=True)


def shot(page, name):
    if args.shots:
        os.makedirs(args.shots, exist_ok=True)
        page.wait_for_timeout(900)  # انتهاء انتقال الصفحة
        page.screenshot(path=os.path.join(args.shots, name + '.png'))


def wait_ui(page):
    page.mouse.move(5, 5)
    page.wait_for_function("() => document.getElementById('fxMenu') && window.naseqSetCurrency && !document.getElementById('fxSwitch').hidden", timeout=8000)
    page.wait_for_timeout(500)


def pick(page, code):
    page.click('#fxToggle'); page.wait_for_selector('#fxMenu:not([hidden]) [data-fx]')
    page.click(f'#fxMenu [data-fx="{code}"]'); page.wait_for_timeout(700)


usd = next(c for c in api('/api/session')['settings']['fx']['currencies'] if c['code'] == 'USD')
shoe_slug = next(p for p in api('/api/products?limit=24')['items'] if p['category'] == 'shoes')['slug']
shoe = api('/api/products/' + shoe_slug)
variant = next(v for v in shoe['variants'] if v['stock'] >= 2)


def conv(minor, rate):  # نفس قاعدة التقريب (نصف لأعلى) للتحقق من العرض
    return (minor * 1_000_000 * 2 + rate) // (rate * 2)


with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server'])
    for label, vp, mobile in [('كمبيوتر', {'width': 1366, 'height': 860}, False), ('جوال', {'width': 390, 'height': 844}, True)]:
        print(f'— {label}', flush=True)
        ctx = br.new_context(viewport=vp, locale='ar', is_mobile=mobile, has_touch=mobile)
        page = ctx.new_page()
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(B + '/shop'); page.wait_for_selector('.pcard'); wait_ui(page)
        check(page.inner_text('#fxLabel') == '₺' and '₺' in page.locator('.pcard .price').first.inner_text(), f'{label}: الافتراضي الليرة (لغة المتصفح ar بلا منطقة)')
        pick(page, 'USD')
        card = page.locator(f'.pcard[href="/p/{shoe_slug}"] .price').inner_text()
        want = f"${conv(shoe['price'], usd['rate']) / 100:,.2f}"
        check(page.inner_text('#fxLabel') == '$' and '≈' in card and want in card, f'{label}: الكتالوج بالدولار التقريبي ({card.strip()})')
        shot(page, f'currency-catalog-usd-{"mobile" if mobile else "desktop"}')
        page.reload(); page.wait_for_selector('.pcard'); wait_ui(page)
        check(page.inner_text('#fxLabel') == '$' and '$' in page.locator('.pcard .price').first.inner_text(), f'{label}: الاختيار محفوظ بعد إعادة التحميل')
        page.goto(B + '/c/clothing'); page.wait_for_selector('#clInfo .price')
        check('$' in page.inner_text('#clInfo .price'), f'{label}: معرض الملابس بالدولار')
        page.goto(B + '/c/accessories'); page.wait_for_selector('.acc-card, #stageInfo'); page.wait_for_timeout(600)
        page.goto(B + '/p/' + shoe_slug); page.wait_for_selector('#price')
        check('$' in page.inner_text('#price') and '≈' in page.inner_text('#price'), f'{label}: صفحة المنتج بالدولار التقريبي')
        page.locator(f'#sizes .size[data-size="{variant["size"]}"]').click()
        page.evaluate("localStorage.removeItem('naseq_cart_v1')")
        page.click('#add'); page.wait_for_timeout(400)
        page.goto(B + '/cart'); page.wait_for_selector('a[href="/checkout"]')
        tot = page.inner_text('.summary .sum-row.total')
        check('$' in tot and '₺' in page.inner_text('.summary .sum-row.official'), f'{label}: السلة بالدولار مع سطر المبلغ المحاسَب بالليرة')
        page.click('a[href="/checkout"]'); page.wait_for_selector('#placeOrder')
        qt = page.evaluate("async (vid) => { const s = await (await fetch('/api/session')).json(); return (await fetch('/api/cart/quote', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': s.csrf }, body: JSON.stringify({ items: [{ variant_id: vid, qty: 1 }], zone_id: 'istanbul' }) })).json(); }", variant['id'])
        note = page.inner_text('.fx-notice')
        official = f"{qt['total'] / 100:,.2f}".replace(',', 'X').replace('.', ',').replace('X', '.')
        check('السعر المعروض تقريبي' in note and 'بالليرة التركية' in note and official in note, f'{label}: تنبيه الدفع بالمبلغ الرسمي ({official} ₺)')
        shot(page, f'currency-checkout-usd-{"mobile" if mobile else "desktop"}')
        page.fill('#name', 'عميل الدولار'); page.locator('#phone').click(); page.keyboard.type('5321112233')
        page.fill('#email', f'usd-{"m" if mobile else "d"}@example.com'); page.fill('#city', 'İstanbul'); page.fill('#district', 'Kadıköy'); page.fill('#street', 'Moda Cd. No: 5')
        page.check('input[name=payment_method][value=cod]')
        page.click('#placeOrder'); page.wait_for_url('**/order/*'); page.wait_for_selector('.summary, .card')
        token = page.url.rsplit('/', 1)[1]
        o = api('/api/orders/track/' + token)
        check(o['currency'] == 'TRY' and o['total'] == qt['total'] and o['display_currency'] == 'USD' and o['display_rate'] == usd['rate'], f'{label}: الطلب مخزّن بالليرة ({o["total"]}) مع عملة العرض وسعرها')
        body = page.inner_text('main')
        check('₺' in body and 'كنت تتصفح' in body, f'{label}: صفحة الطلب بالمبلغ الرسمي بالليرة مع إشارة لعملة العرض')
        pick(page, 'SAR')
        page.goto(B + '/shop'); page.wait_for_selector('.pcard')
        check('ر.س' in page.locator('.pcard .price').first.inner_text(), f'{label}: الريال السعودي')
        pick(page, 'TRY')
        check('≈' not in page.locator('.pcard .price').first.inner_text(), f'{label}: العودة إلى الليرة بلا «≈»')
        ctx.close()
    # الإدارة: صفحة أسعار الصرف وعملة العرض في تفاصيل الطلب
    print('— الإدارة', flush=True)
    ctx = br.new_context(viewport={'width': 1366, 'height': 860}, locale='ar')
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(B + '/admin/login'); page.fill('#le', 'owner@naseq.demo'); page.fill('#lp', args.admin_password); page.click('#lf button'); page.wait_for_timeout(1500)
    page.goto(B + '/admin/rates'); page.wait_for_selector('.fx-row')
    check(page.locator('.fx-row').count() == 2 and page.is_disabled('#fxAuto'), 'الإدارة: صفحة الأسعار (يدوي، والتلقائي معطّل بلا مفتاح)')
    page.fill('#fx-USD', '51'); page.click('.fx-row[data-code="USD"] button'); page.wait_for_timeout(900)
    check(abs(api('/api/session')['settings']['fx']['currencies'][2]['rate'] - 51_000_000) == 0, 'الإدارة: تعديل الدولار يدويًا إلى 51')
    page.once('dialog', lambda d: d.accept())
    page.fill('#fx-USD', '90'); page.click('.fx-row[data-code="USD"] button'); page.wait_for_timeout(1200)
    check(api('/api/session')['settings']['fx']['currencies'][2]['rate'] == 90_000_000, 'الإدارة: تغيّر شاذ يُحفظ فقط بعد التأكيد')
    page.once('dialog', lambda d: d.accept())
    page.fill('#fx-USD', str(usd['rate'] / 1e6)); page.click('.fx-row[data-code="USD"] button'); page.wait_for_timeout(1200)
    shot(page, 'currency-admin-rates')
    page.goto(B + '/admin/orders'); page.wait_for_selector('a[href^="/admin/orders/"]')
    page.locator('a[href^="/admin/orders/"]').first.click(); page.wait_for_timeout(1200)
    check('عملة العرض' in page.inner_text('main, #root'), 'الإدارة: تفاصيل الطلب تعرض عملة العرض وسعرها للمراجعة')
    ctx.close()
    br.close()

check(not errors, 'لا أخطاء في console' + ('' if not errors else ': ' + ' | '.join(errors[:3])))
print(f'\n{len(passes)} ناجح، {len(fails)} فاشل')
sys.exit(1 if fails else 0)
