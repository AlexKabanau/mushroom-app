// Weather fetching from open-meteo (public API, CORS-enabled)
import { CONFIG } from './config.js';

/**
 * Serialised fetch wrapper for open-meteo.
 * All requests share a single promise-chain (_omQueue) so they execute one at a time,
 * preventing "Too many concurrent requests" on the free tier.
 * Retries up to 4 times on any error response (overloaded, rate-limit, etc.)
 * with exponential backoff: 1.5 s → 3 s → 6 s → 12 s.
 */
let _omQueue = Promise.resolve();
function omFetch(url) {
  const req = _omQueue.then(async () => {
    const delays = [1500, 3000, 6000, 12000];
    let data = await fetch(url).then(r => r.json());
    for (let i = 0; i < delays.length && data?.error; i++) {
      await new Promise(r => setTimeout(r, delays[i]));
      data = await fetch(url).then(r => r.json());
    }
    return data;
  });
  // Don't let a failed request block subsequent ones
  _omQueue = req.catch(() => {});
  return req;
}

/**
 * Antecedent Precipitation Index (API) — затухающий индекс осадков.
 * API_t = λ * API_{t-1} + P_{t-1}   (где P — осадки предыдущего дня)
 * λ=0.90 → период полураспада ≈ 6.6 дней (суглинок, Пухович)
 * Возвращает массив той же длины, что precipArray.
 */
export function computeAPIRain(precipArray, lambda = 0.90) {
  const api = new Array(precipArray.length).fill(0);
  for (let i = 1; i < precipArray.length; i++) {
    api[i] = lambda * api[i - 1] + (precipArray[i - 1] || 0);
  }
  return api.map(v => parseFloat(v.toFixed(2)));
}

/** YYYY-MM-DD */
function dayStr(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Fetch 30 days of historical weather + 14 days of forecast for a location.
 */
export async function fetchWeather(lat, lon) {
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - 30);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const archiveUrl = `${CONFIG.endpoints.openMeteoArchive}?latitude=${lat}&longitude=${lon}&start_date=${dayStr(start)}&end_date=${dayStr(yesterday)}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean,soil_temperature_7_to_28cm_mean,soil_moisture_7_to_28cm_mean&timezone=${encodeURIComponent(CONFIG.timezone)}`;

  const forecastUrl = `${CONFIG.endpoints.openMeteoForecast}?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean,wind_speed_10m_max,soil_temperature_7_to_28cm_mean,soil_moisture_7_to_28cm_mean&past_days=1&forecast_days=14&timezone=${encodeURIComponent(CONFIG.timezone)}`;

  const year = today.getFullYear();
  const gddEnd = today.getMonth() >= 9 ? `${year}-09-30` : dayStr(yesterday); // Oct+ → use Sep 30 as final
  const gddUrl = `${CONFIG.endpoints.openMeteoArchive}?latitude=${lat}&longitude=${lon}&start_date=${year}-05-01&end_date=${gddEnd}&daily=temperature_2m_max,temperature_2m_min&timezone=${encodeURIComponent(CONFIG.timezone)}`;

  // All 3 requests are serialised by omFetch — no concurrent-request issues
  const [archive, forecast, gddData] = await Promise.all([
    omFetch(archiveUrl),
    omFetch(forecastUrl),
    omFetch(gddUrl)
  ]);

  const histRain = archive.daily.precipitation_sum;
  const hist = {
    dates: archive.daily.time,
    rain: histRain,
    soilM: archive.daily.soil_moisture_7_to_28cm_mean,
    soilT: archive.daily.soil_temperature_7_to_28cm_mean,
    tMin: archive.daily.temperature_2m_min,     // нужно для определения заморозков
    tMax: archive.daily.temperature_2m_max,     // нужно для lag-shifted scoring
    humidity: archive.daily.relative_humidity_2m_mean, // для VPD
    apiRain: computeAPIRain(histRain)            // затухающий индекс λ=0.90
  };

  // Compute GDD (Growing Degree Days, base 10°C) from May 1 to end of September
  // ΣT лета: накопленная тепловая сумма — предиктор объёма мицелия к осени.
  // База 10°C (не 5°C): норма May–Sep GDD10 при 53.5°N ≈ 982°·d.
  // С базой 5°C норма ≈ 1620°·d и порог ≥1050 срабатывал каждый год без различий.
  // (Decision Prompt D1, Opus/Carbon/Grok consensus 2025)
  let gdd = null;
  let gddDates = null;
  if (gddData?.daily?.temperature_2m_max?.length) {
    let acc = 0;
    const mx = gddData.daily.temperature_2m_max;
    const mn = gddData.daily.temperature_2m_min;
    gddDates = gddData.daily.time;
    for (let i = 0; i < mx.length; i++) {
      if (mx[i] == null || mn[i] == null) continue;
      acc += Math.max(0, (mx[i] + mn[i]) / 2 - 10); // base 10°C
    }
    gdd = Math.round(acc);
  }
  // Attach to hist so projectDayScore can read it without extra parameters
  hist.gdd = gdd;

  // Compute Jul–Aug precipitation total for GDD drought gate
  // Normal Jul–Aug rain at 53.5°N ≈ 160mm (Minsk normals 1991–2020)
  let gddRainJulAug = null;
  if (gddDates && gddData?.daily?.temperature_2m_max?.length) {
    // Re-use the gdd request's date range to compute rain (we need a separate hist rain for Jul-Aug)
    // Approximate from archiveData: sum rain for July and August of current year
    if (hist.rain && hist.dates) {
      let rainSum = 0;
      for (let i = 0; i < hist.dates.length; i++) {
        const d = hist.dates[i];
        const m = parseInt(d.slice(5, 7));
        const y = parseInt(d.slice(0, 4));
        if (y === today.getFullYear() && (m === 7 || m === 8)) {
          rainSum += hist.rain[i] ?? 0;
        }
      }
      gddRainJulAug = Math.round(rainSum);
    }
  }
  hist.gddRainJulAug = gddRainJulAug;

  // Forecast returns past_days=1 + 14 forecast days = 15 items. We want today onwards (10 days).
  const todayStr = dayStr(today);
  const fcAllDates = forecast.daily.time;
  const todayIdx = fcAllDates.indexOf(todayStr);
  const slice = todayIdx >= 0 ? todayIdx : 1;
  const fc = {
    dates: fcAllDates.slice(slice, slice + 10),
    tMax: forecast.daily.temperature_2m_max.slice(slice, slice + 10),
    tMin: forecast.daily.temperature_2m_min.slice(slice, slice + 10),
    rain: forecast.daily.precipitation_sum.slice(slice, slice + 10),
    humidity: forecast.daily.relative_humidity_2m_mean.slice(slice, slice + 10),
    wind: (forecast.daily.wind_speed_10m_max || []).slice(slice, slice + 10),
    soilT: (forecast.daily.soil_temperature_7_to_28cm_mean || []).slice(slice, slice + 10),
    soilM: (forecast.daily.soil_moisture_7_to_28cm_mean || []).slice(slice, slice + 10)
  };

  return {
    hist, fc, gdd,
    elevation: forecast.elevation,
    asOf: todayStr
  };
}

/**
 * Fetch total June–August precipitation for a given year at a location.
 * Used for prior-year host stress (mycorrhizal species carry-over effect).
 * @param {number} lat
 * @param {number} lon
 * @param {number} year  - e.g. 2025 (prior year)
 * @returns {Promise<number|null>}  total mm rounded to integer, or null on error
 */
export async function fetchPriorYearRain(lat, lon, year) {
  const url = `${CONFIG.endpoints.openMeteoArchive}?latitude=${lat}&longitude=${lon}`
    + `&start_date=${year}-06-01&end_date=${year}-08-31`
    + `&daily=precipitation_sum`
    + `&timezone=${encodeURIComponent(CONFIG.timezone)}`;
  try {
    const data = await omFetch(url);
    if (!data?.daily?.precipitation_sum?.length) return null;
    const total = data.daily.precipitation_sum.reduce((a, b) => a + (b || 0), 0);
    return Math.round(total);
  } catch { return null; }
}

/**
 * Fetch a daily time-series (dates, rain, tMax, tMin) ending at endDate, going back
 * lookbackDays days. Used by detectTPVEvents for Wave Freshness Index (WFI) calculation.
 * Returns { dates[], rain[], tMax[], tMin[] } or null on error.
 */
export async function fetchHistSeries(lat, lon, endDate, lookbackDays = 60) {
  const end = new Date(endDate + 'T12:00:00');
  const start = new Date(end);
  start.setDate(start.getDate() - lookbackDays);
  const url = `${CONFIG.endpoints.openMeteoArchive}?latitude=${lat}&longitude=${lon}` +
    `&start_date=${dayStr(start)}&end_date=${endDate}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum` +
    `&timezone=${encodeURIComponent(CONFIG.timezone)}`;
  const data = await omFetch(url);
  const d = data.daily;
  if (!d?.time?.length) return null;
  return {
    dates: d.time,
    rain:  d.precipitation_sum,
    tMax:  d.temperature_2m_max,
    tMin:  d.temperature_2m_min
  };
}

/**
 * Fetch a window of daily conditions BEFORE a trip date.
 * Returns a map { "YYYY-MM-DD": { soilT, soilM, rain10d, tMax, tMin, frostInLast7Days } }
 * covering the last maxLagDays before the trip — used to extract trigger conditions per species.
 * One API call per trip, not per species.
 */
export async function fetchTriggerWindow(lat, lon, tripDate, maxLagDays = 16) {
  const trip = new Date(tripDate + 'T12:00:00');
  const end = new Date(trip);
  end.setDate(end.getDate() - 1);                  // last possible trigger = day before trip
  const start = new Date(trip);
  start.setDate(start.getDate() - maxLagDays - 13); // +13 days for rolling rain14d accuracy

  const url = `${CONFIG.endpoints.openMeteoArchive}?latitude=${lat}&longitude=${lon}` +
    `&start_date=${dayStr(start)}&end_date=${dayStr(end)}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,` +
    `soil_temperature_7_to_28cm_mean,soil_moisture_7_to_28cm_mean` +
    `&timezone=${encodeURIComponent(CONFIG.timezone)}`;

  const data = await omFetch(url);
  const d = data.daily;
  if (!d?.time?.length) return {};

  const dayMap = {};
  for (let i = 0; i < d.time.length; i++) {
    const rain14dWindow = d.precipitation_sum.slice(Math.max(0, i - 13), i + 1);
    const rain10d = rain14dWindow.reduce((a, b) => a + (b || 0), 0);
    const maxDayRain14d = Math.max(...rain14dWindow.map(v => v || 0));
    const frostInLast7Days = d.temperature_2m_min
      .slice(Math.max(0, i - 6), i + 1)
      .some(t => t != null && t < 0);
    dayMap[d.time[i]] = {
      soilT:  parseFloat((d.soil_temperature_7_to_28cm_mean[i] ?? 0).toFixed(1)),
      soilM:  parseFloat((d.soil_moisture_7_to_28cm_mean[i]  ?? 0).toFixed(3)),
      rain10d: parseFloat(rain10d.toFixed(1)),
      maxDayRain14d: parseFloat(maxDayRain14d.toFixed(1)),
      tMax:   parseFloat((d.temperature_2m_max[i] ?? 0).toFixed(1)),
      tMin:   parseFloat((d.temperature_2m_min[i] ?? 0).toFixed(1)),
      frostInLast7Days
    };
  }
  return dayMap;
}

/**
 * Fetch historical conditions for a specific date (for mushroom day analysis).
 * Returns { soilM, soilT, rain10d, rain30d, tMax, tMin, humidity }
 */
export async function fetchHistoricalConditions(lat, lon, date) {
  const target = new Date(date);
  const start = new Date(target);
  start.setDate(start.getDate() - 30);

  const url = `${CONFIG.endpoints.openMeteoArchive}?latitude=${lat}&longitude=${lon}&start_date=${dayStr(start)}&end_date=${date}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,soil_temperature_7_to_28cm_mean,soil_moisture_7_to_28cm_mean,relative_humidity_2m_mean&timezone=${encodeURIComponent(CONFIG.timezone)}`;

  // omFetch сериализует все запросы к open-meteo — rate-limit исключён по архитектуре
  const data = await omFetch(url);

  const daily = data.daily;
  if (!daily?.time?.length) {
    const reason = data.reason || data.error || JSON.stringify(data).slice(0, 120);
    throw new Error(`open-meteo archive: ${reason}`);
  }

  const dayIdx = daily.time.indexOf(date);
  if (dayIdx < 0) return null;

  const last10Rain = daily.precipitation_sum.slice(Math.max(0, dayIdx - 13), dayIdx + 1).reduce((a, b) => a + b, 0);
  const last30Rain = daily.precipitation_sum.slice(0, dayIdx + 1).reduce((a, b) => a + b, 0);

  const dryDaysIn30 = daily.precipitation_sum
    .slice(Math.max(0, dayIdx - 29), dayIdx + 1)
    .filter(r => (r || 0) < 2).length;

  const frostCount = (daily.temperature_2m_min || [])
    .slice(Math.max(0, dayIdx - 9), dayIdx + 1)
    .filter(t => t != null && t < 0).length;

  // VPD: Vapour Pressure Deficit за последние 7 дней
  // VPD = SVP(Tmean) × (1 − RH/100), порог 1.2 кПа
  const vpdHighDays = (() => {
    let count = 0;
    for (let i = Math.max(0, dayIdx - 6); i <= dayIdx; i++) {
      const mx  = daily.temperature_2m_max[i];
      const mn  = daily.temperature_2m_min[i];
      const rh  = daily.relative_humidity_2m_mean?.[i];
      if (mx == null || mn == null || rh == null) continue;
      const tM  = (mx + mn) / 2;
      const svp = 0.6108 * Math.exp(17.27 * tM / (tM + 237.3));
      if (svp * (1 - rh / 100) > 1.2) count++;
    }
    return count;
  })();

  // Bielefeld v2: T_mean(20d) + P(26d)
  const tMean20window = [];
  for (let i = Math.max(0, dayIdx - 19); i <= dayIdx; i++) {
    const mx = daily.temperature_2m_max[i];
    const mn = daily.temperature_2m_min[i];
    if (mx != null && mn != null) tMean20window.push((mx + mn) / 2);
  }
  const tMean20d = tMean20window.length >= 5
    ? parseFloat((tMean20window.reduce((a, b) => a + b, 0) / tMean20window.length).toFixed(1))
    : null;
  const rain26window = daily.precipitation_sum.slice(Math.max(0, dayIdx - 25), dayIdx + 1);
  const rain26d = parseFloat(rain26window.reduce((a, b) => a + (b || 0), 0).toFixed(1));

  return {
    date:   date,  // для фотопериода в scoreFromConditions
    soilM:  parseFloat(daily.soil_moisture_7_to_28cm_mean[dayIdx]?.toFixed(3) ?? 0),
    soilT:  parseFloat(daily.soil_temperature_7_to_28cm_mean[dayIdx]?.toFixed(1) ?? 0),
    rain10d: parseFloat(last10Rain.toFixed(1)),
    rain30d: parseFloat(last30Rain.toFixed(1)),
    tMax:   parseFloat(daily.temperature_2m_max[dayIdx]?.toFixed(1) ?? 0),
    tMin:   parseFloat(daily.temperature_2m_min[dayIdx]?.toFixed(1) ?? 0),
    humidity: Math.round(daily.relative_humidity_2m_mean?.[dayIdx] ?? 0),
    dryDaysIn30,
    frostCount,
    vpdHighDays,
    tMean20d,
    rain26d
  };
}
