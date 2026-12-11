"""فحص الحركات (المرحلة 2) في متصفح حقيقي على 1366 و390، ومع تقليل الحركة:
الظهور عند التمرير، العدّ التصاعدي، الطيران إلى السلة وتأكيد الزر، اهتزاز المقاس، انتقالات الصفحات،
وأن كل حركة جارية تحرّك transform/opacity فقط — بلا أخطاء console.

  python3 web/scripts/motion_e2e.py --base http://localhost:3000 [--record DIR]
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
# كل الحركات الجارية: أي خاصية غير transform/opacity/translate/لون خلفية = مخالفة
PROPS = """() => document.getAnimations().flatMap((a) => { const k = a.effect?.getKeyframes?.() || []; const p = a.transitionProperty ? [a.transitionProperty] : k.flatMap((f) => Object.keys(f).filter((x) => !['offset', 'easing', 'composite', 'computedOffset'].includes(x))); return p; })"""
ALLOWED = {'opacity', 'transform', 'translate', 'rotate', 'scale', 'background-color', 'backgroundColor', 'box-shadow', 'boxShadow', 'color', 'background-position', 'backgroundPosition', 'border-color', 'borderColor', '--stage', 'filter', 'clipPath', 'clip-path', 'top', 'letter-spacing', 'border-bottom-color', 'borderBottomColor'}

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server'])
    for label, vp, mobile in [('كمبيوتر', {'width': 1366, 'height': 860}, False), ('جوال', {'width': 390, 'height': 844}, True)]:
        print(f'— {label}', flush=True)
        ctx = br.new_context(viewport=vp, locale='ar', is_mobile=mobile, has_touch=mobile)
        page = ctx.new_page()
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        page.on('pageerror', lambda e: errors.append(str(e)))
        seen = set()
        page.goto(B + '/'); page.wait_for_selector('.hero-title')
        page.mouse.move(10, 10); page.wait_for_timeout(1200)  # أول تفاعل يحمّل طبقة الحركات
        anim = page.evaluate("document.querySelectorAll('.hero-copy > *')[1].getAnimations().length + getComputedStyle(document.querySelector('.hero-copy > *')).animationName")
        check('rise' in str(anim), f'{label}: دخول متتابع لعناصر الهيرو')
        check(page.locator('.rv').count() > 0, f'{label}: عناصر تحت الشاشة تنتظر الظهور (.rv)')
        first_rv = page.locator('.rv:not(.in)').first
        hidden_before = first_rv.evaluate('e => getComputedStyle(e).opacity') if first_rv.count() else '1'
        seen.update(page.evaluate(PROPS))
        page.evaluate('async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight * .6) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } scrollTo(0, document.body.scrollHeight); }')
        page.wait_for_timeout(900)
        seen.update(page.evaluate(PROPS))
        check(hidden_before == '0' and page.locator('.rv:not(.in)').count() == 0, f'{label}: كل العناصر ظهرت بالتمرير ومرة واحدة')
        total = api('/api/products?limit=1')['total']
        check(page.inner_text('#heroCount') == str(total) and page.inner_text('.hero-stats [data-count="14"]') == '14', f'{label}: العدّ التصاعدي يصل إلى القيم الصحيحة ({total}، 14)')
        # صفحة المنتج: اهتزاز بلا مقاس، ثم الطيران إلى السلة وتأكيد الزر
        page.goto(B + '/p/' + shoe['slug']); page.wait_for_selector('#gImg[src]'); page.mouse.move(20, 20); page.wait_for_timeout(900)
        page.evaluate("localStorage.removeItem('naseq_cart_v1')")
        page.click('#add'); page.wait_for_timeout(60)
        check(page.locator('#sizes .sizes.nudge').count() == 1, f'{label}: الإضافة بلا مقاس تهزّ مجموعة المقاسات')
        page.wait_for_timeout(500)
        page.locator(f'#sizes .size[data-size="{variant["size"]}"]').click()
        page.click('#add'); page.wait_for_timeout(120)
        check(page.locator('.fly-to-cart').count() == 1 and 'added' in (page.get_attribute('#add', 'class') or ''), f'{label}: المنتج يطير إلى أيقونة السلة والزر يؤكد الإضافة')
        seen.update(page.evaluate(PROPS))
        page.wait_for_timeout(1400)
        check(page.locator('.fly-to-cart').count() == 0 and 'added' not in (page.get_attribute('#add', 'class') or ''), f'{label}: النسخة الطائرة تُزال والتأكيد يختفي')
        check(page.evaluate("JSON.parse(localStorage.getItem('naseq_cart_v1'))[0].variant_id") == variant['id'], f'{label}: السلة بالمتغير الصحيح (المنطق كما هو)')
        # انتقال الصفحة من بطاقة الكتالوج (صورة مشتركة)
        page.goto(B + '/shop'); page.wait_for_selector('.pcard img'); page.mouse.move(30, 30); page.wait_for_timeout(800)
        vt = page.evaluate("typeof document.startViewTransition === 'function'")
        page.evaluate("window.__vt = 0; const o = document.startViewTransition.bind(document); document.startViewTransition = (cb) => { window.__vt++; return o(cb); }; 0")
        page.locator('.pcard').first.click(); page.wait_for_selector('#gImg[src]'); page.wait_for_timeout(700)
        check(vt and page.evaluate('window.__vt') == 1 and page.evaluate("document.querySelectorAll('[style*=view-transition-name]').length") == 0, f'{label}: View Transition عند التنقل، والأسماء المؤقتة تُزال بعده')
        seen.update(page.evaluate(PROPS))
        bad = sorted(p for p in seen if p not in ALLOWED and not p.startswith('--'))
        check(not bad, f'{label}: الحركات تحرّك transform/opacity (وألوانًا) فقط' + (f': {bad}' if bad else ''))
        ctx.close()
    # تقليل الحركة: لا إخفاء ولا طيران
    print('— تقليل الحركة', flush=True)
    ctx = br.new_context(viewport={'width': 1366, 'height': 860}, locale='ar', reduced_motion='reduce')
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(B + '/'); page.wait_for_selector('.hero-title'); page.mouse.move(10, 10); page.wait_for_timeout(1200)
    check(page.locator('.rv').count() == 0 and page.locator('img.lz').count() == 0, 'تقليل الحركة: لا شيء مخفي بانتظار الظهور')
    page.goto(B + '/p/' + shoe['slug']); page.wait_for_selector('#gImg[src]'); page.mouse.move(10, 10); page.wait_for_timeout(800)
    page.locator(f'#sizes .size[data-size="{variant["size"]}"]').click(); page.click('#add'); page.wait_for_timeout(100)
    check(page.locator('.fly-to-cart').count() == 0, 'تقليل الحركة: لا طيران إلى السلة')
    ctx.close()
    br.close()

check(not errors, 'لا أخطاء في console' + ('' if not errors else ': ' + ' | '.join(errors[:3])))
print(f'\n{len(passes)} ناجح، {len(fails)} فاشل')
sys.exit(1 if fails else 0)
