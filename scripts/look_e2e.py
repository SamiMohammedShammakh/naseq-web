"""«أكمل الإطلالة» في متصفح حقيقي: الاقتراح، المجموع، منع الإضافة بلا مقاس، الإضافة كلها أو لا شيء، السلة والتسعير في الخادم،
إلغاء قطعة، تغيّر لون القطعة الحالية، الجوال، ولا أخطاء console.
  python3 web/scripts/look_e2e.py --base http://localhost:3000 [--chrome PATH]
"""
import argparse, json, os, re, sys, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser(); ap.add_argument('--base', required=True); ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', ''))
args = ap.parse_args(); B = args.base.rstrip('/')
passes, fails, errors = [], [], []
def check(c, label):
    (passes if c else fails).append(label); print(('  ✓ ' if c else '  ✗ ') + label, flush=True)

op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
get = lambda path: json.load(op.open(B + path))
items = get('/api/products?limit=24')['items']
shoe = next(p for p in items if p['category'] == 'shoes' and p['in_stock'])
bag = next(p for p in items if p['category'] == 'accessories' and len(p['colors']) > 1)

def money_minor(txt):  # «₺ 8.597,90» ← 859790
    t = re.sub(r'[^\d.,]', '', txt).replace('.', '').replace(',', '.')
    return round(float(t) * 100)

def cart(page): return page.evaluate("JSON.parse(localStorage.getItem('naseq_cart_v1') || '[]')")
def wire(page):
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
def toast(page): return page.evaluate("document.getElementById('toast').textContent")

def expected_total(page):
    """المجموع المتوقع من الخادم: سعر القطعة الحالية + كل قطعة مقترحة مفعّلة (يُقرأ لونها من رابطها)."""
    cur = get(f"/api/products/{page.url.split('/p/')[1].split('?')[0]}")
    cid = int(page.evaluate("new URLSearchParams(location.search).get('color')") or cur['colors'][0]['id'])
    col = next((c for c in cur['colors'] if c['id'] == cid), cur['colors'][0])
    total = col['price'] if col.get('price') is not None else cur['price']
    for row in page.locator('.kit-item[data-i]:not(.off)').all():
        href = row.locator('a.kit-img').get_attribute('href')
        slug, color = re.match(r'/p/([^?]+)\?color=(\d+)', href).groups()
        d = get(f'/api/products/{slug}'); c = next(x for x in d['colors'] if x['id'] == int(color))
        total += c['price'] if c.get('price') is not None else d['price']
    return total

with sync_playwright() as pw:
    kw = {'args': ['--no-sandbox', '--no-proxy-server']}
    if args.chrome: kw['executable_path'] = args.chrome
    br = pw.chromium.launch(**kw)

    print('— كمبيوتر', flush=True)
    ctx = br.new_context(viewport={'width': 1366, 'height': 860}, locale='ar'); page = ctx.new_page(); wire(page)
    page.goto(f"{B}/p/{shoe['slug']}", wait_until='load'); page.wait_for_selector('.kit-item', timeout=12000)
    n = page.locator('.kit-item').count()
    check(n == 3, f'الإطلالة فيها 3 قطع (الحالية + قطعتان) — وجدت {n}')
    cats = page.locator('.kit-item .kit-cat').all_inner_texts()
    check('ملابس' in cats and 'إكسسوارات' in cats and 'أحذية' not in cats, f'القطعتان من قسمين آخرين ({cats})')
    shown = money_minor(page.locator('.kit-total b').inner_text())
    check(shown == expected_total(page), f'المجموع المعروض يطابق أسعار الخادم ({shown})')
    check(page.locator('.kit-check input').first.get_attribute('aria-label') is not None and page.locator('.kit-size').count() >= 1, 'خانات التحديد والمقاس لها تسميات (إتاحة)')

    # بلا مقاس: لا تُضاف أي قطعة
    page.locator('.kit [data-act="add"]').click(); page.wait_for_timeout(300)
    check(len(cart(page)) == 0, 'بلا مقاس للقطعة الحالية: لا يُضاف شيء')
    check('مقاس' in toast(page), 'رسالة واضحة تطلب المقاس')
    # بعد اختيار مقاس القطعة الحالية فقط: تبقى القطع الأخرى المحتاجة لمقاس
    page.locator('.sizes .size:not([disabled])').first.click(); page.wait_for_timeout(300)
    page.locator('.kit [data-act="add"]').click(); page.wait_for_timeout(300)
    needs = page.locator('.kit-size').count() > 0
    check((not needs) or (len(cart(page)) == 0 and page.locator('.kit-size.err').count() >= 1), 'قطعة بلا مقاس: لا إضافة جزئية ويُظهر الخطأ عندها')
    # اختيار كل المقاسات ثم إضافة الطقم
    for sel in page.locator('.kit-size').all():
        sel.select_option(index=1); page.wait_for_timeout(150)
    before = expected_total(page)
    page.locator('.kit [data-act="add"]').click(); page.wait_for_timeout(500)
    c = cart(page)
    check(len(c) == 3 and sum(i['qty'] for i in c) == 3, f'أُضيفت 3 قطع للسلة ({len(c)})')
    check(page.evaluate("document.getElementById('cartCount').textContent") == '3', 'عدّاد السلة 3')
    # كل متغير مضاف موجود بمخزون
    stocks = []
    for it in c:
        for p in items:
            d = get(f"/api/products/{p['slug']}")
            v = next((x for x in d['variants'] if x['id'] == it['variant_id']), None)
            if v: stocks.append(v['stock']); break
    check(len(stocks) == 3 and all(s > 0 for s in stocks), 'كل متغير مضاف حقيقي وله مخزون')
    # السلة: 3 بنود، والمجموع الفرعي في الخادم يطابق مجموع الإطلالة
    page.goto(B + '/cart', wait_until='load'); page.wait_for_selector('[data-del]', timeout=8000); page.wait_for_timeout(600)
    check(page.locator('[data-del]').count() == 3, 'صفحة السلة فيها 3 بنود')
    summary = page.locator('.summary').inner_text()
    check(str(before) in {str(money_minor(x)) for x in re.findall(r'\d[\d.,]*', summary)}, f'المجموع الفرعي بتسعير الخادم يطابق مجموع الإطلالة ({before})')

    # إلغاء قطعة: المجموع ينقص وتُضاف قطعتان فقط
    page.evaluate("localStorage.removeItem('naseq_cart_v1')")
    page.goto(f"{B}/p/{shoe['slug']}", wait_until='load'); page.wait_for_selector('.kit-item', timeout=12000)
    t3 = money_minor(page.locator('.kit-total b').inner_text())
    page.locator('.kit-item[data-i="0"] .kit-check').click(); page.wait_for_timeout(400)
    t2 = money_minor(page.locator('.kit-total b').inner_text())
    check(t2 < t3 and t2 == expected_total(page), f'إلغاء قطعة ينقص المجموع ({t3} ← {t2}) ويطابق الخادم')
    check(page.locator('.kit-item[data-i="0"]').get_attribute('class').find('off') >= 0 and page.locator('.kit-item[data-i="0"] .kit-size').count() <= 1, 'القطعة الملغاة تُعتَّم')
    page.locator('.sizes .size:not([disabled])').first.click(); page.wait_for_timeout(200)
    for sel in page.locator('.kit-item:not(.off) .kit-size').all(): sel.select_option(index=1)
    page.locator('.kit [data-act="add"]').click(); page.wait_for_timeout(500)
    check(len(cart(page)) == 2, 'أُضيفت قطعتان فقط (الملغاة لم تُضَف)')

    # تغيّر لون القطعة الحالية (حقيبة بلونين): يتحدّث الصف الأول واللون
    page.evaluate("localStorage.removeItem('naseq_cart_v1')")
    page.goto(f"{B}/p/{bag['slug']}", wait_until='load'); page.wait_for_selector('.kit-item', timeout=12000)
    dot0 = page.evaluate("getComputedStyle(document.querySelector('.kit-me .dot')).backgroundColor")
    page.locator('.swatch:not([disabled])').nth(1).click(); page.wait_for_timeout(900)
    dot1 = page.evaluate("getComputedStyle(document.querySelector('.kit-me .dot')).backgroundColor")
    check(dot0 != dot1, f'تغيير لون القطعة يحدّث الإطلالة ({dot0} ← {dot1})')
    check(page.locator('.kit-item').count() >= 2, 'الاقتراح ما زال قائمًا بعد تغيير اللون')
    check(money_minor(page.locator('.kit-total b').inner_text()) == expected_total(page), 'المجموع يطابق الخادم بعد تغيير اللون')
    ctx.close()

    print('— جوال 390', flush=True)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, locale='ar', is_mobile=True, has_touch=True, device_scale_factor=2); page = ctx.new_page(); wire(page)
    page.goto(f"{B}/p/{shoe['slug']}", wait_until='load'); page.wait_for_selector('.kit-item', timeout=12000)
    check(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), 'لا تمرير أفقي في صفحة المنتج')
    check(page.locator('.kit-item').count() == 3, 'الإطلالة تظهر على الجوال')
    page.locator('.kit').scroll_into_view_if_needed(); page.wait_for_timeout(500)
    box = page.locator('.kit-bar').bounding_box()
    check(box and box['x'] >= 0 and box['x'] + box['width'] <= 391, 'شريط المجموع داخل الشاشة')
    ctx.close(); br.close()

bad = [e for e in errors if 'favicon' not in e]
check(not bad, 'لا أخطاء console' + (f' — {bad[:3]}' if bad else ''))
print(f'\n{len(passes)} ناجح، {len(fails)} فاشل'); sys.exit(1 if fails else 0)
