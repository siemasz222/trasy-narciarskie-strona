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
    return set(w for w in re.findall(r'[a-z0-9]+', s) if len(w) > 2 and w not in {'ski','resort','area','skigebiet','the','and','des','les','station'})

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
    t = re.search(r'<title>(.*?) ski maps', body or '', re.S)
    m = re.search(r'id="maps-year-(\d{4})">.*?href="https://skimap\.org/skimaps/view/(\d+)"', body or '', re.S)
    return (html.unescape(t.group(1)).strip() if t else None, int(m.group(1)) if m else None, m.group(2) if m else None)

resorts = json.load(open(os.path.join(root, 'public', 'resorts.json'), encoding='utf-8'))
want = {r['id']: r for r in resorts}
cands = {}
for f in json.load(open(sys.argv[1], encoding='utf-8'))['features']:
    p = f['properties']
    if p['id'] in want:
        ids = [s['id'] for s in p.get('sources', []) if s['type'] == 'skimap.org']
        if ids:
            cands[p['id']] = ids

all_ids = sorted({i for v in cands.values() for i in v[:MAX_CANDIDATES]})
print(len(cands), 'ośrodków,', len(all_ids), 'stron skimap.org do sprawdzenia')
with ThreadPoolExecutor(3) as ex:
    pages = dict(zip(all_ids, ex.map(get, all_ids)))
print('błędy pobierania:', sum(1 for v in pages.values() if v is None))

def choose(rid, ids):
    name = norm(want[rid]['n'] + ' ' + want[rid].get('a', ''))
    best = None
    for rank, i in enumerate(ids):
        title, year, mid = parse(pages.get(i))
        if not mid:
            continue
        hits = len(name & norm(title or ''))
        score = hits * 10 - rank  # zgodność nazwy, potem kolejność źródeł
        if best is None or score > best[0]:
            best = (score, i, mid, year, title, hits)
    return best

# Druga runda: gdy żadna z pierwszych stron nie pasuje nazwą, sprawdzamy wszystkich kandydatów
retry = [rid for rid, ids in cands.items() if len(ids) > MAX_CANDIDATES and (choose(rid, ids[:MAX_CANDIDATES]) or (0,) * 6)[5] == 0]
extra = sorted({i for rid in retry for i in cands[rid][MAX_CANDIDATES:]})
if extra:
    print('druga runda:', len(retry), 'ośrodków,', len(extra), 'stron')
    with ThreadPoolExecutor(3) as ex:
        pages.update(zip(extra, ex.map(get, extra)))

out = {}
for rid, ids in cands.items():
    best = choose(rid, ids)
    # przy wielu kandydatach i braku zgodności nazwy lepiej nie linkować (mapa innego ośrodka)
    if best and (best[5] > 0 or len(ids) == 1):
        out[rid] = {'sm': best[1], 'map': best[2], 'year': best[3], 'title': best[4]}
json.dump(out, open(os.path.join(root, 'data', 'skimaps.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0, sort_keys=True)
print(len(out), 'ośrodków z mapą panoramiczną -> data/skimaps.json')
