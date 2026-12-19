"""Odległość i czas jazdy samochodem z Białegostoku do każdego ośrodka (OSRM, dane OpenStreetMap).

Użycie: python scripts/fetch_distances.py
Wynik: data/distances.json  {id_ośrodka: {"km": .., "min": .., "nv": [lat, lon] punkt przy drodze}}
"""
import json, os, time, urllib.request

HOME = (23.1688, 53.1325)  # Białystok (lon, lat)
OSRM = 'https://router.project-osrm.org/table/v1/driving/'
BATCH = 80

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.join(here, '..')
resorts = json.load(open(os.path.join(root, 'public', 'resorts.json'), encoding='utf-8'))
out = {}
for k in range(0, len(resorts), BATCH):
    part = resorts[k:k + BATCH]
    coords = ';'.join([f'{HOME[0]},{HOME[1]}'] + [f"{r['lon']},{r['lat']}" for r in part])
    dests = ';'.join(str(i) for i in range(1, len(part) + 1))
    url = f'{OSRM}{coords}?sources=0&destinations={dests}&annotations=distance,duration'
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'trasy-narciarskie/1.0'})
            data = json.load(urllib.request.urlopen(req, timeout=60))
            break
        except Exception as e:
            print('ponawiam', k, e); time.sleep(5 * (attempt + 1))
    else:
        continue
    for r, dist, dur, dest in zip(part, data['distances'][0], data['durations'][0], data['destinations']):
        if dist is None or dur is None:
            continue
        lon, lat = dest['location']
        out[r['id']] = {'km': round(dist / 1000), 'min': round(dur / 60), 'nv': [round(lat, 5), round(lon, 5)]}
    print(min(k + BATCH, len(resorts)), '/', len(resorts))
    time.sleep(1.5)
json.dump(out, open(os.path.join(root, 'data', 'distances.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'), sort_keys=True)
print(len(out), 'ośrodków z odległością -> data/distances.json')
