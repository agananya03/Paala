# Paala (पाला)

Paala helps mustard farmers decide whether to act before a cold night. It estimates temperature near the crop, weighs the crop’s growth stage and checks when the irrigation pump has power. Farmers can read or hear the advice in Hindi or English.

Built for the WeMakeDevs × AWS Winter Hacks (Dec 2026) by team Polar bear.

[Architecture and monthly cost estimates](docs/operations.md) · [Deployment checks](docs/readiness.md)

## Try the January replay

On the running site, open `/judges#simulate` to try 12 scenarios without an account. Change pump hours, sowing date or weather, compare air and crop temperatures, and preview a Hindi warning. The cost calculator uses editable assumptions.

**Fatehpur, 24–25 January 2026** · Flowering mustard · Pump available from 18:00 to 23:00 IST

In this historical example, Paala estimates a **47% chance of frost** and a canopy minimum of **0.2 °C around 06:00**. Its medium-risk recommendation is to begin light irrigation before **22:00**. The minimum is an estimate with uncertainty, so frost remains possible even when the central estimate is above zero.

[See the model output](alerts/functions/notify/chat_demo.json) · [Follow the demo](docs/judge-demo.md) · [Inspect the model](docs/model.md)

Reproduce the example from the repo root with Python and NumPy. No AWS account or network is needed once dependencies are installed.

```sh
python -m model.paala_model.run fixtures/ingest_output_replay_2026-01-24.json --field fixtures/field_replay_2026-01-24.json
```

## What did we measure?

![Average absolute station temperature error in °C, raw versus corrected. IFS 1.54 to 1.40, GFS 3.49 to 1.55, ICON 1.66 to 1.49.](docs/validation.svg)

We tested each winter using earlier winters for training. GFS has the longest test coverage, spanning 2022–23 to 2024–25. Of **5,934 station-nights**, 246 reached 4 °C or colder.

| GFS warning rule | Cold nights caught | Missed | False alarms |
|---|---:|---:|---:|
| Raw minimum ≤4 °C | 8 | 238 | 4 |
| Corrected minimum ≤4 °C | 97 | 149 | 54 |
| Corrected probability ≥20% | 168 | 78 | 265 |

At the same temperature threshold, correction caught 89 additional cold nights at the cost of 50 more false alarms. The probability rule caught more, but 265 of its 433 warnings were false alarms. That matters when acting costs water or electricity.

**Limits** · This tests the base forecast correction against station air temperatures. Field frost, crop damage and yield saved remain unverified. Paala is advisory and does not replace IMD warnings.

[Full results by winter, including IFS and ICON](docs/validation.md) · [Reproduce the benchmark](model/tools/judge_report.py)

## Data sources and credits

| What | Source | Licence / terms |
|---|---|---|
| Hourly forecast, 71-member ensemble, historical forecast | [Open-Meteo](https://open-meteo.com/), from DWD ICON / ICON-EPS and NOAA GFS / GEFS | **Weather data by [Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)** |
| ERA5 reanalysis (replay "observed" reference) | Copernicus Climate Change Service, via the Open-Meteo archive API | Contains modified Copernicus Climate Change Service information, CC BY 4.0 |
| Observed minimum temperatures at Fatehpur, Dec 2025 – Jan 2026 (calibration only) | India Meteorological Department press releases and bulletins; PTI reports citing the Meteorological Centre Jaipur | Facts cited with a link per reading in [`fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv`](fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv). Not an IMD data product |
| Map tiles | [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | ODbL |
| Mustard growth stages (GDD) | Singh, Lallu & Singh (2014), *Indian J Plant Physiol* 19(3): 238–243, [PMC4164837](https://pmc.ncbi.nlm.nih.gov/articles/PMC4164837/) | cited |
| Frost and irrigation background | Snyder & de Melo-Abreu (2005), *Frost Protection*, [FAO](https://www.fao.org/4/y7223e/y7223e00.htm) | cited |

Open-Meteo's free API is for non-commercial use (up to 10,000 calls/day). Any commercial deployment would need an Open-Meteo API plan.
