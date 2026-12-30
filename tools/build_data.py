#!/usr/bin/env python3
"""Rebuild parks, icons, landmarks and towns in data/. fetch_live.py makes the other two. See "Where the data comes from" in README.md.

python3 tools/build_data.py RAW_DIR
RAW_DIR holds clones of hstought/nps-map, sriaiforge/junior-ranger-gis
and Historypin/NPS-Historic-Landmarks, plus us-states.json
and cities.json (from the us-atlas and all-the-cities npm packages).
Needs: pip install shapely
"""
import html, json, os, re, sys
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

RAW = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'data')
load = lambda p: json.load(open(os.path.join(RAW, p), encoding='utf-8'))
save = lambda n, d: open(os.path.join(OUT, n), 'w', encoding='utf-8').write('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in d) + '\n]\n')

states = [(f['properties']['name'], shape(f['geometry'])) for f in load('us-states.json')['features']]
tree = STRtree([g for _, g in states])
AB = dict(zip('Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming,Puerto Rico,Guam,American Samoa,United States Virgin Islands,Commonwealth of the Northern Mariana Islands'.split(','),
    'AL,AK,AZ,AR,CA,CO,CT,DE,DC,FL,GA,HI,ID,IL,IN,IA,KS,KY,LA,ME,MD,MA,MI,MN,MS,MO,MT,NE,NV,NH,NJ,NM,NY,NC,ND,OH,OK,OR,PA,RI,SC,SD,TN,TX,UT,VT,VA,WA,WV,WI,WY,PR,GU,AS,VI,MP'.split(',')))
def state_of(lat, lon):
    i = tree.nearest(Point(lon, lat))
    return AB.get(states[i][0], '')

# ---- National park units, with the point a driver would head for ----
# Hand-set points: visitor centers for big parks and long trails, whose published point is the middle of the map.
SPOT = {k: tuple(map(float, v.split(','))) for k, v in (l.split(' ') for l in '''YELL 44.4582,-110.8292
GRCA 36.0591,-112.1094
YOSE 37.7485,-119.5871
GLAC 48.5230,-113.9880
DEVA 36.4615,-116.8659
GRSM 35.6855,-83.5366
ROMO 40.3661,-105.5610
ZION 37.2002,-112.9870
BRCA 37.6402,-112.1696
ARCH 38.6165,-109.6197
CANY 38.4597,-109.8210
CARE 38.2911,-111.2615
GRTE 43.6540,-110.7180
BADL 43.7486,-101.9418
WICA 43.5565,-103.4784
THRO 46.9166,-103.5262
JOTR 34.1347,-116.3149
SEQU 36.4913,-118.8256
KICA 36.7408,-118.9631
MORA 46.7858,-121.7367
OLYM 48.0991,-123.4257
NOCA 48.6664,-121.2646
ROLA 48.6664,-121.2646
LACH 48.3090,-120.6560
CRLA 42.8966,-122.1342
LAVO 40.4377,-121.5334
REDW 41.2865,-124.0899
PEFO 35.0654,-109.7815
SAGU 32.1803,-110.7363
BIBE 29.3285,-103.2061
GUMO 31.8943,-104.8217
CAVE 32.1753,-104.4439
WHSA 32.7797,-106.1717
MEVE 37.3354,-108.4087
BLCA 38.5549,-107.6869
GRSA 37.7333,-105.5122
GRBA 39.0056,-114.2200
PINN 36.4938,-121.1466
EVER 25.3954,-80.5831
BISC 25.4644,-80.3346
CONG 33.8298,-80.8233
NERI 38.0701,-81.0756
SHEN 38.8717,-78.2042
MACA 37.1870,-86.1005
CUVA 41.2633,-81.5586
INDU 41.6336,-87.0537
HOSP 34.5137,-93.0534
ACAD 44.4090,-68.2475
ISRO 47.1228,-88.5640
VOYA 48.5843,-93.1611
DENA 63.7304,-148.9177
KEFJ 60.1163,-149.4406
WRST 61.9643,-145.3183
GLCA 36.9362,-111.4860
MOJA 35.0124,-115.6534
ASIS 38.2475,-75.1560
CACO 41.8375,-69.9727
CAHA 35.2515,-75.5287
DEWA 40.9701,-75.1281
BISO 36.4881,-84.6943
GWMP 38.9647,-77.1520
GUIS 30.3645,-87.1399
GATE 40.5886,-73.8975
CUIS 30.7205,-81.5494
CHOH 39.0018,-77.2469
VIIS 18.3326,-64.7945
OBRI 36.1046,-84.5974
SAND 38.5410,-102.5060
HART 42.9115,-76.5677
HATU 38.4474,-76.1386
APPA 39.3237,-77.7293
LECL 41.2637,-95.9243
CAJO 38.9780,-76.4920
SEMO 32.2600,-86.7200
ALKA 19.6400,-155.9900
IATR 43.1140,-89.6550
NOCO 42.9330,-85.3420
NATR 34.3310,-88.7100
WACO 31.6070,-97.1750
FOMR 37.0037,-76.3079'''.split('\n'))}
REGION = {}
for r, ss in {'North Atlantic': 'CT ME MA NH NY RI VT', 'Mid-Atlantic': 'DE MD NJ PA VA WV', 'National Capital': 'DC', 'Southeast': 'AL FL GA KY MS NC SC TN PR VI',
              'Midwest': 'IL IN IA KS MI MN MO NE OH WI', 'Southwest': 'AR LA NM OK TX', 'Rocky Mountain': 'CO MT ND SD UT WY', 'Western': 'AZ CA HI NV GU AS MP',
              'Pacific Northwest and Alaska': 'AK ID OR WA'}.items():
    for s in ss.split(): REGION[s] = r
CAPITAL = set('ANTI CATO GREE MONO HAFE FOWA PISC CHOH PRWI MANA WOTR GWMP CLBA ARHO'.split())
SKIP = {'NACA'}  # an umbrella office, not a place to visit
ALIAS = {'JEFM': 'THJE', 'OBRI': 'OBED', 'PERL': 'VALR', 'MABE': 'MAMC'}  # codes nps.gov uses in its web addresses
info = {f['properties']['parkCode'].upper(): f for f in load('junior-ranger-gis/public/data/parks.geojson')['features']}
SHORT = [('National Historical Park and Ecological Preserve', 'NHP'), ('National Historical Park', 'NHP')]
def first_sentence(t, n=170):
    t = html.unescape(re.sub(r'\s+', ' ', t or '')).strip()
    s = re.split(r'(?<=[a-z\d)][.!?]) (?=[A-Z"“])', t)[0]
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0].rstrip(',;') + '…'
parks = []
def add_park(code, name, lat, lon, desc=''):
    st = {'PIMA': 'AZ'}.get(code) or state_of(lat, lon)
    parks.append([code, name, st, round(lat, 4), round(lon, 4), 'National Capital' if code in CAPITAL else REGION.get(st, 'Western'), first_sentence(desc), ALIAS.get(code, code).lower()])
seen = set()
for f in load('nps-map/public/data/parks-overview.geojson')['features']:
    p = f['properties']; c = p['unitCode']
    if c in SKIP or c in seen: continue
    seen.add(c)
    i = info.get(ALIAS.get(c, c))
    pt = SPOT.get(c)
    if not pt and i: lon, lat = i['geometry']['coordinates']; pt = (lat, lon)
    if not pt: g = shape(f['geometry']).representative_point(); pt = (g.y, g.x)
    add_park(c, p['unitName'], *pt, i['properties']['description'] if i else '')
for c in ['PARA', 'OKCI']:  # in the stamp program, missing from the boundary file
    i = info[c]; lon, lat = i['geometry']['coordinates']
    add_park(c, i['properties']['name'], *((37.0965, -113.5684) if c == 'PARA' else (lat, lon)), i['properties']['description'])
parks.sort(key=lambda p: p[1])
save('parks.json', parks)

# ---- Icons ----
icons = []
for l in open(os.path.join(HERE, 'icons.txt'), encoding='utf-8'):
    n, s, la, lo, k, d = l.rstrip('\n').split('|')
    icons.append([n, s, float(la), float(lo), k, d])
    if state_of(float(la), float(lo)) != s: print('check icon state:', n, s, state_of(float(la), float(lo)))
save('icons.json', icons)

STOP = set('MUSEUM THE OF AND FOR CENTER INC AT IN A & NATIONAL MUSEUMS HISTORY ART'.split())
toks = lambda n: set(re.findall(r'[A-Z0-9]+', n)) - STOP
taken = [(p[3], p[4], toks(p[1].upper())) for p in parks] + [(i[2], i[3], toks(i[0].upper())) for i in icons]

# ---- National Historic Landmarks (names and places only) ----
lm = []; got = set()
for x in load('NPS-Historic-Landmarks/Historic-landmarks-quick.json'):
    try: la, lo = map(float, x['latlng'].split(','))
    except Exception: continue
    n = re.sub(r'\s+', ' ', html.unescape(x['title'])).strip()
    if not (-180 < lo < -60 or lo > 140) or not (13 < la < 72) or (n, round(la, 1)) in got: continue
    got.add((n, round(la, 1))); t = toks(n.upper())
    if any(abs(la - a) < .03 and abs(lo - b) < .04 and len(t & k) >= max(1, min(len(t), len(k)) * .75) for a, b, k in taken): continue
    w = re.sub(r'^https?://en\.wikipedia\.org/wiki/', '', x.get('wikilink') or '')
    lm.append([n, state_of(la, lo), round(la, 4), round(lo, 4), w if w and 'http' not in w and 'redlink' not in w else ''])
lm.sort(key=lambda l: (l[1], l[0]))
save('landmarks.json', lm)

# ---- Towns, for overnight stops and offline search ----
save('towns.json', sorted(([c['n'], c['s'], round(c['lat'], 3), round(c['lon'], 3), c['p']] for c in load('cities.json') if c['p'] >= 2500), key=lambda c: -c[4]))
