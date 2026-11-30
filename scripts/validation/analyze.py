#!/usr/bin/env python3
"""Метрики по results.json: lift, доля зелёных/красных, AUC (находка vs фон), сезонный разрез."""
import json, os, collections, random

D = os.path.join(os.path.dirname(__file__), 'data')
R = json.load(open(os.path.join(D, 'results.json')))
G, Y = 70, 45  # CONFIG.scoring.threshold


def band(s):
    return 'G' if s >= G else 'Y' if s >= Y else 'R'


def auc(pos, neg):
    """P(score_pos > score_neg) + 0.5*P(=), через ранги."""
    allv = sorted([(v, 1) for v in pos] + [(v, 0) for v in neg])
    ranks, i = {}, 0
    while i < len(allv):
        j = i
        while j < len(allv) and allv[j][0] == allv[i][0]:
            j += 1
        for k in range(i, j):
            ranks[k] = (i + j + 1) / 2
        i = j
    rp = sum(ranks[k] for k, (_, l) in enumerate(allv) if l == 1)
    n1, n0 = len(pos), len(neg)
    return (rp - n1 * (n1 + 1) / 2) / (n1 * n0)


def summarize(name, pos, neg):
    if len(pos) < 5 or len(neg) < 5:
        return None
    pg = sum(band(s) == 'G' for s in pos) / len(pos)
    pr = sum(band(s) == 'R' for s in pos) / len(pos)
    bg = sum(band(s) == 'G' for s in neg) / len(neg)
    br = sum(band(s) == 'R' for s in neg) / len(neg)
    return dict(name=name, n=len(pos), find_G=pg, find_R=pr, bg_G=bg, bg_R=br,
                lift=(pg / bg if bg else float('inf')), auc=auc(pos, neg),
                med_find=sorted(pos)[len(pos) // 2], med_bg=sorted(neg)[len(neg) // 2])


bg_by = collections.defaultdict(list)
for b in R['bg']:
    bg_by[b['sp']].append(b['score'])
ob_by = collections.defaultdict(list)
for o in R['obs']:
    ob_by[o['sp']].append(o['score'])

rows = [summarize(sp, ob_by[sp], bg_by[sp]) for sp in sorted(ob_by, key=lambda s: -len(ob_by[s]))]
rows = [r for r in rows if r]
allpos = [s for v in ob_by.values() for s in v]
allneg = [s for sp in ob_by for s in bg_by[sp]]
tot = summarize('ВСЕ', allpos, allneg)

print(f"{'вид':18s}{'n':>5s}{'находки G':>11s}{'находки R':>11s}{'фон G':>8s}{'фон R':>8s}{'lift':>7s}{'AUC':>7s}{'мед.н':>7s}{'мед.ф':>7s}")
for r in rows + [tot]:
    print(f"{r['name']:18s}{r['n']:5d}{r['find_G']*100:10.0f}%{r['find_R']*100:10.0f}%{r['bg_G']*100:7.0f}%{r['bg_R']*100:7.0f}%{r['lift']:7.2f}{r['auc']:7.2f}{r['med_find']:7d}{r['med_bg']:7d}")

# Сезонный разрез: AUC по месяцам, внутри месяца (убирает «календарную» часть)
print('\nAUC внутри месяца (находка vs фон того же месяца) — вклад погоды, а не календаря:')
for m in range(6, 12):
    pos = [o['score'] for o in R['obs'] if int(o['date'][5:7]) == m]
    neg = [b['score'] for b in R['bg'] if int(b['date'][5:7]) == m and b['sp'] in ob_by]
    if len(pos) >= 10:
        print(f'  мес {m:2d}: n={len(pos):4d}  AUC={auc(pos, neg):.2f}  найд.зелёных={sum(s>=G for s in pos)/len(pos)*100:.0f}%  фон зелёных={sum(s>=G for s in neg)/len(neg)*100:.0f}%')

# Худшие промахи: находки со скором <30
miss = [o for o in R['obs'] if o['score'] < 30]
print(f'\nПромахи (скор<30): {len(miss)} из {len(R["obs"])} ({len(miss)/len(R["obs"])*100:.0f}%)')
c = collections.Counter(o['sp'] for o in miss)
print('  по видам:', dict(c.most_common(8)))
ph = collections.Counter((o.get('phase') or '-') for o in R['obs'])
print('  фазы волны в находках:', dict(ph))

json.dump(dict(rows=rows, total=tot), open(os.path.join(D, 'summary.json'), 'w'), ensure_ascii=False, indent=1)
