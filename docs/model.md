# Paala frost model (P1)

Paala estimates how cold a **flowering mustard canopy** gets tonight, hour by hour, for one field, and turns that into a plain instruction: *start light irrigation before HH:MM*, or nothing.

Code: `model/paala_model/` (pure numpy, no I/O) · Lambda: `model/handler.py` · data in: `infra/functions/ingest/` · calibration: `model/tools/fit_bias.py` (v2, report `model/tools/bias_fit_report.md`; v1 in `model/notebooks/backtest.ipynb`) · parameters: `model/paala_model/config.py` + `model/paala_model/correction_v2.json` (v2.1.0).

> **What Paala is not.** It is not an IMD warning, not an insurance assessment, and not a measurement. The canopy temperature is an **estimate**. Only the forecast bias and spread are **measured**: against 23 IMD stations over 8 winters, plus 15 reported mornings at Fatehpur. Paala gives no advice on data more than 6 h old.

---

## 1. Inputs

The ingest Lambda (Open-Meteo, CC BY 4.0) delivers hourly values for 17:00 of the night onwards: 2 m temperature, dew point, total and low cloud, 10 m wind (m/s), soil surface temperature and day/night.

| mode | Source | Uncertainty from |
|---|---|---|
| live | deterministic forecast + **71-member ensemble** (ICON-EPS 40 + GEFS 31, control runs included) | spread of the members |
| replay | **historical forecast** (first hours of each model run, "as issued") + ERA5 overnight minimum for reference | σ from the fitted correction (§7b) |

The ensemble has no soil temperature, so every member uses the deterministic soil value. Each member is tagged with its system (`ensemble.family`: icon / gfs) so it gets that system's own correction (§7b). Both modes also carry `daily`: Tmax/Tmin from the sowing date to the night, for the GDD crop stage (§4).

## 2. Canopy temperature (one hour)

On a clear, calm, dry night, leaves radiate heat to the sky and end up colder than the 2 m air of a weather station. Paala models that offset ΔT and blends in the soil, which releases stored heat:

```
c        = max(cc_low, 0.5 · cc_total) / 100        effective cloud
f_cloud  = 1 − c                                    clouds send heat back
f_wind   = exp(−u10 / w0)                           wind mixes warmer air down
f_hum    = clamp((T2m − Td) / 5, 0.3, 1)            humid air radiates back
ΔT       = dTmax · f_cloud · f_wind · f_hum         (0 in daytime)
T_canopy = (1 − α) · (T2m + bias − ΔT) + α · T_soil0
```

**Worked example (a unit test).** 04:00, T2m 3.0 °C, Td −1.0 °C, cloud 10 %, low cloud 0 %, wind 1.2 m/s, soil 0.5 °C, with dTmax 4, w0 3, α 0.3, bias 0:
f_cloud 0.95 · f_wind 0.670 · f_hum 0.80 → ΔT 2.04 → T_rad 0.96 → **T_canopy 0.82 °C** → p = Φ(−0.82/1.2) ≈ **0.25**.

## 3. Frost probability

```
live:    p_hour = mean over members of Φ(−T_canopy,m / σ_member)
replay:  p_hour = Φ(−T_canopy / σ)              Φ(x) = ½(1 + erf(x/√2))
```

`bias`, `σ` and `σ_member` come from the fitted correction for that night (§7b); each member gets its own shift. `σ_member` is sized so that member spread + kernel matches the fitted spread (never below 0.8, plus 0.5 for the canopy estimate). With explicit `params` (tests, notebook) one bias and σ apply to everything and `σ_member` = 0.8.

`pFrostNight` = highest `p_hour` from 18:00 to 09:00.

## 4. Crop stage and risk

Risk = pFrostNight × stage weight. Flowering and early pods are the most frost-sensitive stages of mustard.

| Mustard stage | GDD (base 5 °C) | Days after sowing (fallback) | Weight |
|---|---|---|---|
| vegetative | < 450 | < 45 | 0.4 |
| flowering | 450–900 | 45–75 | 1.0 |
| pod | 900–1300 | 75–110 | 0.9 |
| maturity | > 1300 | > 110 | 0.3 |

The GDD bounds are approximate. A late-sown trial of 22 Indian mustard genotypes (base 5 °C, pooled over 2 seasons) found 445–595 GDD to anthesis, 544–727 to 50 % flowering and 1352–1703 to physiological maturity ([Singh, Lallu & Singh 2014, Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC4164837/)). The pod/maturity split at 1300 is our rounding below that maturity range. **The stage comes from GDD** when the ingest carries daily Tmax/Tmin from sowing to the night (`daily`, contract v1.1, from Open-Meteo's forecast archive); up to 3 missing days are filled with the mean of the others, more gaps or no history falls back to days after sowing. On the 24 → 25 Jan 2026 demo night the field (sown 5 Nov 2025) had 927 GDD, just into pod stage, the same stage days after sowing gave. Wheat has weight 0.3. Potato and chickpea have no table yet (weight 1.0, no discount).

Levels: **HIGH ≥ 0.5 · MEDIUM ≥ 0.2 · LOW ≥ 0.1 · else NONE**. MEDIUM and HIGH advise irrigation; where MEDIUM starts comes from the cost–loss analysis in §5b (it was 0.3 until v2.1).
Frost onset is the first hour with p ≥ 0.3. Frost hours are the hours with T_canopy ≤ 0 °C.

## 5. Action

- **latestStart** = the earlier of 22:00 and (frost onset − 4 h), or 22:00 if there's no onset but the level is HIGH or MEDIUM.
- If the field's power window overlaps "now → latestStart": **IRRIGATE_LIGHT**, and the deadline is whichever comes first, latestStart or the end of the window.
- If power only arrives after latestStart: **IRRIGATE_LIGHT_POWER_CONFLICT**. Paala gives no chemical or other substitute advice.
- LOW → **WATCH** · NONE → **NONE**.
- Reason codes: `CLEAR_SKY` (c < 0.2), `LOW_WIND` (u < 2 m/s), `DRY_AIR` (T − Td > 4 °C), `FLOWERING`.

Why irrigation works: moist soil stores and conducts more heat, so it releases more upward through the night ([FAO, Snyder & de Melo-Abreu 2005](https://www.fao.org/4/y7223e/y7223e00.htm)). The "4 hours before onset, never after 22:00" timing is a **rule of thumb** (Indian guidance says "in the evening"). No study we found gives a lead time in hours.

Every number an alert can say is passed downstream as a pre-formatted string in `facts`, so no other component invents numbers.

## 5b. When is irrigating worth it? (`model/tools/decision_value.py`)

Irrigating costs C every time; not irrigating before a frost loses L, the part irrigation would have saved. With calibrated probabilities, acting whenever P(frost) ≥ C/L is cheapest on average (Richardson 2000). Report: `model/tools/decision_value_report.md`.

The website's Track record page (`/track-record`) shows the same held-out IFS station-nights at the shipped 0.2 threshold: every warned or frost night, per station and per winter, next to what the weather app's raw number would have done. Regenerate `web/lib/trackRecord.json` with `python model/tools/track_record.py` after any refit; never edit the JSON by hand.

| | Value | Status |
|---|---|---|
| Crop value | 15 q/ha × ₹6,200/q ≈ ₹93,000/ha | Rajasthan yield ~1,500 kg/ha 2024-25 (iGrain estimate); MSP 2026-27 (PIB) |
| Frost loss if unprotected, at flowering | 25 % | weak: Mahendragarh 2023 district survey, Rajasthan 2023 preliminary assessment |
| Share of that loss a light irrigation saves | 50 % | **assumption**: no mustard study found; FAO gives up to 3–4 °C for flood irrigation |
| One irrigation | ₹1,000/ha | estimate: pump-irrigated Bikaner farms pay ₹2,235/ha irrigation charges a season (Kumari et al. 2024), plus a night's labour |

**C/L ≈ 0.09** (plausible range 0.01 to above 1). On held-out day-ahead station-nights (event: screen minimum ≤ 4 °C):

- **The raw forecast number is worth almost nothing to act on** (relative economic value ≈ 0.02): it almost never shows ≤ 4 °C on frost nights.
- **v1 did harm** above C/L ≈ 0.15: it warned on ~10× more nights than frosted.
- **One fixed threshold for everyone**, IFS, per station-winter:

| threshold | frost nights caught | false alarms | value if C/L = 0.09 | value if C/L = 0.2 |
|---|---|---|---|---|
| 0.09 | 82 % | 3.8 | +0.58 | +0.19 |
| **0.2 (shipped)** | **62 %** | **1.5** | **+0.52** | **+0.37** |
| 0.3 (before) | 43 % | 0.6 | +0.40 | +0.33 |

Money alone says act above ~0.09. Two costs are not in that number: groundwater a false alarm uses up (a later irrigation lacks it) and the trust each false alarm costs. 0.2 stays near the best value whether the real C/L is 0.09 or 0.2. It rests on 60 frost nights, mostly one winter; revisit it with the morning check-in replies.

**Timing is open.** FAO advises wetting soil "a day or two early to allow for drainage" before a frost night ([Snyder & de Melo-Abreu 2005, ch. 6](https://www.fao.org/4/y7223e/y7223e0c.htm)); Indian guidance and Paala say the same evening. If the FAO advice holds for mustard on sandy soil, Paala needs a 1–2-day-ahead alert. A question for a KVK agronomist.

## 6. Staleness

The tonight endpoint checks issue time again on every read. It returns the existing pending response for future, invalid or older-than-six-hour timestamps and for other nights. The night rolls over at noon IST. Open field pages retire live advice at the earlier of these limits.

The output is **stale** (level NONE, action NONE) if it was issued more than 6 h after the data was fetched, or if any one input has more than 3 missing hours overnight. A stale forecast can look exactly like a calm, clear night, so Paala stays silent rather than guess.

---

### Outlook calibration

Day 1 keeps the original coefficients. For days 2 and 3, the runtime table supplements the checked-in CSV with [Open-Meteo previous runs](https://previous-runs-api.open-meteo.com/) from 1 December 2024 through 28 February 2025 IST. The final complete night starts on 27 February. The CSV alone lacks these horizons.

To reproduce the fit, use the station list, models, hourly fields and night windows in `build_station_pairs.py`. Join only the day-2 and day-3 columns for those nights to the original eligible rows by station and night. For each horizon, run `fit_bias.py`'s M3w `day_ahead_predictions`, `fit_lead` and `monotone_leads`. A full rebuild with all available winters may produce different coefficients.

Each later horizon had 1,480 matched nights per family. Five-fold cross-validation by week gave mean CRPS of 1.052 °C on day 2 and 1.082 °C on day 3, compared with 1.084 and 1.135 °C without lead adjustment. Lower is better. These scores cover one winter of station air temperatures. They do not measure crop damage or validate the adjustment on a future winter.

### Rolling winter evaluation

Run `python model/tools/winter_backtest.py` to reproduce the [winter report](../model/tools/winter_backtest_report.md)
offline. The original station file stays unchanged. The supplemental day-2 and day-3 runs cover
2022–23 through 2024–25 for GFS and parts of 2023–24 onward for IFS and ICON. Each test winter
uses earlier winters for both the base fit and lead adjustment. A second run excludes Sikar and
Churu from both fits. Missing lead-specific weather inputs use training means.

**Decision — retain the current coefficients.** On 1,946 matched IFS nights in 2024–25, the rolling
day-2 adjustment cut false alarms from 64 to 36 but increased misses from 18 to 26 compared
with the unadjusted base. Day-3 misses rose from 17 to 24. The existing runtime table used
that winter for calibration, so it cannot serve as an independent comparator for those nights.

For 2025–26, five stations supplied 600 separate hourly-minimum observations, including only
eight cold events. On these nights, the rolling IFS adjustment caught the same eight events
as the shipped adjustment and reduced false alarms from 36 to 33 on day 2 and 40 to 35 on day 3.
GFS Brier scores worsened at every horizon. These [NOAA daily minima](https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt)
carry measurement flag H. They can miss lows between hourly readings and may cover different
time windows. They are excluded from calibration and the public track record.

### Family corrections and probability averaging

The [matched comparisons](../model/tools/winter_backtest_report.md) keep the 0.20 threshold fixed.
Each family and horizon can retain its rolling temperature correction, halve it or drop it.
Selection uses earlier rolling forecasts and requires no increase in misses, false alarms
or Brier score. Across all stations the full correction remained selected throughout.
With Sikar and Churu excluded from training, the only change (half the day-3 GFS shift
in 2024–25) traded one fewer false alarm for one additional miss.

An equal average of IFS, GFS and ICON probabilities improved Brier scores at all three
horizons in both evaluation winters. On 1,946 matched nights in 2024–25, day-3 misses
fell from 24 to 9 versus rolling IFS, while false alarms rose from 58 to 70. On the
separate 2025–26 hourly proxy, day-3 misses rose from zero to three out of eight events.
These exploratory comparisons use station minima and deterministic forecast families.
They do not establish an improvement over the live canopy ensemble. Keep the runtime unchanged.

### Reducing false alarms in the three-family average

The [matched comparison](../model/tools/winter_backtest_report.md) uses 2024–25 as the first winter with
complete rolling corrections for all families. Two experiments used its 1,946 station-nights
to select rules independently for each horizon. The table shows the separate 600 station-nights
in 2025–26, with eight cold events. Each row covers the same nights at a different lead time.

| Horizon | Equal average false alarms | Fitted weights false alarms | Second forecast minimum | With minimum, false alarms | Hits with minimum vs equal |
|---|---:|---:|---:|---:|---:|
| Tonight | 32 | 33 | 10% | 30 | 8 vs 8 |
| Day 2 | 29 | 33 | Disabled | 29 | 6 vs 6 |
| Day 3 | 31 | 31 | 10% | 27 | 5 vs 5 |

The second rule keeps the mean probability threshold at 20% and checks the second-highest
family probability before warning. It leaves probability scores unchanged. No positive
minimum reduced training false alarms on day 2 while preserving all detections.
The separate Churu holdout showed no reduction in false alarms. The 2025–26 proxy
had already been examined during exploration, so validate this rule on new observations
before deployment. These comparisons are against equal averaging, not live farmer alerts.

## 7. Calibration: the backtest (`model/notebooks/backtest.ipynb`)

**Observations.** No downloadable station record exists for Fatehpur, so 16 readings on 15 mornings (Dec 2025 – Jan 2026) were collected from IMD bulletins and PTI reports citing the Met Centre Jaipur (`fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv`, every row with its link). Two anchors were read directly from IMD:
- **−2.7 °C on 25 Jan 2026**, the lowest minimum over the plains of India ([IMD press release, 25 Jan](https://internal.imd.gov.in/press_release/20260125_pr_4683.pdf); [IMD, 29 Jan](https://internal.imd.gov.in/press_release/20260129_pr_4694.pdf))
- **−0.4 °C on 12 Jan 2026** ([PTI via ThePrint](https://theprint.in/india/fatehpur-coldest-in-rajasthan-at-minus-0-4-deg-celsius-as-severe-cold-wave-grips-state/2824876/))

![Forecast vs observed](img/backtest_forecast_vs_observed.png)

**Finding: Fatehpur is about 3.6 °C colder than the forecast grid.**

| Correction (leave-one-out, 15 nights) | Mean abs. error of the overnight minimum |
|---|---|
| none | 3.6 °C |
| **one constant bias** | **1.3 °C** |
| separate bias for clear and cloudy nights | 1.4 °C |
| linear in cloud | 1.3 °C (but more spread) |

- **bias = −3.6 °C** (mean of observed − forecast). With IMD's −2.7 for 25 Jan it's −3.67; with PTI's 0.7 it's −3.45.
- **σ = 1.8 °C** = √(1.71² + 0.5²), where 1.71 is the leave-one-out error spread after the bias, plus 0.5 for the canopy estimate.
- Cloudier nights show a smaller gap (correlation 0.45), but with only 5 cloudy nights a 2-number fit predicts worse. The gap also shows on a mild 8.6 °C night. Both point to a **site effect** (a cold pocket), not only a frost-night effect.

**Would Paala have warned?** (leave-one-out: the bias is refit without the night being tested)

| | Before (bias 0) | v1.0.0 |
|---|---|---|
| frost nights (observed ≤ 0 °C) warned | 0 / 3 | **3 / 3** |
| near-frost nights (0–2 °C) warned | 0 / 4 | 2 / 4 |
| false alarms (observed > 2 °C) | 0 / 9 | **0 / 9** |
| nights flagged MEDIUM or above, 1 Dec – 30 Jan | 0 / 61 | 6 / 61 |

ΔTmax 2 → 5 changes none of these counts. The measured bias dominates.

![Replay 24–25 Jan, v1 and v2](img/canopy_replay_2026-01-24_v2.png)

**Replay of 24 → 25 Jan 2026 (IMD −2.7 °C):** with v1 (bias −3.6, fitted on these same mornings, so in-sample) canopy minimum −0.5 °C at 06:00, night p 0.61 → HIGH. With the out-of-sample v2.1 correction at Paala's lead time (§7b): shift −2.65, σ 1.93, canopy minimum **+0.2 °C** with a band reaching about −1.7 °C, night p 0.47, risk 0.42 at pod stage → **MEDIUM**, the same advice: *start light irrigation before 22:00*. Before any calibration the night gave +2.0 °C and no warning. Figure drawn from `paala_model.run` by `model/tools/plot_replay.py` (the v1-only figure from the backtest notebook is `img/canopy_replay_2026-01-24.png`).

## 7b. Calibration v2: 23 stations, 8 winters (`model/tools/fit_bias.py`)

**Data.** `fixtures/obs_station_pairs_nw_india.csv` (`model/tools/build_station_pairs.py`): every winter night (1 Nov – end Feb, 2017-18 … 2024-25) at 23 IMD stations in Rajasthan, Haryana, Punjab, western UP and northern MP. The observation is IMD's own 24 h minimum to 08:30 IST, from NOAA's ISD archive (the station's 03 UTC SYNOP report). It is paired with Open-Meteo's historical forecasts at the station for three model families: ECMWF IFS (Paala's deterministic forecast), GFS and ICON (the families of the live ensemble). 16,795 usable station-nights; 54 at or below 0 °C in 14 separate cold spells. NOAA matched 54 of 67 overlapping press reports within 0.15 °C (quality report `model/tools/station_pairs_qc.md`).

**Model (M3w).** For forecast family f, observed minimum ~ N(fc + shift_f, sd_f²): shift = family offset + a term that grows as the forecast gets colder + night conditions (wind, cloud, low cloud, dew-point depression, a clear-calm index) + a station offset; the spread depends on the conditions too. Station offsets are partially pooled (random intercept), recent winters weigh more (half-life 2 winters). Fitted by maximum likelihood, compared by CRPS on held-out data. It was chosen over simpler rungs (family offset only; + station offset) because it was clearly better forward in time and not clearly worse at unseen stations.

**Validation** (never a random split):

| CRPS, °C (lower is better) | raw forecast | v1 rule (−3.6) everywhere | v2 |
|---|---|---|---|
| forward in time, IFS (train on earlier winters, test 2020-21 … 2024-25) | 1.12 | 2.25 | **0.89** |
| forward in time, GFS | 2.37 | 1.50 | **1.08** |
| unseen station, IFS (station left out of training) | 1.21 | 2.27 | 1.21 |

On the same 2024-25 rows as the external Paala_Frost_v5 random forest: MAE 1.16 vs 1.13 °C at known stations, and 1.56 vs 1.79 °C with 86 % vs 73 % range coverage at held-out Sikar and Churu.

**What it found.**
- **The forecast families differ a lot.** At the same forecast, GFS needs about 2 °C more correction than IFS; ICON about 0.5 °C more. One bias for every member (v1) left GFS members 2.5 °C and ICON members 1.3 °C too warm on the Fatehpur mornings.
- **Place dominates at a site without a record.** Station offsets range from −1.8 °C (Sikar, Churu: cold pockets) to +1.4 °C (Jaipur, Ajmer: towns), sd τ ≈ 1.0 °C. Without a local record the regional mean is used and the spread widened by τ; no weather predictor recovers the site effect.
- **Paala's lead time costs accuracy, and v2.1 accounts for it.** The fit uses the first hours of each forecast run; Paala decides ~14 h before the coldest hour. Day-ahead forecasts (Open-Meteo previous-runs archive: GFS from Nov 2021, ICON from Jan 2024, IFS open data from Feb 2024) show the day-0 correction is then ~0.4 °C (IFS) and ~0.6 °C (ICON) too cold and too confident. v2.1 adds a fitted mean shift and extra spread per family (IFS +0.37 / 0.87 °C, ICON +0.60 / 0.99 °C, GFS none needed). Checked cross-fitted on nights the model predicted ≤ 4 °C: 90 % range coverage 78 → 92 % (IFS) and 69 → 87 % (ICON), and the forecast P(≤ 4 °C) moves towards the observed frequency.
- **Fatehpur's own offset is −2.9 ± 0.4 °C** beyond the regional mean (15 mornings, winter 2025-26, never used in the station fit). With it, v2 scores CRPS 0.85 for IFS on those mornings (leave-one-spell-out), against 2.29 without.

### Where the calibration applies
Within **25 km of Fatehpur (27.99 N, 74.95 E)** the Fatehpur offset is added and its uncertainty (±0.4 °C) kept in σ. Elsewhere the regional mean of the 23 stations is used and σ widened by τ (≈ 1.0 °C), because the local offset is unknown. Outside Nov–Feb (not fitted) no shift is applied and σ is wide. The values used are printed in every output (`params.bias`, `params.sigma` for the deterministic forecast; version 2.1.0).

### Learning each field from farmers' replies (`model/tools/checkin_feedback.py`)
The 25 km site radius and τ treat every field near Fatehpur as the station. A field in a hollow can be colder. The morning check-in (`docs/alerts.md`) asks "did you see frost?" every morning; the tool joins each reply to that night's live run and fits the field's own offset d: frost seen with probability Φ((0 − (canopy minimum + d)) / s), prior d ~ N(0, τ²), exact posterior on a grid. Nights the farmer irrigated, sprayed or smoked are left out (the action changes the canopy), and so are "unsure" answers. With ≥ 8 judged nights the offset can be written to the field record (`frostOffsetC`, `frostOffsetSdC`, `frostOffsetNights`, `contracts/dynamodb.md`). The model then adds it to the shift and uses its sd in place of the place uncertainty. Offsets beyond ±6 °C are ignored as data problems. The same report gives reliability of the night frost probability on judged nights and the frost-seen rate after irrigating versus doing nothing. On synthetic fields (true offsets −2 and +1.5 °C, 34 judged nights each) it recovers −1.6 and +1.8 °C. Caveat: dry ("black") frost kills flowers without the white layer farmers look for, so a "no" can be wrong.

## 8. Parameters v2.1.0

| Parameter | Value | Status |
|---|---|---|
| dTmax | 4.0 °C | literature estimate (canopy 2–4 °C below screen on clear calm nights) |
| w0 | 3.0 m/s | literature estimate |
| soilBlend α | 0.3 | estimate |
| **bias** | **per night**, e.g. −2.6 °C on 24–25 Jan 2026 at Fatehpur | **fitted** (§7b), `correction_v2.json` |
| **sigma** | **per night**, e.g. 1.9 °C at Fatehpur | **fitted** (§7b), + 0.5 °C for the canopy estimate |

v1.0.0 (bias −3.6, σ 1.8, Fatehpur only) stays in `config.DEFAULT` and is used only when `params` are passed explicitly.

## 9. Limits (stated honestly)

- **Fatehpur's own record is small.** 15 mornings, and newspapers report Fatehpur mostly when it's the coldest place, so its offset (−2.9 °C) may be a little too cold for an ordinary night.
- **Lead time rests on 1–3 winters.** The day-ahead adjustment uses 2,412 IFS, 2,680 ICON and 5,934 GFS station-nights; IFS is the open-data ecmwf_ifs025 run standing in for Paala's IFS (no day-ahead archive of the latter), and its low cloud (and, before winter 2024-25, its dew point) comes from the day-0 run.
- **Fatehpur still reads warm at lead time** (IFS mean error +1.0 °C on its 16 mornings). Those mornings were reported because they were cold, which makes any honest model look too warm; the fair test (nights predicted cold, §7b) shows no such bias.
- **Ensemble members are assumed to share the bias of the deterministic ICON / GFS** (no open ensemble archive to check). Each member gets its own system's correction when the ingest tags it (`ensemble.family`); an untagged ensemble gets the 40 : 31 weighted mix.
- **The observation is uncertain too.** Fatehpur has more than one thermometer. On 25 Jan, IMD's bulletin said −2.7 °C and the Met Centre report via PTI said 0.7 °C. The research station (ARS Fatehpur) reported −3.4 °C on 11 Jan, a reading IMD did not list.
- **Canopy, not leaf.** Every observation is 2 m air. ΔT can't be calibrated without a sensor in the crop.
- **The soil term isn't bias-corrected**, so a −2.6 °C shift moves the canopy by about −1.9 °C.
- **A grid square, not a field.** Open-Meteo is about 9–11 km. Frost pockets inside one field aren't resolved.
- **Crop stage** uses GDD bounds from one late-sown trial (§4); a field's real stage can differ by a week or more. GDD needs the daily history; without it the stage falls back to days after sowing.
- **ERA5** (shown as the replay "observed") is a coarse reanalysis. On 24–25 Jan it gave +4.9 °C where IMD measured −2.7 °C, so it's never used to calibrate.
- **Irrigation timing** is a rule of thumb, not a field-tested lead time.

## 10. Sources

- Open-Meteo forecast, ensemble, historical-forecast and archive APIs: [open-meteo.com](https://open-meteo.com/) (data CC BY 4.0)
- NOAA Integrated Surface Database (global hourly), via AWS Open Data: [registry.opendata.aws/noaa-isd](https://registry.opendata.aws/noaa-isd/). Exchanged under WMO Resolution 40: fine for research and calibration, check terms before redistributing the raw data commercially.
- Richardson, D.S. (2000), "Skill and relative economic value of the ECMWF ensemble prediction system", *Quarterly Journal of the Royal Meteorological Society* 126: 649–667
- Kumari, V., Yogi, V., Yogi, R.K. & Kumar S., A. (2024), "A comparative economics of mustard crop in sprinkler and canal irrigation systems in Bikaner district of Rajasthan", *Journal of Oilseed Brassica* 15(2): 309–312: [epubs.icar.org.in](https://epubs.icar.org.in/index.php/JOB/article/view/156817)
- MSP for Rabi crops, marketing season 2026-27, PIB: [pib.gov.in](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2173566)
- Rajasthan mustard yield 2024-25 (iGrain India estimate): [informistmedia.com](https://informistmedia.com/CommodityWire/27542/india-s-mustard-output-for-2024-25-seen-at-11-13-mln-tn-says-igrain-india)
- Frost loss reports: [Tribune, Mahendragarh 2023](https://www.tribuneindia.com/news/haryana/frost-damages-90-mustard-in-mahendragarh-471990) · [Down To Earth, Rajasthan 2023](https://www.downtoearth.org.in/news/agriculture/rain-frost-damage-acres-of-mustard-crop-sown-this-rabi-season-87375)
- Gneiting, T., Raftery, A.E., Westveld, A.H. & Goldman, T. (2005), "Calibrated probabilistic forecasting using ensemble model output statistics and minimum CRPS estimation", *Monthly Weather Review* 133: 1098–1118
- IMD press releases: [25 Jan 2026](https://internal.imd.gov.in/press_release/20260125_pr_4683.pdf) · [29 Jan 2026](https://internal.imd.gov.in/press_release/20260129_pr_4694.pdf)
- PTI reports, one link per row: `fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv`
- Singh, M.P., Lallu & Singh, N.B. (2014), "Thermal requirement of indian mustard (Brassica juncea) at different phonological stages under late sown condition", *Indian J Plant Physiol* 19(3): 238–243, doi:10.1007/s40502-014-0072-0: [PMC4164837](https://pmc.ncbi.nlm.nih.gov/articles/PMC4164837/)
- Snyder, R.L. & de Melo-Abreu, J.P. (2005), *Frost Protection: fundamentals, practice and economics*, Vol. 1, FAO: [fao.org/4/y7223e](https://www.fao.org/4/y7223e/y7223e00.htm)
