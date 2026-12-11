"""مسار منتجات المحل الفعلية من الاستيراد حتى السلة، في متصفح حقيقي (Playwright + Chrome).

  python3 scripts/real_products_e2e.py --base http://localhost:3100 [--shots DIR]

يتطلب خادمًا على قاعدة بيانات عرض مستقلة (لا يُشغَّل على قاعدة المتجر الفعلية): يغيّر العملة إلى الليرة،
ويستورد منتجات اختبار من «استيراد من كتالوج» في لوحة الإدارة، وينشرها ويختارها للمعارض، ويخفي المنتجات التجريبية.
الصور مولّدة هنا وموسومة «TEST FIXTURE» (مربعات ملونة)، وليست صور منتجات.

ثم يتحقق أن القطعة الظاهرة في كل معرض هي نفسها التي تُفتح تفاصيلها وتُضاف إلى السلة بالصورة واللون والمقاس الصحيحين،
وأن صورة العارض المولّدة تظهر موسومة وبجانبها الصورة الأصلية.
"""
import argparse, io, json, os, sys, tempfile, time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--shots', default='')
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
args = ap.parse_args()
B = args.base.rstrip('/')
fails, passes, console_errors = [], [], []


def check(cond, label):
    (passes if cond else fails).append(label)
    print(('  ✓ ' if cond else '  ✗ ') + label, flush=True)


# ── صور اختبار: مربع ملون + نص يحدد المنتج واللون ──
def fixture(path, hex_, label, model=False):
    img = Image.new('RGB', (800, 1000), '#F4F1EA' if not model else '#E9E1D3')
    d = ImageDraw.Draw(img)
    if model:
        d.ellipse((340, 90, 460, 210), fill='#C9A88B')
        d.rectangle((300, 220, 500, 760), fill=hex_)
        d.rectangle((320, 760, 380, 940), fill='#3B3A36'); d.rectangle((420, 760, 480, 940), fill='#3B3A36')
    else:
        d.rounded_rectangle((180, 160, 620, 840), 40, fill=hex_)
    d.rectangle((0, 930, 800, 1000), fill='#191918')
    d.text((24, 948), f'TEST FIXTURE  {label}', fill='#FFFFFF')
    img.save(path, 'JPEG', quality=85)


PRODUCTS = [
    # category, code, name, [(color, color_en, hex, stage)], sizes, price, model(None|'photo'|'ai')
    ('clothing', 'TF-TEE-01', 'تيشيرت قطني (اختبار)', [('عاجي', 'ivory', '#EDE6D6', '')], ['S', 'M', 'L'], '799,90', 'photo'),
    ('clothing', 'TF-OVR-02', 'قميص أوفر (اختبار)', [('زيتوني', 'olive', '#6E7358', ''), ('رملي', 'sand', '#CAB39A', '')], ['M', 'L'], '1.499', 'ai'),
    ('clothing', 'TF-COAT-03', 'معطف صوف (اختبار)', [('جملي', 'camel', '#A47E5B', '')], ['M', 'L'], '4999', None),
    ('shoes', 'TF-LOAF-01', 'لوفر جلد (اختبار)', [('بني', 'brown', '#6B4A33', '')], ['41', '42', '43'], '2499', None),
    ('shoes', 'TF-RUN-02', 'حذاء جري (اختبار)', [('رمادي', 'grey', '#8F948A', '')], ['40', '41', '42'], '1999', None),
    ('shoes', 'TF-BOOT-03', 'بوت شتوي (اختبار)', [('أسود', 'black', '#232220', '')], ['42', '43'], '3299', None),
    ('accessories', 'TF-BAG-01', 'حقيبة كتف (اختبار)', [('أسود', 'black', '#191918', '#545B46'), ('عنابي', 'burgundy', '#69323E', '#CAB39A')], ['مقاس واحد'], '899', None),
]


def build_bundle(dir_):
    rows = ['category,code,name,color,color_hex,size,price_try,stock,images,model_images,image_license,source_name,stage_bg']
    for cat, code, name, colors, sizes, price, model in PRODUCTS:
        for color, en, hex_, stage in colors:
            alone = f'{code.lower()}_{en}.jpg'
            fixture(os.path.join(dir_, alone), hex_, f'{code} {en}')
            mimg = ''
            if model == 'photo':
                mimg = f'{code.lower()}_{en}_model.jpg'
                fixture(os.path.join(dir_, mimg), hex_, f'{code} {en} MODEL', model=True)
            for k, s in enumerate(sizes):
                rows.append(','.join([cat, code, name, color, hex_, s, f'"{price}"', '3', alone if k == 0 else '', mimg if k == 0 else '',
                                      'TEST FIXTURE' if k == 0 else '', 'مورد الاختبار', stage]))
    # منتج ناقص (بلا سعر ولا مخزون) يجب أن يبقى مسودة ولا يظهر للعميل
    rows.append('clothing,TF-DRAFT-04,قميص بلا سعر (اختبار),أبيض,#F7F5F0,M,,,tf-draft-04_white.jpg,,TEST FIXTURE,مورد الاختبار,')
    fixture(os.path.join(dir_, 'tf-draft-04_white.jpg'), '#F7F5F0', 'TF-DRAFT-04 white')
    path = os.path.join(dir_, 'products.csv')
    open(path, 'w', encoding='utf-8-sig').write('\n'.join(rows) + '\n')
    return path


CSRF = {'v': ''}


def admin_call(page, method, url, body=None):
    return page.evaluate("""async ([method, url, body, csrf]) => {
      const h = { 'x-csrf-token': csrf };
      if (body) h['content-type'] = 'application/json';
      const r = await fetch(url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, data: await r.json().catch(() => null) };
    }""", [method, url, body, CSRF['v']])


def store_api(page, path):
    return page.evaluate("async (p) => (await fetch(p)).json()", path)


def quote(page, variant_id):
    return page.evaluate("""async (v) => { const s = await (await fetch('/api/session')).json();
      const r = await fetch('/api/cart/quote', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': s.csrf }, body: JSON.stringify({ items: [{ variant_id: v, qty: 1 }] }) });
      return r.json(); }""", variant_id)


def front(page, fig):
    return page.evaluate(f"document.querySelector('{fig} .layer.is-front')?.getAttribute('src')")


def wait_front(page, fig, src, timeout=5000):
    try:
        page.wait_for_function(f"(s) => document.querySelector('{fig} .layer.is-front')?.getAttribute('src') === s", arg=src, timeout=timeout)
        return True
    except Exception:  # noqa: BLE001
        return False


def media(p, color_id, role):
    return next((m for m in p['media'] if m['color_id'] == color_id and m['role'] == role), None)


def shot(page, name):
    if args.shots:
        os.makedirs(args.shots, exist_ok=True)
        page.screenshot(path=os.path.join(args.shots, name + '.png'))


def details_and_cart(page, p, color_id, size, want_img, label):
    """افتح «عرض التفاصيل» وتأكد أن المنتج واللون والصورة نفسها، ثم أضف للسلة وتحقق من السطر على الخادم."""
    page.wait_for_url(f'**/p/{p["slug"]}?color={color_id}*')
    page.wait_for_selector('#gImg[src]')
    page.wait_for_function("(s) => document.querySelector('#gImg').getAttribute('src') === s", arg=want_img['url_lg'], timeout=5000)
    check(True, f'{label}: التفاصيل تفتح المنتج نفسه وباللون نفسه وبالصورة نفسها')
    color = next(c for c in p['colors'] if c['id'] == color_id)
    check(page.locator('#colorName').inner_text().strip() == color['name'], f'{label}: اسم اللون «{color["name"]}» في التفاصيل')
    if page.locator(f'#sizes .size[data-size="{size}"]').count():
        page.locator(f'#sizes .size[data-size="{size}"]').click()
    page.evaluate("localStorage.removeItem('naseq_cart_v1')")
    page.locator('#add').click()
    page.wait_for_timeout(300)
    cart = page.evaluate("JSON.parse(localStorage.getItem('naseq_cart_v1') || '[]')")
    want = next(v for v in p['variants'] if v['color_id'] == color_id and v['size'] == size)
    check(len(cart) == 1 and cart[0]['variant_id'] == want['id'], f'{label}: السلة بالمتغير الصحيح ({color["name"]} / {size})')
    q = quote(page, want['id'])
    line = q['lines'][0]
    alone = media(p, color_id, 'alone')
    check(line['slug'] == p['slug'] and line['color'] == color['name'] and line['size'] == size, f'{label}: سطر السلة على الخادم: المنتج واللون والمقاس')
    check(line['image'] == alone['url_sm'], f'{label}: صورة سطر السلة هي صورة اللون نفسه')
    check(line['unit_price'] == (color.get('price') or p['price']), f'{label}: السعر بالليرة كما في الصفحة')


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    csv_path = build_bundle(tmp)
    images = sorted(os.path.join(tmp, f) for f in os.listdir(tmp) if f.endswith('.jpg'))
    browser = pw.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server'])
    ctx = browser.new_context(viewport={'width': 1366, 'height': 900}, locale='ar')
    page = ctx.new_page()

    print('— لوحة الإدارة: الاستيراد', flush=True)
    page.goto(B + '/admin')
    r = page.evaluate("""async () => { const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@naseq.demo', password: 'Naseq@Owner2026' }) }); const d = await r.json(); window.__csrf = d.csrf; return r.status; }""")
    check(r == 200, 'دخول المالك')
    csrf = page.evaluate('window.__csrf')
    CSRF['v'] = csrf
    st = page.evaluate("""async (c) => (await fetch('/api/admin/settings/store', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-csrf-token': c }, body: JSON.stringify({ name: 'نَسَق', name_en: 'NASEQ', tagline: '', currency: 'TRY', currency_label: '₺', minor_units: 2 }) })).status""", csrf)
    check(st == 200, 'عملة المتجر: الليرة التركية ₺')
    page.goto(B + '/admin/products/import')
    page.wait_for_selector('#imcsv')
    page.set_input_files('#imcsv', csv_path)
    page.set_input_files('#imimg', images)
    page.locator('#imPrev').click()
    page.wait_for_selector('#imOut table')
    check(page.locator('#imApply').is_enabled(), 'المعاينة بلا أخطاء وزر الاستيراد متاح')
    check(page.locator('#imOut tr').count() == 1 + len(PRODUCTS) + 1, f'المعاينة تعرض {len(PRODUCTS) + 1} منتجات')
    check('السعر' in page.locator('#imOut tr', has_text='TF-DRAFT-04').inner_text(), 'المنتج الناقص يظهر بما ينقصه (السعر/المخزون)')
    shot(page, 'admin-import-preview')
    page.locator('#imApply').click()
    page.wait_for_selector('text=تم الاستيراد', timeout=60000)
    shot(page, 'admin-import-done')
    real = admin_call(page, 'GET', '/api/admin/products?origin=real')['data']
    check(len(real) == len(PRODUCTS) + 1 and all(p['status'] == 'draft' for p in real), 'كل المستورد محفوظ مسودات')
    by = {p['code']: p for p in real}

    # صورة عارض مولّدة لقطعة لا يملك المورد صورتها على عارض: تُربط بالأصلية وتُراجع (هنا صورة اختبار)
    ovr = admin_call(page, 'GET', f'/api/admin/products/{by["TF-OVR-02"]["id"]}')['data']
    for c in ovr['colors']:
        orig = next(m for m in ovr['media'] if m['color_id'] == c['id'] and m['role'] == 'alone')
        hex_ = c['hex']
        buf = io.BytesIO(); Image.new('RGB', (800, 1000), '#E9E1D3').save(buf, 'JPEG')
        path = os.path.join(tmp, f'ai_{c["id"]}.jpg'); fixture(path, hex_, f'TF-OVR-02 AI {c["id"]}', model=True)
        status = page.evaluate("""async ([pid, cid, ref, b64, csrf]) => {
          const bin = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
          const fd = new FormData(); fd.append('file', new Blob([bin], { type: 'image/jpeg' }), 'ai.jpg');
          fd.append('role', 'model'); fd.append('color_id', String(cid)); fd.append('kind', 'ai'); fd.append('ref_media_id', String(ref));
          fd.append('review_note', 'صورة اختبار: اللون والطول والقَصّة مطابقة للأصل'); fd.append('source', 'TEST FIXTURE'); fd.append('license', 'TEST FIXTURE');
          return (await fetch(`/api/admin/products/${pid}/media`, { method: 'POST', headers: { 'x-csrf-token': csrf }, body: fd })).status; }""",
            [ovr['id'], c['id'], orig['id'], __import__('base64').b64encode(open(path, 'rb').read()).decode(), csrf])
        check(status == 201, f'صورة عارض مولّدة للون {c["name"]} مربوطة بصورتها الأصلية')

    # نشر الجاهز، والناقص يُرفض
    for code, p in by.items():
        s = admin_call(page, 'POST', f'/api/admin/products/{p["id"]}/status', {'status': 'published'})['status']
        if code == 'TF-DRAFT-04':
            check(s == 400, 'المنتج بلا سعر ومخزون لا يُنشر')
        else:
            check(s == 200, f'نشر {p["name"]}')
    for cat in ('clothing', 'shoes', 'accessories'):
        ids = [p['id'] for p in real if p['category'] == cat and p['code'] != 'TF-DRAFT-04']
        check(admin_call(page, 'PUT', f'/api/admin/galleries/{cat}', {'product_ids': ids, 'scene': {}})['status'] == 200, f'اختيار منتجات المحل لمعرض {cat}')
    page.goto(B + '/admin/settings')
    page.wait_for_selector('form[data-sec=catalog]')
    page.locator('form[data-sec=catalog] [name=show_demo]').uncheck()
    page.locator('form[data-sec=catalog] button').click()
    page.wait_for_timeout(800)
    shot(page, 'admin-catalog-settings')
    page.goto(B + '/admin/products?origin=real')
    page.wait_for_selector('table')
    shot(page, 'admin-products-real')

    print('— المتجر', flush=True)
    shop = ctx.new_page()
    shop.on('console', lambda m: m.type == 'error' and console_errors.append(m.text))
    shop.goto(B + '/shop')
    shop.wait_for_selector('.pcard')
    items = store_api(shop, '/api/products?limit=48')['items']
    check(sorted(p['code'] for p in items) == sorted(p[1] for p in PRODUCTS), 'الكتالوج العام: منتجات المحل المنشورة فقط (لا تجريبية ولا مسودات)')
    check('₺' in shop.locator('.pcard').first.inner_text(), 'الأسعار بالليرة ₺')
    shot(shop, 'store-catalog-real')

    # الملابس
    CL = store_api(shop, '/api/gallery/clothing')['items']
    check([p['code'] for p in CL] == ['TF-TEE-01', 'TF-OVR-02', 'TF-COAT-03'] or len(CL) == 3, 'معرض الملابس: 3 قطع من المحل')
    shop.goto(B + '/c/clothing')
    shop.wait_for_selector('#clModel .layer.is-front[src]')
    for i, p in enumerate(CL):
        cid = next((c['id'] for c in p['colors'] if c['in_stock']), p['colors'][0]['id'])
        want = media(p, cid, 'model') or media(p, cid, 'alone')
        shop.evaluate("(i) => document.querySelector(`.cl-card[data-i=\"${i}\"]`).click()", i)
        check(wait_front(shop, '#clModel', want['url_lg']), f'الملابس: اختيار «{p["name"]}» يعرض صورتها {"على العارض" if want["role"] == "model" else "وحدها"}')
        shop.wait_for_timeout(300)
        check(shop.locator('#clInfo h2').inner_text() == p['name'], f'الملابس: الاسم «{p["name"]}» يتبع الاختيار')
        if want.get('kind') == 'ai':
            check('توضيحية' in shop.locator('#clBadge').inner_text(), 'صورة العارض المولّدة موسومة «صورة توضيحية»')
            alone = media(p, cid, 'alone')
            check(shop.locator('#clOrig').is_visible() and shop.locator('#clOrig img').get_attribute('src') == alone['url_sm'], 'والصورة الأصلية للقطعة ظاهرة بجانبها')
            shot(shop, 'store-clothing-ai-with-original')
        else:
            check(not shop.locator('#clOrig').is_visible(), 'صورة حقيقية: لا وسم توضيحي ولا صورة مرجعية')
    # القطعة ذات الصورة المولّدة: التفاصيل والسلة
    i = next(k for k, p in enumerate(CL) if p['code'] == 'TF-OVR-02')
    p = CL[i]
    shop.evaluate("(i) => document.querySelector(`.cl-card[data-i=\"${i}\"]`).click()", i)
    cid = next(c['id'] for c in p['colors'] if c['in_stock'])
    c2 = next(c for c in p['colors'] if c['id'] != cid)
    shop.locator(f'#clInfo [data-color="{c2["id"]}"]').click()
    check(wait_front(shop, '#clModel', media(p, c2['id'], 'model')['url_lg']), f'الملابس: تغيير اللون إلى «{c2["name"]}» يبدّل صورة العارض للون نفسه')
    shop.wait_for_timeout(300)
    shop.locator('#clInfo .size:not([disabled])').first.click()
    size = shop.locator('#clInfo .size[aria-pressed="true"]').get_attribute('data-size')
    full = store_api(shop, f'/api/products/{p["slug"]}')
    shop.locator('#details').click()
    details_and_cart(shop, full, c2['id'], size, media(full, c2['id'], 'model'), 'الملابس')
    check(shop.locator('#gOrig').is_visible(), 'صفحة المنتج: الصورة الأصلية بجانب صورة العارض المولّدة')
    shot(shop, 'store-product-ai-with-original')
    shop.locator('#gOrig').click()
    shop.wait_for_function("(s) => document.querySelector('#gImg').getAttribute('src') === s", arg=media(full, c2['id'], 'alone')['url_lg'], timeout=4000)
    check(True, 'الضغط على «الصورة الأصلية» يعرض القطعة وحدها')

    # الأحذية
    SH = store_api(shop, '/api/gallery/shoes')['items']
    check(len(SH) == 3, 'معرض الأحذية: 3 أحذية من المحل')
    shop.goto(B + '/c/shoes')
    shop.wait_for_selector('.shelf-item img')
    t = 2
    p = SH[t]
    cid = next(c['id'] for c in p['colors'] if c['in_stock'])
    shop.locator(f'.shelf-item[data-i="{t}"]').click()
    flew = False
    try:
        shop.wait_for_selector('.sh-flyer', timeout=1500); flew = True
    except Exception:  # noqa: BLE001
        pass
    check(flew, f'الأحذية: صورة «{p["name"]}» الفعلية تطير من الرف')
    shop.wait_for_timeout(250)
    shot(shop, 'store-shoes-flight')
    check(wait_front(shop, '#shFig', media(p, cid, 'alone')['url_lg']), 'وتستقر على المنصة بصورة اللون نفسه')
    shop.wait_for_timeout(500)
    shop.locator('#shoeInfo .size:not([disabled])').nth(1).click()
    size = shop.locator('#shoeInfo .size[aria-pressed="true"]').get_attribute('data-size')
    full = store_api(shop, f'/api/products/{p["slug"]}')
    shop.locator('#shoeInfo a[href^="/p/"]').first.click()
    details_and_cart(shop, full, cid, size, media(full, cid, 'alone'), 'الأحذية')

    # الإكسسوار بلونين
    AC = store_api(shop, '/api/gallery/accessories')['items']
    check(len(AC) == 1 and len(AC[0]['colors']) == 2, 'معرض الإكسسوارات: إكسسوار واحد بلونين')
    p = AC[0]
    shop.goto(B + '/c/accessories')
    shop.wait_for_selector('.acc-card img')
    check(shop.locator('#stage').get_attribute('data-mode') == 'overview', 'الإكسسوار: نظرة عامة على الألوان أولًا')
    shop.locator('.acc-card[data-k="0"]').click()
    shop.wait_for_function("document.getElementById('stage').dataset.mode === 'focus'", timeout=4000)
    # المتصفح يعيد اللون المسجّل بصيغة rgb()؛ نحوّله إلى #RRGGBB للمقارنة
    bg = lambda: shop.evaluate("""() => { const v = getComputedStyle(document.getElementById('stage')).getPropertyValue('--stage').trim();
      const m = v.match(/\\d+/g); return m && v.startsWith('rgb') ? '#' + m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase() : v.toUpperCase(); }""")
    seen = []
    for c in p['colors']:
        shop.locator(f'.acc-prev[data-color="{c["id"]}"]').click()
        check(wait_front(shop, '#accFig', media(p, c['id'], 'alone')['url_lg']), f'الإكسسوار: «{c["name"]}» يعرض صورة اللون نفسه')
        shop.wait_for_timeout(900)
        seen.append(bg())
        check(seen[-1] not in ('', '#E9E4DC'), f'الإكسسوار: خلفية المشهد بدرجة اللون «{c["name"]}» ({seen[-1]})')
        check(shop.locator('#stageInfo .color-name').inner_text() == c['name'], 'اسم اللون يتبع الاختيار')
    check(len(set(seen)) == len(seen), 'الإكسسوار: لكل لون خلفيته')
    shot(shop, 'store-accessory-color')
    c = p['colors'][-1]
    full = store_api(shop, f'/api/products/{p["slug"]}')
    shop.locator('#stageInfo a[href^="/p/"]').first.click()
    details_and_cart(shop, full, c['id'], full['sizes'][0], media(full, c['id'], 'alone'), 'الإكسسوار')

    check(not console_errors, 'المتجر بلا أخطاء في console' + ('' if not console_errors else f': {console_errors[:3]}'))
    # منتج تجريبي مخفي (طلب مقصود يعيد 404)
    demo = shop.evaluate("async () => (await fetch('/api/products/essential-cotton-tee')).status")
    check(demo == 404, 'صفحة منتج تجريبي مخفي غير متاحة')
    browser.close()

print(f'\n{len(passes)} ناجح، {len(fails)} فاشل')
for f in fails:
    print('  ✗', f)
sys.exit(1 if fails else 0)
