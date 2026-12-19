"""Dla każdego ośrodka z public/resorts.json znajduje najnowszą mapę panoramiczną w skimap.org.

Użycie: python scripts/fetch_skimaps.py <ski_areas.geojson>
Wynik: data/skimaps.json  {id_ośrodka: {"sm": id obszaru, "map": id mapy, "year": rok, "title": nazwa}}
Strony są zapisywane w data/.cache_skimap/, więc ponowne uruchomienie nie pobiera ich drugi raz.
"""
import json, os, re, sys, time, unicodedata, html
import urllib.request
from concurrent.futures import ThreadPoolExecutor

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.join(here, '..')
cache = os.path.join(root, 'data', '.cache_skimap')
os.makedirs(cache, exist_ok=True)
MAX_CANDIDATES = 6

def norm(s):
    s = s.lower().replace('ł', 'l').replace('ß', 'ss')
    s = ''.join(ch for ch in unicodedata.normalize('NFKD', s) if not unicodedata.combining(ch))
    return set(w for w in re.findall(r'[a-z0-9]+', s) if len(w) > 2 and w not in {'ski','resort','area','skigebiet','the','and','des','les','station','gletscher','glacier','ghiacciaio','mountain','arena','park',
        'centre','center','centrum','valley','vallee','val','monte','mont','berg','bergbahnen','lifte','skilifte','alpe','alpine','snow','sport','club','san','saint'})

def get(area_id):
    path = os.path.join(cache, f'{area_id}.html')
    if os.path.exists(path):
        return open(path, encoding='utf-8').read()
    for attempt in range(3):
        try:
            req = urllib.request.Request(f'https://skimap.org/skiareas/view/{area_id}', headers={'Accept': 'text/html', 'User-Agent': 'trasy-narciarskie/1.0'})
            body = urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'replace')
            open(path, 'w', encoding='utf-8').write(body)
            time.sleep(0.3)
            return body
        except urllib.error.HTTPError as e:
            if e.code == 404:
                open(path, 'w').write('')
                return ''
            time.sleep(2 + attempt * 3)
        except Exception:
            time.sleep(2 + attempt * 3)
    return None

def parse(body):
    """Tytuł strony i lista map zjazdowych: (id mapy, rok, podpis), od najnowszej."""
    t = re.search(r'<title>(.*?) ski maps', body or '', re.S)
    maps = []
    for fig in re.split(r'<figure class="figure" id="ski-map-', body or '')[1:]:
        cap = re.search(r'<figcaption.*?</figcaption>', fig, re.S)
        cap = cap.group(0) if cap else ''
        tags = set(re.findall(r'<span class="badge[^"]*">\s*([^<]+?)\s*</span>', cap))
        cap = html.unescape(re.sub(r'<[^>]+>', ' ', cap))
        if tags and 'downhill' not in tags:  # pomijamy mapy letnie, biegowe, rowerowe (bez tagów zostawiamy)
            continue
        yr = re.search(r'Published in (\d{4})', cap)
        maps.append((fig.split('"')[0], int(yr.group(1)) if yr else 0, cap.split('Published in')[0]))
    return (html.unescape(t.group(1)).strip() if t else None), maps

resorts = json.load(open(os.path.join(root, 'public', 'resorts.json'), encoding='utf-8'))
want = {r['id']: r for r in resorts}
cands = {}
for f in json.load(open(sys.argv[1], encoding='utf-8'))['features']:
    p = f['properties']
    if p['id'] in want:
        ids = [s['id'] for s in p.get('sources', []) if s['type'] == 'skimap.org']
        if ids:
            cands[p['id']] = ids

# Ręczne wskazówki: ośrodek -> obszar skimap.org (gdy ośrodek występuje tam pod nazwą regionu)
hints_path = os.path.join(root, 'data', 'skimaps_areas.json')
hints = json.load(open(hints_path, encoding='utf-8')) if os.path.exists(hints_path) else {}
forced = set()
for rid, r in want.items():
    if r['n'] in hints:
        cands[rid] = [hints[r['n']]]
        forced.add(rid)

# Ośrodki bez powiązania ze skimap.org: szukamy obiektów skimap.org w pobliżu (OpenSkiMap trzyma je osobno)
import math
def dist_km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))
near_pool = []
for f in json.load(open(sys.argv[1], encoding='utf-8'))['features']:
    p = f['properties']
    ids = [x['id'] for x in p.get('sources', []) if x['type'] == 'skimap.org']
    if ids and p['id'] not in want or (ids and p['id'] in cands):
        c = (p.get('viewportHint') or {}).get('center') or (f['geometry']['coordinates'][:2] if f['geometry']['type'] == 'Point' else None)
        if c:
            near_pool.append((c[1], c[0], ids[0], norm(p.get('name') or '')))
prox = {}  # id ośrodka -> zbiór kandydatów przyjmowanych bez zgodności nazwy (bardzo blisko)
for rid, r in want.items():
    if rid in cands:
        continue
    name = norm(r['n'] + ' ' + r.get('a', ''))
    near = []
    for lat, lon, sid, nm in near_pool:
        if abs(lat - r['lat']) > 0.1 or abs(lon - r['lon']) > 0.15:
            continue
        dk = dist_km((r['lat'], r['lon']), (lat, lon))
        hits = len(name & nm)
        if dk <= 2.5 or (dk <= 8 and hits):
            near.append((-hits, dk, sid))
    near.sort()
    if near:
        cands[rid] = [sid for _, _, sid in near[:3]]
        prox[rid] = {sid for h, dk, sid in near[:3] if dk <= 2.5}
print('dopasowanie po położeniu:', len(prox), 'ośrodków')

all_ids = sorted({i for v in cands.values() for i in v[:MAX_CANDIDATES]})
print(len(cands), 'ośrodków,', len(all_ids), 'stron skimap.org do sprawdzenia')
with ThreadPoolExecutor(3) as ex:
    pages = dict(zip(all_ids, ex.map(get, all_ids)))
print('błędy pobierania:', sum(1 for v in pages.values() if v is None))

def choose(rid, ids):
    """Najlepsza mapa: zgodność nazwy (tytuł obszaru + podpis mapy), potem nowszy rok, potem kolejność źródeł."""
    name = norm(want[rid]['n'] + ' ' + want[rid].get('a', ''))
    best = None
    for rank, i in enumerate(ids):
        title, maps = parse(pages.get(i))
        if not maps:
            continue
        newest = max(y for _, y, _ in maps)
        th = len(name & norm(title or ''))
        for mid, year, cap in maps:
            if year < newest - 1:
                continue
            hits = th + len(name & norm(cap))
            key = (hits, year, -rank)
            if best is None or key > best[0]:
                best = (key, i, mid, year, title, hits)
    return best

# Druga runda: gdy żadna z pierwszych stron nie pasuje nazwą, sprawdzamy wszystkich kandydatów
retry = [rid for rid, ids in cands.items() if len(ids) > MAX_CANDIDATES and (choose(rid, ids[:MAX_CANDIDATES]) or (0,) * 6)[5] == 0]
extra = sorted({i for rid in retry for i in cands[rid][MAX_CANDIDATES:]})
if extra:
    print('druga runda:', len(retry), 'ośrodków,', len(extra), 'stron')
    with ThreadPoolExecutor(3) as ex:
        pages.update(zip(extra, ex.map(get, extra)))

def newest_map(i):
    title, maps = parse(pages.get(i))
    return (title, max(maps, key=lambda m: m[1])) if maps else (title, None)

out = {}
for rid, ids in cands.items():
    best = choose(rid, ids)
    if best and (best[5] > 0 or len(ids) == 1 or best[1] in prox.get(rid, ()) or rid in forced):
        out[rid] = {'sm': best[1], 'map': best[2], 'year': best[3], 'title': best[4]}
    elif best and rid not in prox:
        # ośrodek złożony z kilku części (np. Ski amadé): mapa każdej części, z jej nazwą
        parts, seen = [], set()
        for i in ids[:MAX_CANDIDATES]:
            title, m = newest_map(i)
            if m and m[0] not in seen:
                seen.add(m[0]); parts.append((i, m, title))
        if parts:
            i, m, title = parts[0]
            out[rid] = {'sm': i, 'map': m[0], 'year': m[1], 'title': title, 'label': title,
                        'extra': [[t, mm[0]] for _, mm, t in parts[1:]]}
# Trzecia runda: wyszukiwarka skimap.org dla ośrodków wciąż bez mapy (nazwa + zgodność kraju)
import urllib.parse
COUNTRY_EN = {'AD':'Andorra','AL':'Albania','AM':'Armenia','AT':'Austria','BA':'Bosnia','BE':'Belgium','BG':'Bulgaria','BY':'Belarus',
  'CH':'Switzerland','CY':'Cyprus','CZ':'Czech','DE':'Germany','DK':'Denmark','EE':'Estonia','ES':'Spain','FI':'Finland','FR':'France',
  'GB':'United Kingdom','GE':'Georgia','GR':'Greece','HR':'Croatia','HU':'Hungary','IE':'Ireland','IS':'Iceland','IT':'Italy','LI':'Liechtenstein',
  'LT':'Lithuania','LV':'Latvia','ME':'Montenegro','MK':'Macedonia','NL':'Netherlands','NO':'Norway','PL':'Poland','PT':'Portugal','RO':'Romania',
  'RS':'Serbia','RU':'Russia','SE':'Sweden','SI':'Slovenia','SK':'Slovakia','TR':'Turkey','UA':'Ukraine','XK':'Kosovo'}
GENERIC = re.compile(r'\b(skigebiet|ski ?resort|ski ?area|ski ?centre|ski ?center|skicentrum|skiarena|ski arena|hiihtokeskus|bergbahnen|'
                     r'estaci[oó]n de esqu[ií]( y monta[nñ]a)?( de)?|estaci[oó] d.esqu[ií]( de)?|area sciistica|domaine skiable|'
                     r'o[sś]rodek narciarski|stacja narciarska|skiareál|alpinsenter|skisenter)\b', re.I)

def search(q):
    path = os.path.join(cache, 'search_' + re.sub(r'[^a-z0-9]+', '_', q.lower())[:80] + '.html')
    if os.path.exists(path):
        return open(path, encoding='utf-8').read()
    try:
        req = urllib.request.Request('https://skimap.org/search/results?query=' + urllib.parse.quote_plus(q), headers={'Accept': 'text/html', 'User-Agent': 'trasy-narciarskie/1.0'})
        body = urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'replace')
        open(path, 'w', encoding='utf-8').write(body)
        time.sleep(0.3)
        return body
    except Exception:
        return ''

def results(body):
    for m in re.finditer(r'href="/skiareas/view/(\d+)">\s*<div class="fw-bold">(.*?)</div>\s*<small>(.*?)</small>', body, re.S):
        yield m.group(1), html.unescape(m.group(2)).strip(), html.unescape(m.group(3)).strip()

def queries(r):
    """Cała nazwa, potem każdy człon (po , / - –), potem pojedyncze dłuższe słowa."""
    qs = []
    for n in (r['n'], r.get('a') or ''):
        base = ' '.join(re.sub(r'[()]', ' ', GENERIC.sub(' ', n)).split())
        qs.append(base)
        qs += [x.strip() for x in re.split(r'\s*[,/–]\s*|\s+-\s+|-', base)]
    words = [w for q in qs for w in q.split() if len(w) >= 5]
    return [q for q in dict.fromkeys(qs + words) if len(q) >= 3]

missing = [rid for rid in want if rid not in out]
found = {}
for rid in missing:
    r = want[rid]
    name = norm(r['n'] + ' ' + r.get('a', ''))
    best = None
    for q in queries(r):
        for sid, title, region in results(search(q)):
            if COUNTRY_EN.get(r['c'], '?').lower() not in region.lower():
                continue
            hits = len(name & norm(title))
            if hits and (best is None or hits > best[0]):
                best = (hits, sid, title)
        if best:
            break
    if best:
        found[rid] = best
print('wyszukiwarka:', len(found), 'z', len(missing), 'ośrodków bez mapy')
new_ids = sorted({b[1] for b in found.values()} - set(pages))
with ThreadPoolExecutor(3) as ex:
    pages.update(zip(new_ids, ex.map(get, new_ids)))
for rid, (hits, sid, title) in found.items():
    t, m = newest_map(sid)
    if m:
        out[rid] = {'sm': sid, 'map': m[0], 'year': m[1], 'title': t or title}

json.dump(out, open(os.path.join(root, 'data', 'skimaps.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0, sort_keys=True)
print(len(out), 'ośrodków z mapą panoramiczną -> data/skimaps.json')
