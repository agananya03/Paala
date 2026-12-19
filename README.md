# Paala (पाला)

A field-level frost forecast for rabi farmers. The district bulletin says frost is *possible* this week. Paala tells one farmer, Rameshwar near Fatehpur, at 5 PM: **the flowering mustard in this field drops below 0 °C at 4 AM tonight, so start light irrigation before 10 PM**, as a Hindi voice note on Telegram.

Built for the WeMakeDevs × AWS Winter Hacks (Dec 2026) by team Polar bear.

> Paala is **not** an IMD warning and not an insurance assessment. Canopy temperature is an estimate. Only the forecast correction is measured, at Fatehpur (Sikar). Details and limits: [docs/model.md](docs/model.md).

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
