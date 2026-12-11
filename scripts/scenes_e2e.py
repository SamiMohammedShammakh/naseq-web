"""فحص سلوك معارض نَسَق الثلاثة في متصفح حقيقي (Playwright + Chrome) وتسجيل مقاطعها.

  python3 scripts/scenes_e2e.py --base http://localhost:3000                      # فحص سريع (كمبيوتر + جوال)
  python3 scripts/scenes_e2e.py --base http://localhost:3000 --record out/videos   # تسجيل مقاطع بإيقاع هادئ

لا يكتفي بتحميل الصفحات: يتحقق أن صورة العارض تتبدّل فعلًا إلى القطعة المختارة، وأن الحذاء يطير من الرف،
وأن صورة الإكسسوار والخلفية يتغيّران معًا، وأن الضغط السريع يستقر على آخر اختيار، وأن الأسهم والسحب
يعملان في RTL وLTR، وأن «تقليل الحركة» يبدّل فورًا، وأن الإضافة للسلة تأخذ المنتج واللون والمقاس الظاهرين.
"""
import argparse, json, os, sys, time, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--record', default='')
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
ap.add_argument('--only', default='')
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
    time.sleep(s if REC else min(s, 0.15))


def media_for(p, color_id, role):
    ms = p.get('media', [])
    for pred in (lambda m: m['color_id'] == color_id and m['role'] == role, lambda m: m['role'] == role and not m['color_id']):
        for m in ms:
            if pred(m):
                return m
    return None


def first_color(p):
    return next((c['id'] for c in p['colors'] if c['in_stock']), p['colors'][0]['id'])


def front(page, fig):
    return page.evaluate(f"document.querySelector('{fig} .layer.is-front')?.getAttribute('src')")


def wait_front(page, fig, src, timeout=4000):
    try:
        page.wait_for_function(f"(s) => document.querySelector('{fig} .layer.is-front')?.getAttribute('src') === s", arg=src, timeout=timeout)
        return True
    except Exception:  # noqa: BLE001
        return False


def swipe(page, sel, dx):
    box = page.locator(sel).bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    page.evaluate("""([sel, x, y, dx]) => {
      const el = document.querySelector(sel);
      const ev = (t, cx) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: cx, clientY: y, isPrimary: true }));
      ev('pointerdown', x); ev('pointermove', x + dx / 2); ev('pointerup', x + dx);
    }""", [sel, x, y, dx])


CL = api('/api/gallery/clothing')['items']
SH = api('/api/gallery/shoes')['items']
AC = api('/api/gallery/accessories')['items']


def running(page, sel):
    """عدد الحركات الجارية داخل عنصر (يثبت أن الانتقال حركة فعلية لا تبديل فوري)"""
    return page.evaluate("(s) => { const el = document.querySelector(s); return el ? el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length : 0; }", sel)


def box(page, sel):
    return page.locator(sel).first.bounding_box()


def open_details(page, p, color_id, img_src, label):
    href = page.locator('#details').get_attribute('href')
    check(f"/p/{p['slug']}" in href and f'color={color_id}' in href, f'{label}: «عرض التفاصيل» يشير إلى المنتج واللون الظاهرين')
    pause(1.0)
    page.locator('#details').click()
    page.wait_for_url(f"**/p/{p['slug']}?color={color_id}*")
    ok = True
    try:
        page.wait_for_function("(s) => document.querySelector('#gImg')?.getAttribute('src') === s", arg=img_src, timeout=5000)
    except Exception:  # noqa: BLE001
        ok = False
    color = next(c for c in p['colors'] if c['id'] == color_id)
    check(ok and page.locator('#colorName').inner_text().strip() == color['name'], f'{label}: صفحة التفاصيل بالمنتج واللون والصورة نفسها')
    pause(2.2)


def clothing(page, mobile):
    print(f'— الملابس ({"جوال" if mobile else "كمبيوتر"})', flush=True)
    n = len(CL)
    page.goto(B + '/c/clothing')
    page.wait_for_selector('#clInfo h2')
    page.wait_for_timeout(700)
    m = lambda i: media_for(CL[i], first_color(CL[i]), 'model')
    # الدخول: العارض بالقطعة الأولى في الوسط، والتالية جهة اليسار والسابقة جهة اليمين (RTL)، وزرّا التنقّل ظاهران
    check(front(page, '#clModel') == m(0)['url_lg'], 'الدخول: العارض يرتدي القطعة الأولى')
    mid = box(page, '#clModel')
    nxt, prv = box(page, '.cl-card[data-pos="1"]'), box(page, '.cl-card[data-pos="-1"]')
    cx = mid['x'] + mid['width'] / 2
    check(nxt['x'] + nxt['width'] / 2 < cx < prv['x'] + prv['width'] / 2, 'الدوّارة حول العارض: التالية يسارًا والسابقة يمينًا (اتجاه العربية)')
    check(page.locator('#clStage .g-nav.next').is_visible() and page.locator('#clStage .g-nav.prev').is_visible(), 'زرّا السابق والتالي ظاهران على حافتي المشهد')
    check(page.locator('#clInfo .cl-count').inner_text().strip() == f'01 / {n:02d}', 'العدّاد 01 / ' + f'{n:02d}')
    pause(1.6)
    # الاختيار الأول: النقر على القطعة التالية — إلباس من الأعلى للأسفل، والبطاقات تنزلق معه
    page.locator('.cl-card[data-i="1"]').click()
    page.wait_for_timeout(120)
    moving = running(page, '#clStage')
    check(moving > 0, f'الاختيار يبدأ حركة فعلية (حركات جارية: {moving})')
    check(page.evaluate("getComputedStyle(document.querySelector('#clModel .wipe-line')).opacity") != '0', 'خط الضوء ظاهر أثناء الإلباس')
    check(wait_front(page, '#clModel', m(1)['url_lg']), f'النقر يلبس العارض «{CL[1]["name"]}» في مكانه')
    page.wait_for_timeout(750)
    check(running(page, '#clModel') == 0, 'الحركة تستقر خلال ‎0.6‎ ثانية تقريبًا')
    check(page.locator('#clInfo h2').inner_text() == CL[1]['name'] and page.locator('#clInfo .cl-count').inner_text().strip() == f'02 / {n:02d}', 'الاسم والعدّاد يتبعان القطعة')
    check(page.locator('.cl-card[data-i="1"]').get_attribute('data-pos') == '0' and page.locator('.cl-card[data-i="0"]').get_attribute('data-pos') == '-1', 'البطاقات انزلقت: المختارة على العارض والسابقة إلى جانبه')
    pause(1.6)
    # القطعة الثانية: زر التالي (كمبيوتر) أو السحب (جوال)
    if mobile:
        swipe(page, '#clStage', 140)  # RTL: السحب نحو اليمين = التالي
    else:
        page.locator('#clStage .g-nav.next').click()
    check(wait_front(page, '#clModel', m(2 % n)['url_lg']), ('السحب' if mobile else 'زر التالي') + f': «{CL[2 % n]["name"]}»')
    page.wait_for_timeout(750)
    pause(1.6)
    if not REC:
        if not mobile:
            page.locator('#clStage').focus()
            page.keyboard.press('ArrowRight')  # RTL: السابق
            check(wait_front(page, '#clModel', m(1)['url_lg']), 'السهم الأيمن = السابق (RTL)')
            page.keyboard.press('ArrowLeft')
            check(wait_front(page, '#clModel', m(2 % n)['url_lg']), 'السهم الأيسر = التالي (RTL)')
            page.wait_for_timeout(700)
        else:
            page.locator('.cl-card[data-pos="-1"]').tap()
            check(wait_front(page, '#clModel', m(1)['url_lg']), 'النقر على البطاقة المجاورة على الجوال')
            swipe(page, '#clStage', 140)
            check(wait_front(page, '#clModel', m(2 % n)['url_lg']), 'السحب مرة أخرى')
            page.wait_for_timeout(700)
        # اختيار سريع: أربع ضغطات متتالية تستقر على الأخيرة
        for _ in range(4):
            page.locator('#clStage .g-nav.next').click(delay=5)
        last = (2 + 4) % n
        check(wait_front(page, '#clModel', m(last)['url_lg']), 'الاختيار السريع يستقر على آخر قطعة')
        page.wait_for_timeout(800)
        check(page.locator('#clInfo h2').inner_text() == CL[last]['name'] and page.locator('#clModel .layer.is-front').count() == 1 and running(page, '#clStage') == 0, 'البيانات والبطاقات لآخر اختيار، بلا حركات عالقة')
        if last != 2 % n:
            page.locator(f'.cl-card[data-i="{2 % n}"]').click()
            wait_front(page, '#clModel', m(2 % n)['url_lg'])
            page.wait_for_timeout(750)
    p = CL[2 % n]
    open_details(page, p, first_color(p), m(2 % n)['url_lg'], 'الملابس')


def shoes(page, mobile):
    print(f'— الأحذية ({"جوال" if mobile else "كمبيوتر"})', flush=True)
    n = len(SH)
    a = lambda i: media_for(SH[i], first_color(SH[i]), 'alone')
    page.goto(B + '/c/shoes')
    page.wait_for_selector('.shelf-item img')
    page.wait_for_timeout(700)
    check(page.locator('#shScene').get_attribute('data-mode') == 'wall' and page.locator('#shFocus').get_attribute('aria-hidden') == 'true', 'الدخول: جدار الرفوف أولًا بلا اختيار مسبق')
    check(page.locator('.shelf-item').count() == n and page.locator('.shelf-item[aria-pressed="true"]').count() == 0, f'{n} أزواج، ضوء لكل زوج')
    pause(1.8)
    # الاختيار الأول: الحذاء يخرج من مكانه على الرف إلى المنصة ويكبر
    start = box(page, '.shelf-item[data-i="1"] img')
    page.locator('.shelf-item[data-i="1"]').click()
    flown = None
    try:
        page.wait_for_selector('.sh-flyer', timeout=2000)
        flown = page.evaluate("() => { const f = document.querySelector('.sh-flyer'); const r = f.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width } }")
    except Exception:  # noqa: BLE001
        pass
    check(flown is not None, 'نسخة الحذاء تنطلق من الرف')
    check(page.locator('#shScene').get_attribute('data-mode') == 'focus', 'الجدار يتغبّش والمنصة تظهر')
    check(wait_front(page, '#shFig', a(1)['url_lg']), f'«{SH[1]["name"]}» يستقر على المنصة')
    page.wait_for_timeout(900)
    big = box(page, '#shFig .layer.is-front')
    check(big['width'] > start['width'] * 1.4, f'الحذاء كبر على المنصة ({int(start["width"])}px ← {int(big["width"])}px)')
    check(page.locator('.sh-flyer').count() == 0, 'لا تبقى نسخة طائرة بعد الهبوط')
    check(page.locator('#shCount').inner_text().strip() == f'02 / {n:02d}' and page.locator('#shoeInfo h2').inner_text() == SH[1]['name'], 'العدّاد والتفاصيل للحذاء المختار')
    check(page.locator('#shBack').is_visible() and page.locator('#shStage .g-nav.next').is_visible(), 'زر «العودة إلى الرف» وزرّا التنقّل ظاهرة')
    pause(1.8)
    # الحذاء الثاني: انزلاق جانبي
    if mobile:
        swipe(page, '#shStage', 140)
    else:
        page.locator('#shStage .g-nav.next').click()
    page.wait_for_timeout(100)
    check(running(page, '#shFig') > 0, 'التالي: انزلاق جانبي')
    check(wait_front(page, '#shFig', a(2 % n)['url_lg']), ('السحب' if mobile else 'زر التالي') + f': «{SH[2 % n]["name"]}»')
    page.wait_for_timeout(750)
    check(page.locator('#shCount').inner_text().strip() == f'{(2 % n) + 1:02d} / {n:02d}', 'العدّاد يتبع الانتقال')
    pause(1.6)
    target = 2 % n
    if not REC:
        if not mobile:
            page.locator('#shStage').focus()
            page.keyboard.press('ArrowRight')
            check(wait_front(page, '#shFig', a(1)['url_lg']), 'السهم الأيمن = السابق (RTL)')
            page.keyboard.press('ArrowLeft')
            check(wait_front(page, '#shFig', a(target)['url_lg']), 'السهم الأيسر = التالي (RTL)')
            page.wait_for_timeout(700)
        for _ in range(4):
            page.locator('#shStage .g-nav.next').click(delay=5)
        last = (target + 4) % n
        check(wait_front(page, '#shFig', a(last)['url_lg']), 'الاختيار السريع يستقر على آخر حذاء')
        page.wait_for_timeout(800)
        check(page.locator('#shoeInfo h2').inner_text() == SH[last]['name'] and running(page, '#shFig') == 0, 'التفاصيل لآخر حذاء، بلا حركات عالقة')
        # المقاس والسلة بالمتغير الظاهر
        size_btn = page.locator('#shoeInfo .size:not([disabled])').first
        size = size_btn.get_attribute('data-size')
        size_btn.click()
        page.evaluate("localStorage.removeItem('naseq_cart_v1')")
        page.locator('#shoeInfo #add').click()
        page.wait_for_timeout(300)
        cart = page.evaluate("JSON.parse(localStorage.getItem('naseq_cart_v1') || '[]')")
        full = api('/api/products/' + SH[last]['slug'])
        want = next(v for v in full['variants'] if v['color_id'] == first_color(SH[last]) and v['size'] == size)
        check(len(cart) == 1 and cart[0]['variant_id'] == want['id'], f'السلة: الحذاء الظاهر بالمقاس {size}')
        # العودة إلى الرف بـ Esc، ثم فتح الحذاء المطلوب من جديد
        page.locator('#shStage').focus()
        page.keyboard.press('Escape')
        page.wait_for_timeout(900)
        check(page.locator('#shScene').get_attribute('data-mode') == 'wall' and page.locator('.sh-flyer').count() == 0, 'Esc / «العودة إلى الرف» تعيد الجدار')
        page.locator(f'.shelf-item[data-i="{target}"]').click()
        wait_front(page, '#shFig', a(target)['url_lg'])
        page.wait_for_timeout(900)
    open_details(page, SH[target], first_color(SH[target]), a(target)['url_lg'], 'الأحذية')


def accessories(page, mobile):
    print(f'— الإكسسوارات ({"جوال" if mobile else "كمبيوتر"})', flush=True)
    looks = [(p, c) for p in AC for c in p['colors']]
    N = len(looks)
    img = lambda k: media_for(looks[k][0], looks[k][1]['id'], 'alone')['url_lg']
    stage_bg = lambda: page.evaluate("getComputedStyle(document.getElementById('stage')).getPropertyValue('--stage').trim()")
    page.goto(B + '/c/accessories')
    page.wait_for_selector('.acc-card img')
    page.wait_for_timeout(700)
    check(page.locator('#stage').get_attribute('data-mode') == 'overview' and page.locator('.acc-card').count() == N, f'الدخول: نظرة عامة على الألوان ({N}) بخلفية محايدة')
    bg0 = stage_bg()
    pause(1.8)
    # الاختيار الأول: اللون يقترب إلى الوسط والخلفية تتحوّل إلى درجته
    page.locator('.acc-card[data-k="0"]').click()
    flew = True
    try:
        page.wait_for_selector('.acc-flyer', timeout=2000)
    except Exception:  # noqa: BLE001
        flew = False
    check(flew, 'اللون المختار يقترب من مكانه في النظرة العامة إلى الوسط')
    check(wait_front(page, '#accFig', img(0)), f'«{looks[0][1]["name"]}» في وسط المشهد')
    page.wait_for_timeout(900)
    bg1 = stage_bg()
    check(bg1 != bg0, f'الخلفية تحوّلت إلى درجة اللون ({bg0} ← {bg1})')
    check(page.locator('#stageInfo .color-name').inner_text() == looks[0][1]['name'] and page.locator('#accCount').inner_text().strip() == f'01 / {N:02d}', 'اسم اللون والعدّاد')
    pause(1.8)
    # اللون الثاني: انزلاق أفقي والخلفية معه
    if mobile:
        swipe(page, '#accStage', 140)
    else:
        page.locator('#accStage .g-nav.next').click()
    page.wait_for_timeout(100)
    check(running(page, '#accFig') > 0, 'التالي: انزلاق أفقي')
    check(wait_front(page, '#accFig', img(1 % N)), ('السحب' if mobile else 'زر التالي') + f': «{looks[1 % N][1]["name"]}»')
    page.wait_for_timeout(900)
    check(stage_bg() != bg1, 'الخلفية تبدّلت مع اللون بالمدة نفسها')
    check(page.locator('#accCount').inner_text().strip() == f'{(1 % N) + 1:02d} / {N:02d}', 'العدّاد يتبع اللون')
    pause(1.6)
    cur = 1 % N
    if not REC:
        if not mobile:
            page.locator('#accStage').focus()
            page.keyboard.press('ArrowRight')
            check(wait_front(page, '#accFig', img(0)), 'السهم الأيمن = السابق (RTL)')
            page.keyboard.press('ArrowLeft')
            check(wait_front(page, '#accFig', img(cur)), 'السهم الأيسر = التالي (RTL)')
            page.wait_for_timeout(800)
        for _ in range(3):
            page.locator('#accStage .g-nav.next').click(delay=5)
        last = (cur + 3) % N
        check(wait_front(page, '#accFig', img(last)), 'الاختيار السريع يستقر على آخر لون')
        page.wait_for_timeout(900)
        check(page.locator('#stageInfo .color-name').inner_text() == looks[last][1]['name'] and running(page, '#accFig') == 0, 'الاسم والخلفية لآخر لون')
        ok = page.evaluate("""() => { const st = document.getElementById('stage'); const c = getComputedStyle(st).color; return st.classList.contains('light') ? c === 'rgb(25, 25, 24)' : c !== 'rgb(25, 25, 24)'; }""")
        check(ok, 'لون النص يتبع فاتحية الخلفية')
        if last != cur:
            page.locator(f'#stageInfo .acc-prev[data-color="{looks[cur][1]["id"]}"]').click()
            check(wait_front(page, '#accFig', img(cur)), 'معاينة اللون تبدّله مباشرة')
            page.wait_for_timeout(900)
    open_details(page, looks[cur][0], looks[cur][1]['id'], img(cur), 'الإكسسوارات')


def catalog(page, mobile):
    print(f'— كل المنتجات ({"جوال" if mobile else "كمبيوتر"})', flush=True)
    page.goto(B + '/shop')
    page.wait_for_selector('.pcard')
    if mobile:
        first = page.locator('.pcard').first.bounding_box()
        check(first['y'] < 560, f'الشبكة تظهر مبكرًا على الجوال (أول بطاقة عند {int(first["y"])}px)')
        check(page.locator('#filters').bounding_box()['y'] > 800, 'لوحة الفلاتر مخفية حتى الطلب')
        page.locator('#filtersToggle').click()
        page.wait_for_timeout(500)
        check(page.locator('#filters').bounding_box()['y'] < 800, 'زر «الفلاتر» يفتح اللوحة')
        page.select_option('#f-sort', 'price_asc')
        page.locator('#filtersApply').click()
        page.wait_for_timeout(700)
        check(page.locator('#fCount').inner_text() == '1' and 'sort=price_asc' in page.url, 'الفلتر يُطبَّق ويظهر عدده')
        page.fill('#cat-q', 'جلد')
        page.press('#cat-q', 'Enter')
        page.wait_for_url('**/search?q=*')
        page.wait_for_selector('.pcard')
        check(page.locator('.pcard').count() > 0, 'البحث بجانب الفلاتر يعمل')
    else:
        bg = page.evaluate("getComputedStyle(document.querySelector('.catalog-page')).backgroundImage")
        check('gradient' in bg, 'خلفية عاجية بتدرّج رملي قرب العنوان')


def extra_checks(browser):
    print('— تقليل الحركة واتجاه LTR', flush=True)
    ctx = browser.new_context(viewport={'width': 1366, 'height': 860}, reduced_motion='reduce', locale='ar')
    page = ctx.new_page()
    page.goto(B + '/c/clothing')
    page.wait_for_selector('#clInfo h2')
    page.locator('.cl-card[data-i="1"]').click()
    page.wait_for_timeout(80)
    check(front(page, '#clModel') == media_for(CL[1], first_color(CL[1]), 'model')['url_lg'] and running(page, '#clStage') == 0, 'تقليل الحركة: الملابس تتبدّل فورًا')
    page.goto(B + '/c/shoes')
    page.wait_for_selector('.shelf-item img')
    page.locator('.shelf-item[data-i="1"]').click()
    page.wait_for_timeout(80)
    check(page.locator('.sh-flyer').count() == 0 and front(page, '#shFig') == media_for(SH[1], first_color(SH[1]), 'alone')['url_lg'], 'تقليل الحركة: الحذاء على المنصة بلا طيران')
    # LTR (للواجهة التركية/الإنجليزية لاحقًا): السهم الأيمن والسحب نحو اليسار = التالي، والتالية جهة اليمين
    page.goto(B + '/c/clothing')
    page.wait_for_selector('#clInfo h2')
    page.evaluate("document.documentElement.dir = 'ltr'")
    page.wait_for_timeout(100)
    mid, nxt = box(page, '#clModel'), box(page, '.cl-card[data-pos="1"]')
    check(nxt['x'] > mid['x'] + mid['width'] / 2, 'LTR: القطعة التالية جهة اليمين')
    page.locator('#clStage').focus()
    page.keyboard.press('ArrowRight')
    check(wait_front(page, '#clModel', media_for(CL[1], first_color(CL[1]), 'model')['url_lg'], 2000), 'LTR: السهم الأيمن ينتقل للتالية')
    swipe(page, '#clStage', -140)
    check(wait_front(page, '#clModel', media_for(CL[2 % len(CL)], first_color(CL[2 % len(CL)]), 'model')['url_lg'], 2000), 'LTR: السحب نحو اليسار = التالي')
    ctx.close()


TOUCH_MARK = """addEventListener('pointerdown', (e) => {
  const d = document.createElement('div');
  d.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,.35);border:2px solid rgba(255,255,255,.9);box-shadow:0 0 0 2px rgba(0,0,0,.35);pointer-events:none;z-index:2147483647;transition:opacity .5s,transform .5s`;
  document.documentElement.appendChild(d);
  requestAnimationFrame(() => requestAnimationFrame(() => { d.style.opacity = '0'; d.style.transform = 'scale(1.5)'; }));
  setTimeout(() => d.remove(), 650);
}, true);"""

SCENES = {'clothing': clothing, 'shoes': shoes, 'accessories': accessories, 'catalog': catalog}
only = [s for s in args.only.split(',') if s] or list(SCENES)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server', '--disable-background-networking'])
    for mobile in (False, True):
        for name in only:
            if REC and name == 'catalog':
                continue
            vp = {'width': 390, 'height': 844} if mobile else {'width': 1366, 'height': 860}
            opts = dict(viewport=vp, device_scale_factor=2 if mobile else 1, locale='ar', is_mobile=mobile, has_touch=mobile)
            if REC:
                d = os.path.join(args.record, f'{name}-{"mobile" if mobile else "desktop"}')
                os.makedirs(d, exist_ok=True)
                opts.update(record_video_dir=d, record_video_size=vp)
            ctx = browser.new_context(**opts)
            if REC:  # مؤشر لمس/نقر مرئي في التسجيل فقط
                ctx.add_init_script(TOUCH_MARK)
            page = ctx.new_page()
            page.on('console', lambda m: m.type == 'error' and errors.append(f'{name}: {m.text}'))
            page.on('pageerror', lambda e: errors.append(f'{name}: {e}'))
            try:
                SCENES[name](page, mobile)
            except Exception as e:  # noqa: BLE001
                fails.append(f'{name} ({"mobile" if mobile else "desktop"}): {e}')
                print('  ✗', e, flush=True)
            pause(0.8)
            ctx.close()
    if not REC:
        extra_checks(browser)
    browser.close()

check(not errors, 'لا أخطاء في console' + ('' if not errors else ': ' + ' | '.join(errors[:5])))
print(f'\n{len(passes)} ناجح، {len(fails)} فاشل')
sys.exit(1 if fails else 0)
