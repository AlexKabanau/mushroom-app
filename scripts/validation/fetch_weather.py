#!/usr/bin/env python3
"""Для каждой пары (ячейка 0.25°, год) из inat_obs.json качает дневную погоду апр–ноя
из Open-Meteo Archive. Кэш: data/weather/{lat}_{lon}_{year}.json (повторный запуск докачивает).
"""
import json, os, time, urllib.request, urllib.parse

D = os.path.join(os.path.dirname(__file__), 'data')
W = os.path.join(D, 'weather')
os.makedirs(W, exist_ok=True)
VARS = ('temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean,'
        'soil_temperature_7_to_28cm_mean,soil_moisture_7_to_28cm_mean')


def snap(v):
    return round(round(v * 4) / 4, 2)


obs = json.load(open(os.path.join(D, 'inat_obs.json')))
pairs = sorted({(snap(o['lat']), snap(o['lon']), int(o['date'][:4])) for o in obs})
print(len(pairs), 'cell-years')

for i, (la, lo, y) in enumerate(pairs):
    fn = os.path.join(W, f'{la}_{lo}_{y}.json')
    if os.path.exists(fn):
        continue
    q = urllib.parse.urlencode({'latitude': la, 'longitude': lo, 'start_date': f'{y}-04-01',
                                'end_date': f'{y}-11-30', 'daily': VARS, 'timezone': 'Europe/Moscow'})
    url = 'https://archive-api.open-meteo.com/v1/archive?' + q
    data = None
    for attempt in range(6):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                data = json.load(r)
            if data.get('daily'):
                break
            data = None
        except Exception:
            pass
        time.sleep(3 * (attempt + 1))
    if data:
        json.dump(data['daily'], open(fn, 'w'))
    else:
        print('FAIL', la, lo, y)
    if i % 20 == 0:
        print(i, '/', len(pairs), flush=True)
    time.sleep(0.6)
print('done')
