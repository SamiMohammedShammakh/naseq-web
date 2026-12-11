"""فحص الحركات ثلاثية الأبعاد في متصفح حقيقي: الميلان واللمعة والعمق، الهيرو، الإكسسوارات، السلة،
مفتاح التذييل، تقليل الحركة، حارس الإطارات، وأن كل حركة جارية تحرّك خصائص مسموحة فقط — بلا أخطاء console.

  python3 web/scripts/depth3d_e2e.py --base http://localhost:3000 [--record DIR]
"""
import argparse, os, sys, time
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', ''))
args = ap.parse_args()
B = args.base.rstrip('/')
fails, passes, errors = [], [], []


def check(cond, label):
    (passes if cond else fails).append(label)
    print(('  ✓ ' if cond else '  ✗ ') + label, flush=True)


ALLOWED = {'opacity', 'transform', 'translate', 'rotate', 'scale', 'background-color', 'backgroundColor', 'box-shadow', 'boxShadow', 'color', 'filter', 'clipPath', 'clip-path', 'top', 'background-position', 'backgroundPosition', 'border-color', 'borderColor', '--stage', 'letter-spacing', 'border-bottom-color', 'borderBottomColor'}
PROPS = """() => document.getAnimations().flatMap((a) => { const k = a.effect?.getKeyframes?.() || []; return a.transitionProperty ? [a.transitionProperty] : k.flatMap((f) => Object.keys(f).filter((x) => !['offset', 'easing', 'composite', 'computedOffset'].includes(x))); })"""
# عمق نقطة بعد تحويل العنصر: w أكبر = أبعد عن العين
DEPTH = """(sel) => { const el = document.querySelector(sel); const m = new DOMMatrix(getComputedStyle(el).transform); const r = el.offsetWidth, h = el.offsetHeight; const f = (x, y) => m.transformPoint(new DOMPoint(x - r / 2, y - h / 2, 0, 1)).w; return { left: f(0, h / 2), right: f(r, h / 2), top: f(r / 2, 0), bottom: f(r / 2, h), id: m.isIdentity }; }"""


HW8 = "Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 })"
INIT_ON = "try { if (localStorage.getItem('naseq_3d') === null) localStorage.setItem('naseq_3d', 'on'); } catch (e) {}"  # اختيار صريح: يتجاوز حارس الإطارات (المتصفح هنا يرسم بالبرمجيات فيبطؤ)
HW2 = "Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 })"


def launch(pw):
    kw = {'args': ['--no-sandbox', '--no-proxy-server']}
    if args.chrome:
        kw['executable_path'] = args.chrome
    return pw.chromium.launch(**kw)


def wire(page):
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))


def ready(page):
    # wait_for_function يستعمل eval فتمنعه CSP الصارمة؛ نستعلم بـ evaluate (CDP) بدلًا منه
    for _ in range(150):
        if page.evaluate("document.documentElement.getAttribute('data-3d') === 'on' && !!document.querySelector('.cart-btn')"):
            return
        page.wait_for_timeout(100)
    raise SystemExit('✗ لم تُفعَّل الطبقة خلال 15 ثانية')


with sync_playwright() as pw:
    br = launch(pw)

    # ───────── الافتراضي (بلا اختيار محفوظ) ─────────
    print('— الافتراضي', flush=True)
    ctx = br.new_context(viewport={'width': 1366, 'height': 860}, locale='ar'); ctx.add_init_script(HW8)
    page = ctx.new_page(); wire(page)
    page.goto(B + '/', wait_until='load'); ready(page)
    check(page.evaluate("document.documentElement.getAttribute('data-3d')") == 'on', 'الطبقة تعمل افتراضيًا على جهاز عادي')
    check(page.evaluate("document.getElementById('m3dToggle').getAttribute('aria-pressed')") == 'true', 'مفتاح التذييل موجود وحالته «مشغّل»')
    ctx.close()

    # ───────── كمبيوتر ─────────
    print('— كمبيوتر 1366', flush=True)
    ctx = br.new_context(viewport={'width': 1366, 'height': 860}, locale='ar')
    ctx.add_init_script(HW8); ctx.add_init_script(INIT_ON)
    page = ctx.new_page(); wire(page)
    page.goto(B + '/', wait_until='load'); ready(page); page.wait_for_timeout(1500)

    # الهيرو
    hero = page.locator('.hero').bounding_box()
    page.mouse.move(hero['x'] + 40, hero['y'] + 200)
    page.mouse.move(hero['x'] + hero['width'] - 40, hero['y'] + hero['height'] - 60, steps=12)
    page.wait_for_timeout(900)
    hx = float(page.evaluate("getComputedStyle(document.querySelector('.hero')).getPropertyValue('--hx') || '0'"))
    check(hx > 0.6, f'الهيرو يتبع المؤشر (hx={hx:.2f})')
    d = page.evaluate(DEPTH, '.hero-arch')
    check(not d['id'], 'قوس الهيرو مائل في 3D فعلًا (مصفوفة غير الهوية)')
    tr = page.evaluate("getComputedStyle(document.querySelector('.hf-1')).translate")
    check(tr not in ('none', '0px', '0px 0px'), f'القطعة الطافية تتزحزح بسرعة مختلفة ({tr})')
    page.mouse.move(5, 5); page.wait_for_timeout(1000)

    # الكتالوج: ميلان البطاقة
    page.goto(B + '/shop', wait_until='load'); ready(page)
    page.wait_for_selector('.pcard .pc-img img', timeout=10000)
    card = page.locator('.pcard').first
    page.evaluate("document.querySelector('.pcard').scrollIntoView({block:'center'})"); page.wait_for_timeout(600)
    bb = card.bounding_box()
    page.mouse.move(bb['x'] + bb['width'] * 0.5, bb['y'] + bb['height'] * 0.5)
    page.mouse.move(bb['x'] + bb['width'] * 0.9, bb['y'] + bb['height'] * 0.2, steps=10)
    page.wait_for_timeout(500)
    ry = float(page.evaluate("parseFloat(document.querySelector('.pcard .pc-img').style.getPropertyValue('--ry'))"))
    rx = float(page.evaluate("parseFloat(document.querySelector('.pcard .pc-img').style.getPropertyValue('--rx'))"))
    check(ry > 3 and rx > 2, f'المؤشر أعلى اليمين ← ميلان محسوب (ry={ry:.1f}°, rx={rx:.1f}°)')
    check(abs(ry) <= 9.01 and abs(rx) <= 9.01, 'الميلان لا يتجاوز 9°')
    d = page.evaluate(DEPTH, '.pcard .pc-img')
    check(d['right'] > d['left'] and d['top'] > d['bottom'], 'الجهة التي عندها المؤشر تبتعد (كأنها تُضغط)')
    glare = page.evaluate("getComputedStyle(document.querySelector('.pcard .pc-img'), '::before').opacity")
    check(float(glare) > 0.9, 'اللمعة ظاهرة أثناء المرور')
    tx = page.evaluate("getComputedStyle(document.querySelector('.pcard .pc-img > img, .pcard .pc-img picture img')).translate")
    check(tx not in ('none',), f'طبقة الصورة تتزحزح للعمق ({tx})')
    props = page.evaluate(PROPS)
    check(all(p in ALLOWED for p in props), f'الخصائص المتحركة كلها مسموحة ({sorted(set(props))})')
    page.mouse.move(5, 5); page.wait_for_timeout(900)
    check(page.evaluate(DEPTH, '.pcard .pc-img')['id'] or abs(float(page.evaluate("parseFloat(getComputedStyle(document.querySelector('.pcard .pc-img')).getPropertyValue('--ry')) || 0"))) < 0.1, 'تعود البطاقة لوضعها عند خروج المؤشر')

    # النقر يصفّر الميلان ويفتح المنتج
    bb = card.bounding_box()
    page.mouse.move(bb['x'] + bb['width'] * 0.8, bb['y'] + bb['height'] * 0.3, steps=6)
    page.mouse.down(); page.wait_for_timeout(30)
    check(page.evaluate("document.querySelector('.pcard .pc-img').style.getPropertyValue('--ry')") == '', 'الضغط يصفّر الزاوية فورًا (انتقال الصفحة لا يلتقط صورة مائلة)')
    page.mouse.up(); page.wait_for_url('**/p/**', timeout=8000)
    check('/p/' in page.url, 'فتح صفحة المنتج يعمل')

    # السلة: الإضافة ← دوران الصورة الطائرة وقلب العدّاد
    page.wait_for_selector('#add', timeout=8000)
    sz = page.locator('.sizes .size:not([disabled])').first
    if sz.count(): sz.click()
    col_needed = page.locator('.swatches .swatch:not([disabled])').first
    before = page.evaluate("document.querySelector('.cart-count')?.textContent || '0'")
    page.click('#add')
    saw_rot = False; saw_flip = False
    for _ in range(14):
        info = page.evaluate("() => ({ rot: document.getAnimations().some(a => (a.effect?.getKeyframes?.() || []).some(k => 'rotate' in k)), flip: document.getAnimations().some(a => a.effect?.target?.classList?.contains('cart-count') && (a.effect.getKeyframes?.() || []).some(k => String(k.transform).includes('rotateX'))) })")
        saw_rot = saw_rot or info['rot']; saw_flip = saw_flip or info['flip']
        page.wait_for_timeout(60)
    after = page.evaluate("document.querySelector('.cart-count')?.textContent || '0'")
    check(after != before, f'العدّاد تغيّر ({before} ← {after})')
    check(saw_rot, 'الصورة الطائرة تدور حول المحور الرأسي')
    check(saw_flip, 'العدّاد يقلب كلوح أرقام')
    page.wait_for_timeout(1200)

    # الإكسسوارات: ميلان المنتج في المشهد
    page.goto(B + '/c/accessories', wait_until='load'); ready(page)
    page.wait_for_selector('.acc-card', timeout=10000)
    page.locator('.acc-card').first.click(); page.wait_for_timeout(1400)
    z = page.locator('#accFocus').bounding_box()
    page.mouse.move(z['x'] + z['width'] * 0.3, z['y'] + z['height'] * 0.5)
    page.mouse.move(z['x'] + z['width'] * 0.85, z['y'] + z['height'] * 0.5, steps=10); page.wait_for_timeout(500)
    ry = page.evaluate("document.querySelector('#accFig').style.getPropertyValue('--ry')")
    check(ry not in ('', '0deg'), f'منتج الإكسسوارات يميل نحو المؤشر ({ry})')
    page.mouse.move(5, 5); page.wait_for_timeout(300)

    # المفتاح: إيقاف ← لا ميلان ويُحفظ ← تشغيل
    page.goto(B + '/', wait_until='load'); ready(page)
    page.evaluate("document.getElementById('m3dToggle').scrollIntoView({block:'center'})"); page.wait_for_timeout(300)
    page.click('#m3dToggle'); page.wait_for_timeout(200)
    check(page.evaluate("document.documentElement.getAttribute('data-3d')") == 'off', 'المفتاح يوقف الطبقة')
    check(page.evaluate("localStorage.getItem('naseq_3d')") == 'off', 'الاختيار يُحفظ')
    check(page.evaluate("document.getElementById('m3dToggle').getAttribute('aria-pressed')") == 'false', 'حالة المفتاح تتحدّث (aria-pressed)')
    page.goto(B + '/shop', wait_until='load'); page.wait_for_selector('.pcard .pc-img img', timeout=10000); page.wait_for_timeout(800)
    bb = page.locator('.pcard').first.bounding_box()
    page.mouse.move(bb['x'] + bb['width'] * 0.5, bb['y'] + bb['height'] * 0.5)
    page.mouse.move(bb['x'] + bb['width'] * 0.9, bb['y'] + bb['height'] * 0.2, steps=8); page.wait_for_timeout(500)
    check(page.evaluate("document.documentElement.getAttribute('data-3d')") == 'off' and page.evaluate("document.querySelector('.pcard .pc-img').style.getPropertyValue('--ry')") == '', 'بعد إعادة التحميل تبقى مطفأة بلا ميلان')
    page.evaluate("localStorage.removeItem('naseq_3d')")
    page.goto(B + '/?3d=off', wait_until='load'); page.wait_for_timeout(1500)
    check(page.evaluate("document.documentElement.getAttribute('data-3d')") == 'off', 'الرابط ‎?3d=off‎ يوقفها')
    page.goto(B + '/?3d=on', wait_until='load'); ready(page)
    check(page.evaluate("document.documentElement.getAttribute('data-3d')") == 'on', 'الرابط ‎?3d=on‎ يعيدها')
    ctx.close()

    # ───────── حارس الإطارات: معالج مخنوق جدًا ← تتوقف لهذه الجلسة فقط ─────────
    print('— حارس الأداء', flush=True)
    ctx = br.new_context(viewport={'width': 1366, 'height': 860}, locale='ar')
    ctx.add_init_script(HW8)
    page = ctx.new_page(); wire(page)
    page.goto(B + '/shop', wait_until='load'); ready(page); page.wait_for_selector('.pcard .pc-img img', timeout=10000)
    cdp = ctx.new_cdp_session(page); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 40})
    bb = page.locator('.pcard').first.bounding_box()
    t0 = time.time(); off = False
    while time.time() - t0 < 25 and not off:
        for i in range(8):
            page.mouse.move(bb['x'] + 30 + i * 18, bb['y'] + 40 + i * 14)
        off = page.evaluate("document.documentElement.getAttribute('data-3d')") == 'off'
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
    check(off, 'عند هبوط الإطارات تتوقف الطبقة تلقائيًا')
    check(page.evaluate("localStorage.getItem('naseq_3d')") is None, 'الإيقاف التلقائي لا يغيّر اختيار الزائر المحفوظ')
    ctx.close()

    # ───────── جهاز ضعيف (نواتان أو أقل) ─────────
    print('— جهاز ضعيف', flush=True)
    ctx = br.new_context(viewport={'width': 1366, 'height': 860}, locale='ar')
    ctx.add_init_script(HW2)
    page = ctx.new_page(); wire(page)
    page.goto(B + '/', wait_until='load'); page.wait_for_timeout(2500)
    check(page.evaluate("document.documentElement.getAttribute('data-3d')") == 'off', 'الجهاز الضعيف ← مطفأة افتراضيًا')
    page.evaluate("document.getElementById('m3dToggle').scrollIntoView({block:'center'})"); page.click('#m3dToggle'); page.wait_for_timeout(200)
    check(page.evaluate("document.documentElement.getAttribute('data-3d')") == 'on', 'ويستطيع الزائر تشغيلها بنفسه من التذييل')
    ctx.close()

    # ───────── تقليل الحركة ─────────
    print('— تقليل الحركة', flush=True)
    ctx = br.new_context(viewport={'width': 1366, 'height': 860}, locale='ar', reduced_motion='reduce')
    page = ctx.new_page(); wire(page)
    page.goto(B + '/', wait_until='load'); page.wait_for_timeout(2500)
    check(page.evaluate("document.documentElement.getAttribute('data-3d')") == 'off', 'تقليل الحركة ← الطبقة مطفأة')
    page.evaluate("document.getElementById('siteFooter').scrollIntoView()")
    check(page.evaluate("getComputedStyle(document.getElementById('m3dToggle')).display") == 'none', 'المفتاح مخفي (لا معنى له)')
    check(page.evaluate("getComputedStyle(document.querySelector('.hero-arch')).transform") == 'none', 'قوس الهيرو بلا تحويل')
    page.goto(B + '/shop', wait_until='load'); page.wait_for_selector('.pcard .pc-img img', timeout=10000); page.wait_for_timeout(600)
    bb = page.locator('.pcard').first.bounding_box()
    page.mouse.move(bb['x'] + bb['width'] * 0.5, bb['y'] + bb['height'] * 0.5)
    page.mouse.move(bb['x'] + bb['width'] * 0.9, bb['y'] + bb['height'] * 0.2, steps=8); page.wait_for_timeout(400)
    check(page.evaluate("document.querySelector('.pcard .pc-img').style.getPropertyValue('--ry')") == '', 'لا ميلان مع تقليل الحركة')
    ctx.close()

    # ───────── جوال ─────────
    print('— جوال 390', flush=True)
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, locale='ar', is_mobile=True, has_touch=True, device_scale_factor=2)
    ctx.add_init_script(HW8); ctx.add_init_script(INIT_ON)
    page = ctx.new_page(); wire(page)
    page.goto(B + '/', wait_until='load'); ready(page); page.wait_for_timeout(1500)
    anims = page.evaluate("document.getAnimations().map(a => a.animationName || '').filter(Boolean)")
    check('heroDrift' in anims, 'الهيرو ينجرف ببطء على الجوال')
    st = page.evaluate("(() => { const a = document.getAnimations().find(x => x.animationName === 'heroDrift'); return a && a.playState; })()")
    check(st == 'running', 'الانجراف يعمل والهيرو ظاهر')
    page.evaluate("window.scrollTo(0, 2400)"); page.wait_for_timeout(700)
    st = page.evaluate("(() => { const a = document.getAnimations().find(x => x.animationName === 'heroDrift'); return a && a.playState; })()")
    check(st in ('paused', 'idle', None), 'يتوقف حين يخرج الهيرو من الشاشة')
    page.evaluate("window.scrollTo(0, 0)")
    check(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), 'لا تمرير أفقي')
    page.goto(B + '/shop', wait_until='load'); page.wait_for_selector('.pcard .pc-img img', timeout=10000)
    page.tap('.pcard'); page.wait_for_url('**/p/**', timeout=8000)
    check('/p/' in page.url, 'اللمس على بطاقة يفتح المنتج (لا يعيقه الميلان)')
    ctx.close()
    br.close()

bad = [e for e in errors if 'favicon' not in e]
check(not bad, 'لا أخطاء console' + (f' — {bad[:3]}' if bad else ''))
print(f'\n{len(passes)} ناجح، {len(fails)} فاشل')
sys.exit(1 if fails else 0)
