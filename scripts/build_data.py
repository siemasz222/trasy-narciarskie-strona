"""Buduje public/resorts.json z danych OpenSkiMap (ski_areas.geojson).

Użycie: python scripts/build_data.py <ski_areas.geojson> [ratings.json]
"""
import json, sys, math, re, os, unicodedata
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

EU = set("AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB GE TR AM".split())
MIN_KM = 2.0
# ośrodki dodane mimo krótszych tras w OpenSkiMap (na prośbę): Salamandra Resort, Banská Štiavnica
FORCE_INCLUDE = {'2e3019414240a25dd7791828eb157be7e824e376'}
# OpenSkiMap przypisuje państwo po pierwszym kraju, którego dotyka obszar; przy granicach bywa to błędne
COUNTRY_FIX = [(r'cerna hora-pec', 'CZ'), (r'kaunertal', 'AT'), (r'^avoriaz', 'FR'), (r'nassfeld', 'AT'),
               (r'hochficht', 'AT'), (r'kleinwalsertal', 'AT'), (r'^soszow$', 'PL'), (r'^stozek$', 'PL')]  # ośrodki z mniejszą łączną długością tras pomijamy (pojedyncze orczyki, ośle łączki)
# Region dobierany jest z tego samego kraju co ośrodek (patrz region()); tu wyjątki, gdy OpenSkiMap podaje błędny jako pierwszy
REGION_FIX = [(r'spindleruv mlyn', 'CZ', 'Hradec Králové')]
REGION_NAME = {'dolnoslaskie': 'dolnośląskie'}  # poprawna pisownia

def region(places, cc, nn):
    """Region pierwszego miejsca, a gdy leży ono w innym kraju niż ośrodek (przy granicach) – pierwszego miejsca z kraju cc."""
    fix = next((r for rx, c2, r in REGION_FIX if c2 == cc and re.search(rx, nn)), None)
    if fix:
        return fix
    rg = lambda x: (x['localized'].get('en') or {}).get('region')
    own = lambda x: (x.get('iso3166_2') or x['iso3166_1Alpha2']).split('-')[0] == cc
    first = places[0] if own(places[0]) else next((x for x in places if own(x) and rg(x)), None)
    r = rg(first) if first else None
    return REGION_NAME.get(r, r)

src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
ratings_path = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, '..', 'data', 'ratings.json')
curated = json.load(open(ratings_path, encoding='utf-8'))

def norm(s):
    s = s.lower().replace('ł', 'l').replace('ß', 'ss').replace('ı', 'i').replace('ð', 'd').replace('ø', 'o').replace('đ', 'd')
    return ''.join(ch for ch in unicodedata.normalize('NFKD', s) if not unicodedata.combining(ch))

d = json.load(open(src, encoding='utf-8'))
items = []
for f in d['features']:
    p = f['properties']
    if p.get('type') != 'skiArea' or p.get('status') not in ('operating', None):
        continue
    pl = p.get('places') or []
    if not pl or pl[0]['iso3166_1Alpha2'] not in EU:
        continue
    cc = pl[0]['iso3166_1Alpha2']
    nn0 = norm(p.get('name') or '')
    cc = next((c2 for rx, c2 in COUNTRY_FIX if re.search(rx, nn0)), cc)
    st = p.get('statistics') or {}
    dh = ((st.get('runs') or {}).get('byActivity') or {}).get('downhill')
    if not dh:
        continue
    bd = dh['byDifficulty']
    L = lambda *ks: sum((bd.get(k) or {}).get('lengthInKm', 0) for k in ks)
    g, b, r, k = L('novice'), L('easy'), L('intermediate'), L('advanced', 'expert', 'extreme')
    fr = L('freeride')
    tot = g + b + r + k
    if tot < MIN_KM and p.get('id') not in FORCE_INCLUDE:
        continue
    lon, lat = (p.get('viewportHint') or {}).get('center') or [None, None]
    geom = shape(f['geometry'])
    if lon is None:
        c = geom.centroid; lon, lat = c.x, c.y
    if cc == 'RU' and lon > 60:  # tylko europejska część Rosji
        continue
    lifts = (st.get('lifts') or {}).get('byType') or {}
    nl = sum(v.get('count', 0) for v in lifts.values())
    LC = lambda *ks: sum((lifts.get(k) or {}).get('count', 0) for k in ks)
    # kanapy (krzesełkowe); gondole z kolejkami kabinowymi, kombinowanymi i terenowymi;
    # orczyki z talerzykami i wyrwirączkami; taśmy (magic carpet) osobno
    nk = LC('chair_lift')
    ng = LC('gondola', 'cable_car', 'mixed_lift', 'funicular', 'railway')
    nd = LC('drag_lift', 't-bar', 'j-bar', 'platter', 'rope_tow')
    nt = LC('magic_carpet')
    hi = st.get('maxElevation'); lo = st.get('minElevation')
    skimap = next((s['id'] for s in p.get('sources', []) if s['type'] == 'skimap.org'), None)
    items.append(dict(
        id=p['id'], n=p['name'] or '(bez nazwy)', c=cc, rg=region(pl, cc, nn0),
        g=round(g, 1), b=round(b, 1), r=round(r, 1), k=round(k, 1), fr=round(fr, 1), t=round(tot, 1),
        l=nl, lk=nk, lg=ng, ld=nd, lt=nt, hi=round(hi) if hi else None, lo=round(lo) if lo else None,
        w=(p.get('websites') or [None])[0], sm=skimap,
        lat=round(lat, 5), lon=round(lon, 5), _geom=geom))

# Duplikaty (ten sam ośrodek zapisany jako punkt i jako obszar): zostawiamy wpis z dłuższymi trasami
items.sort(key=lambda x: -x['t'])
kept = []
for it in items:
    if any(o['c'] == it['c'] and norm(o['n']) == norm(it['n']) and abs(o['lat'] - it['lat']) < 0.15
           and abs(o['lon'] - it['lon']) < 0.2 for o in kept):
        continue
    kept.append(it)
items = kept

# Zawieranie: ośrodek wchodzący w skład większego systemu (np. Val Gardena w Dolomiti Superski)
polys = [it for it in items if it['_geom'].geom_type != 'Point']
tree = STRtree([it['_geom'] for it in polys])
for it in items:
    pt = Point(it['lon'], it['lat'])
    best = None
    for idx in tree.query(pt):
        o = polys[idx]
        if o is it or o['t'] <= it['t'] * 1.15:
            continue
        if o['_geom'].contains(pt) and (best is None or o['t'] < best['t']):
            best = o
    it['p'] = best['n'] if best else None

LATIN = re.compile(r'[A-Za-zÀ-ɏ]')
def clean_name(n):
    """'Ծաղկաձոր..., Tsaghkadzor Ski resort' -> 'Tsaghkadzor Ski resort';
    'Kronplatz - Plan de Corones, Kronplatz, Plan de Corones' -> 'Kronplatz - Plan de Corones'."""
    parts = [x.strip() for x in n.split(', ') if x.strip()]
    if len(parts) < 2 or any(x.count('(') != x.count(')') for x in parts):
        return n
    latin = lambda t: len(LATIN.findall(t)) >= len(re.sub(r'[\W\d_]', '', t)) * 0.6
    if not latin(parts[0]):
        lat = [x for x in parts if latin(x)]
        return lat[0] if lat else parts[0]
    first = norm(parts[0])
    if all(all(w in first for w in norm(x).split()) for x in parts[1:]):
        return parts[0]
    return n

def model_rating(it):
    """Szacunek oceny dla ośrodków bez opinii w bazie kuratorskiej.
    Opiera się na czynnikach, które w recenzjach narciarzy najsilniej korelują z oceną:
    wielkość terenu, przewyższenie, wysokość (pewność śniegu), różnorodność tras, gęstość wyciągów."""
    t = it['t']
    vert = (it['hi'] or 0) - (it['lo'] or 0)
    size = min(1.0, math.log10(1 + t) / math.log10(1 + 250))           # 0..1
    vd = min(1.0, max(0, vert) / 1600)                                 # 0..1
    alt = min(1.0, max(0, (it['hi'] or 0) - 600) / 2400)               # 0..1
    shares = [it[x] / t for x in 'gbrk']
    variety = 1 - sum(s * s for s in shares)                           # Gini-Simpson 0..0.75
    variety = min(1.0, variety / 0.6)
    lift_density = min(1.0, (it['l'] / max(t, 1)) * 2.5) if it['l'] else 0.3
    score = 2.7 + 1.0 * size + 0.45 * vd + 0.35 * alt + 0.2 * variety + 0.1 * lift_density
    return round(min(4.5, max(2.5, score)), 1)

# Najnowsze mapy panoramiczne ze skimap.org (scripts/fetch_skimaps.py), jeśli są
sk_path = os.path.join(here, '..', 'data', 'skimaps.json')
skimaps = json.load(open(sk_path, encoding='utf-8')) if os.path.exists(sk_path) else {}
# Ręcznie wybrane mapy dla ośrodków, których nie da się dopasować automatycznie
ov_path = os.path.join(here, '..', 'data', 'skimaps_overrides.json')
if os.path.exists(ov_path):
    skimaps.update(json.load(open(ov_path, encoding='utf-8')))

keys = [(re.compile(k['match'], re.I), k) for k in curated]
for it in items:
    nn = norm(it['n'])
    hit = next((k for rx, k in keys if (not k.get('c') or k['c'] == it['c']) and rx.search(nn)), None)
    if hit:
        it['s'] = hit['rating']; it['sq'] = 1
    else:
        it['s'] = model_rating(it); it['sq'] = 0
    sk = skimaps.get(it['id'])
    if sk:
        it['sm'], it['mi'], it['my'] = sk['sm'], f"https://skimap.org/skimaps/view/{sk['map']}", sk.get('year')
        if sk.get('extra'):  # ośrodek z kilku części: etykieta głównej mapy i mapy pozostałych części
            it['ml'] = sk.get('label')
            it['mx'] = [[lab, f"https://skimap.org/skimaps/view/{mid}"] for lab, mid in sk['extra']]
    elif skimaps:
        it['sm'] = None  # brak pewnej mapy: aplikacja pokaże wyszukiwanie grafik zamiast mapy innego ośrodka
    del it['_geom']
    RENAME = {'Bukowina': 'Bukovel', 'Jasna Low Tatras': 'Chopok (Jasná Nízke Tatry)', 'Salamandra Resort': 'Salamandra (Banská Štiavnica)'}
    tidy = lambda n: RENAME.get(clean_name(n), clean_name(n))
    cn = tidy(it['n'])
    if cn != it['n']:
        it['a'], it['n'] = it['n'], cn
    if it.get('p'):
        it['p'] = tidy(it['p'])
    for kk in [kk for kk, v in it.items() if v is None]:
        del it[kk]

# Dojazd z Białegostoku (scripts/fetch_distances.py): km, minuty i punkt docelowy przy drodze
dist_path = os.path.join(here, '..', 'data', 'distances.json')
if os.path.exists(dist_path):
    dist = json.load(open(dist_path, encoding='utf-8'))
    for it in items:
        dd = dist.get(it['id'])
        if dd:
            snap = math.dist((it['lat'], it['lon'] * math.cos(math.radians(it['lat']))),
                             (dd['nv'][0], dd['nv'][1] * math.cos(math.radians(it['lat'])))) * 111
            if snap > 50:  # najbliższa droga daleko (np. Islandia): brak dojazdu samochodem
                it['nr'] = 1
            else:
                it['dk'], it['dt'], it['nv'] = dd['km'], dd['min'], dd['nv']

# Część większego systemu bez własnej mapy: mapa całego systemu
by_name = {i['n']: i for i in items}
for it in items:
    par = by_name.get(it.get('p'))
    if 'mi' not in it and par and 'mi' in par:
        it['mi'], it['ml'] = par['mi'], par['n']
        if par.get('my'):
            it['my'] = par['my']

items.sort(key=lambda x: -x['t'])
out = os.path.join(here, '..', 'public', 'resorts.json')
with open(out, 'w', encoding='utf-8') as fh:  # jeden ośrodek na linię: czytelne diffy w git
    fh.write('[\n' + ',\n'.join(json.dumps(i, ensure_ascii=False, separators=(',', ':')) for i in items) + '\n]\n')
print(len(items), 'ośrodków,', sum(i['sq'] for i in items), 'z oceną kuratorską,',
      sum(1 for i in items if i.get('p')), 'w ramach większych systemów ->', out)
