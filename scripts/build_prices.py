#!/usr/bin/env python3
"""Buduje public/prices.json z scripts/ceny_karnetow.tsv i kursów średnich NBP (tabela A).

Uruchom: python3 scripts/build_prices.py
Gdy NBP jest nieosiągalny, zostają kursy z poprzedniego pliku prices.json.
"""
import csv, json, os, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TSV = os.path.join(ROOT, 'scripts', 'ceny_karnetow.tsv')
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
with open(TSV, encoding='utf-8') as f:
    for row in csv.reader((l for l in f if l.strip() and not l.startswith('#')), delimiter='\t'):
        name, cur, day, part, plab, note, url = (row + [''] * 7)[:7]
        if name not in ids: missing.append(name); continue
        if cur != 'PLN' and cur not in rates: sys.exit(f'Brak kursu {cur}')
        if url not in src: src.append(url)
        p[ids[name]] = [cur, float(day), float(part) if part else None, plab or None, note or None, src.index(url)]
if missing: sys.exit('Nie ma w resorts.json: ' + '; '.join(missing))
need = sorted({v[0] for v in p.values()} - {'PLN'})
json.dump({'season': '2026/27', 'ratesDate': rdate, 'rates': {c: rates[c] for c in need}, 'src': src, 'p': p},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'{len(p)} ośrodków z ceną, kursy NBP z {rdate}: ' + ', '.join(f'{c} {rates[c]}' for c in need))
