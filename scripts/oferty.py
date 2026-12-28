#!/usr/bin/env python3
"""Zbiera oferty wyjazdów narciarskich z witryn biur podróży i zapisuje public/offers.json.
Czyta tylko publiczne strony, których robots.txt nie zabrania, i nie wysyła żadnych danych poza adresem strony.
Biura, które nie zgadzają się na kopiowanie ofert, są w zakładce tylko jako linki (scripts/biura.json).

Ośrodki dopasowuje według scripts/oferty_osrodki.tsv (pierwszy pasujący wiersz wygrywa).
Codziennie uruchamia go workflow „GitHub Pages” w publicznym repozytorium.

Uruchom: python3 scripts/oferty.py [--poprzednie plik_lub_adres] [--tylko ss,tk]
  --poprzednie  offers.json z ostatniego wdrożenia: stąd historia cen, zapamiętane szczegóły
                i oferty biur, których dziś nie udało się odczytać (domyślnie public/offers.json)
"""
import argparse, concurrent.futures as cf, datetime, hashlib, html, json, os, re, subprocess, sys, time, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'public')
OUT = os.path.join(PUB, 'offers.json')
TODAY = datetime.date.today().isoformat()
DETAIL_DAYS = 4      # po tylu dniach szczegóły wyjazdu są czytane ponownie
MAX_HIST = 40        # tyle ostatnich zmian ceny trzymamy przy ofercie
OLD = {}             # poprzednie oferty według id

def get(url, wait=.4):
    time.sleep(wait)
    r = subprocess.run(['curl', '-sfgL', '--compressed', '-A', 'Mozilla/5.0', '--retry', '2', '--max-time', '60', url], capture_output=True)
    if r.returncode: raise RuntimeError(f'{url}: curl {r.returncode}')
    return r.stdout.decode('utf-8', 'replace')

def lines(s):
    s = re.sub(r'(?is)<(script|style|svg|noscript)\b.*?</\1>', '', s)
    s = html.unescape(re.sub(r'<[^>]+>', '\n', s)).replace('\xa0', ' ').replace('\u2060', '')
    return [re.sub(r'\s+', ' ', l).strip() for l in s.split('\n') if l.strip()]

def text(s): return ' '.join(lines(s))
def fold(s): return ''.join(c for c in unicodedata.normalize('NFD', s.lower().replace('ł', 'l')) if not unicodedata.combining(c))
def num(s):
    s = re.sub(r'\D', '', s or '')
    return int(s) if s else None
def iso(d, m, y): return f'{int(y):04d}-{int(m):02d}-{int(d):02d}'
def nid(*a): return a[0] + hashlib.sha1('|'.join(map(str, a[1:])).encode()).hexdigest()[:10]
def span(a, b): return list(range(int(a), int(b) + 1)) if int(a) <= int(b) <= 20 else []

def offer(b, key, **k):
    """Wspólny kształt oferty. p – cena za osobę w zł; d1, d2 – pierwszy i ostatni dzień; ski – skipass w cenie (True/False/None = nie wiadomo)"""
    o = {'i': nid(b, *key), 'b': b, **k}
    return {a: v for a, v in o.items() if v not in (None, [], '', {})} | {'ski': k.get('ski')}

def details(o, url, parse):
    """Szczegóły z podstrony; świeże bierze z poprzedniego pliku"""
    old = OLD.get(o['i'])
    if old and old.get('dt', '') > (datetime.date.today() - datetime.timedelta(DETAIL_DAYS)).isoformat():
        for k in ('t', 'tp', 'sz', 'ski', 'rt', 'rc', 'dt'):
            if k in old: o[k] = old[k]
        return o
    try: o.update({k: v for k, v in parse(get(url)).items() if v not in ([], {}, '')}); o['dt'] = TODAY
    except Exception as e:
        print(f'  {url}: {e}', file=sys.stderr)
        if old:
            for k in ('t', 'tp', 'sz', 'ski', 'rt', 'rc', 'dt'):
                if k in old: o[k] = old[k]
    return o

# ---------- SnowShow ----------
SS = 'https://snowshow.pl'
SS_LISTS = ['/wyjazdy/last-minute', '/narty-autokarem', '/wyjazdy/grudzien', '/wyjazdy/styczen', '/wyjazdy/luty', '/wyjazdy/marzec', '/wyjazdy/kwiecien']
def ss_detail(s):
    L = lines(s); r = {'t': [], 'tp': {}}
    for i, l in enumerate(L):
        if l.startswith('Dostępne rodzaje') and i + 1 < len(L) and '-osobow' in L[i + 1]:
            r['sz'] = [int(x) for x in re.findall(r'\d+', L[i + 1].split('-osobow')[0]) if int(x) < 20]
    t = ' '.join(L)
    if 'Odjazd gwarantowany' in L: r['t'].append('bus')
    if any(l == 'Dojazd własny' and i + 1 < len(L) and L[i + 1].startswith('odległość') for i, l in enumerate(L)):
        r['t'].append('own'); m = re.search(r'zniżk\w* (\d+) ?PLN za dojazd własny', t)
        if m: r['tp']['own'] = -int(m[1])
    for i, l in enumerate(L):
        if l.startswith('Samolot + transfer'):
            if 'air' not in r['t']: r['t'].append('air')
            m = re.match(r'\+ ?([\d ]+) ?PLN', ' '.join(L[i + 1:i + 3]))
            if m: r['tp']['air'] = num(m[1])
        elif l.startswith('Transfer lotniskowy') and 'tr' not in r['t']: r['t'].append('tr')
    return r
def snowshow():
    seen = {}
    for path in SS_LISTS:
        try: s = get(SS + path)
        except RuntimeError: continue
        for c in re.split(r'<a href="(?=/wyjazdy/[^"]+" class="trip )', s)[1:]:
            u = c.split('"', 1)[0]; c = c.split('</a>', 1)[0]
            f = lambda cls: (lambda m: text(m[1]) if m else '')(re.search(rf'class="[^"]*\b{cls}\b[^"]*"[^>]*>(.*?)</(?:div|h2|p)>', c, re.S))
            d = re.findall(r'(\d\d)\.(\d\d)\.(\d{4})', f('trip_date')); p = num(f('trip_priceTotal'))
            if len(d) != 2 or not p: continue
            badge = re.findall(r'trip_badge-(\w+)', c)
            st = 'full' if {'brak_miejsc', 'sold_out'} & set(badge) else 'few' if {'malo_miejsc', 'ostatnie_miejsca'} & set(badge) else None
            o = seen.setdefault(u, offer('ss', [u], n=f('trip_heading'), d1=iso(*d[0]), d2=iso(*d[1]), loc=f('trip_location').replace(' , ', ', ').replace('country.slowenia', 'Słowenia'),
                p=p, po=num(f('trip_priceOld')), u=SS + u, ski=True if 'Skipass zawsze w cenie' in c else None, st=st))
            if path.endswith('last-minute'): o['lm'] = 1
    for o in seen.values(): details(o, o['u'], ss_detail)
    return list(seen.values())

# ---------- Taksidi ----------
TK = 'https://www.taksidi.pl'
def nextdata(s): return json.loads(re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', s, re.S)[1])['props']['pageProps']
def tk_detail(s):
    t = nextdata(s)['tripData']; r = {'t': [], 'tp': {}, 'sz': set()}
    for a in t['Region']['ResortsList']:
        for q in a['RoomsList']:
            m = re.search(r'(\d+)[- ]?os', q['Name'])
            if m and q['Availability'].get('Available'): r['sz'].add(int(m[1]))
    r['sz'] = sorted(r['sz'])
    for q in t['Journeys']['List']:
        if not q['Available']: continue
        name = fold(q['Name'])
        if 'prywatn' in name: continue      # prywatny transfer: cena za rodzinę, nie za osobę
        k = {'bus': 'bus', 'own': 'own'}.get(q['Transport'])
        if q['Transport'] == 'plane': k = 'air' if re.search(r'\b(lot|przelot|samolot)', re.sub(r'lotnisk\w*', '', name)) else 'tr'
        if not k: continue
        if k not in r['t']: r['t'].append(k)
        v = int(float(q['Price'] or 0))
        if v and (k not in r['tp'] or v < r['tp'][k]): r['tp'][k] = v
    info = fold(text(t['Info'].get('Long') or ''))
    inc, exc = (fold(' '.join(map(str, (t.get('Costs') or {}).get(k) or []))) for k in ('Included', 'Excluded'))
    r['ski'] = True if re.search(r'karnet|skipass', inc) or re.search(r'cena zawiera[^.!]*(karnet|skipass)', info) else False if re.search(r'(^| )(karnet|skipass)', exc) else None
    return r
def taksidi():
    seen = {}
    for path in ('/wyjazdy', '/rodzinne-wyjazdy'):
        for t in nextdata(get(TK + path))['tripsData']['List']:
            a = t['Availability']
            if not a.get('From') or a['To'] < TODAY or not t['Prices']['Base']: continue
            rg = t.get('Region') or {}; rib = fold((t.get('RibbonText') or '') + ' ' + (t.get('RibbonTextExt') or ''))
            c = rg.get('Country'); c = c.get('Name') if isinstance(c, dict) else c
            u = f"{TK}/wyjazdy/{t['FriendlyUrl']}"
            seen[u] = offer('tk', [u], n=t['Name'], d1=a['From'][:10], d2=a['To'][:10], loc=', '.join(x for x in (rg.get('Name'), c) if x), p=int(float(t['Prices']['Base'])),
                po=int(float(t['Prices']['Strikethrough'] or 0)) or None, u=u, ski=None, lm=1 if 'last minute' in rib else None,
                st='full' if not a.get('Available') or a.get('GrayedOut') or 'brak miejsc' in rib or 'wyprzedan' in rib else 'few' if 'ostatni' in rib else None)
    for o in seen.values(): details(o, o['u'], tk_detail)
    return list(seen.values())

# ---------- Wysocki Ski ----------
def wysocki():
    out = []
    for u in sorted(set(re.findall(r'https://wysocki-ski\.pl/oferta/[^"\'/]+/', get('https://wysocki-ski.pl/')))):
        L = lines(get(u)); t = ' '.join(L)
        m = re.search(r'Termin: ?(\d+)(?:\.(\d+))?(?:\.\d{4})? ?[-–] ?(\d+)\.(\d+)\.(\d{4})', t)
        i = next((i for i, l in enumerate(L) if l.startswith('Cena wyjazdu')), None)
        p = next((num(L[j]) for j in range(i, min(i + 6, len(L))) if re.fullmatch(r'\d[\d ]{2,6}( ?PLN)?', L[j])), None) if i is not None else None
        if not (m and p): print('  Wysocki: nie odczytano', u, bool(m), p, file=sys.stderr); continue
        d1 = iso(m[1], m[2] or m[4], m[5]); d2 = iso(m[3], m[4], m[5])
        sz = sorted({x for a, b in re.findall(r'dla (\d+) ?[-–] ?(\d+) os', t) for x in span(a, b)} | {int(x) for x in re.findall(r'przy (\d+) osobach w apartamencie', t)})
        tr = (['bus'] if re.search(r'transport autokarem|przejazd autokarem', t) else []) + (['own'] if re.search(r'dojazd\w* własny\w*[^.]{0,60}\d+ ?PLN', t, re.I) else [])
        m = re.search(r'dojazd\w* własny\w*[^.]{0,60}?(\d{3}) ?PLN', t, re.I)
        title = re.sub(r' - Wysocki.*', '', L[0])
        out.append(offer('wy', [u], n=title, d1=d1, d2=d2, loc=title, p=p, u=u, ski=True if 'Skipass w cenie' in t else None, t=tr, sz=sz, tp={'own': -int(m[1])} if m else None))
    return out

# ---------- Rainbow ----------
def r_detail(s):
    t = text(s); r = {}
    a = re.search(r'Cena (?:podstawowa )?obejmuje ?:(.{0,900}?)(?:Cena (?:podstawowa )?nie obejmuje ?:(.{0,500})|$)', t)
    if a:
        inc, exc = fold(a[1]), fold(a[2] or '')
        r['ski'] = False if re.search('karnet|skipass', exc) else True if re.search('karnet|skipass', inc) else None
    return r
def rainbow():
    out = {}; page = 1
    while page < 30:
        s = get('https://r.pl/narty' + (f'?strona={page}' if page > 1 else ''))
        total = num((re.search(r'Znaleźliśmy ([\d\s]+) ofert', text(s)) or [0, '0'])[1]); n = len(out)
        for u, c in re.findall(r'<a href="(/[^"?#]+)[^"]*"[^>]*>(.*?)</a>', s, re.S):
            t = text(c); d = re.search(r'(\d\d)\.(\d\d)\.(\d{4}) \((\d+) dni', t); p = d and re.search(r'([\d ]+) zł/os', t[d.end():])      # wcześniej bywa „Bon 300 zł/os.”
            if not (d and p): continue
            ic = set(re.findall(r'data-test-id="r-icon:([a-z\-]+)"', c)); L = lines(c)
            tr = 'own' if 'car' in ic else 'bus' if 'bus' in ic else 'air' if any(x.startswith('plane') for x in ic) else None
            k = next((i for i, l in enumerate(L) if l == '•'), None)
            if k is None or not tr: continue
            loc, name = L[k + 1], L[k + 2]; d1 = iso(*d.groups()[:3])
            d2 = (datetime.date.fromisoformat(d1) + datetime.timedelta(int(d[4]) - 1)).isoformat()
            rt = re.search(r'(\d\.\d)/6 \((\d+) opini', t)
            o = offer('rb', [u, d1], n=name, d1=d1, d2=d2, loc=loc, p=num(p[1]), u='https://r.pl' + u, t=[tr], ski=None, mt=1, lm=1 if 'Last Minute!' in t else None)
            if rt: o['rt'] = [float(rt[1]), 6]; o['rc'] = int(rt[2])
            m = re.search(r'(\d+)[-–](\d+)[- ]os', fold(name))
            if m: o['sz'] = span(m[1], m[2])
            out[o['i']] = o
        if len(out) == n or len(out) >= total: break
        page += 1
    for o in out.values():
        rt = {k: o[k] for k in ('rt', 'rc', 'sz', 't') if k in o}
        details(o, o['u'], r_detail); o.update(rt)
    return list(out.values())

# ---------- Wygoda.SKI ----------
WG = 'https://wygoda.ski'
def rsc(s):
    """Oferty z danych, które Next.js osadza w stronie (odwołania „$xx” rozwija na miejscu)"""
    t = ''.join(json.loads('"' + m + '"') for m in re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', s, re.S)); R = {}
    for m in re.finditer(r'(?:^|\n)([0-9a-f]+):(?=[\[{"])', t):
        try: R[m[1]] = json.JSONDecoder().raw_decode(t[m.end():])[0]
        except ValueError: pass
    def res(v, d=0):
        if d > 8: return v
        if isinstance(v, str) and v[:1] == '$' and v[1:] in R: return res(R[v[1:]], d + 1)
        if isinstance(v, dict): return {k: res(x, d + 1) for k, x in v.items()}
        if isinstance(v, list): return [res(x, d + 1) for x in v]
        return v
    return t, [res(v) for v in R.values() if isinstance(v, dict) and 'offerid' in v and 'hotelname' in v]
def wygoda():
    out = {}; urls = {}; raw = []; rate = None; sat = datetime.date.today()
    urlmap = [u for c in ('italy', 'austria', 'france', 'andora', 'spain', 'poland') for u in re.findall(r'<loc>([^<]+)', get(f'{WG}/sitemap-{c}.xml'))]
    slug = {u.rsplit('/', 1)[-1]: u for u in urlmap if u.count('/') >= 6}
    while sat.weekday() != 4: sat += datetime.timedelta(1)      # wyjazdy od piątku; „startdateto” w wyszukiwarce to najpóźniejszy powrót
    first = datetime.date.today()
    weeks = [(first, sat + datetime.timedelta(5))] if sat > first else []
    while sat.isoformat() < f'{sat.year if sat.month < 6 else sat.year + 1}-04-20': weeks.append((sat, sat + datetime.timedelta(9))); sat += datetime.timedelta(7)
    q = [(f'transporttypeid={tr}' + (f'&countryid={c}' if c else ''), a, b) for a, b in weeks for tr, c in ((1, 0), (2, 0), (3, 12), (3, 18), (3, 23), (3, 0))]
    def one(x):
        return x, get(f'{WG}/wyszukiwanie?{x[0]}&startdate={x[1]}&startdateto={x[2]}', .6)
    with cf.ThreadPoolExecutor(3) as ex: pages = list(ex.map(one, q))
    for x, s in pages:
        t, L = rsc(s); tot = int((re.search(r'"totalItems":(\d+)', t) or [0, 0])[1])
        if tot > len(L) and not x[0].endswith('=3'): print(f'  Wygoda: {x[0]} {x[1]}: {len(L)} z {tot}', file=sys.stderr)
        for n, u, p in re.findall(r'"@type":"ListItem","position":\d+,"name":"([^"]+)","url":"([^"]+)".{0,900}?"price":"([\d.]+)"', t):
            urls[n] = u
            e = next((o for o in L if o['hotelname'] == n), None)
            if e and e['customercurrency'] == 'EUR' and not rate: rate = float(p) / float(e['customertotalprice'])
        raw += L
    if not rate: raise RuntimeError('Wygoda: brak przeliczenia na złote')
    for o in raw:
        n = o['hotelname'].strip(); f = fold(n)
        if f.startswith(('przelot', 'biala linia', 'przejazd', 'autokar')): continue      # sam transport, bez noclegu
        m = o['mintrip']
        u = urls.get(n) or slug.get(re.sub(r'[^a-z0-9]+', '-', f.replace('²', '2')).strip('-'))
        tr = {'flight': 'air', 'ride': 'bus', 'ownaccess': 'own'}.get(o['transporttypecode'])
        if not (u and tr and isinstance(m, dict) and m.get('enddate')): continue
        cl = [fold(c.get('name', '')) for c in ((o['classifications'] or {}).get('classification') or [])] if isinstance(o['classifications'], dict) else []
        s = re.search(r'(\d+) ?[-–] ?(\d+) ?os', n) or re.search(r'(\d+)() ?os', n)
        r = offer('wg', [u, m['startdate'], m['enddate'], tr], n=n, d1=m['startdate'], d2=m['enddate'], loc=f"{o['cityname']}, {o['regionname']}, {o['countryname']}",
            p=round(float(o['customerprice']) * (rate if o['customercurrency'] == 'EUR' else 1)), pe=round(float(o['customerprice'])) if o['customercurrency'] == 'EUR' else None,
            u=u, t=[tr], ski=True if m.get('freeski') == 'true' else True if 'skipass w cenie' in cl and m.get('freeski') is None else False if m.get('freeski') == 'false' else None,
            sz=(span(s[1], s[2] or s[1])) if s and ('apt' in f or 'studio' in f or o.get('typecode') == 'Apartament') else None)
        old = out.get(r['i'])
        if not old or r['p'] < old['p']: out[r['i']] = r
    return list(out.values())

# ---------- Jafi Sport ----------
JF = 'https://www.jafisport.pl'
def jf_detail(s):
    L = lines(s); r = {}
    i = next((i for i, l in enumerate(L) if re.match(r'(Cena|Cena oferty) nie zawiera', l)), None)
    j = next((i for i, l in enumerate(L) if re.match(r'(Cena|Cena oferty) (obejmuje|zawiera)', l) and i + 1 < len(L) and len(L[i + 1]) > 3), None)
    exc = fold(' '.join(L[i:i + 25])) if i is not None else ''; inc = fold(' '.join(L[j:i if i and i > j else j + 25])) if j is not None else ''
    r['ski'] = False if re.search('karnet|skipass', exc) else True if re.search('karnet|skipass', inc) else None
    a = next((i for i, l in enumerate(L) if l == 'Dostępne typy zakwaterowania'), None)
    if a is not None:
        z = ' '.join(L[a:a + 40])
        r['sz'] = sorted({x for p, q in re.findall(r'(\d+) ?[-–] ?(\d+) (?:os|dor)', z) for x in span(p, q)} | {int(x) for x in re.findall(r'dla (\d+) os', z) if 0 < int(x) < 20})
    return r
def jafi():
    out = {}
    for c in get(JF + '/szukaj').split('b-result rounded-2')[1:]:
        L = lines('<div class="' + c); t = ' '.join(L)
        u = re.search(r'href="(/oferty/[^"?]+)', c); d = re.search(r'(\d\d)\.(\d\d)\.(\d{4})-(\d\d)\.(\d\d)\.(\d{4}) \(', t); p = re.search(r'([\d ]+) zł cena za wszystkich', t)
        ti = re.search(r'class="title">(.*?)</div>', c, re.S); rg = re.search(r'class="region">(.*?)</div>', c, re.S)
        if not (u and d and p and ti): continue
        tot = num(p[1]); q = d.groups()
        o = offer('jf', [u[1], *q], n=text(ti[1]), d1=iso(*q[:3]), d2=iso(*q[3:]), loc=re.sub(r' ?/ ?| , ', ', ', text(rg[1])), p=round(tot / 2), p2=tot,
            u=f'{JF}{u[1]}?persons=2&kids=0', t=['own'], ski=None)
        out[o['i']] = o
    seen = {}
    for o in out.values():
        if o['u'] in seen: o.update({k: seen[o['u']][k] for k in ('sz', 'ski', 'dt') if k in seen[o['u']]})
        else: seen[o['u']] = details(o, o['u'], jf_detail)
        o['t'] = ['own']
    return list(out.values())

# ---------- Allegra ----------
AL = 'https://www.nartywalpach.com'
def allegra():
    out = []
    for u in re.findall(r'<loc>([^<]+)', get(AL + '/sitemap.xml')):
        if not re.search(r'/oferta/[^/]+/[^/]+/[^/]+$', u): continue
        s = get(u); L = lines(s)
        if '/ CENNIK SEZONOWY' not in L or 'CENA ZAWIERA' not in L: continue
        i, j = L.index('/ CENNIK SEZONOWY'), L.index('CENA ZAWIERA')
        k = L.index('CENA NIE ZAWIERA') if 'CENA NIE ZAWIERA' in L else j
        z = next((x for x in range(k, len(L)) if L[x] in ('ZNIŻKI', 'DOPŁATY')), k + 8)
        inc = fold(' '.join(L[j:k])); exc = L[k + 1:z]
        # wyjątki „W terminach FREE SKI (…)” mają własną listę „Cena nie zawiera”
        base = fold(exc[0]) if exc else ''; free = [fold(exc[n]) for n in range(len(exc) - 1) if re.match(r'W termin', exc[n]) and not re.search('skipass|karnet', fold(exc[n + 1]))]
        ski0 = False if re.search('skipass|karnet', base) else True if re.search('skipass|karnet', inc) else None
        air = bool(re.search(r'przelot', inc))
        crumbs = [x for x in L[max(0, L.index('Oferta')):][:9] if x != '/'] if 'Oferta' in L else []
        name = re.sub(r' (we|w) .*| – .*', '', L[0]); h = re.search(r'<h1[^>]*>(.*?)</h1>', s, re.S); name = text(h[1]) if h and text(h[1]) else name
        sz = sorted({int(x) for x in re.findall(r'max\. (\d+) os', ' '.join(L)) if int(x) < 20})
        for n in range(i, j - 1):
            m = re.fullmatch(r'(\d\d)\.(\d\d)(?:\.\d{4})? ?[-–] ?(\d\d)\.(\d\d)\.(\d{4})', L[n]); p = re.fullmatch(r'([\d ]+) ?PLN', L[n + 1])
            if not (m and p): continue
            y = int(m[5]) - (int(m[2]) > int(m[4])); d1, d2 = iso(m[1], m[2], y), iso(m[3], m[4], m[5])
            ski = ski0
            pat = rf'{m[1]}(\.{m[2]})?(\.\d{{4}})? ?[-–] ?{m[3]}\.{m[4]}'
            if ski0 is False and (any(re.search(pat, f) for f in free) or re.search(r'skipass[^,.]{0,20}tylko w turnusie ' + pat, inc)): ski = True
            out.append(offer('al', [u, d1, d2], n=name, d1=d1, d2=d2, loc=', '.join(reversed(crumbs[1:3])), p=num(p[1]), u=u, t=['air' if air else 'own'], ski=ski, sz=sz))
    return out

SOURCES = {'ss': (snowshow, 40), 'tk': (taksidi, 20), 'wy': (wysocki, 1), 'rb': (rainbow, 30), 'wg': (wygoda, 100), 'jf': (jafi, 10), 'al': (allegra, 20)}

def resort_map():
    res = {x['id'] for x in json.load(open(os.path.join(PUB, 'resorts.json'), encoding='utf-8'))}; M = []
    for line in open(os.path.join(ROOT, 'scripts', 'oferty_osrodki.tsv'), encoding='utf-8'):
        if line.startswith('#') or not line.strip(): continue
        f = line.rstrip('\n').split('\t')
        if f[1] and f[1] not in res: print('  nieznany ośrodek w oferty_osrodki.tsv:', f, file=sys.stderr); continue
        M.append((re.compile(f[0]), f[1], f[2] == '~'))
    return M

def previous(src):
    try: return json.loads(get(src, 0) if src.startswith('http') else open(src, encoding='utf-8').read())
    except Exception as e:
        print(f'Brak poprzednich ofert ({e})', file=sys.stderr)
        return previous(OUT) if src != OUT else {}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--poprzednie', default=OUT); ap.add_argument('--tylko', default='')
    a = ap.parse_args(); prev = previous(a.poprzednie); only = [x for x in a.tylko.split(',') if x]
    OLD.update({o['i']: o for o in prev.get('o', [])})
    info = json.load(open(os.path.join(ROOT, 'scripts', 'biura.json'), encoding='utf-8')); M = resort_map()
    run = {k: v for k, v in SOURCES.items() if not only or k in only}; got = {}
    def work(k):
        t = time.time()
        try:
            L = [o for o in run[k][0]() if o['d1'] >= TODAY]
            if len(L) < run[k][1]: raise RuntimeError(f'tylko {len(L)} ofert')
            print(f'{k}: {len(L)} ofert, {time.time() - t:.0f} s'); return k, L
        except Exception as e: print(f'::warning::{k}: {e}'); return k, None
    with cf.ThreadPoolExecutor(len(run)) as ex: got = dict(ex.map(work, run))
    if not any(got.values()): raise SystemExit('Żadnego biura nie udało się odczytać, zostawiam poprzedni plik')
    out = []; B = {}
    for k in SOURCES:
        L = got.get(k); b = dict(info['biura'][k])
        if L is None:
            L = [o for o in prev.get('o', []) if o['b'] == k and o['d1'] >= TODAY]; b['upd'] = (prev.get('b', {}).get(k) or {}).get('upd')
        else:
            b['upd'] = TODAY
            for o in L:
                h = list((OLD.get(o['i']) or {}).get('h') or [])
                v = o.get('pe') or o['p']      # ceny w euro porównujemy w euro, bez wahań kursu
                if not h or h[-1][1] != v: h.append([TODAY, v])
                o['h'] = h[-MAX_HIST:]
        for o in L:
            key = fold(f"{o['n']} | {o.get('loc', '')} | {o['u'] if k == 'wy' else ''}")
            o.pop('r', None); o.pop('rn', None)
            for pat, r, near in M:
                if pat.search(key): o['r'] = r; o.update({'rn': 1} if near else {}); break
        B[k] = b; out += L
    out.sort(key=lambda o: (o['d1'], o['p']))
    data = {'updated': TODAY, 'b': B, 'link': info['linki'], 'o': out}
    with open(OUT, 'w', encoding='utf-8') as f: json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f"{len(out)} ofert, bez ośrodka z listy: {sum('r' not in o for o in out)}, {os.path.getsize(OUT) // 1024} KB")

if __name__ == '__main__': main()
