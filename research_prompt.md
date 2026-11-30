# Research Prompt: Mushroom Fruiting Model Calibration

## Context

I am building a personal mushroom foraging PWA for **Belarus, Pukhavitsky district (~53.5°N, 27.6°E)**, mixed/spruce-birch-aspen forest on loamy soil. The app scores daily conditions (0–100) per species and predicts optimal foraging windows.

The model uses these components, all needing literature calibration:
1. **Soil temperature thresholds** per species (arrest, fair, optimal)
2. **Precipitation lag windows** (how many days ago rain triggered today's crop)
3. **Wave lifecycle durations** (active fruiting / decay / refractory period) per guild
4. **Cold shock ΔT** (temperature drop magnitude that triggers fruiting)
5. **VPD penalty** (vapor pressure deficit — desiccation above threshold)
6. **GDD / thermal sum** (growing degree days May–Sep, base 5°C, as proxy for mycelium biomass)
7. **Soil moisture thresholds** (hypoxia upper bound, wilting lower bound)

**Current parameter values** (for reference when suggesting corrections):
```
Global wave: activeDays=7, decayDays=7, refractoryDays=18
VPD penalty threshold: >1.2 kPa for 3+ days → −8 pts
GDD thresholds: <600=bad, 600–1050=neutral, ≥1050=good
Cold shock ΔT: prevAvg(5d) − currAvg(3d) > 5°C = trigger
Rain trigger: ≥15mm in 5 days + ΔT ≥ 5°C
```

**Species in the model** (with current lag days):
| Species (RU) | Species (EN/Latin) | Current lagDays | Guild |
|---|---|---|---|
| белый | Boletus edulis | 10 | Bolete |
| подберёзовик | Leccinum scabrum | 6 | Bolete |
| подосиновик | Leccinum aurantiacum | 7 | Bolete |
| маслёнок | Suillus luteus | 5 | Bolete |
| моховик | Xerocomus subtomentosus | 7 | Bolete |
| польский гриб | Imleria badia | 8 | Bolete |
| рыжик | Lactarius deliciosus | 6 | Lactarius |
| лисичка | Cantharellus cibarius | 12 | Cantharellus |
| опёнок | Armillaria mellea s.l. | 4 | Armillaria |
| груздь настоящий | Lactarius resimus | 15 | Lactarius |
| чёрный груздь | Lactarius necator | 16 | Lactarius |
| волнушка | Lactarius torminosus | 12 | Lactarius |
| сыроежка | Russula spp. | (default) | Russula |
| зеленушка | Tricholoma equestre | (default) | Tricholoma |

---

## Research Questions

Please answer each question in the structured format shown below. Cite sources where possible (author, year, journal/DOI is enough). If a value is uncertain or species-specific data is lacking, say so and give a range instead of a point estimate. Focus on **temperate/hemiboreal forests of Central/Northern Europe (50–60°N)** — data from Belarus, Poland, Lithuania, Germany, Scandinavia is most relevant.

---

### Q1 — Precipitation lag windows

**Question:** For each species/guild below, what is the empirically established optimal precipitation lag (days between rainfall event and peak fruiting body emergence)? Is there a difference between:
- the lag to **first appearance** vs **peak density**?
- **summer** vs **autumn** fruiting?

**Expected answer format:**
```
SPECIES/GUILD | lag_first_appearance | lag_peak_density | notes | source
Boletus edulis | 8–10 | 10–12 | longer in autumn | Büntgen 2015 / Bielefeld dataset
Cantharellus cibarius | 10–14 | 12–16 | warm-season, drier sites | ...
...
```

---

### Q2 — Wave lifecycle durations

**Question:** For each guild, what is the typical duration of:
- **active emergence window** (days during which new fruiting bodies appear from one rain-trigger)
- **decay phase** (days between last new body and senescence of cohort)
- **refractory period** (minimum gap before mycelium can respond to next rain trigger)

**Expected answer format:**
```
GUILD | activeDays | decayDays | refractoryDays | notes | source
Boletus spp. | 6–8 | 5–7 | 14–21 | shorter in hot dry weather | ...
Cantharellus | 10–14 | 8–12 | 10–16 | can re-flush quickly with rain | ...
Armillaria | 4–6 | 3–5 | 21–28 | tight burst, long exhaustion | ...
Lactarius | 8–12 | 7–10 | 18–25 | slow starter, long lifespan | ...
```

---

### Q3 — Soil temperature thresholds

**Question:** For each species/guild, what are the empirical soil temperature thresholds (measured at 7–28cm depth) for:
- **arrest** (below this = no fruiting, mycelium dormant)
- **fair** (suboptimal but possible)
- **optimal** range
- **heat stress** (above this = inhibition)

**Expected answer format:**
```
SPECIES/GUILD | arrest_below | fair_low | optimal_low | optimal_high | fair_high | heat_stress_above | source
Boletus edulis | 4 | 7 | 10 | 16 | 19 | 20 | Büntgen 2015, Kasparavicius 2001
Cantharellus | 8 | 11 | 14 | 20 | 23 | 25 | ...
Armillaria | 2 | 5 | 7 | 14 | 17 | 18 | ...
Lactarius (груздь) | 4 | 7 | 9 | 15 | 18 | 20 | ...
```
(all values in °C, soil temp 7–28cm depth)

---

### Q4 — VPD (Vapour Pressure Deficit) effects

**Question:** Is there published evidence for VPD as a predictor of mushroom fruiting body quality or emergence suppression? Specifically:
- What VPD threshold (kPa) causes visible desiccation / suppressed emergence?
- Over what duration (consecutive days) does the effect become significant?
- Does it differ between gill/tube species?
- Is VPD mainly a **quality** effect (smaller caps, cracks) or also an **emergence** effect (fewer fruiting bodies)?

**Expected answer format:**
```
FINDING | threshold_kPa | duration_days | effect_type (quality/emergence/both) | species/guild | source
VPD suppresses B.edulis emergence | >1.0 | 3+ | both | Boletus spp. | ...
VPD causes cap cracking | >1.5 | 1+ | quality only | tubulars | ...
```

---

### Q5 — GDD / thermal sum (summer warmth → autumn mycelium biomass)

**Question:** Is there published evidence linking **summer accumulated heat (GDD base 5°C, May–Sep)** to **autumn fruiting body yield** for boreal/temperate boletes? Specifically:
- What GDD range (base 5°C) corresponds to: poor / normal / good / exceptional autumn bolete season?
- Does the effect persist across years (multi-year mycelium investment)?
- Any data for 50–60°N (Central/Northern Europe)?

**Expected answer format:**
```
CATEGORY | GDD_low | GDD_high | expected_yield | notes | source
Poor season | <700 | 800 | <30% avg | cold wet summer depresses | ...
Normal | 800 | 1100 | 50–80% | typical Central Europe | ...
Good | 1100 | 1350 | 100–130% | warm summer = rich autumn | ...
Exceptional | >1350 | — | 150%+ | but drought risk if too hot | ...
```

---

### Q6 — Cold shock ΔT (temperature drop trigger)

**Question:** The "Vasilkov rule" posits that a sudden temperature drop triggers bolete fruiting. What does the literature say about:
- Optimal **magnitude** of ΔT (°C) needed to trigger fruiting in boletes?
- Optimal **duration** of the warm-to-cool transition (days)?
- Does it apply to Lactarius / Cantharellus / Armillaria similarly?
- Is it the drop in **air temp** or **soil temp** that matters?

**Expected answer format:**
```
SPECIES/GUILD | deltaT_trigger_C | duration_days | measured_in (air/soil) | confidence | source
Boletus spp. | 5–8 | 3–5 | air Tmean | medium | Schigel 2012, Büntgen 2015
Cantharellus | — | — | — | low (no data) | —
Armillaria | 2–4 | 2–3 | air Tmean | medium | ...
```

---

### Q7 — Soil moisture thresholds (m³/m³, 7–28cm depth)

**Question:** What are the soil moisture thresholds (volumetric water content, m³/m³) for:
- **Wilting point** (too dry — mycelium drought stress)
- **Optimal low** and **optimal high** (fruiting zone)
- **Saturation / hypoxia** (too wet — anaerobic stress, particularly for boletes on loam)

Loamy soil texture. Focus on boletes and Lactarius which differ in moisture preference.

**Expected answer format:**
```
SPECIES/GUILD | wilting | opt_low | opt_high | hypoxia_above | notes | source
Boletus edulis | 0.15 | 0.22 | 0.36 | 0.40 | loam | ...
Lactarius resimus | 0.18 | 0.26 | 0.44 | 0.50 | prefers wetter | ...
Cantharellus | 0.12 | 0.18 | 0.30 | 0.38 | drier sites | ...
```

---

### Q8 — Multi-year mycelium legacy (drought / heat carry-over)

**Question:** This is an architectural question. The current model resets completely each day — it has no memory across seasons. But mycelium lives for decades and can be damaged by multi-year drought or heat stress.

Is there published evidence that:
- A drought year or cold summer **reduces fruiting in subsequent years** (carry-over effect)?
- If yes, over how many years does the effect persist?
- Is the effect **additive** (two bad years = worse than one) or **threshold-based** (one catastrophic year causes lasting damage)?
- Can a single excellent year partially **restore** a depleted mycelium network?
- What metric best captures multi-year mycelium state: cumulative GDD anomaly? SPEI drought index? Something else?

**Expected answer format:**
```
FINDING | effect_size | lag_years | recovery_years | measurable_proxy | confidence | source
Drought year reduces bolete yield next year | −30–50% | 1 | 2–3 | SPEI-3 | medium | ...
Two consecutive drought years compounding | multiplicative | 1–2 | 3–5 | — | low | ...
Good GDD year partially restores | +20–40% | 0 | — | GDD anomaly | low | [inferred] ...
```

**Why it matters for the app:** If this effect is real and significant, the model needs a persistent `myceliumHealth` state variable that accumulates across years — a fundamental architectural change.

---

### Q9 — Plant phenological indicators as fruiting triggers

**Question:** For mycorrhizal species (boletes, Lactarius), the host tree's physiological state may be a more direct trigger than meteorological variables. Folk knowledge says "boletes appear when aspen leaves turn yellow." Is there scientific support for this?

Specifically:
- Is there evidence that **birch / aspen / spruce phenophases** (leaf senescence onset, leaf-fall, cambium dormancy) correlate with mycorrhizal fruiting better than soil temperature or precipitation lags?
- What is the typical offset (days) between a detectable phenophase (e.g. >10% leaf yellowing) and peak fruiting for key species?
- Are there **remote-sensing proxies** for tree phenology (NDVI autumn decline, EVI inflection point) that could be integrated into a web app via public APIs?
- Does **host tree drought stress during summer** suppress autumn fruiting regardless of autumn weather?

**Expected answer format:**
```
PHENOPHASE | species_affected | offset_days | correlation_strength | rs_proxy | source
Aspen >20% leaf yellowing | Leccinum aurantiacum | 7–14 | high | NDVI autumn drop | ...
Birch cambium dormancy | Leccinum scabrum, Boletus | 5–12 | medium | — | ...
Spruce needle drop acceleration | Boletus edulis, Imleria | 10–18 | medium | EVI | ...
Summer NDVI anomaly (host stress) | all mycorrhizal | — | medium | MODIS NDVI | ...
```

**Why it matters for the app:** A reliable phenological trigger could replace or augment the current temperature-lag model, reducing false positives in anomalous weather years.

---

### Q10 — Climate shift: season timing trend at 50–60°N

**Question:** The model is calibrated on current climate. How fast is the optimal fruiting window shifting?

Specifically:
- By how many days per decade has the **onset** of autumn bolete season shifted at 50–60°N (1970–2020)?
- Has the **end of season** (last significant fruiting date) also shifted, or mainly the onset?
- Is the shift **linear** or accelerating?
- Are there species-specific differences — do early-season species (лисичка, July) shift faster than late-season ones (грузди, October)?
- What is the projected shift by 2040 under RCP4.5 / RCP8.5?

**Expected answer format:**
```
SPECIES/GUILD | onset_shift_days_per_decade | end_shift_days_per_decade | direction | period | source
Boletus edulis | +5–8 | +3–5 | earlier | 1970–2020 | Büntgen 2012, ...
Cantharellus | +7–10 | +5–7 | earlier | 1980–2015 | ...
Armillaria | +3–5 | +2–4 | earlier | — | ...
```

Also: **does the model need a dynamic `peakMonths` recalibration every N years**, or is the shift slow enough to ignore for a 5-year horizon?

**Why it matters for the app:** Current `peakMonths` in config are static. If the optimal window is shifting 5–8 days per decade, by 2030 the model will be meaningfully miscalibrated without an update mechanism.

---

### Q11 — Microclimate proxies: forest vs open field bias correction

**Question:** Open-meteo provides grid-cell weather (~1km), but actual soil temperature and moisture in a closed spruce/birch forest can differ significantly from the grid average (which includes fields, clearings, roads).

Is there published data on:
- Typical **soil temperature offset** (°C) between closed canopy forest and open field at same location, by season (summer / autumn)?
- Typical **soil moisture offset** (m³/m³) under closed canopy vs open (canopy interception effect)?
- Are these offsets **stable enough** to use as fixed correction factors (e.g. soilT_forest = soilT_gridcell − 1.5°C in summer)?
- Do any **publicly accessible remote sensing products** (ERA5-Land, MODIS LST, Copernicus Global Land) allow forest-specific microclimate estimation without in-situ sensors?

**Expected answer format:**
```
VARIABLE | forest_type | offset_vs_open | seasonal_variation | stable_correction_possible | source
SoilT 7–28cm | closed spruce | −1 to −3°C | larger in summer | yes, ±0.5°C | ...
SoilT 7–28cm | birch/mixed | −0.5 to −1.5°C | small | yes | ...
SoilM 7–28cm | closed canopy | −0.02 to −0.05 m³/m³ | canopy interception | yes | ...
```

**Why it matters for the app:** If forest soil is consistently 1.5–2°C cooler than the grid cell, all soil temperature thresholds are systematically wrong. A fixed per-biotype correction factor (already stored in `loc.biotope`) could compensate without needing new data sources.

---

## Output Instructions

1. **Answer all 11 questions** using the table formats shown.
2. For each row: if data is from a specific paper, cite it as `Author Year`. If you are extrapolating from general ecology, mark as `[inferred]`. If no data exists, write `[no data]`.
3. **Confidence column** (where applicable): `high` = replicated field studies, `medium` = single study or indirect evidence, `low` = expert opinion / extrapolation.
4. After the tables, add a **§ Calibration Notes** section: flag any current app parameter that is likely miscalibrated based on the literature (e.g. "lag for B.edulis at 53°N should be 10–12d, not 10d — consistent with current value" or "refractoryDays for Armillaria is probably 24–28, not 22 — consider updating").
5. For Q8–Q11 (architectural questions), add a **§ Architecture Implications** subsection: for each finding, state whether it requires (a) only parameter update, (b) new scoring variable, or (c) fundamental model redesign.
6. Keep answers focused on **53–60°N temperate/hemiboreal forest**. Avoid Mediterranean or tropical data.
7. If you know of a **key paper I am missing** that is highly relevant (e.g. a dataset of >1000 fruiting observations in this region), mention it at the end as **§ Key Papers to Add**.

---

*App context: JavaScript PWA, scoring 0–100, parameters live in config.js and scoring.js. All numerical thresholds are directly editable. The goal is to replace heuristic defaults with literature-backed values calibrated for Belarus/Poland 53°N loamy mixed forest.*
