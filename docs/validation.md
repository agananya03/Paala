# Does calibration help on cold nights?

Each row compares a day-ahead forecast with the recorded station minimum. A cold night means **≤4 °C at the station**. A hit is a warning on a cold night. A false alarm is a warning on a warmer night. MAE is the average absolute temperature error.

**Raw** and **Corrected** both warn at 4 °C. **Probability** uses the same corrected temperature and warns at a 20% chance of crossing 4 °C. This separates the effect of calibration from the cost of issuing more warnings.

Each winter uses M3w fitted to prior winters only. Missing day-ahead weather inputs use prior training averages. Station coverage varies. Families overlap, so never add their counts. The comparison covers the base correction before lead adjustments, ensemble blending, crop stage and canopy modelling. It cannot establish crop damage, field frost accuracy or savings.

## IFS

| Winter | Rule | Nights | MAE °C ↓ | Hits | Misses | False alarms | Correct quiet nights |
|---|---|---:|---:|---:|---:|---:|---:|
| 2023–24 | Raw | 466 | 1.62 | 0 | 6 | 0 | 460 |
| 2023–24 | Corrected | 466 | 1.39 | 1 | 5 | 1 | 459 |
| 2023–24 | Probability | 466 | 1.39 | 3 | 3 | 13 | 447 |
| 2024–25 | Raw | 1946 | 1.52 | 1 | 53 | 0 | 1892 |
| 2024–25 | Corrected | 1946 | 1.41 | 20 | 34 | 13 | 1879 |
| 2024–25 | Probability | 1946 | 1.41 | 36 | 18 | 68 | 1824 |
| **All** | Raw | 2412 | 1.54 | 1 | 59 | 0 | 2352 |
| **All** | Corrected | 2412 | 1.40 | 21 | 39 | 14 | 2338 |
| **All** | Probability | 2412 | 1.40 | 39 | 21 | 81 | 2271 |

## GFS

| Winter | Rule | Nights | MAE °C ↓ | Hits | Misses | False alarms | Correct quiet nights |
|---|---|---:|---:|---:|---:|---:|---:|
| 2022–23 | Raw | 2274 | 3.85 | 8 | 155 | 4 | 2107 |
| 2022–23 | Corrected | 2274 | 1.74 | 79 | 84 | 43 | 2068 |
| 2022–23 | Probability | 2274 | 1.74 | 124 | 39 | 166 | 1945 |
| 2023–24 | Raw | 1714 | 3.33 | 0 | 29 | 0 | 1685 |
| 2023–24 | Corrected | 1714 | 1.48 | 5 | 24 | 9 | 1676 |
| 2023–24 | Probability | 1714 | 1.48 | 18 | 11 | 65 | 1620 |
| 2024–25 | Raw | 1946 | 3.21 | 0 | 54 | 0 | 1892 |
| 2024–25 | Corrected | 1946 | 1.38 | 13 | 41 | 2 | 1890 |
| 2024–25 | Probability | 1946 | 1.38 | 26 | 28 | 34 | 1858 |
| **All** | Raw | 5934 | 3.49 | 8 | 238 | 4 | 5684 |
| **All** | Corrected | 5934 | 1.55 | 97 | 149 | 54 | 5634 |
| **All** | Probability | 5934 | 1.55 | 168 | 78 | 265 | 5423 |

## ICON

| Winter | Rule | Nights | MAE °C ↓ | Hits | Misses | False alarms | Correct quiet nights |
|---|---|---:|---:|---:|---:|---:|---:|
| 2023–24 | Raw | 734 | 1.89 | 0 | 24 | 0 | 710 |
| 2023–24 | Corrected | 734 | 1.45 | 3 | 21 | 6 | 704 |
| 2023–24 | Probability | 734 | 1.45 | 13 | 11 | 25 | 685 |
| 2024–25 | Raw | 1946 | 1.57 | 2 | 52 | 1 | 1891 |
| 2024–25 | Corrected | 1946 | 1.51 | 26 | 28 | 25 | 1867 |
| 2024–25 | Probability | 1946 | 1.51 | 36 | 18 | 89 | 1803 |
| **All** | Raw | 2680 | 1.66 | 2 | 76 | 1 | 2601 |
| **All** | Corrected | 2680 | 1.49 | 29 | 49 | 31 | 2571 |
| **All** | Probability | 2680 | 1.49 | 49 | 29 | 114 | 2488 |

## Can a second forecast cut false alarms?

Only station-nights with all three families enter this trial. We average their base probabilities and warn from 20%. Two alternatives use earlier winters to choose family weights or require a second forecast above a minimum probability. Both must retain all earlier hits. The first matched winter trains the rules. This experiment changes no deployed thresholds.

| Test winter | Rule | Nights | Hits | Misses | False alarms |
|---|---|---:|---:|---:|---:|
| 2024–25 | Equal average | 1946 | 37 | 17 | 58 |
| 2024–25 | Weighted 50%/20%/30% | 1946 | 38 | 16 | 62 |
| 2024–25 | Second ≥0% | 1946 | 37 | 17 | 58 |

## Reproduce offline

From the repository root with Python and NumPy installed, run `python model/tools/judge_report.py`. This regenerates this report and the README chart.

See the [station and forecast data](../fixtures/obs_station_pairs_nw_india.csv) for provenance and availability, [fold construction](../model/tools/winter_backtest.py) for training splits and [model notes](model.md) for assumptions.
