// Ретроспективная валидация модели на iNat Belarus.
// Запуск: node evaluate.mjs  →  data/results.json
// Использует РЕАЛЬНЫЙ scoring.js приложения (projectSpeciesScores, режим classic).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { projectSpeciesScores, statusFromScore } from '../../js/scoring.js';
import { CONFIG } from '../../js/config.js';

const D = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const obs = JSON.parse(fs.readFileSync(path.join(D, 'inat_obs.json')));
const snap = v => Math.round(v * 4) / 4;
const wcache = new Map();
function weather(la, lo, y) {
  const k = `${la.toFixed(2)}_${lo.toFixed(2)}_${y}`;
  if (!wcache.has(k)) {
    const f = path.join(D, 'weather', k.replace(/(\d)\.(\d+)_/, '$1.$2_') + '.json');
    wcache.set(k, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : null);
  }
  return wcache.get(k);
}
const wf = (la, lo, y) => {
  // имена файлов пишет python: f'{la}_{lo}_{y}' с round(...,2)
  const pf = v => Number.isInteger(v) ? v.toFixed(1) : String(Math.round(v * 100) / 100); // как str(float) в Python
  const f = path.join(D, 'weather', `${pf(la)}_${pf(lo)}_${y}.json`);
  const k = f;
  if (!wcache.has(k)) wcache.set(k, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : null);
  return wcache.get(k);
};

function build(w, dateStr) {
  const i = w.time.indexOf(dateStr);
  if (i < 31) return null;
  const sl = (a, s, e) => w[a].slice(s, e);
  const hs = i - 30, he = i; // 30 дней истории [i-30, i-1]
  const need = ['temperature_2m_max', 'temperature_2m_min', 'precipitation_sum', 'soil_temperature_7_to_28cm_mean', 'soil_moisture_7_to_28cm_mean'];
  for (const a of need) if (sl(a, hs, he + 1).some(v => v == null)) return null;
  const rain = sl('precipitation_sum', hs, he);
  const apiRain = []; let a = 0;
  for (let j = 0; j < rain.length; j++) { a = j === 0 ? 0 : 0.9 * a + (rain[j - 1] || 0); apiRain.push(+a.toFixed(2)); }
  // GDD10 с 1 мая до вчера, осадки июл–авг до вчера
  const year = dateStr.slice(0, 4);
  let gdd = 0, julAug = 0;
  for (let j = 0; j < i; j++) {
    const d = w.time[j];
    if (d >= `${year}-05-01`) gdd += Math.max(0, (w.temperature_2m_max[j] + w.temperature_2m_min[j]) / 2 - 10);
    const m = +d.slice(5, 7);
    if (m === 7 || m === 8) julAug += w.precipitation_sum[j] || 0;
  }
  const hist = {
    dates: sl('time', hs, he), rain, apiRain,
    soilM: sl('soil_moisture_7_to_28cm_mean', hs, he), soilT: sl('soil_temperature_7_to_28cm_mean', hs, he),
    tMin: sl('temperature_2m_min', hs, he), tMax: sl('temperature_2m_max', hs, he),
    humidity: sl('relative_humidity_2m_mean', hs, he),
    gdd: Math.round(gdd), gddRainJulAug: Math.round(julAug),
  };
  const fe = Math.min(w.time.length, i + 10);
  const fc = {
    dates: sl('time', i, fe), tMax: sl('temperature_2m_max', i, fe), tMin: sl('temperature_2m_min', i, fe),
    rain: sl('precipitation_sum', i, fe), humidity: sl('relative_humidity_2m_mean', i, fe),
    soilT: sl('soil_temperature_7_to_28cm_mean', i, fe), soilM: sl('soil_moisture_7_to_28cm_mean', i, fe),
  };
  if (fc.dates.length < 1 || fc.tMax[0] == null || fc.tMin[0] == null) return null;
  return { hist, fc };
}

const species = [...new Set(obs.map(o => o.species))];
const out = { obs: [], bg: [] };
const cellYears = new Map();
for (const o of obs) {
  const la = snap(o.lat), lo = snap(o.lon), y = +o.date.slice(0, 4);
  const key = `${la}|${lo}|${y}`;
  if (!cellYears.has(key)) cellYears.set(key, { la, lo, y });
  const w = wf(la, lo, y);
  if (!w) continue;
  const b = build(w, o.date);
  if (!b) continue;
  const r = projectSpeciesScores(b.hist, b.fc, 0, [o.species])[0];
  if (r) out.obs.push({ sp: o.species, date: o.date, score: r.score, wfi: r.wfi, phase: r.waveDetail?.phase, cell: key });
}
// Фон: каждый 3-й день 1 июн – 10 ноя в тех же ячейках-годах, для каждого вида
for (const { la, lo, y } of cellYears.values()) {
  const w = wf(la, lo, y);
  if (!w) continue;
  for (let i = 0; i < w.time.length; i += 3) {
    const d = w.time[i];
    if (d < `${y}-06-01` || d > `${y}-11-10`) continue;
    const b = build(w, d);
    if (!b) continue;
    const res = projectSpeciesScores(b.hist, b.fc, 0, species);
    for (const r of res) out.bg.push({ sp: r.species, date: d, score: r.score, cell: `${la}|${lo}|${y}` });
  }
}
fs.writeFileSync(path.join(D, 'results.json'), JSON.stringify(out));
console.log('obs scored:', out.obs.length, 'of', obs.length, '| bg:', out.bg.length);
