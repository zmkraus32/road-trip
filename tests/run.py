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
    check('route summary', 'miles' in g.inner_text('#sum')); shot(g, '2-route')
    g.click('#tabs [data-v=find]'); g.wait_for_timeout(200); n = g.locator('#found > li').count(); check('finds places along the way', n > 10); shot(g, '3-find')
    miles = [float(x.replace(',', '')) for x in re.findall(r'mile ([\d.,]+)', g.inner_text('#found'))]; check('in driving order', miles == sorted(miles))
    g.locator('#found .name').first.click(); check('details open', g.locator('.detail').count() == 1)
    for i in (1, 2, 3): g.locator('#found [data-a=add].go').nth(i).click(); g.wait_for_timeout(500)
    check('three stops added', '3 stops' in g.inner_text('#sum'))
    g.click('#cats [data-c=museum]'); check('museums turn off', g.get_attribute('#cats [data-c=museum]', 'aria-pressed') == 'false'); g.click('#cats [data-c=museum]')
    g.click('.opts summary'); g.uncheck('#famous'); m = int(g.inner_text('#cats [data-c=museum]').split()[-1]); check('all museums is a longer list', m > 50); g.check('#famous')
    g.click('#tabs [data-v=plan]'); check('stops listed in order', g.locator('#stops li').count() == 3); shot(g, '4-stops')
    first = g.inner_text('#stops li:nth-child(1) b'); g.locator('#stops [data-a=up]').nth(1).click(); check('move up', g.inner_text('#stops li:nth-child(2) b') == first); g.click('#undo'); check('undo', g.inner_text('#stops li:nth-child(1) b') == first)
    g.wait_for_timeout(500); g.click('#tabs [data-v=days]'); g.fill('#date', '2027-06-12'); g.wait_for_timeout(200)
    t = g.inner_text('#days'); check('splits into days', 'Day 3' in t and 'Overnight near' in t and 'Sat, Jun 12' in t); shot(g, '5-days')
    g.select_option('#hours', '10'); check('longer days, fewer of them', g.locator('.day').count() < t.count('miles'))
    g.click('#tabs [data-v=book]'); g.fill('#bookQ', 'cuyahoga'); g.check('[data-code=CUVA]'); check('stamp saved', '1 of' in g.inner_text('#bookSum')); g.fill('#bookQ', 'OH'); shot(g, '6-stamps')
    g.reload(); g.wait_for_timeout(1500); check('trip survives reload', '3 stops' in g.inner_text('#sum')); g.click('#tabs [data-v=book]'); check('stamp survives reload', '1 of' in g.inner_text('#bookSum'))
    g.click('#tabs [data-v=plan]'); g.check('#round'); g.wait_for_timeout(600); g.click('#tabs [data-v=days]'); check('round trip ends at home', 'Arrive at Ambridge' in g.inner_text('#days'))
    g.evaluate("Object.defineProperty(navigator,'share',{value:o=>{window.shared=o.url;return Promise.resolve()}})"); g.click('#menuBtn'); g.click('[data-do=share]'); u = g.evaluate('shared')
    h = page(1280, 800, color_scheme='dark'); h.goto(u); h.reload(); h.wait_for_timeout(1500); check('shared link opens', '3 stops' in h.inner_text('#sum')); h.click('#tabs [data-v=find]'); shot(h, '7-desktop-dark')
    k = page(400, 860, geolocation={'latitude': 40.59, 'longitude': -80.23}, permissions=['geolocation']); k.click('#here'); k.wait_for_timeout(500); check('uses my location', k.input_value('#from').startswith('Near '))
    k.click('#tabs [data-v=days]'); check('back returns to Route, then leaves', k.evaluate('[roadBack(), roadBack()]') == [True, False])
    down['osrm'] = True; h.click('#tabs [data-v=plan]'); h.locator('#stops [data-a=del]').first.click(); h.wait_for_timeout(500); check('says when the route service is down', "isn't answering" in h.inner_text('#say')); down['osrm'] = False
    for w in (360, 1000):
        q = page(w, 740); check(f'no sideways scroll at {w}', q.evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('panel').scrollWidth<=document.getElementById('panel').clientWidth"))
    b.close()
print('\n'.join(['', 'Problems:'] + bad) if bad else '\nAll good'); sys.exit(bool(bad))
