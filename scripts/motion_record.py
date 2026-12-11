"""تسجيل مقطع قصير يُظهر حركات المتجر (الهيرو، الظهور عند التمرير، انتقال الصفحة، الطيران إلى السلة، السلة الجانبية).

  python3 web/scripts/motion_record.py --base http://localhost:3000 --out /tmp/motion-raw
"""
import argparse, json, os, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--base', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--chrome', default=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'))
args = ap.parse_args()
B = args.base.rstrip('/')
_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
shoe_slug = next(p for p in json.load(_open(B + '/api/products?limit=24'))['items'] if p['category'] == 'shoes')['slug']
shoe = json.load(_open(B + '/api/products/' + shoe_slug))
size = next(v for v in shoe['variants'] if v['stock'] >= 2)['size']

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=args.chrome, args=['--no-sandbox', '--no-proxy-server'])
    for name, vp, mobile in [('desktop', {'width': 1366, 'height': 860}, False), ('mobile', {'width': 390, 'height': 844}, True)]:
        d = os.path.join(args.out, name); os.makedirs(d, exist_ok=True)
        ctx = br.new_context(viewport=vp, locale='ar', is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1, record_video_dir=d, record_video_size=vp)
        page = ctx.new_page()
        page.goto(B + '/'); page.wait_for_selector('.hero-title'); page.wait_for_timeout(1600)
        page.mouse.move(200, 200)
        for _ in range(14):
            page.mouse.wheel(0, 260); page.wait_for_timeout(260)
        page.wait_for_timeout(600)
        page.evaluate("scrollTo({ top: 0, behavior: 'smooth' })"); page.wait_for_timeout(900)
        page.goto(B + '/shop'); page.wait_for_selector('.pcard img'); page.mouse.move(100, 100); page.wait_for_timeout(1200)
        page.locator(f'.pcard[href="/p/{shoe_slug}"]').click(); page.wait_for_selector('#gImg[src]'); page.wait_for_timeout(1300)
        page.click('#add'); page.wait_for_timeout(900)
        page.locator(f'#sizes .size[data-size="{size}"]').click(); page.wait_for_timeout(400)
        page.click('#add'); page.wait_for_timeout(1600)
        page.evaluate('scrollTo(0, 0)'); page.click('.cart-btn'); page.wait_for_timeout(1300)
        page.click('.cd-line [data-inc]'); page.wait_for_timeout(1300)
        page.keyboard.press('Escape'); page.wait_for_timeout(900)
        page.evaluate("localStorage.removeItem('naseq_cart_v1')")
        ctx.close()
    br.close()
