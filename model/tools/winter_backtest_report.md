# Rolling winter validation

Run `python model/tools/winter_backtest.py` offline. Pass `--cache PATH` to rebuild the two forecast supplements. The tool does not change runtime coefficients.

Each row scores one family on matched nights. Families overlap. Day 1 means tonight. The event is station minimum ≤4 °C and a warning requires probability ≥0.20. Lower Brier and CRPS scores are better. This does not evaluate crop damage.

**Base** fits M3w to earlier winters only. Missing forecast covariates use earlier training means. **Rolling** also fits lead adjustments to earlier out-of-winter residuals, requiring at least 300 per family and horizon. No rolling row means insufficient history. **Shipped** applies the existing lead table to that same base, only after its calibration period. The comparison isolates lead adjustments, not the full live ensemble.

**Selected** scales only the rolling temperature shift by 0, 0.5 or 1 for each family and day. Earlier rolling predictions must cover at least 300 observations and one event. Keep only choices with no more misses, false alarms or total squared probability error than the full shift. Minimize those three in that order, retaining the full shift on ties. Only changes are printed. Held-out sites and the target winter never enter selection.

Through 2024–25 the observations are the checked-in station minima. The 2025–26 rows are a **separate proxy** for five stations using [NOAA GHCN-Daily](https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt) quality-unflagged H minima from hourly readings, dated to the following morning. Hourly samples may miss colder intervals and the daily boundary may differ. These rows never train a model. Forecasts from [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## All available stations

| Winter | Day | Family | Adjustment | Nights | Hits | Misses | False alarms | Brier | CRPS °C |
|---|---:|---|---|---:|---:|---:|---:|---:|---:|
| 2022–23 | 1 | gfs | base | 2274 | 124 | 39 | 166 | 0.04160 | 1.2258 |
| 2022–23 | 2 | gfs | base | 2274 | 119 | 44 | 139 | 0.04090 | 1.2473 |
| 2022–23 | 3 | gfs | base | 2274 | 115 | 48 | 126 | 0.04169 | 1.2757 |
| 2023–24 | 1 | ifs | base | 466 | 3 | 3 | 13 | 0.01094 | 1.0030 |
| 2023–24 | 1 | gfs | base | 1714 | 18 | 11 | 65 | 0.01531 | 1.0495 |
| 2023–24 | 1 | gfs | rolling | 1714 | 22 | 7 | 97 | 0.01750 | 1.0901 |
| 2023–24 | 1 | icon | base | 734 | 13 | 11 | 25 | 0.02801 | 1.0198 |
| 2023–24 | 2 | ifs | base | 447 | 4 | 2 | 12 | 0.01014 | 1.0228 |
| 2023–24 | 2 | gfs | base | 1700 | 10 | 16 | 42 | 0.01437 | 1.0914 |
| 2023–24 | 2 | gfs | rolling | 1700 | 15 | 11 | 86 | 0.01680 | 1.1277 |
| 2023–24 | 2 | icon | base | 720 | 5 | 16 | 28 | 0.02761 | 1.1081 |
| 2023–24 | 3 | ifs | base | 427 | 4 | 2 | 15 | 0.01249 | 1.1301 |
| 2023–24 | 3 | gfs | base | 1682 | 7 | 14 | 42 | 0.01246 | 1.1297 |
| 2023–24 | 3 | gfs | rolling | 1682 | 12 | 9 | 86 | 0.01552 | 1.1597 |
| 2023–24 | 3 | icon | base | 702 | 2 | 14 | 25 | 0.02407 | 1.2379 |
| 2024–25 | 1 | ifs | base | 1946 | 36 | 18 | 68 | 0.01906 | 1.0048 |
| 2024–25 | 1 | ifs | rolling | 1946 | 31 | 23 | 42 | 0.01852 | 0.9910 |
| 2024–25 | 1 | gfs | base | 1946 | 26 | 28 | 34 | 0.01921 | 0.9812 |
| 2024–25 | 1 | gfs | rolling | 1946 | 26 | 28 | 46 | 0.01929 | 0.9881 |
| 2024–25 | 1 | icon | base | 1946 | 36 | 18 | 89 | 0.02112 | 1.0803 |
| 2024–25 | 1 | icon | rolling | 1946 | 36 | 18 | 82 | 0.01981 | 1.0124 |
| 2024–25 | 2 | ifs | base | 1946 | 36 | 18 | 64 | 0.01999 | 1.0648 |
| 2024–25 | 2 | ifs | rolling | 1946 | 28 | 26 | 36 | 0.01907 | 1.0442 |
| 2024–25 | 2 | gfs | base | 1946 | 22 | 32 | 23 | 0.01892 | 0.9950 |
| 2024–25 | 2 | gfs | rolling | 1946 | 28 | 26 | 48 | 0.01898 | 1.0063 |
| 2024–25 | 2 | icon | base | 1946 | 37 | 17 | 102 | 0.02264 | 1.2024 |
| 2024–25 | 2 | icon | rolling | 1946 | 36 | 18 | 101 | 0.02125 | 1.0962 |
| 2024–25 | 3 | ifs | base | 1946 | 37 | 17 | 90 | 0.02147 | 1.1205 |
| 2024–25 | 3 | ifs | rolling | 1946 | 30 | 24 | 58 | 0.01953 | 1.0666 |
| 2024–25 | 3 | gfs | base | 1946 | 24 | 30 | 26 | 0.01924 | 1.0085 |
| 2024–25 | 3 | gfs | rolling | 1946 | 31 | 23 | 59 | 0.01931 | 1.0161 |
| 2024–25 | 3 | icon | base | 1946 | 43 | 11 | 130 | 0.02435 | 1.2983 |
| 2024–25 | 3 | icon | rolling | 1946 | 43 | 11 | 126 | 0.02150 | 1.1348 |
| 2025–26 | 1 | ifs | base | 600 | 8 | 0 | 34 | 0.02116 | 1.6030 |
| 2025–26 | 1 | ifs | shipped | 600 | 8 | 0 | 28 | 0.01747 | 1.3995 |
| 2025–26 | 1 | ifs | rolling | 600 | 8 | 0 | 28 | 0.01760 | 1.4080 |
| 2025–26 | 1 | gfs | base | 600 | 4 | 4 | 34 | 0.02237 | 1.3052 |
| 2025–26 | 1 | gfs | shipped | 600 | 4 | 4 | 34 | 0.02204 | 1.2917 |
| 2025–26 | 1 | gfs | rolling | 600 | 4 | 4 | 35 | 0.02241 | 1.3058 |
| 2025–26 | 1 | icon | base | 600 | 7 | 1 | 25 | 0.01231 | 1.5301 |
| 2025–26 | 1 | icon | shipped | 600 | 7 | 1 | 14 | 0.01069 | 1.2112 |
| 2025–26 | 1 | icon | rolling | 600 | 6 | 2 | 13 | 0.01053 | 1.2014 |
| 2025–26 | 2 | ifs | base | 600 | 8 | 0 | 35 | 0.02295 | 1.6871 |
| 2025–26 | 2 | ifs | shipped | 600 | 8 | 0 | 36 | 0.02030 | 1.5013 |
| 2025–26 | 2 | ifs | rolling | 600 | 8 | 0 | 33 | 0.01887 | 1.4435 |
| 2025–26 | 2 | gfs | base | 600 | 3 | 5 | 30 | 0.02179 | 1.2469 |
| 2025–26 | 2 | gfs | shipped | 600 | 3 | 5 | 34 | 0.02229 | 1.2685 |
| 2025–26 | 2 | gfs | rolling | 600 | 5 | 3 | 35 | 0.02359 | 1.3235 |
| 2025–26 | 2 | icon | base | 600 | 5 | 3 | 23 | 0.01601 | 1.6465 |
| 2025–26 | 2 | icon | shipped | 600 | 5 | 3 | 16 | 0.01357 | 1.2692 |
| 2025–26 | 2 | icon | rolling | 600 | 5 | 3 | 15 | 0.01335 | 1.2326 |
| 2025–26 | 3 | ifs | base | 600 | 8 | 0 | 41 | 0.02357 | 1.7424 |
| 2025–26 | 3 | ifs | shipped | 600 | 8 | 0 | 40 | 0.01938 | 1.4629 |
| 2025–26 | 3 | ifs | rolling | 600 | 8 | 0 | 35 | 0.01841 | 1.4287 |
| 2025–26 | 3 | gfs | base | 600 | 4 | 4 | 26 | 0.02123 | 1.1877 |
| 2025–26 | 3 | gfs | shipped | 600 | 4 | 4 | 29 | 0.02234 | 1.2359 |
| 2025–26 | 3 | gfs | rolling | 600 | 5 | 3 | 32 | 0.02368 | 1.2962 |
| 2025–26 | 3 | icon | base | 600 | 5 | 3 | 17 | 0.01584 | 1.6958 |
| 2025–26 | 3 | icon | shipped | 600 | 4 | 4 | 11 | 0.01335 | 1.2602 |
| 2025–26 | 3 | icon | rolling | 600 | 4 | 4 | 11 | 0.01309 | 1.2116 |

### Matched family comparison

All methods use full rolling corrections on complete station-nights. Weights are in IFS/GFS/ICON order. For each horizon, search positive weights in 10% steps on earlier winters, excluding held-out stations. Require 300 nights, preserve every equal-average hit and minimize false alarms. Break ties by Brier score then proximity to equal weights. Keep equal weights without a strict false-alarm reduction. The first matched winter provides training only for the weighted method. The hourly proxy never trains it. A separate check keeps the equal probability and requires the second-highest family to meet a floor. Choose the highest of 5%, 10%, 15%, 20% removing earlier false alarms without losing earlier hits, otherwise 0%. Only warnings change, so Brier stays the same.

| Winter | Day | Method | Nights | Hits | Misses | False alarms | Brier |
|---|---:|---|---:|---:|---:|---:|---:|
| 2024–25 | 1 | IFS | 1946 | 31 | 23 | 42 | 0.01852 |
| 2024–25 | 1 | Equal average | 1946 | 37 | 17 | 53 | 0.01642 |
| 2024–25 | 2 | IFS | 1946 | 28 | 26 | 36 | 0.01907 |
| 2024–25 | 2 | Equal average | 1946 | 39 | 15 | 49 | 0.01679 |
| 2024–25 | 3 | IFS | 1946 | 30 | 24 | 58 | 0.01953 |
| 2024–25 | 3 | Equal average | 1946 | 45 | 9 | 70 | 0.01722 |
| 2025–26 | 1 | IFS | 600 | 8 | 0 | 28 | 0.01760 |
| 2025–26 | 1 | Equal average | 600 | 8 | 0 | 32 | 0.01375 |
| 2025–26 | 1 | Weighted 30%/40%/30% | 600 | 8 | 0 | 33 | 0.01431 |
| 2025–26 | 1 | Second ≥10% | 600 | 8 | 0 | 30 | 0.01375 |
| 2025–26 | 2 | IFS | 600 | 8 | 0 | 33 | 0.01887 |
| 2025–26 | 2 | Equal average | 600 | 6 | 2 | 29 | 0.01541 |
| 2025–26 | 2 | Weighted 40%/30%/30% | 600 | 6 | 2 | 33 | 0.01548 |
| 2025–26 | 2 | Second ≥0% | 600 | 6 | 2 | 29 | 0.01541 |
| 2025–26 | 3 | IFS | 600 | 8 | 0 | 35 | 0.01841 |
| 2025–26 | 3 | Equal average | 600 | 5 | 3 | 31 | 0.01514 |
| 2025–26 | 3 | Weighted 30%/40%/30% | 600 | 5 | 3 | 31 | 0.01565 |
| 2025–26 | 3 | Second ≥10% | 600 | 5 | 3 | 27 | 0.01514 |

## Sikar and Churu excluded from both fitting stages

Only Churu has observations here for 2025–26.

| Winter | Day | Family | Adjustment | Nights | Hits | Misses | False alarms | Brier | CRPS °C |
|---|---:|---|---|---:|---:|---:|---:|---:|---:|
| 2022–23 | 1 | gfs | base | 230 | 23 | 24 | 5 | 0.12209 | 2.6107 |
| 2022–23 | 2 | gfs | base | 230 | 24 | 23 | 4 | 0.12933 | 2.7251 |
| 2022–23 | 3 | gfs | base | 230 | 19 | 28 | 3 | 0.13806 | 2.8203 |
| 2023–24 | 1 | ifs | base | 44 | 0 | 3 | 0 | 0.06582 | 1.1920 |
| 2023–24 | 1 | gfs | base | 165 | 2 | 7 | 0 | 0.04436 | 1.5871 |
| 2023–24 | 1 | gfs | rolling | 165 | 2 | 7 | 1 | 0.04274 | 1.4512 |
| 2023–24 | 1 | icon | base | 71 | 0 | 6 | 0 | 0.07958 | 1.4643 |
| 2023–24 | 2 | ifs | base | 42 | 0 | 3 | 0 | 0.06369 | 1.1426 |
| 2023–24 | 2 | gfs | base | 164 | 1 | 7 | 0 | 0.04124 | 1.8171 |
| 2023–24 | 2 | gfs | rolling | 164 | 2 | 6 | 2 | 0.03954 | 1.5816 |
| 2023–24 | 2 | icon | base | 70 | 0 | 5 | 0 | 0.06744 | 1.3584 |
| 2023–24 | 3 | ifs | base | 40 | 0 | 3 | 0 | 0.06672 | 1.3429 |
| 2023–24 | 3 | gfs | base | 162 | 1 | 6 | 0 | 0.03591 | 1.9242 |
| 2023–24 | 3 | gfs | rolling | 162 | 2 | 5 | 1 | 0.03432 | 1.6426 |
| 2023–24 | 3 | icon | base | 68 | 0 | 4 | 0 | 0.05701 | 1.5148 |
| 2024–25 | 1 | ifs | base | 200 | 8 | 15 | 4 | 0.07962 | 1.2011 |
| 2024–25 | 1 | ifs | rolling | 200 | 7 | 16 | 2 | 0.08406 | 1.3602 |
| 2024–25 | 1 | gfs | base | 200 | 4 | 19 | 2 | 0.09097 | 1.6129 |
| 2024–25 | 1 | gfs | rolling | 200 | 8 | 15 | 2 | 0.08855 | 1.5547 |
| 2024–25 | 1 | icon | base | 200 | 9 | 14 | 1 | 0.07697 | 1.2361 |
| 2024–25 | 1 | icon | rolling | 200 | 9 | 14 | 1 | 0.07703 | 1.2889 |
| 2024–25 | 2 | ifs | base | 200 | 8 | 15 | 4 | 0.07897 | 1.2577 |
| 2024–25 | 2 | ifs | rolling | 200 | 8 | 15 | 1 | 0.08503 | 1.4677 |
| 2024–25 | 2 | gfs | base | 200 | 6 | 17 | 1 | 0.09071 | 1.7377 |
| 2024–25 | 2 | gfs | rolling | 200 | 9 | 14 | 2 | 0.08516 | 1.5722 |
| 2024–25 | 2 | icon | base | 200 | 9 | 14 | 2 | 0.07858 | 1.2324 |
| 2024–25 | 2 | icon | rolling | 200 | 9 | 14 | 2 | 0.07776 | 1.2794 |
| 2024–25 | 3 | ifs | base | 200 | 7 | 16 | 3 | 0.08075 | 1.2268 |
| 2024–25 | 3 | ifs | rolling | 200 | 6 | 17 | 3 | 0.08639 | 1.4098 |
| 2024–25 | 3 | gfs | base | 200 | 2 | 21 | 0 | 0.09561 | 1.8282 |
| 2024–25 | 3 | gfs | rolling | 200 | 7 | 16 | 1 | 0.08812 | 1.5950 |
| 2024–25 | 3 | gfs | selected ×0.5 | 200 | 6 | 17 | 0 | 0.09108 | 1.6980 |
| 2024–25 | 3 | icon | base | 200 | 10 | 13 | 2 | 0.07539 | 1.2187 |
| 2024–25 | 3 | icon | rolling | 200 | 10 | 13 | 2 | 0.07524 | 1.3002 |
| 2025–26 | 1 | ifs | base | 120 | 2 | 0 | 7 | 0.01625 | 1.2702 |
| 2025–26 | 1 | ifs | rolling | 120 | 2 | 0 | 7 | 0.01475 | 1.1588 |
| 2025–26 | 1 | gfs | base | 120 | 2 | 0 | 4 | 0.00825 | 0.9972 |
| 2025–26 | 1 | gfs | rolling | 120 | 2 | 0 | 4 | 0.00836 | 0.9837 |
| 2025–26 | 1 | icon | base | 120 | 1 | 1 | 1 | 0.01393 | 1.0239 |
| 2025–26 | 1 | icon | rolling | 120 | 0 | 2 | 0 | 0.01421 | 0.9809 |
| 2025–26 | 2 | ifs | base | 120 | 2 | 0 | 6 | 0.02195 | 1.3443 |
| 2025–26 | 2 | ifs | rolling | 120 | 2 | 0 | 5 | 0.01884 | 1.1915 |
| 2025–26 | 2 | gfs | base | 120 | 1 | 1 | 2 | 0.01290 | 1.0228 |
| 2025–26 | 2 | gfs | rolling | 120 | 2 | 0 | 4 | 0.01300 | 0.9564 |
| 2025–26 | 2 | icon | base | 120 | 0 | 2 | 3 | 0.01620 | 1.0691 |
| 2025–26 | 2 | icon | rolling | 120 | 0 | 2 | 2 | 0.01553 | 1.0158 |
| 2025–26 | 3 | ifs | base | 120 | 2 | 0 | 7 | 0.02247 | 1.4704 |
| 2025–26 | 3 | ifs | rolling | 120 | 2 | 0 | 6 | 0.01797 | 1.2606 |
| 2025–26 | 3 | gfs | base | 120 | 1 | 1 | 2 | 0.01487 | 1.1088 |
| 2025–26 | 3 | gfs | rolling | 120 | 2 | 0 | 3 | 0.01462 | 0.9909 |
| 2025–26 | 3 | icon | base | 120 | 1 | 1 | 2 | 0.01188 | 1.0616 |
| 2025–26 | 3 | icon | rolling | 120 | 1 | 1 | 1 | 0.01262 | 1.0051 |

### Matched family comparison

All methods use full rolling corrections on complete station-nights. Weights are in IFS/GFS/ICON order. For each horizon, search positive weights in 10% steps on earlier winters, excluding held-out stations. Require 300 nights, preserve every equal-average hit and minimize false alarms. Break ties by Brier score then proximity to equal weights. Keep equal weights without a strict false-alarm reduction. The first matched winter provides training only for the weighted method. The hourly proxy never trains it. A separate check keeps the equal probability and requires the second-highest family to meet a floor. Choose the highest of 5%, 10%, 15%, 20% removing earlier false alarms without losing earlier hits, otherwise 0%. Only warnings change, so Brier stays the same.

| Winter | Day | Method | Nights | Hits | Misses | False alarms | Brier |
|---|---:|---|---:|---:|---:|---:|---:|
| 2024–25 | 1 | IFS | 200 | 7 | 16 | 2 | 0.08406 |
| 2024–25 | 1 | Equal average | 200 | 9 | 14 | 0 | 0.08082 |
| 2024–25 | 2 | IFS | 200 | 8 | 15 | 1 | 0.08503 |
| 2024–25 | 2 | Equal average | 200 | 10 | 13 | 0 | 0.07987 |
| 2024–25 | 3 | IFS | 200 | 6 | 17 | 3 | 0.08639 |
| 2024–25 | 3 | Equal average | 200 | 11 | 12 | 1 | 0.08128 |
| 2025–26 | 1 | IFS | 120 | 2 | 0 | 7 | 0.01475 |
| 2025–26 | 1 | Equal average | 120 | 2 | 0 | 3 | 0.00958 |
| 2025–26 | 1 | Weighted 50%/20%/30% | 120 | 2 | 0 | 5 | 0.01024 |
| 2025–26 | 1 | Second ≥10% | 120 | 2 | 0 | 3 | 0.00958 |
| 2025–26 | 2 | IFS | 120 | 2 | 0 | 5 | 0.01884 |
| 2025–26 | 2 | Equal average | 120 | 2 | 0 | 4 | 0.01309 |
| 2025–26 | 2 | Weighted 40%/30%/30% | 120 | 2 | 0 | 4 | 0.01327 |
| 2025–26 | 2 | Second ≥0% | 120 | 2 | 0 | 4 | 0.01309 |
| 2025–26 | 3 | IFS | 120 | 2 | 0 | 6 | 0.01797 |
| 2025–26 | 3 | Equal average | 120 | 2 | 0 | 4 | 0.01254 |
| 2025–26 | 3 | Weighted 40%/30%/30% | 120 | 2 | 0 | 4 | 0.01269 |
| 2025–26 | 3 | Second ≥10% | 120 | 2 | 0 | 4 | 0.01254 |
