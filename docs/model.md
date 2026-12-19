# Paala frost model (P1)

Paala estimates how cold a **flowering mustard canopy** gets tonight, hour by hour, for one field, and turns that into a plain instruction: *start light irrigation before HH:MM*, or nothing.

Code: `model/paala_model/` (pure numpy, no I/O) · Lambda: `model/handler.py` · data in: `infra/functions/ingest/` · calibration: `model/notebooks/backtest.ipynb` · parameters: `model/paala_model/config.py` (v1.0.0).

> **What Paala is not.** It is not an IMD warning, not an insurance assessment, and not a measurement. The canopy temperature is an **estimate**. Only the forecast bias and spread are **measured**, at one place (Fatehpur). Paala gives no advice on data more than 6 h old.

---

## 1. Inputs

The ingest Lambda (Open-Meteo, CC BY 4.0) delivers hourly values for 17:00 of the night onwards: 2 m temperature, dew point, total and low cloud, 10 m wind (m/s), soil surface temperature and day/night.

| mode | Source | Uncertainty from |
|---|---|---|
| live | deterministic forecast + **71-member ensemble** (ICON-EPS 40 + GEFS 31, control runs included) | spread of the members |
| replay | **historical forecast** (first hours of each model run, "as issued") + ERA5 overnight minimum for reference | σ measured in the backtest |

The ensemble has no soil temperature, so every member uses the deterministic soil value.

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
live:    p_hour = mean over members of Φ(−T_canopy,m / 0.8)
replay:  p_hour = Φ(−T_canopy / σ)              Φ(x) = ½(1 + erf(x/√2))
```

`pFrostNight` = highest `p_hour` from 18:00 to 09:00.

## 4. Crop stage and risk

Risk = pFrostNight × stage weight. Flowering and early pods are the most frost-sensitive stages of mustard.

| Mustard stage | GDD (base 5 °C) | Days after sowing (fallback) | Weight |
|---|---|---|---|
| vegetative | < 450 | < 45 | 0.4 |
| flowering | 450–900 | 45–75 | 1.0 |
| pod | 900–1300 | 75–110 | 0.9 |
| maturity | > 1300 | > 110 | 0.3 |

The GDD bounds are approximate. A late-sown trial of 22 Indian mustard genotypes (base 5 °C, pooled over 2 seasons) found 445–595 GDD to anthesis, 544–727 to 50 % flowering and 1352–1703 to physiological maturity ([Singh, Lallu & Singh 2014, Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC4164837/)). The pod/maturity split at 1300 is our rounding below that maturity range. **In this build the stage comes from days after sowing**, because the ingest contract carries no daily temperature history to sum GDD from. Wheat has weight 0.3. Potato and chickpea have no table yet (weight 1.0, no discount).

Levels: **HIGH ≥ 0.5 · MEDIUM ≥ 0.3 · LOW ≥ 0.1 · else NONE**.
Frost onset is the first hour with p ≥ 0.3. Frost hours are the hours with T_canopy ≤ 0 °C.

## 5. Action

- **latestStart** = the earlier of 22:00 and (frost onset − 4 h), or 22:00 if there's no onset but the level is HIGH or MEDIUM.
- If the field's power window overlaps "now → latestStart": **IRRIGATE_LIGHT**, and the deadline is whichever comes first, latestStart or the end of the window.
- If power only arrives after latestStart: **IRRIGATE_LIGHT_POWER_CONFLICT**. Paala gives no chemical or other substitute advice.
- LOW → **WATCH** · NONE → **NONE**.
- Reason codes: `CLEAR_SKY` (c < 0.2), `LOW_WIND` (u < 2 m/s), `DRY_AIR` (T − Td > 4 °C), `FLOWERING`.

Why irrigation works: moist soil stores and conducts more heat, so it releases more upward through the night ([FAO, Snyder & de Melo-Abreu 2005](https://www.fao.org/4/y7223e/y7223e00.htm)). The "4 hours before onset, never after 22:00" timing is a **rule of thumb** (Indian guidance says "in the evening"). No study we found gives a lead time in hours.

Every number an alert can say is passed downstream as a pre-formatted string in `facts`, so no other component invents numbers.

## 6. Staleness

The output is **stale** (level NONE, action NONE) if it was issued more than 6 h after the data was fetched, or if any one input has more than 3 missing hours overnight. A stale forecast can look exactly like a calm, clear night, so Paala stays silent rather than guess.

---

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

![Replay 24–25 Jan](img/canopy_replay_2026-01-24.png)

**Replay of 24 → 25 Jan 2026 (IMD −2.7 °C):** canopy minimum **−0.5 °C at 06:00**, frost from 04:00, night p 0.61 → **HIGH**, *start light irrigation before 22:00*. Before calibration the same night gave +2.0 °C and no warning.

### Where the calibration applies
The bias was measured at Fatehpur, so it is applied **only within 25 km of Fatehpur (27.99 N, 74.95 E)**. Elsewhere Paala uses bias 0 and σ 2.0 (σ widened for the unknown local bias, which is an assumption, not a measurement). The parameters used are printed in every output (`params`).

## 8. Parameters v1.0.0

| Parameter | Value | Status |
|---|---|---|
| dTmax | 4.0 °C | literature estimate (canopy 2–4 °C below screen on clear calm nights) |
| w0 | 3.0 m/s | literature estimate |
| soilBlend α | 0.3 | estimate |
| **bias** | **−3.6 °C** | **measured**, Fatehpur only |
| **sigma** | **1.8 °C** | **measured**, Fatehpur only (2.0 elsewhere, assumed) |

## 9. Limits (stated honestly)

- **Small sample.** 15 nights, and newspapers report Fatehpur mostly when it's the coldest place, so the sample leans towards cold, clear nights.
- **The observation is uncertain too.** Fatehpur has more than one thermometer. On 25 Jan, IMD's bulletin said −2.7 °C and the Met Centre report via PTI said 0.7 °C. The research station (ARS Fatehpur) reported −3.4 °C on 11 Jan, a reading IMD did not list.
- **Canopy, not leaf.** Every observation is 2 m air. ΔT can't be calibrated without a sensor in the crop.
- **The soil term isn't bias-corrected**, so a −3.6 °C bias moves the canopy by about −2.5 °C.
- **A grid square, not a field.** Open-Meteo is about 9–11 km. Frost pockets inside one field aren't resolved.
- **Crop stage** comes from days after sowing, not GDD (see §4).
- **ERA5** (shown as the replay "observed") is a coarse reanalysis. On 24–25 Jan it gave +4.9 °C where IMD measured −2.7 °C, so it's never used to calibrate.
- **Irrigation timing** is a rule of thumb, not a field-tested lead time.

## 10. Sources

- Open-Meteo forecast, ensemble, historical-forecast and archive APIs: [open-meteo.com](https://open-meteo.com/) (data CC BY 4.0)
- IMD press releases: [25 Jan 2026](https://internal.imd.gov.in/press_release/20260125_pr_4683.pdf) · [29 Jan 2026](https://internal.imd.gov.in/press_release/20260129_pr_4694.pdf)
- PTI reports, one link per row: `fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv`
- Singh, M.P., Lallu & Singh, N.B. (2014), "Thermal requirement of indian mustard (Brassica juncea) at different phonological stages under late sown condition", *Indian J Plant Physiol* 19(3): 238–243, doi:10.1007/s40502-014-0072-0: [PMC4164837](https://pmc.ncbi.nlm.nih.gov/articles/PMC4164837/)
- Snyder, R.L. & de Melo-Abreu, J.P. (2005), *Frost Protection: fundamentals, practice and economics*, Vol. 1, FAO: [fao.org/4/y7223e](https://www.fao.org/4/y7223e/y7223e00.htm)
