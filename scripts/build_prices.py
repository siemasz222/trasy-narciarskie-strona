#!/usr/bin/env python3
"""Buduje public/prices.json z kursów średnich NBP (tabela A) oraz cen z dwóch plików:
scripts/ceny_skiresort.tsv (automatycznie z skiresort.com, skrypt skiresort_prices.py) i
scripts/ceny_karnetow.tsv (zebrane ręcznie; mają pierwszeństwo).

Uruchom: python3 scripts/build_prices.py
Gdy NBP jest nieosiągalny, zostają kursy z poprzedniego pliku prices.json.
"""
import csv, json, os, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TSV = os.path.join(ROOT, 'scripts', 'ceny_karnetow.tsv')
SRT = os.path.join(ROOT, 'scripts', 'ceny_skiresort.tsv')
OUT = os.path.join(ROOT, 'public', 'prices.json')
RES = os.path.join(ROOT, 'public', 'resorts.json')

ids = {}
for x in json.load(open(RES, encoding='utf-8')):
    ids.setdefault(x['n'], x['id'])

prev = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {}
rates, rdate = prev.get('rates', {}), prev.get('ratesDate', '')
try:
    with urllib.request.urlopen('https://api.nbp.pl/api/exchangerates/tables/A/?format=json', timeout=20) as r:
        t = json.load(r)[0]
    rates = {q['code']: q['mid'] for q in t['rates']}
    rdate = t['effectiveDate']
except Exception as e:
    print('NBP niedostępny, zostają stare kursy:', e, file=sys.stderr)

src, p, missing = [], {}, []
def rows(fn):
    with open(fn, encoding='utf-8') as f:
        yield from csv.reader((l.rstrip('\n') for l in f if l.strip() and not l.startswith('#')), delimiter='\t')
def srcidx(url):
    if url not in src: src.append(url)
    return src.index(url)
valid = set(ids.values())
if os.path.exists(SRT):
    for rid, cur, val, eur, url, *_ in rows(SRT):
        if rid not in valid: continue
        v = float(val)
        if cur != 'PLN' and cur not in rates:  # waluty spoza tabeli A NBP: cena w euro przeliczona przez skiresort.com
            if not eur: continue
            p[rid] = ['EUR', float(eur), None, None, f'cena {val} {cur}, w euro wg skiresort.com', srcidx(url)]
        else:
            p[rid] = [cur, v, None, None, None, srcidx(url)]
n_sr = len(p)
n_hand = 0
for row in rows(TSV):
    name, cur, day, part, plab, note, url = (row + [''] * 7)[:7]
    if name not in ids: missing.append(name); continue
    if cur != 'PLN' and cur not in rates: sys.exit(f'Brak kursu {cur}')
    p[ids[name]] = [cur, float(day), float(part) if part else None, plab or None, note or None, srcidx(url)]; n_hand += 1
src_used = sorted({v[5] for v in p.values()})
remap = {o: i for i, o in enumerate(src_used)}
src = [src[o] for o in src_used]
for v in p.values(): v[5] = remap[v[5]]
if missing: sys.exit('Nie ma w resorts.json: ' + '; '.join(missing))
need = sorted({v[0] for v in p.values()} - {'PLN'})
json.dump({'season': '2026/27', 'ratesDate': rdate, 'rates': {c: rates[c] for c in need}, 'src': src, 'p': p},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'{len(p)} ośrodków z ceną ({n_hand} ręcznie, reszta z skiresort.com), kursy NBP z {rdate}: ' + ', '.join(f'{c} {rates[c]}' for c in need))
