#!/usr/bin/env python3
"""Скачивает research-grade наблюдения грибов в Беларуси (place_id=7578) из iNaturalist.
Результат: data/inat_obs.json — [{id, taxon, date, lat, lon, acc}]
Запуск: python3 fetch_inat.py [year_from] [year_to]
"""
import json, sys, time, urllib.request, urllib.parse, os

PLACE = 7578  # Belarus
TAXA = {
    'белый': 'Boletus edulis',
    'подосиновик': 'Leccinum aurantiacum',
    'подосиновик2': 'Leccinum versipelle',
    'подберёзовик': 'Leccinum scabrum',
    'лисичка': 'Cantharellus cibarius',
    'маслёнок': 'Suillus luteus',
    'рыжик': 'Lactarius deliciosus',
    'опёнок': 'Armillaria mellea',
    'волнушка': 'Lactarius torminosus',
    'моховик': 'Imleria badia',
    'груздь настоящий': 'Lactarius resimus',
    'чёрный груздь': 'Lactarius necator',
}
y1 = int(sys.argv[1]) if len(sys.argv) > 1 else 2015
y2 = int(sys.argv[2]) if len(sys.argv) > 2 else 2025
OUT = os.path.join(os.path.dirname(__file__), 'data')
os.makedirs(OUT, exist_ok=True)


def get(params):
    url = 'https://api.inaturalist.org/v1/observations?' + urllib.parse.urlencode(params)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'mushroom-validation/1.0'}), timeout=40) as r:
                return json.load(r)
        except Exception as e:
            time.sleep(2 * (attempt + 1))
    return None


rows = []
for sp, latin in TAXA.items():
    sp_key = sp.rstrip('2')
    id_above = 0
    n = 0
    while True:
        d = get({'place_id': PLACE, 'taxon_name': latin, 'quality_grade': 'research',
                 'd1': f'{y1}-01-01', 'd2': f'{y2}-12-31', 'per_page': 200,
                 'order_by': 'id', 'order': 'asc', 'id_above': id_above,
                 'geoprivacy': 'open', 'captive': 'false'})
        if not d or not d.get('results'):
            break
        for o in d['results']:
            id_above = max(id_above, o['id'])
            loc = o.get('location')
            date = (o.get('observed_on_details') or {}).get('date')
            if not loc or not date:
                continue
            if o.get('obscured') or (o.get('positional_accuracy') or 0) > 5000:
                continue
            lat, lon = map(float, loc.split(','))
            rows.append({'id': o['id'], 'species': sp_key, 'date': date, 'lat': lat, 'lon': lon,
                         'acc': o.get('positional_accuracy')})
            n += 1
        if len(d['results']) < 200:
            break
        time.sleep(1.0)
    print(f'{sp_key:20s} {latin:25s} {n}', flush=True)

with open(os.path.join(OUT, 'inat_obs.json'), 'w') as f:
    json.dump(rows, f, ensure_ascii=False)
print('total', len(rows))
