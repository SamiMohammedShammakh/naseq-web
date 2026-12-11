"""فحص طبقة الواجهة الجديدة في متصفح حقيقي (1366 و390): الترويسة فوق الهيرو، قائمة الجوال، البحث المتوسّع،
السلة الجانبية، شريط الشراء السفلي، نقاط الألوان، ومؤشر الخطوات — بلا أخطاء console.

  python3 web/scripts/ui_e2e.py --base http://localhost:3000
"""
import argparse, json, os, sys, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
args = ap.parse_args()
B = args.base.rstrip('/')
fails, passes, errors = [], [], []
_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open


def api(path):
    with _open(B + path, timeout=15) as r:
        return json.load(r)


def check(cond, label):
    (passes if cond else fails).append(label)
    print(('  ✓ ' if cond else '  ✗ ') + label, flush=True)


items = api('/api/products?limit=24')['items']
shoe = api('/api/products/' + next(p for p in items if p['category'] == 'shoes')['slug'])
variant = next(v for v in shoe['variants'] if v['stock'] >= 2)
multi = next((p for p in items if len(p['colors']) > 1), None)

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server'])
    for label, vp, mobile in [('كمبيوتر', {'width': 1366, 'height': 860}, False), ('جوال', {'width': 390, 'height': 844}, True)]:
        print(f'— {label}', flush=True)
        ctx = br.new_context(viewport=vp, locale='ar', is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        page = ctx.new_page()
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(B + '/')
        page.wait_for_selector('.hero-title')
        page.wait_for_timeout(400)
        check('over-hero' in page.get_attribute('#siteHeader', 'class'), f'{label}: الترويسة شفافة فوق الهيرو')
        page.mouse.wheel(0, 1400); page.wait_for_timeout(600)
        cls = page.get_attribute('#siteHeader', 'class')
        check('is-scrolled' in cls and 'over-hero' not in cls, f'{label}: الترويسة زجاجية مدمجة بعد التمرير')
        page.evaluate('scrollTo(0, 0)')
        # البحث المتوسّع
        page.click('#searchForm button')
        page.wait_for_timeout(500)
        w = page.eval_on_selector('#searchInput', 'e => e.getBoundingClientRect().width')
        check(w > 120 and page.evaluate("document.activeElement.id") == 'searchInput', f'{label}: زر البحث يوسّع الحقل ويركّز عليه ({int(w)}px)')
        page.fill('#searchInput', 'جلد'); page.press('#searchInput', 'Enter')
        page.wait_for_url('**/search?q=*'); page.wait_for_selector('.pcard')
        check(page.locator('.pcard').count() > 0, f'{label}: البحث يعمل كما كان')
        # قائمة الجوال
        if mobile:
            check(page.is_visible('#menuToggle') and not page.is_visible('.main-nav'), 'جوال: زر القائمة بدل روابط الأقسام')
            page.click('#menuToggle'); page.wait_for_timeout(450)
            check(page.is_visible('#mobileMenu') and page.get_attribute('#menuToggle', 'aria-expanded') == 'true', 'جوال: القائمة تفتح بملء الشاشة')
            page.keyboard.press('Escape'); page.wait_for_timeout(450)
            check(not page.is_visible('#mobileMenu'), 'جوال: Esc يغلق القائمة')
            page.click('#menuToggle'); page.wait_for_timeout(450)
            page.click('#mobileMenu .mm-nav a[href="/c/shoes"]')
            page.wait_for_url('**/c/shoes'); page.wait_for_timeout(500)
            check(not page.is_visible('#mobileMenu') and page.locator('.shelf-item').count() > 0, 'جوال: رابط القائمة يفتح القسم ويغلقها')
        # السلة الجانبية
        page.goto(B + '/shop'); page.wait_for_selector('.pcard')
        page.evaluate(f"localStorage.setItem('naseq_cart_v1', JSON.stringify([{{variant_id: {variant['id']}, qty: 1}}]))")
        page.click('.cart-btn'); page.wait_for_selector('.cart-drawer.open .cd-line', timeout=5000)
        check('/shop' in page.url and page.locator('.cd-line').count() == 1, f'{label}: زر السلة يفتح السلة الجانبية دون مغادرة الصفحة')
        check('₺' in page.inner_text('.cd-sub'), f'{label}: المجموع الفرعي بالليرة من الخادم')
        page.click('.cd-line [data-inc]'); page.wait_for_timeout(700)
        cart = page.evaluate("JSON.parse(localStorage.getItem('naseq_cart_v1'))")
        check(cart[0]['qty'] == 2 and page.inner_text('.cd-line .qty span') == '2', f'{label}: زيادة الكمية من السلة الجانبية')
        page.keyboard.press('Escape'); page.wait_for_timeout(500)
        check(page.locator('.cart-drawer').count() == 0, f'{label}: Esc يغلق السلة الجانبية ويزيلها')
        page.click('.cart-btn'); page.wait_for_selector('.cart-drawer.open .cd-go')
        page.click('.cd-go'); page.wait_for_selector('#placeOrder'); page.wait_for_timeout(600)
        check(page.locator('.cart-drawer').count() == 0 and page.locator('.steps li.current').inner_text().strip().endswith('البيانات والشحن'), f'{label}: «إتمام الطلب» من السلة الجانبية + مؤشر الخطوات')
        page.goto(B + '/cart'); page.wait_for_selector('a[href="/checkout"]')
        page.click('.cart-btn'); page.wait_for_timeout(400)
        check(page.locator('.cart-drawer').count() == 0 and '/cart' in page.url, f'{label}: في صفحة السلة يبقى الزر رابطًا عاديًا')
        page.evaluate("localStorage.removeItem('naseq_cart_v1')")
        # صفحة المنتج: لوحة الشراء اللاصقة / شريط الشراء السفلي
        page.goto(B + '/p/' + shoe['slug']); page.wait_for_selector('#gImg[src]')
        if mobile:
            check(not page.locator('#buyBar').evaluate("e => e.classList.contains('show')"), 'جوال: شريط الشراء مخفي وزر الإضافة ظاهر')
            page.locator(f'#sizes .size[data-size="{variant["size"]}"]').click()
            page.mouse.wheel(0, 1600); page.wait_for_timeout(700)
            check(page.locator('#buyBar').evaluate("e => e.classList.contains('show')"), 'جوال: شريط الشراء يظهر بعد تجاوز زر الإضافة')
            page.click('#bbAdd'); page.wait_for_timeout(300)
            cart = page.evaluate("JSON.parse(localStorage.getItem('naseq_cart_v1') || '[]')")
            check(len(cart) == 1 and cart[0]['variant_id'] == variant['id'], 'جوال: زر الشريط يضيف المتغير المختار نفسه')
        else:
            page.mouse.wheel(0, 500); page.wait_for_timeout(500)
            top = page.locator('.pdp-info').bounding_box()['y']
            check(page.evaluate("getComputedStyle(document.querySelector('.pdp-info')).position") == 'sticky' and top < 200, f'كمبيوتر: لوحة الشراء لاصقة ({int(top)}px)')
            if multi:
                page.goto(B + '/shop'); page.wait_for_selector('.pcard img')
                card = page.locator(f'.pcard[href="/p/{multi["slug"]}"]')
                before = card.locator('.pc-img img').first.get_attribute('src')
                card.locator('.dot[data-img]').nth(1).hover(); page.wait_for_timeout(300)
                after = card.locator('.pc-img img').first.get_attribute('src')
                check(before != after, 'كمبيوتر: المرور على نقطة لون يعرض صورة ذلك اللون')
                page.mouse.move(5, 5); page.wait_for_timeout(300)
                check(card.locator('.pc-img img').first.get_attribute('src') == before, 'كمبيوتر: الصورة تعود عند المغادرة')
        ctx.close()
    br.close()

check(not errors, 'لا أخطاء في console' + ('' if not errors else ': ' + ' | '.join(errors[:3])))
print(f'\n{len(passes)} ناجح، {len(fails)} فاشل')
sys.exit(1 if fails else 0)
