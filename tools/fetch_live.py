#!/usr/bin/env python3
"""Fetch park stamps, visitor center hours, closures and museums into live/. Run by .github/workflows/data.yml.

python3 tools/fetch_live.py parks|museums OUT_DIR
parks uses the National Park Service API (NPS_API_KEY, or the shared DEMO_KEY).
museums uses OpenStreetMap through Overpass, and Wikidata to tell which are well known. Needs: pip install shapely
"""
import datetime, html, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); MODE, OUT = sys.argv[1:3]
UA = {'User-Agent': 'road-trip-planner (https://github.com/zmkraus32/road-trip)'}
def get(url, data=None, tries=4, wait=20, **h):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers={**UA, **h}), timeout=400) as r: return json.load(r)
        except Exception as e:
            print('  retry', type(e).__name__, getattr(e, 'code', ''), url.split('?')[0]); 
            if i == tries - 1: raise
            time.sleep(wait * (i + 1))
def save(name, d):
    os.makedirs(OUT, exist_ok=True); p = os.path.join(OUT, name)
    json.dump(d, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); print(name, os.path.getsize(p) // 1024, 'KB')
def text(t, n):
    t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', t or ''))).strip()
    return t if len(t) <= n else t[:n].rsplit(' ', 1)[0].rstrip(',;:') + '…'
today = datetime.date.today().isoformat()

def nps(path, size=500, **q):
    key = os.environ.get('NPS_API_KEY') or 'DEMO_KEY'; out, start = [], 0
    while True:
        j = get(f'https://developer.nps.gov/api/v1/{path}?' + urllib.parse.urlencode({'limit': size, 'start': start, **q}), **{'X-Api-Key': key})
        out += j['data']; start += size
        if start >= int(j['total']) or not j['data']: print(path, len(out), 'of', j['total']); return out
def coords(x):
    try: la, lo = float(x['latitude']), float(x['longitude'])
    except (KeyError, TypeError, ValueError): return None
    return [round(la, 4), round(lo, 4)] if -15 < la < 72 and la else None
DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
def hours(v):
    out = []
    for o in v.get('operatingHours') or []:
        week = [text((o.get('standardHours') or {}).get(d), 30) for d in DAYS]
        ex = [[e.get('startDate', ''), e.get('endDate', ''), text(e.get('name'), 40), [text((e.get('exceptionHours') or {}).get(d) or 'Closed', 30) for d in DAYS]] for e in o.get('exceptions') or [] if (e.get('endDate') or '') >= today]
        out.append([week, ex])
    return out[0] if len(out) == 1 else None  # several sets of hours can't be told apart reliably
def parks():
    stamps, centers, alerts = nps('passportstamplocations'), {c['id']: c for c in nps('visitorcenters')}, nps('alerts', 1000)
    old = {}
    try: old = {s[0]: s for s in json.load(open(os.path.join(OUT, 'parks.json')))['stamps']}
    except Exception: pass
    want = {s['id'] for s in stamps if s['type'] != 'visitorcenters'} - {i for i, s in old.items() if s[3]}
    spots = {}
    if want:  # places are a long list, so only read them when a stamp's position is missing
        try:
            for p in nps('places', 500, q='passport'): spots[p['id']] = p
            left = want - set(spots); print('places still missing after search:', len(left), 'of', len(want))
            if len(left) > 40 and os.environ.get('NPS_API_KEY'):
                for p in nps('places', 500): spots[p['id']] = p
        except Exception as e: print('places stopped early:', e)
    out = []
    for s in stamps:
        c = centers.get(s['id']); p = c or spots.get(s['id']) or {}
        at = coords(p) or (old.get(s['id']) or [0] * 4)[3]
        if not s['parks']: continue
        out.append([s['id'], text(s['label'], 90), [k['parkCode'] for k in s['parks']], at, text((c or {}).get('directionsInfo'), 160), hours(c) if c else None])
    print('stamps', len(out), 'with a position', sum(1 for s in out if s[3]))
    codes = {k['parkCode']: [k['fullName'], k['states'], k['designation']] for s in stamps for k in s['parks']}
    al = {}
    order = {'Park Closure': 0, 'Danger': 1, 'Caution': 2}
    for a in alerts:
        if a.get('category') in order: al.setdefault(a['parkCode'], []).append([order[a['category']], text(a['title'], 120), text(a['description'], 420), a['url'] if (a.get('url') or '').startswith('https://') else ''])
    for v in al.values(): v.sort(key=lambda a: a[0])
    if len(out) < 700 or len(alerts) < 50: sys.exit('That looks incomplete. Keeping the last good copy.')
    save('parks.json', {'date': datetime.datetime.now(datetime.timezone.utc).isoformat()[:16] + 'Z', 'parks': codes, 'stamps': out, 'alerts': al})

KIND = [(5, r"CHILDREN|KIDS\b"), (4, r'\bZOO|AQUARI|BOTANIC|ARBORET|WILDLIFE|SAFARI'),
        (3, r'\bAIR\b|AVIATION|RAIL|TRAIN\b|TROLLEY|\bAUTO|\bCARS?\b|FLIGHT|TRUCK|MOTOR|LOCOMOTIVE|TRANSPORT|MARITIME|\bSHIP|\bUSS\b|SUBMARINE|TRACTOR|CORVETTE|\bFIRE\b|FIREFIGHT'),
        (2, r'SCIENCE|NATURAL|PLANETAR|OBSERVATORY|\bSPACE|DINOSAUR|FOSSIL|MINERAL|NATURE|COSMOS|EXPLORATORIUM|GEOLOG|MINING|\bGEM\b|DISCOVERY'), (1, r'\bARTS?\b|GLASS|SCULPTURE|PHOTOGRAPH|QUILT|TEXTILE|DESIGN|CERAMIC|WARHOL|GALLERY')]
TAG = {'art': 1, 'science': 2, 'nature': 2, 'natural_history': 2, 'transport': 3, 'railway': 3, 'aviation': 3, 'maritime': 3, 'automobile': 3, 'children': 5, 'technology': 2}
def museums():
    from shapely.geometry import Point, shape
    from shapely.strtree import STRtree
    from math import cos, hypot, radians
    miles = lambda a, b, c, d: hypot((a - c) * 69.05, (b - d) * 69.17 * cos(radians((a + c) / 2)))
    geo = get('https://raw.githubusercontent.com/PublicaMundi/MappingAPI/master/data/geojson/us-states.json')['features']
    src = open(os.path.join(HERE, 'build_data.py')).read(); names, abbr = re.search(r"zip\('([^']+)'\.split\(','\),\s*'([^']+)'", src).groups(); AB = dict(zip(names.split(','), abbr.split(',')))
    tree = STRtree([shape(f['geometry']) for f in geo]); towns = json.load(open(os.path.join(HERE, '..', 'data', 'towns.json')))
    q = '''[out:json][timeout:600];area["ISO3166-1"="US"][admin_level=2]->.u;(nwr[tourism~"^(museum|zoo|aquarium)$"][name](area.u);nwr["garden:type"="botanical"][name](area.u);nwr[leisure=garden][name~"Botanic|Arboretum"](area.u););out center tags;'''
    for host in ['https://overpass-api.de', 'https://overpass.kumi.systems', 'https://overpass.private.coffee']:
        try: el = get(host + '/api/interpreter', urllib.parse.urlencode({'data': q}).encode(), 2, 60)['elements']
        except Exception as e: print(host, e); continue
        print(host, len(el))
        if len(el) > 5000: break
    else: sys.exit('No museum data came back. Keeping the last good copy.')
    ids = sorted({e['tags']['wikidata'] for e in el if re.fullmatch(r'Q\d+', e['tags'].get('wikidata', ''))}); fame, shut = {}, set()
    for i in range(0, len(ids), 300):
        s = 'SELECT ?m ?n ?end WHERE { VALUES ?m { ' + ' '.join('wd:' + x for x in ids[i:i + 300]) + ' } ?m wikibase:sitelinks ?n. OPTIONAL { ?m wdt:P576|wdt:P3999 ?end } }'
        try: rows = get('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': s, 'format': 'json'}).encode(), 3)['results']['bindings']
        except Exception as e: print('wikidata batch failed', e); continue
        for r in rows:
            k = r['m']['value'].rsplit('/', 1)[1]; fame[k] = int(r['n']['value'])
            if 'end' in r and r['end']['value'][:10] < today: shut.add(k)
        time.sleep(1)
    out, cell = [], {}
    el.sort(key=lambda e: -fame.get(e['tags'].get('wikidata'), 0))
    for e in el:
        t, c = e['tags'], e.get('center') or e
        n = re.sub(r'\s+', ' ', t['name']).strip()
        if t.get('wikidata') in shut or t.get('access') in ('private', 'no') or t.get('opening_hours') in ('closed', 'off') or re.search(r'\((permanently )?closed\)', n, re.I) or 'end_date' in t or len(n) < 3: continue
        la, lo = c['lat'], c['lon']; pt = Point(lo, la); i = tree.nearest(pt)
        if tree.geometries[i].distance(pt) > .3: continue
        st = AB.get(geo[i]['properties']['name'], '')
        key = re.sub(r'\W|the', '', n.lower()); near = [o for a in (-1, 0, 1) for b in (-1, 0, 1) for o in cell.get((int(la * 20) + a, int(lo * 20) + b), [])]
        if any(o[0] == key and miles(la, lo, o[1], o[2]) < 2 for o in near): continue
        cell.setdefault((int(la * 20), int(lo * 20)), []).append((key, la, lo))
        city = t.get('addr:city') or min(((miles(la, lo, w[2], w[3]), w[0]) for w in towns if abs(w[2] - la) < .4 and abs(w[3] - lo) < .5), default=(0, ''))[1]
        kind = next((k for k, x in KIND if re.search(x, n.upper())), None)
        if kind is None: kind = 4 if t.get('tourism') in ('zoo', 'aquarium') or 'botanical' in t.get('garden:type', '') else TAG.get(re.split(r'[;_]', t.get('museum', ''))[0], TAG.get(t.get('museum', ''), 0))
        web = t.get('website') or t.get('contact:website') or t.get('url') or ''
        out.append([n[:90], st, city[:40], round(la, 4), round(lo, 4), kind, fame.get(t.get('wikidata'), 0), web if re.match(r'https?://[^\s"<>]{4,180}$', web) else '', t.get('opening_hours', '')[:120]])
    out.sort(key=lambda m: (m[1], m[0])); print('museums', len(out), 'closed', len(shut))
    if len(out) < 5000: sys.exit('That looks incomplete. Keeping the last good copy.')
    save('museums.json', {'date': today, 'list': out})
{'parks': parks, 'museums': museums}[MODE]()
