#!/usr/bin/env python3
"""Pobiera ceny karnetu dziennego (dorosły, sezon główny) z skiresort.com i dopasowuje je do ośrodków
z public/resorts.json (po położeniu, nazwie, wysokościach i długości tras). Wynik: scripts/ceny_skiresort.tsv.
Ceny wpisane ręcznie w ceny_karnetow.tsv mają pierwszeństwo (build_prices.py).

Uruchom: python3 scripts/skiresort_prices.py [--refresh]   (pobrane dane trzyma w data/.cache_skiresort)
"""
import json, math, os, re, subprocess, sys, time, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'data', '.cache_skiresort')
OUT = os.path.join(ROOT, 'scripts', 'ceny_skiresort.tsv')
C = {'PL':'poland','SK':'slovakia','CZ':'czech-republic','AT':'austria','CH':'switzerland','IT':'italy','FR':'france','DE':'germany',
     'NO':'norway','SE':'sweden','FI':'finland','ES':'spain','AD':'andorra','BG':'bulgaria','SI':'slovenia','RO':'romania','RS':'serbia',
     'BA':'bosnia-and-herzegovina','UA':'ukraine','GE':'georgia','TR':'turkey','GB':'united-kingdom','AM':'armenia','RU':'russia',
     'GR':'greece','IS':'iceland','ME':'montenegro','HR':'croatia','HU':'hungary','MK':'north-macedonia','BY':'belarus','EE':'estonia',
     'LI':'liechtenstein','XK':'kosovo','PT':'portugal','CY':'cyprus','LT':'lithuania','LV':'latvia'}

def get(url):
    return subprocess.run(['curl', '-sL', '-A', 'Mozilla/5.0', '--max-time', '40', url], capture_output=True).stdout.decode('utf-8', 'replace')

def fetch(refresh):
    os.makedirs(CACHE, exist_ok=True); allr = {}
    for cc, slug in C.items():
        fn = os.path.join(CACHE, cc + '.json')
        if refresh or not os.path.exists(fn):
            page = get(f'https://www.skiresort.com/en/ski-resorts/{slug}/sorted/day-ticket-price/')
            m = re.search(r'data-url="(/typo3temp/js/marker/[^"]+)"', page)
            if not m: print(cc, 'brak danych', file=sys.stderr); continue
            js = get('https://www.skiresort.com' + m.group(1))
            ms = [json.loads(x) for x in re.findall(r'mgSrM\[\d+\] = (\{.*\})\s*$', js, flags=re.M)]
            rs = [dict(n=x['infobox']['name'], url=x['infobox']['url'], lat=float(x['lat']), lon=float(x['lng']), t=x['infobox'].get('ticket'),
                       km=x['infobox'].get('slopes'), lo=x['infobox'].get('altitudeBase'), hi=x['infobox'].get('altitudeTop'),
                       city=x['infobox'].get('entrypointcity')) for x in ms if x.get('group') == 'skiresort']
            json.dump(rs, open(fn, 'w'), ensure_ascii=False); time.sleep(1.5)
        for r in json.load(open(fn)): allr.setdefault(r['url'], r)
    return list(allr.values())

def norm(s):
    s = (s or '').lower().replace('ł', 'l').replace('ß', 'ss').replace('ø', 'o').replace('đ', 'd')
    s = ''.join(ch for ch in unicodedata.normalize('NFKD', s) if not unicodedata.combining(ch))
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()
STOP = set('ski skiareal skiarea skigebiet resort area arena centrum center centre stacja narciarska station domaine skiable estacion '
           'de esqui di la le les del des der am im an the and et und of park sport snow alpine alpin skicentrum skisenter alpinsenter '
           'lyziarske stredisko skiregion region bergbahnen mountain kompleks st sankt san saint'.split())
def toks(s): return {t for t in norm(s).split() if t not in STOP and len(t) > 2}
def alt(s):
    m = re.match(r'([\d.]+)', (s or '').replace(',', '')); return float(m.group(1)) if m else None
def dist(a, b, c, d):
    p = math.pi / 180; return 6371 * math.hypot((d - b) * p * math.cos((a + c) / 2 * p), (c - a) * p)
CUR = {'SFr.': 'CHF', '€': 'EUR', 'Skr': 'SEK', '£': 'GBP'}
def ticket(t):
    m = re.match(r'(SFr\.|[A-Z]{3}|€|£|Skr)\s*([\d.,]+)', t)
    e = re.search(r'approx\. €\s*([\d.,]+)', t)
    num = lambda s: float(s.rstrip(',-').replace(',', ''))
    return CUR.get(m.group(1), m.group(1)), num(m.group(2)), num(e.group(1)) if e else None

def main():
    SR = fetch('--refresh' in sys.argv)
    for r in SR:
        r['tk'] = toks(r['n'] + ' ' + (r['city'] or '')); r['hi_'], r['lo_'] = alt(r['hi']), alt(r['lo']); r['km_'] = float(r['km'] or 0)
    rows = []
    for x in json.load(open(os.path.join(ROOT, 'public', 'resorts.json'), encoding='utf-8')):
        if not x.get('lat'): continue
        tx, best = toks(x['n']), None
        for r in SR:
            d = dist(x['lat'], x['lon'], r['lat'], r['lon'])
            if d > 25: continue
            nm = len(tx & r['tk']) / max(1, min(len(tx), len(r['tk']))) if tx and r['tk'] else 0
            dh = abs(r['hi_'] - x['hi']) if r['hi_'] and x.get('hi') else 400
            dl = abs(r['lo_'] - x['lo']) if r['lo_'] and x.get('lo') else 400
            kr = min(r['km_'], x['t']) / max(r['km_'], x['t'], 1)
            sc = nm * 3 + max(0, 1 - d / 8) * 2 + max(0, 1 - dh / 300) * 1.5 + max(0, 1 - dl / 300) + kr * 1.5
            if not best or sc > best[0]: best = (sc, r, d, nm, dh)
        if not best: continue
        sc, r, d, nm, dh = best
        if not r['t'] or not (sc >= 5 or (sc >= 4 and (nm >= .5 or (d < 2.5 and dh < 60))) or (sc >= 3.5 and nm >= .5 and d < 3)): continue
        cur, v, eur = ticket(r['t'])
        rows.append([x['id'], cur, f'{v:g}', f'{eur:g}' if eur else '', 'https://www.skiresort.com' + r['url'], x['n'], r['n']])
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('# Ceny z skiresort.com (karnet dzienny, dorosły, sezon główny), dopasowane automatycznie: skrypt skiresort_prices.py\n')
        f.write('# id ośrodka\twaluta\tcena\tok. euro\tźródło\tnazwa u nas\tnazwa w skiresort.com\n')
        for row in rows: f.write('\t'.join(row) + '\n')
    print(len(rows), 'ośrodków z ceną z skiresort.com')

main()
