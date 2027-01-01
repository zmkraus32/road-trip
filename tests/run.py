"""Checks the planner in Chrome with a stand-in route service, so it needs no network.
pip install playwright && python3 tests/run.py [folder for screenshots]"""
import functools, http.server, json, math, os, re, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/'
def enc(pts):
    s, a, b = '', 0, 0
    for p in pts:
        for v in (round(p[0] * 1e5) - a, round(p[1] * 1e5) - b):
            v = ~(v << 1) if v < 0 else v << 1
            while v >= 32: s += chr((32 | v & 31) + 63); v >>= 5
            s += chr(v + 63)
        a, b = round(p[0] * 1e5), round(p[1] * 1e5)
    return s
down = {'osrm': False}
def osrm(r):
    if down['osrm']: return r.abort()
    c = [tuple(map(float, x.split(','))) for x in re.search(r'driving/([^?]+)', r.request.url)[1].split(';')]
    line, legs = [], []
    for (x, y), (X, Y) in zip(c, c[1:]):
        m = math.hypot((Y - y) * 69.05, (X - x) * 69.17 * math.cos(math.radians((y + Y) / 2))) * 1.15; n = max(2, int(m / 2))
        line += [(y + (Y - y) * i / n, x + (X - x) * i / n) for i in range(n + 1)]; legs.append({'distance': m * 1609.344, 'duration': m * 60})
    r.fulfill(json={'code': 'Ok', 'routes': [{'geometry': enc(line), 'legs': legs}]}, headers={'access-control-allow-origin': '*'})
def photon(r): r.fulfill(json={'features': [{'geometry': {'coordinates': [-80.22, 40.6]}, 'properties': {'countrycode': 'US', 'name': 'Ambridge', 'state': 'Pennsylvania', 'osm_type': 'N', 'osm_id': 1, 'osm_value': 'borough', 'country': 'United States'}}]}, headers={'access-control-allow-origin': '*'})
bad = []
def check(name, ok): print('ok  ' if ok else 'FAIL', name); ok or bad.append(name)
with sync_playwright() as p:
    b = p.chromium.launch()
    def page(w, h, **k):
        c = b.new_context(viewport={'width': w, 'height': h}, **k); g = c.new_page()
        g.on('pageerror', lambda e: bad.append('page error: ' + str(e)))
        c.route('**/*', lambda r: r.continue_() if r.request.url.startswith(URL) else r.abort()); c.route('**/router.project-osrm.org/**', osrm); c.route('**/photon.komoot.io/**', photon)
        g.goto(URL); g.wait_for_timeout(1500); return g
    shot = lambda g, n: SHOTS and g.screenshot(path=os.path.join(SHOTS, n + '.png'))
    g = page(400, 860); shot(g, '1-start')
    g.fill('#from', 'ambri'); g.wait_for_timeout(700); g.locator('#sugg li', has_text='Ambridge').first.click()
    g.fill('#to', 'badlands'); g.wait_for_timeout(100); g.locator('#sugg li', has_text='Badlands').first.click(); g.wait_for_timeout(800)
    g.wait_for_timeout(900); k0 = g.locator('#stops li').count(); check('suggests stops by itself', 3 <= k0 <= 8 and 'Suggested' in g.inner_text('#stops')); d = g.inner_text('#details'); check('compares with and without stops', 'With stops' in d and 'Without stops' in d and '…' not in d)
    u = g.get_attribute('#go a', 'href'); check('Google Maps gets every stop', u.count('%7C') == k0 - 1 and 'origin=' in u); shot(g, '2-route'); g.locator('#go').scroll_into_view_if_needed(); g.evaluate("document.getElementById('details').scrollIntoView()"); g.wait_for_timeout(200); shot(g, '2b-details')
    g.evaluate("document.getElementById('stopsBox').scrollIntoView()"); g.wait_for_timeout(5200); shot(g, '2c-stops')
    gone = g.inner_text('#stops li:nth-child(1) b'); g.click('#stops li:nth-child(1) [data-a=del]'); g.wait_for_timeout(600); check('a stop can be removed', g.locator('#stops li').count() == k0 - 1 and gone not in g.inner_text('#stops'))
    g.click('#again'); g.wait_for_timeout(900); check('different suggestions', g.locator('#stops li').count() > 1 and gone not in g.inner_text('#stops'))
    g.click('#clear'); g.wait_for_timeout(600); check('all stops can be removed', 'No stops' in g.inner_text('#stops') and 'With stops' not in g.inner_text('#details'))
    check('route summary', 'miles' in g.inner_text('#sum'))
    g.click('#tabs [data-v=find]'); g.wait_for_timeout(200); n = g.locator('#found > li').count(); check('finds places along the way', n > 10); shot(g, '3-find')
    miles = [float(x.replace(',', '')) for x in re.findall(r'mile ([\d.,]+)', g.inner_text('#found'))]; check('in driving order', miles == sorted(miles))
    g.locator('#found .name').first.click(); check('details open', g.locator('.detail').count() == 1)
    for i in (1, 2, 3): g.locator('#found [data-a=add].go').nth(i).click(); g.wait_for_timeout(500)
    check('three stops added', '3 stops' in g.inner_text('#sum'))
    g.click('#cats [data-c=museum]'); check('museums turn off', g.get_attribute('#cats [data-c=museum]', 'aria-pressed') == 'false'); g.click('#cats [data-c=museum]')
    g.click('.opts summary'); g.uncheck('#famous'); m = int(g.inner_text('#cats [data-c=museum]').split()[-1]); check('all museums is a longer list', m > 50); g.check('#famous')
    g.click('#tabs [data-v=plan]'); check('stops listed in order', g.locator('#stops li').count() == 3); shot(g, '4-stops')
    first = g.inner_text('#stops li:nth-child(1) b'); g.locator('#stops [data-a=up]').nth(0).click(); check('move up', g.inner_text('#stops li:nth-child(2) b') == first); g.click('#undo'); check('undo', g.inner_text('#stops li:nth-child(1) b') == first)
    g.wait_for_timeout(500); g.click('#tabs [data-v=days]'); g.fill('#date', '2027-06-12'); g.wait_for_timeout(200)
    t = g.inner_text('#days'); check('splits into days', 'Day 3' in t and 'Overnight near' in t and 'Sat, Jun 12' in t); g.evaluate("document.getElementById('days').scrollIntoView()"); shot(g, '5-days')
    g.select_option('#hours', '10'); check('longer days, fewer of them', g.locator('.day').count() < t.count('miles'))
    check('gas and breaks', 'Gas' in t and 'break near' in t.lower() and 'Playgrounds' in t); g.select_option('#range', '0'); g.select_option('#brk', '0'); check('gas and breaks turn off', 'Playgrounds' not in g.inner_text('#days')); g.select_option('#range', '400'); g.select_option('#brk', '2')
    g.click('#tabs [data-v=find]'); g.locator('#found > li', has_text='National').first.locator('.name').click(); g.locator('.detail').count() or g.locator('#found > li', has_text='National').first.locator('.name').click(); w = g.inner_text('.detail'); check('stamp spots listed', 'Where the stamp is' in w); g.locator('.detail').scroll_into_view_if_needed(); shot(g, '8-spots')
    g.click('#tabs [data-v=log]'); g.locator('.entry textarea').first.fill('Great <b>pie</b>')
    import io; from PIL import Image; buf = io.BytesIO(); Image.new('RGB', (3000, 2000), (20, 110, 160)).save(buf, 'JPEG')
    g.locator('.entry [data-f=add]').first.set_input_files([{'name': 'a.jpg', 'mimeType': 'image/jpeg', 'buffer': buf.getvalue()}] * 2); g.wait_for_timeout(1500); check('photos saved', g.locator('.shot img[src^=blob]').count() == 2); shot(g, '9-journal')
    g.reload(); g.wait_for_timeout(1500); g.click('#tabs [data-v=log]'); g.wait_for_timeout(400); check('journal survives reload', g.locator('.shot img[src^=blob]').count() == 2 and g.locator('.entry textarea').first.input_value() == 'Great <b>pie</b>')
    g.click('#menuBtn')
    with g.expect_download() as dl: g.click('[data-do=backup]')
    bk = dl.value.path(); z = page(400, 800); z.set_input_files('#file', str(bk)); z.wait_for_timeout(1200); z.click('#menuBtn'); z.locator('#tripList button').first.click(); z.wait_for_timeout(900); z.click('#tabs [data-v=log]'); z.wait_for_timeout(500); check('backup brings back photos', z.locator('.shot img[src^=blob]').count() == 2)
    g.click('#tabs [data-v=book]'); g.fill('#bookQ', 'oregon national'); check('trail stamps are in the book', 'Trails and related sites' in g.inner_text('#book'))
    k = page(400, 800); check('hours lookup', k.evaluate("fetch('data/live-parks.json').then(r=>r.json()).then(j=>j.stamps.some(s=>s[5])&&Object.keys(j.alerts).length>50)"))
    g.fill('#bookQ', 'cuyahoga'); g.check('[data-code=CUVA]'); check('stamp saved', '1 of' in g.inner_text('#bookSum')); g.fill('#bookQ', 'OH'); shot(g, '6-stamps')
    g.reload(); g.wait_for_timeout(1500); check('trip survives reload', '3 stops' in g.inner_text('#sum')); g.click('#tabs [data-v=book]'); check('stamp survives reload', '1 of' in g.inner_text('#bookSum'))
    g.click('#tabs [data-v=plan]'); g.check('#round'); g.wait_for_timeout(600); g.click('#tabs [data-v=days]'); check('round trip ends at home', 'Arrive at Ambridge' in g.inner_text('#days'))
    g.evaluate("Object.defineProperty(navigator,'share',{value:o=>{window.shared=o.url;return Promise.resolve()}})"); g.click('#menuBtn'); g.click('[data-do=share]'); u = g.evaluate('shared')
    h = page(1280, 800, color_scheme='dark'); h.goto(u); h.reload(); h.wait_for_timeout(1500); check('shared link opens', '3 stops' in h.inner_text('#sum')); h.click('#tabs [data-v=find]'); shot(h, '7-desktop-dark')
    k = page(400, 860, geolocation={'latitude': 40.59, 'longitude': -80.23}, permissions=['geolocation']); k.click('#here'); k.wait_for_timeout(500); check('uses my location', k.input_value('#from').startswith('Near '))
    k.click('#tabs [data-v=days]'); check('back returns to Route, then leaves', k.evaluate('[roadBack(), roadBack()]') == [True, False])
    k.evaluate('''() => { const p = [['A', 40.5, -75, 'place', 60, 0, 'start', ''], ['Delaware Water Gap', 40.9702, -75.1282, 'stamp', 60, 0, 'pDEWA', 'PA', '225A1EA2-3CBE-47B1-B593-12DEBE3D4B2C', 'Kittatinny Point Visitor Center', 'DEWA'], ['B', 41.3, -75, 'place', 60, 1, 'b', '']]; location.hash = 't=' + btoa(JSON.stringify({ n: 'Gap', r: 0, h: 6, d: '2027-01-04', p })); }'''); k.wait_for_timeout(900)
    k.click('#tabs [data-v=days]'); check('warns when a visitor center is closed that day', 'Listed as closed on this Monday' in k.inner_text('#days')); k.fill('#date', '2027-01-03'); k.wait_for_timeout(200); check('shows hours when it is open', 'Sunday hours: 9:00AM' in k.inner_text('#days')); check('shows closure notices', 'Closure notice' in k.inner_text('#days'))
    hgt = lambda p, x: p.evaluate(f"document.getElementById('{x}').getBoundingClientRect().height")
    m = page(400, 860); m.click('#moreMap'); m.wait_for_timeout(200); check('map fills the screen', hgt(m, 'map') > 700 and hgt(m, 'panel') < 2); shot(m, '10-map')
    m.click('#tabs [data-v=find]'); m.wait_for_timeout(200); check('a tab brings the info back', hgt(m, 'panel') > 300)
    m.click('#less'); m.wait_for_timeout(200); check('info fills the screen', hgt(m, 'map') < 2 and hgt(m, 'panel') > 700); m.click('#tabs [data-v=plan]'); m.click('#examples button >> nth=0'); m.wait_for_timeout(1500); m.evaluate("document.getElementById('panel').scrollTop=0"); shot(m, '11-info')
    m.reload(); m.wait_for_timeout(1200); check('remembers the choice', hgt(m, 'map') < 2); m.click('#moreMap'); m.wait_for_timeout(700); check('a hidden map still frames the route', m.evaluate("(r => r.left >= 0 && r.right <= 400 && r.top >= 0)(document.querySelector('.pin').getBoundingClientRect())") and m.locator('.pin').count() > 2); shot(m, '12-back')
    bx = m.locator('#split').bounding_box(); y = bx['y'] + bx['height'] / 2; m.mouse.move(200, y); m.mouse.down(); m.mouse.move(200, y + 90, steps=4); m.mouse.move(200, y + 180, steps=4); m.mouse.up(); m.wait_for_timeout(200); check('the bar drags', hgt(m, 'map') > bx['y'] + 150)
    bx = m.locator('#split').bounding_box(); m.mouse.move(200, bx['y'] + 20); m.mouse.down(); m.mouse.move(200, 300, steps=4); m.mouse.move(200, 20, steps=4); m.mouse.up(); m.wait_for_timeout(200); check('dragging to the top hides the map', hgt(m, 'map') < 2)
    for vw, vh in ((1280, 800), (800, 400)):
        d = page(vw, vh); shot(d, f'13-{vw}'); d.click('#moreMap'); d.wait_for_timeout(200); wide = d.evaluate("document.getElementById('map').clientWidth"); d.click('#less'); d.click('#less'); d.wait_for_timeout(200); shot(d, f'14-{vw}'); check(f'works side by side at {vw}', wide == vw and hgt(d, 'map') < 2); d.click('#moreMap')
    down['osrm'] = True; h.click('#tabs [data-v=plan]'); h.locator('#stops [data-a=del]').first.click(); h.wait_for_timeout(500); check('says when the route service is down', "isn't answering" in h.inner_text('#say')); down['osrm'] = False
    for w in (360, 1000):
        q = page(w, 740); check(f'no sideways scroll at {w}', q.evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('panel').scrollWidth<=document.getElementById('panel').clientWidth"))
    b.close()
print('\n'.join(['', 'Problems:'] + bad) if bad else '\nAll good'); sys.exit(bool(bad))
