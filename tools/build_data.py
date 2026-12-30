#!/usr/bin/env python3
"""Rebuild data/*.json. See "Where the data comes from" in README.md.

python3 tools/build_data.py RAW_DIR
RAW_DIR holds clones of hstought/nps-map, sriaiforge/junior-ranger-gis,
patrickmj/mud-data and Historypin/NPS-Historic-Landmarks, plus us-states.json
and cities.json (from the us-atlas and all-the-cities npm packages).
Needs: pip install shapely
"""
import csv, html, json, os, re, sys
from collections import defaultdict
from math import cos, radians, hypot
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

RAW = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'data')
load = lambda p: json.load(open(os.path.join(RAW, p), encoding='utf-8'))
save = lambda n, d: open(os.path.join(OUT, n), 'w', encoding='utf-8').write('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in d) + '\n]\n')
miles = lambda a, b: hypot((a[0] - b[0]) * 69.05, (a[1] - b[1]) * 69.17 * cos(radians((a[0] + b[0]) / 2)))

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

# ---- Museums (IMLS Museum Universe Data File) ----
WORDS = re.compile(r'\b(MUSEUMS?|MUSUEM|HALL OF FAME|SCIENCE CENTER|SCIENCE CENTRE|HISTORY CENTER|DISCOVERY CENTER|DISCOVERY PLACE|ZOO|ZOOLOGICAL|AQUARIUM|BOTANIC|BOTANICAL|ARBORETUM|PLANETARIUM|OBSERVATORY|SPACE CENTER|COSMOSPHERE|EXPLORATORIUM|WILDLIFE PARK|SAFARI)\b')
BAD = re.compile(r'\b(FRIENDS|MEMBERS|SOCIETY|ASSOCIATION|ASSOC|CLUB|COUNCIL|GUILD|AUXILIARY|UNIVERSITY|COLLEGE|CHAPTER|VOLUNTEERS?|STORE|CONSULTING|SERVICES|MOBILE|PROJECT|INITIATIVE|FUND|CAMPAIGN|COMMITTEE|COMMISSION|DOCENTS?|ALLIANCE|RESEARCH|ENDOWMENT|SUPPORTERS?|SUPPORT|PROPOSED|VIRTUAL|TRAVELING|ONLINE|WOMENS BOARD|LEAGUE|INSTITUTE OF MUSEUM|FEDERATION|NETWORK|PARTNERSHIP|EDUCATORS|DIRECTORS|PRESERVATION|DEVELOPMENT|FUTURE)\b')
KIND = [('Kids', r"CHILDREN|KIDS|DISCOVERY"), ('Zoos and gardens', r'\bZOO|AQUARI|BOTANIC|ARBORET|WILDLIFE|SAFARI|GARDEN'),
        ('Planes, trains and cars', r'\bAIR\b|AVIATION|RAIL|TRAIN|TROLLEY|AUTO|\bCAR\b|\bCARS\b|FLIGHT|TRUCK|MOTOR|LOCOMOTIVE|TRANSPORT|MARITIME|\bSHIP|\bUSS\b|SUBMARINE|TRACTOR|CORVETTE|FIRE\b'),
        ('Science and nature', r'SCIENCE|NATURAL|PLANETAR|OBSERVATORY|SPACE|DINOSAUR|FOSSIL|MINERAL|NATURE|COSMOS|EXPLORATORIUM|GEOLOG|MINING|GEM\b'), ('Art', r'\bARTS?\b|GLASS|SCULPTURE|PHOTOGRAPH|QUILT|TEXTILE|DESIGN|CERAMIC|WARHOL')]
BYCODE = {'ART': 'Art', 'BOT': 'Zoos and gardens', 'ZAW': 'Zoos and gardens', 'CMU': 'Kids', 'SCI': 'Science and nature', 'NAT': 'Science and nature'}
UP = set('USS US USA II III IV WWII WWI NASA POW MIA RV BMX NC SC UFO TV NY LA DC UCLA USC MIT'.split())
LOW = set('of the and at for in on to a an de del by'.split())
def title(s):
    out = []
    for i, w in enumerate(s.split()):
        b = re.sub(r"[^A-Z0-9]", '', w)
        if b in UP or re.fullmatch(r'([A-Z]\.)+', w): out.append(w)
        elif i and w.lower() in LOW: out.append(w.lower())
        else: out.append(re.sub(r"(^|[-/(\"&.])([a-z])", lambda m: m[1] + m[2].upper(), w.lower()) if not re.match(r'^MC[A-Z]{3}', w) else 'Mc' + w[2:].capitalize())
    return ' '.join(out)
def clean(n):
    n = re.sub(r'\s+', ' ', n.upper()).strip(' .,')
    for _ in range(4): n = re.sub(r'[ ,]+(INC|INCORPORATED|LLC|LTD|CORP|CORPORATION|FOUNDATION|FNDTN|FDN|TRUST|INC\.|CO|THE|ORGANIZATION|-)$', '', n).strip(' .,')
    n = re.sub(r'^THE (?=\S+ \S+)', '', n)
    return n.replace('MUSUEM', 'MUSEUM').replace("CHILDRENS", "CHILDREN'S").replace("CHILDREN S ", "CHILDREN'S ")
STOP = set('MUSEUM THE OF AND FOR CENTER INC AT IN A & NATIONAL MUSEUMS HISTORY ART'.split())
toks = lambda n: set(re.findall(r'[A-Z0-9]+', n)) - STOP
cells = defaultdict(list); mus = []
rows = list(csv.DictReader(open(os.path.join(RAW, 'mud-data/data/mudf14q3pub.csv'), encoding='latin1')))
money = lambda r: float(r['REVENUE'] or 0) if re.fullmatch(r'-?\d+\.?\d*', r['REVENUE'] or '') else 0
rows.sort(key=lambda r: (-bool(r['WEBURL'].strip()), -money(r)))
near = lambda la, lo: [m for i in (-1, 0, 1) for j in (-1, 0, 1) for m in cells[(int(la * 10) + i, int(lo * 10) + j)]]
taken = [(p[3], p[4], toks(p[1].upper())) for p in parks] + [(i[2], i[3], toks(i[0].upper())) for i in icons]
for r in rows:
    raw = r['NAME'].upper(); n = clean(raw)
    if not WORDS.search(n) or BAD.search(n) or len(n) < 6 or re.search(r'P\.? ?O\.? ?(BOX|DRAWER)|^BOX', r['ADDRESS'].upper()) or not r['ADDRESS'].strip(): continue
    try: la, lo = float(r['LATITUDE']), float(r['LONGITUDE'])
    except ValueError: continue
    if not la: continue
    t = toks(n)
    if not t: t = {r['CITY'].upper()}
    same = [m for m in near(la, lo) if miles((la, lo), (m['la'], m['lo'])) < 4 and (len(t & m['t']) >= max(1, min(len(t), len(m['t'])) * .75))]
    if same:
        same[0]['rev'] = max(same[0]['rev'], money(r)); continue
    if any(abs(la - a) < .04 and abs(lo - b) < .05 and len(t & k) >= max(1, min(len(t), len(k)) * .75) for a, b, k in taken): continue
    kind = next((k for k, x in KIND if re.search(x, n)), BYCODE.get(r['DISCIPL'], 'History'))
    web = r['WEBURL'].strip().lower()
    web = re.sub(r'^https?:/+', '', web).rstrip('/')
    if not re.fullmatch(r'[\w.-]+\.[a-z]{2,6}(/[\w./~%?=&-]*)?', web): web = ''
    m = dict(n=title(n), s=r['STATE'], c=title(r['CITY'].upper()), la=la, lo=lo, k=kind, w=web, rev=money(r), t=t)
    cells[(int(la * 10), int(lo * 10))].append(m); mus.append(m)
RENAME = {'National Football Museum': 'Pro Football Hall of Fame'}
mus = [{**m, 'n': RENAME.get(m['n'], m['n'])} for m in mus]
mus.sort(key=lambda m: (m['s'], m['n']))
KINDS = ['History', 'Art', 'Science and nature', 'Planes, trains and cars', 'Zoos and gardens', 'Kids']
save('museums.json', [[m['n'], m['s'], m['c'], round(m['la'], 4), round(m['lo'], 4), KINDS.index(m['k']), 1 if m['rev'] > 1.5e6 else 0, m['w']] for m in mus])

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
for f in sorted(os.listdir(OUT)): print(f, len(json.load(open(os.path.join(OUT, f), encoding='utf-8'))), os.path.getsize(os.path.join(OUT, f)) // 1024, 'KB')
