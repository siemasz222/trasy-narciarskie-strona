#!/usr/bin/env python3
"""Pobiera aktualną grubość pokrywy śnieżnej przy dolnej i górnej stacji ze zbiorczej listy raportów skiresort.com
(ok. 16 stron po 50 ośrodków) i zapisuje public/snow.json. Ośrodki łączy po adresach z scripts/ceny_skiresort.tsv
i scripts/snieg_dopasowania.tsv.
Codziennie uruchamia go workflow „GitHub Pages” w publicznym repozytorium.

Uruchom: python3 scripts/snow.py
"""
import datetime, html, json, os, re, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'snow.json')
MAP = os.path.join(ROOT, 'scripts', 'ceny_skiresort.tsv')
MAP2 = os.path.join(ROOT, 'scripts', 'snieg_dopasowania.tsv')
LIST = 'https://www.skiresort.com/en/snow-reports/europe/'
MIN_REPORTS = 100   # mniej raportów w środku zimy oznacza raczej zmianę strony niż brak śniegu
MAX_DIFF = 300      # m; gdy wysokość pomiaru różni się bardziej od naszej stacji, to nie ten punkt

def get(url):
    r = subprocess.run(['curl', '-sfL', '-A', 'Mozilla/5.0', '--retry', '3', '--max-time', '60', url], capture_output=True)
    if r.returncode: raise SystemExit(f'Błąd pobierania {url} (curl {r.returncode})')
    return r.stdout.decode('utf-8', 'replace')

def depth(item, field):
    """(cm, wysokość pomiaru w m) albo None"""
    m = re.search(rf'data-live-field="{field}">\s*(\d+)\s*</span>(.*?)(?=data-live-field|</div>)', item, flags=re.S)
    if not m: return None
    h = re.search(r'\(\s*([\d.,]+)\s*m\s*\)', m.group(2))
    return int(m.group(1)), int(re.sub(r'\D', '', h.group(1))) if h else None

def parse(page):
    for item in page.split('panel panel-default resort-list-item')[1:]:
        m = re.search(r'href="https://www\.skiresort\.com/en/ski-resort/([^/"]+)/snow-report/"', item)
        if m: yield html.unescape(m.group(1)), (depth(item, 'snowBase'), depth(item, 'snowTop'))

def fetch():
    page = get(LIST); rep = dict(parse(page))
    m = re.search(r'pagebrowser-pageinfo">\s*1-(\d+) out of ([\d,.]+)', page)
    per, total = int(m.group(1)), int(re.sub(r'\D', '', m.group(2)))
    for i in range(2, -(-total // per) + 1):
        time.sleep(1.5); rep.update(parse(get(f'{LIST}page/{i}/')))
    return rep, total

def pairs():
    for path, col in ((MAP, 4), (MAP2, 1)):
        for line in open(path, encoding='utf-8'):
            if line.startswith('#') or not line.strip(): continue
            f = line.rstrip('\n').split('\t')
            yield f[0], f[col].rstrip('/').rsplit('/', 1)[-1]

def main():
    rep, total = fetch()
    if len(rep) < MIN_REPORTS or len(rep) < total * .9:
        raise SystemExit(f'Odczytano tylko {len(rep)} z {total} raportów, zostawiam poprzedni plik')
    res = {x['id']: x for x in json.load(open(os.path.join(ROOT, 'public', 'resorts.json'), encoding='utf-8'))}
    out, used = {}, set()
    for rid, slug in pairs():
        x = res.get(rid)
        if not x or slug not in rep: continue
        used.add(slug)
        v = [d[0] if d and not (d[1] and x.get(k) and abs(d[1] - x[k]) > MAX_DIFF) else None for d, k in zip(rep[slug], ('lo', 'hi'))]
        if v != [None, None]: out[rid] = v + [slug]
        elif '-v' in sys.argv: print('pominięty:', x['n'], x.get('lo'), x.get('hi'), slug, rep[slug])
    if '-v' in sys.argv: print('bez pary:', sorted(set(rep) - used))
    day = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d')
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump({'updated': day, 's': out}, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(rep)} raportów, {len(out)} ośrodków z grubością śniegu, stan {day}')

main()
