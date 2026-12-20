"""Build a paired observation/forecast dataset for IMD stations in north-west India (winters, every night).

Observations: NOAA ISD "global hourly" CSVs on AWS (no login). The 03:00 UTC SYNOP report (08:30 IST)
carries IMD's own 24-hour extremes in the KA fields, e.g. KA2 = "240,N,+0038,1" -> minimum 3.8 C over
the 24 h ending 08:30 IST. That is the same number IMD bulletins and the press quote, so we use it
directly instead of reconstructing a minimum from two readings a day.

Forecasts: the Open-Meteo historical forecast API (the first hours of each model run, stitched), with
the same variables, timezone and units as the live ingest (infra/functions/ingest/openmeteo.py):
  fc_*        default model, no `models` parameter, as the live deterministic request. Checked on
              19 Dec 2026: for Rajasthan this is ECMWF IFS (identical to models=ecmwf_ifs).
  fc_gfs_*    models=gfs_seamless  } the two families Paala's live ensemble is built from
  fc_icon_*   models=icon_seamless } (ICON-EPS + GEFS), so their biases can be fitted separately
  era5_*      archive API with models=era5 (explicit: the archive default is IFS, not ERA5)

Pairing, for night N (Paala's night key = the evening):
  obs   = KA minimum in the 03:00 UTC report of morning N+1   (24 h ending 08:30 IST on N+1)
  fc    = min of hourly temperature_2m, 09:00 N .. 08:00 N+1 IST (the same 24 h)
  night = 18:00 N .. 09:00 N+1 (16 hours, as model/paala_model/config.py) for the predictors

Usage (standard library only):
  python model/tools/build_station_pairs.py --cache <dir outside the repo> \
      --out fixtures/obs_station_pairs_nw_india.csv --qc model/tools/station_pairs_qc.md
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import re
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path

ISD_URL = "https://noaa-global-hourly-pds.s3.amazonaws.com/{year}/{usaf}{wban}.csv"
HISTFC_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
PREVRUNS_URL = "https://previous-runs-api.open-meteo.com/v1/forecast"
HOURLY = ("temperature_2m", "dew_point_2m", "relative_humidity_2m", "cloud_cover", "cloud_cover_low",
          "wind_speed_10m", "soil_temperature_0cm", "is_day")
USER_AGENT = "paala-data-builder/1.0"
# Extra forecast families (temperature only): name -> Open-Meteo `models` value.
EXTRA_MODELS = {"gfs": "gfs_seamless", "icon": "icon_seamless"}
# First winter each archive covers in Rajasthan (checked 19 Dec 2026): IFS from Dec 2017, GFS from Nov 2021,
# ICON from mid-Nov 2022. Earlier winters are not requested for a model (saves API calls).
MODEL_FIRST_WINTER = {"default": 2017, "gfs": 2021, "icon": 2022}
# Older forecasts (previous-runs API, `<var>_previous_dayK` = the run issued ~K x 24 h earlier), to measure
# how much wider the error is at the lead times Paala uses: K = 1 is tonight at the 16:30 decision (coldest
# hour ~06:00 next morning); K = 2, 3 are the next two nights, which the soil-preparation outlook looks at.
# Archives start (checked 2026-12-20): ecmwf_ifs025 Feb 2024, gfs_seamless Nov 2021, icon_seamless Jan 2024.
# ecmwf_ifs025 stands in for the default IFS (no day-ahead archive); fc_ifs025_tmin_c (its day-0 run) is
# kept so the two can be compared on the same nights.
D1_MODELS = {"ifs": "ecmwf_ifs025", "gfs": "gfs_seamless", "icon": "icon_seamless"}
D1_FIRST_WINTER = {"ifs": 2023, "gfs": 2021, "icon": 2023}
D1_HOURLY = ("temperature_2m", "dew_point_2m", "cloud_cover", "cloud_cover_low", "wind_speed_10m")
LEAD_DAYS = (1, 2, 3)


def lead_summary(k: int) -> dict:
    """Day-0 summary column -> its K-day-old counterpart (IFS)."""
    return {c: c.replace("fc_", f"fc_d{k}_", 1) for c in
            ("fc_tmin_c", "fc_wind_night_ms", "fc_cc_night_pct", "fc_cclow_night_pct", "fc_dpd_night_c")}


D1_SUMMARY = lead_summary(1)

# Accepted ISD quality codes (0/1 passed checks, 4/5 passed with source flags). 2/3/6/7 = suspect/erroneous.
GOOD_QC = set("0145")
MISSING = 9999

NEIGHBOUR_KM = 160.0     # stations closer than this are compared night by night
NEIGHBOUR_LIMIT_C = 5.0  # |tmin - median(neighbours)| above this is flagged
PRESS_MATCH_C = 0.15     # press value within this of NOAA counts as a match (press rounds to 0.1)
PRESS_CONTRADICT_C = 1.0 # press differs by more than this AND neighbours disagree -> NOAA value excluded
PRESS_CONFLICT_C = 3.0   # press and NOAA this far apart: one is a typo and we cannot tell which -> excluded
T0830_TOLERANCE_C = 0.5  # minimum may exceed the 08:30 reading by rounding; beyond this it is an error


@dataclass(frozen=True)
class Station:
    name: str      # as used in fixtures/obs_rajasthan_tmin_multistation.csv
    usaf: str
    wban: str
    lat: float
    lon: float
    elev_m: float
    region: str = "Rajasthan"


# From NOAA isd-history.csv. Note: NOAA's "FATEHPUR" (424710, 25.9 N 80.8 E) is in Uttar Pradesh, not
# Fatehpur (Sikar); there is no NOAA station for Fatehpur, Sikar.
# Outside Rajasthan: flat, fairly dry plains with radiative winter frost. Left out on purpose: hill stations
# (Dehradun, Tehri, Nahan), big-city airports (Delhi IGI, Safdarjung, Chandigarh: urban heat) and the
# Tarai belt (Bareilly, Moradabad, Pantnagar: winter fog suppresses radiative frost).
STATIONS = (
    Station("Sikar", "422490", "99999", 27.617, 75.133, 433.0),
    Station("Churu", "421700", "99999", 28.250, 74.917, 291.0),
    Station("Pilani", "421740", "99999", 28.333, 75.583, 301.0),
    Station("Bikaner", "421650", "99999", 28.000, 73.300, 224.0),
    Station("Ganganagar", "421230", "99999", 29.917, 73.917, 177.0),
    Station("Phalodi", "422370", "99999", 27.133, 72.367, 234.0),
    Station("Alwar", "422550", "99999", 27.500, 76.583, 271.0),
    Station("Jaipur", "423480", "99999", 26.824, 75.812, 385.0),
    Station("Ajmer", "423430", "99999", 26.450, 74.617, 486.0),
    Station("Jodhpur", "423390", "99999", 26.251, 73.049, 218.5),
    Station("Bhilwara", "424470", "99999", 25.350, 74.633, 425.0),
    Station("Kota", "424520", "99999", 25.160, 75.846, 273.1),
    Station("Dholpur", "423540", "99999", 26.667, 77.833, 176.0),
    Station("Hisar", "421310", "99999", 29.179, 75.755, 213.4, "Haryana"),
    Station("Rohtak", "421760", "99999", 28.833, 76.583, 222.0, "Haryana"),
    Station("Karnal", "421370", "99999", 29.700, 77.033, 249.0, "Haryana"),
    Station("Ludhiana", "420990", "99999", 30.867, 75.933, 255.0, "Punjab"),
    Station("Patiala", "421010", "99999", 30.333, 76.467, 251.0, "Punjab"),
    Station("Aligarh", "422620", "99999", 27.883, 78.067, 187.0, "Uttar Pradesh"),
    Station("Agra", "422600", "99999", 27.156, 77.961, 167.9, "Uttar Pradesh"),
    Station("Gwalior", "423610", "99999", 26.293, 78.228, 188.1, "Madhya Pradesh"),
    Station("Sheopur", "424560", "99999", 25.667, 76.683, 235.0, "Madhya Pradesh"),
    Station("Datia", "424600", "99999", 25.667, 78.467, 229.0, "Madhya Pradesh"),
)

FIELDS = ["station", "region", "wmo", "lat", "lon", "elev_m", "night", "morning",
          "obs_tmin_c", "obs_tmax_c", "obs_t0830_c", "obs_td0830_c", "obs_wind0830_ms",
          "fc_tmin_c", "fc_tmin_hour", "fc_tmin_night_c", "fc_wind_night_ms", "fc_cc_night_pct",
          "fc_cclow_night_pct", "fc_dpd_night_c", "fc_soil0_min_c",
          "fc_gfs_tmin_c", "fc_icon_tmin_c", "era5_tmin_c", "fc_ifs025_tmin_c",
          *(c for k in LEAD_DAYS for c in (*lead_summary(k).values(), f"fc_gfs_d{k}_tmin_c", f"fc_icon_d{k}_tmin_c")),
          "fc_err_c", "fc_gfs_err_c", "fc_icon_err_c", "era5_err_c", "press_tmin_c", "qc_flags", "use_in_fit"]


# ----------------------------------------------------------------------------------------------- ISD parsing
def parse_tenths(field: str) -> float | None:
    """'+0046,1' -> 4.6 ; missing (+9999) or a failed quality code -> None."""
    if not field:
        return None
    parts = field.split(",")
    if len(parts) < 2 or parts[1] not in GOOD_QC:
        return None
    v = int(parts[0])
    return None if abs(v) == MISSING else v / 10.0


def parse_ka(field: str) -> tuple[float, str, float] | None:
    """KA extreme temperature '240,N,+0038,1' -> (24.0 h, 'N', 3.8). None if missing or failed QC."""
    if not field:
        return None
    parts = field.split(",")
    if len(parts) != 4 or parts[3] not in GOOD_QC or parts[1] not in ("M", "N", "O", "P"):
        return None
    period, code, value = int(parts[0]), parts[1], int(parts[2])
    if period == 999 or abs(value) == MISSING:
        return None
    return period / 10.0, code, value / 10.0


def parse_wind(field: str) -> float | None:
    """WND 'ddd,q,type,ssss,q' -> speed m/s (calm = 0). None if missing."""
    if not field:
        return None
    parts = field.split(",")
    if len(parts) != 5 or parts[4] not in GOOD_QC:
        return None
    s = int(parts[3])
    return None if s == MISSING else s / 10.0


def morning_reports(rows) -> dict[date, dict]:
    """03:00 UTC SYNOP reports -> {morning date: {tmin, tmax, t, td, wind}} (24 h extremes only)."""
    out: dict[date, dict] = {}
    for r in rows:
        if not r.get("DATE", "").endswith("T03:00:00") or r.get("REPORT_TYPE", "").strip() != "FM-12":
            continue
        rec = {"tmin": None, "tmax": None}
        for key in ("KA1", "KA2", "KA3", "KA4"):
            ka = parse_ka(r.get(key, ""))
            # N = measured minimum, M = measured maximum (O/P are estimated values: not used)
            if ka and abs(ka[0] - 24.0) < 0.05 and ka[1] in ("N", "M"):
                rec["tmin" if ka[1] == "N" else "tmax"] = ka[2]
        rec["t"] = parse_tenths(r.get("TMP", ""))
        rec["td"] = parse_tenths(r.get("DEW", ""))
        rec["wind"] = parse_wind(r.get("WND", ""))
        m = date.fromisoformat(r["DATE"][:10])
        if m in out and out[m]["tmin"] is not None:   # keep the first complete report of a morning
            continue
        out[m] = rec
    return out


# -------------------------------------------------------------------------------------- forecast windows
def window(hourly: dict, start: datetime, hours: int, key: str) -> list:
    """Values of `key` for `hours` consecutive local hours from `start`; missing hours -> None."""
    idx, series = hourly["_idx"], hourly.get(key)
    vals = []
    for k in range(hours):
        i = idx.get((start + timedelta(hours=k)).strftime("%Y-%m-%dT%H:%M"))
        vals.append(None if i is None or series is None else series[i])
    return vals


def summarise_night(hourly: dict, night: date) -> dict:
    """Forecast summary for night N: 24 h minimum (09:00 N .. 08:00 N+1) and 16 h night predictors."""
    d24 = datetime.combine(night, datetime.min.time()) + timedelta(hours=9)
    n16 = datetime.combine(night, datetime.min.time()) + timedelta(hours=18)
    t24 = window(hourly, d24, 24, "temperature_2m")
    out = {k: None for k in ("fc_tmin_c", "fc_tmin_hour", "fc_tmin_night_c", "fc_wind_night_ms",
                             "fc_cc_night_pct", "fc_cclow_night_pct", "fc_dpd_night_c", "fc_soil0_min_c")}
    if any(v is None for v in t24):      # an incomplete day is not a forecast minimum
        return out
    k_min = min(range(24), key=lambda k: t24[k])
    out["fc_tmin_c"] = t24[k_min]
    out["fc_tmin_hour"] = (d24 + timedelta(hours=k_min)).strftime("%H:%M")
    t = window(hourly, n16, 16, "temperature_2m")
    td = window(hourly, n16, 16, "dew_point_2m")
    cols = {"fc_wind_night_ms": "wind_speed_10m", "fc_cc_night_pct": "cloud_cover",
            "fc_cclow_night_pct": "cloud_cover_low"}
    if all(v is not None for v in t):
        out["fc_tmin_night_c"] = min(t)
    for name, key in cols.items():
        v = window(hourly, n16, 16, key)
        if all(x is not None for x in v):
            out[name] = round(statistics.fmean(v), 2)
    if all(v is not None for v in t + td):
        out["fc_dpd_night_c"] = round(statistics.fmean(a - b for a, b in zip(t, td)), 2)
    soil = window(hourly, n16, 16, "soil_temperature_0cm")
    if all(v is not None for v in soil):
        out["fc_soil0_min_c"] = min(soil)
    return out


def day_min(hourly: dict, start: datetime) -> float | None:
    """Minimum temperature_2m over 24 h from `start`; None if the series is absent or any hour missing."""
    if not hourly.get("time"):
        return None
    v = window(hourly, start, 24, "temperature_2m")
    return None if any(x is None for x in v) else min(v)


def index_hourly(raw: dict) -> dict:
    h = dict(raw.get("hourly") or {})
    h["_idx"] = {t: i for i, t in enumerate(h.get("time", []))}
    return h


def winter_nights(start_year: int) -> list[date]:
    """1 Nov of start_year .. last day of Feb of the next year."""
    d, end = date(start_year, 11, 1), date(start_year + 1, 3, 1)
    out = []
    while d < end:
        out.append(d)
        d += timedelta(days=1)
    return out


# ------------------------------------------------------------------------------------------------ fetching
def fetch(url: str, dest: Path, params: dict | None = None, pause: float = 0.0) -> Path | None:
    """GET url (+query) into dest, cached. Returns None for HTTP 404. Other errors propagate."""
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    full = url if params is None else f"{url}?{urllib.parse.urlencode(params, safe=',:')}"
    req = urllib.request.Request(full, headers={"User-Agent": USER_AGENT})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = resp.read()
            break
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code in (429, 500, 502, 503, 504) and attempt < 3:
                time.sleep(2 ** (attempt + 1) * (15 if e.code == 429 else 1))
                continue
            body = e.read().decode("utf-8", "replace")[:300]
            raise RuntimeError(f"{full} -> HTTP {e.code}: {body}") from e
        except (urllib.error.URLError, ConnectionError, TimeoutError) as e:   # dropped connection: retry
            if attempt == 3:
                raise
            time.sleep(2 ** (attempt + 1))
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    if pause:
        time.sleep(pause)
    return dest


def openmeteo(url: str, st: Station, first: date, last: date, hourly: tuple, cache: Path, tag: str,
              models: str | None = None) -> dict:
    """One Open-Meteo request per station-winter. If the archive starts later than `first`, retry from
    the date the API names (the error says the allowed range)."""
    params = {"latitude": st.lat, "longitude": st.lon, "start_date": first.isoformat(),
              "end_date": last.isoformat(), "hourly": ",".join(hourly), "timezone": "Asia/Kolkata",
              "wind_speed_unit": "ms"}
    if models:
        params["models"] = models
    dest = cache / "openmeteo" / f"{tag}_{st.usaf}_{first}_{last}.json"
    try:
        path = fetch(url, dest, params, pause=0.4)
    except RuntimeError as e:
        dates = [date.fromisoformat(s) for s in re.findall(r"\d{4}-\d{2}-\d{2}", str(e).split("->", 1)[-1])]
        later = [d for d in dates if first < d <= last]
        if not later:
            print(f"  ! {tag} {st.name} {first}..{last}: {e}", file=sys.stderr)
            return {}
        return openmeteo(url, st, min(later), last, hourly, cache, tag, models)
    return json.loads(path.read_text(encoding="utf-8")) if path else {}


def openmeteo_prev(st: Station, first: date, last: date, model: str, hourly: tuple, cache: Path,
                   tag: str, day: int = 1) -> dict:
    """K-day-old forecast (previous-runs API) with the `_previous_dayK` suffix stripped, so the same
    window/summary helpers apply. Hours before an archive starts come back as nulls -> None."""
    suffix = f"_previous_day{day}"
    raw = openmeteo(PREVRUNS_URL, st, first, last, tuple(f"{k}{suffix}" for k in hourly), cache, tag,
                    models=model)
    h = raw.get("hourly") or {}
    return {"hourly": {k.removesuffix(suffix): v for k, v in h.items()}} if h else {}


def openmeteo_d1(st: Station, first: date, last: date, model: str, hourly: tuple, cache: Path,
                 tag: str) -> dict:
    return openmeteo_prev(st, first, last, model, hourly, cache, tag, day=1)


# -------------------------------------------------------------------------------------------------- QC
def haversine_km(a: Station, b: Station) -> float:
    p1, p2 = math.radians(a.lat), math.radians(b.lat)
    dp, dl = p2 - p1, math.radians(b.lon - a.lon)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(h))


def neighbour_flags(rows: list[dict]) -> None:
    """Flag a station-night whose minimum is far from the median of its neighbours' minima."""
    by = {(r["station"], r["night"]): r for r in rows if r["obs_tmin_c"] is not None}
    near = {a.name: [b.name for b in STATIONS if b is not a and haversine_km(a, b) <= NEIGHBOUR_KM]
            for a in STATIONS}
    for (name, night), r in by.items():
        vals = [by[(n, night)]["obs_tmin_c"] for n in near[name] if (n, night) in by]
        if len(vals) >= 2:
            med = statistics.median(vals)
            if abs(r["obs_tmin_c"] - med) > NEIGHBOUR_LIMIT_C:
                r["qc_flags"].append(f"neighbours median {med:+.1f}")


def load_press(path: Path) -> dict[tuple[str, str], list[float]]:
    out: dict[tuple[str, str], list[float]] = {}
    if not path.exists():
        return out
    with path.open(encoding="utf-8") as f:
        for r in csv.DictReader(line for line in f if not line.startswith("#")):
            out.setdefault((r["station"], r["morning"]), []).append(float(r["tmin_c"]))
    return out


# ------------------------------------------------------------------------------------------------- build
def build(cache: Path, winters: list[int], press_csv: Path) -> tuple[list[dict], dict]:
    rows: list[dict] = []
    stats = {"isd_missing": [], "fc_first": {}, "era5_first": {}}
    for st in STATIONS:
        reports: dict[date, dict] = {}
        for year in range(min(winters), max(winters) + 2):
            p = fetch(ISD_URL.format(year=year, usaf=st.usaf, wban=st.wban),
                      cache / "isd" / str(year) / f"{st.usaf}{st.wban}.csv")
            if p is None:
                stats["isd_missing"].append(f"{st.name} {year}")
                continue
            with p.open(encoding="utf-8", newline="") as f:
                reports.update(morning_reports(csv.DictReader(f)))
        for w in winters:
            nights = winter_nights(w)
            first, last = nights[0], nights[-1] + timedelta(days=1)
            fc = index_hourly(openmeteo(HISTFC_URL, st, first, last, HOURLY, cache, "histfc")
                              if w >= MODEL_FIRST_WINTER["default"] else {})
            era = index_hourly(openmeteo(ARCHIVE_URL, st, first, last, ("temperature_2m",), cache,
                                         "era5true", models="era5"))
            extra = {name: index_hourly(openmeteo(HISTFC_URL, st, first, last, ("temperature_2m",), cache,
                                                  f"histfc_{name}", models=m)
                                        if w >= MODEL_FIRST_WINTER[name] else {})
                     for name, m in EXTRA_MODELS.items()}
            ifs025 = index_hourly(openmeteo(HISTFC_URL, st, first, last, ("temperature_2m",), cache,
                                            "histfc_ifs025", models=D1_MODELS["ifs"])
                                  if w >= D1_FIRST_WINTER["ifs"] else {})
            prev = {k: {name: index_hourly(openmeteo_prev(st, first, last, m, D1_HOURLY if name == "ifs"
                                                          else ("temperature_2m",), cache, f"prev{k}_{name}", k)
                                           if w >= D1_FIRST_WINTER[name] else {})
                        for name, m in D1_MODELS.items()}
                    for k in LEAD_DAYS}
            if fc.get("time"):
                stats["fc_first"].setdefault(st.name, fc["time"][0][:10])
            for n in nights:
                m = n + timedelta(days=1)
                rep = reports.get(m, {})
                row = {"station": st.name, "region": st.region, "wmo": st.usaf[:5], "lat": st.lat, "lon": st.lon,
                       "elev_m": st.elev_m, "night": n.isoformat(), "morning": m.isoformat(),
                       "obs_tmin_c": rep.get("tmin"), "obs_tmax_c": rep.get("tmax"),
                       "obs_t0830_c": rep.get("t"), "obs_td0830_c": rep.get("td"),
                       "obs_wind0830_ms": rep.get("wind"), "qc_flags": []}
                row.update(summarise_night(fc, n) if fc.get("time") else summarise_night({"_idx": {}}, n))
                day0 = datetime.combine(n, datetime.min.time()) + timedelta(hours=9)
                row["era5_tmin_c"] = day_min(era, day0)
                for name, h in extra.items():
                    row[f"fc_{name}_tmin_c"] = day_min(h, day0)
                row["fc_ifs025_tmin_c"] = day_min(ifs025, day0)
                for k, dk in prev.items():
                    sk = summarise_night(dk["ifs"], n) if dk["ifs"].get("time") else {}
                    row.update({new: sk.get(old) for old, new in lead_summary(k).items()})
                    row[f"fc_gfs_d{k}_tmin_c"] = day_min(dk["gfs"], day0)
                    row[f"fc_icon_d{k}_tmin_c"] = day_min(dk["icon"], day0)
                o = row["obs_tmin_c"]
                for col, err in (("fc_tmin_c", "fc_err_c"), ("fc_gfs_tmin_c", "fc_gfs_err_c"),
                                 ("fc_icon_tmin_c", "fc_icon_err_c"), ("era5_tmin_c", "era5_err_c")):
                    row[err] = None if o is None or row[col] is None else round(row[col] - o, 2)
                if o is not None and rep.get("tmax") is not None and o > rep["tmax"]:
                    row["qc_flags"].append("tmin>tmax")
                if o is not None and not -12.0 <= o <= 30.0:
                    row["qc_flags"].append("tmin out of range")
                if o is not None and rep.get("t") is not None and o > rep["t"] + T0830_TOLERANCE_C:
                    row["qc_flags"].append("tmin>t0830")
                rows.append(row)
    neighbour_flags(rows)
    press = load_press(press_csv)
    stats["press"] = []
    for r in rows:
        vals = press.get((r["station"], r["morning"]))
        if vals:
            r["press_tmin_c"] = ";".join(f"{v:g}" for v in vals)
            o = r["obs_tmin_c"]
            ok = o is not None and any(abs(v - o) <= PRESS_MATCH_C for v in vals)
            stats["press"].append((r["station"], r["morning"], vals, o, ok))
            if not ok and o is not None:
                worst = min(abs(v - o) for v in vals)
                r["qc_flags"].append(f"press differs {worst:.1f}")
        else:
            r["press_tmin_c"] = None
    for r in rows:
        r["use_in_fit"] = "yes" if fit_ok(r) else "no"
    return rows, stats


def fit_ok(r: dict) -> bool:
    """Exclude a station-night only on a definite contradiction (or a >3 C clash with the press, where the
    truth is unknown). A neighbour outlier alone is kept: on
    radiative nights cold pockets (Sikar) and warm towns (Jaipur) really differ, and that difference is
    what the bias model has to learn. Flags stay in qc_flags for review either way."""
    if r["obs_tmin_c"] is None or r["fc_tmin_c"] is None:
        return False
    flags = r["qc_flags"]
    if any(f.startswith(("tmin>t0830", "tmin out of range")) for f in flags):
        return False
    press_gap = max((float(f.split()[-1]) for f in flags if f.startswith("press differs")), default=0.0)
    neighbour_far = any(f.startswith("neighbours median") for f in flags)
    if press_gap > PRESS_CONFLICT_C:
        return False
    return not (press_gap > PRESS_CONTRADICT_C and neighbour_far)


def write_csv(rows: list[dict], out: Path, winters: list[int]) -> None:
    header = (
        f"# Paired observed vs forecast winter minima, {len(STATIONS)} IMD stations in north-west India (region column),\n"
        "# every night 1 Nov - end Feb,\n"
        f"# winters {winters[0]}-{str(winters[-1] + 1)[2:]}. Built by model/tools/build_station_pairs.py.\n"
        "# obs_*: NOAA ISD global hourly (AWS open data), 03:00 UTC SYNOP; obs_tmin_c = IMD 24 h minimum ending\n"
        "#   08:30 IST on 'morning' (KA field). Exchanged under WMO Resolution 40: fine for research/training,\n"
        "#   do not republish raw in a commercial product.\n"
        "# fc_*: Open-Meteo historical forecast API (first hours of each run), default model as the live ingest\n"
        "#   (= ECMWF IFS for Rajasthan, checked 2026-12-19); fc_gfs_/fc_icon_: models=gfs_seamless/icon_seamless,\n"
        "#   the families of the live ensemble. Same 24 h window; *_night = 18:00 night -> 09:00 morning IST.\n"
        "# era5_tmin_c: Open-Meteo archive with models=era5 (reanalysis), comparison only.\n"
        "# *_dK_*: the forecast issued ~K x 24 h earlier for the same window (previous-runs API, K = 1, 2, 3):\n"
        "#   fc_dK_* = ecmwf_ifs025 (from Feb 2024), fc_gfs_dK_ (Nov 2021), fc_icon_dK_ (Jan 2024);\n"
        "#   fc_ifs025_tmin_c = ecmwf_ifs025 day-0, to compare with the default IFS on the same nights.\n"
        "# fc_err_c = fc_tmin_c - obs_tmin_c (negative = forecast too cold). Empty = missing; never filled in.\n"
        "# press_tmin_c: value(s) for the same morning in fixtures/obs_rajasthan_tmin_multistation.csv.\n"
        "# use_in_fit: no = missing obs/forecast or a definite contradiction (see fit_ok); qc_flags = review notes.\n")
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8", newline="") as f:
        f.write(header)
        w = csv.DictWriter(f, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow({k: ("" if r.get(k) is None else ("|".join(r[k]) if k == "qc_flags" else r[k]))
                        for k in FIELDS})


def cold_spells(nights: list[str], gap_days: int = 2) -> int:
    """Distinct cold spells: sorted nights more than `gap_days` apart start a new spell."""
    spells, prev = 0, None
    for n in sorted(set(nights)):
        d = date.fromisoformat(n)
        if prev is None or (d - prev).days > gap_days:
            spells += 1
        prev = d
    return spells


def _ms(vals: list[float]) -> str:
    if not vals:
        return "–"
    sd = statistics.stdev(vals) if len(vals) > 1 else 0.0
    return f"{statistics.fmean(vals):+.2f} ± {sd:.2f} (n={len(vals)})"


def write_qc(rows: list[dict], stats: dict, path: Path, winters: list[int]) -> str:
    lines = [f"# Station pairs: quality report (winters {winters[0]}-{str(winters[-1] + 1)[2:]})", "",
             "Generated by `model/tools/build_station_pairs.py`. Numbers below are descriptive, not a fitted model.", "",
             "## Coverage and raw forecast error (fc_tmin - obs_tmin, °C)", "",
             "| Station | region | nights | obs | used in fit | IFS (default) | GFS | ICON | ERA5 | flagged for review |",
             "|---|---|---|---|---|---|---|---|---|---|"]
    for st in STATIONS:
        rs = [r for r in rows if r["station"] == st.name]
        obs = [r for r in rs if r["obs_tmin_c"] is not None]
        err = {k: [r[k] for r in rs if r[k] is not None and r["use_in_fit"] == "yes"]
               for k in ("fc_err_c", "fc_gfs_err_c", "fc_icon_err_c", "era5_err_c")}
        flagged = sum(1 for r in rs if r["qc_flags"])
        used = sum(1 for r in rs if r["use_in_fit"] == "yes")
        lines.append(f"| {st.name} | {st.region} | {len(rs)} | {len(obs)} | {used} | {_ms(err['fc_err_c'])} | "
                     f"{_ms(err['fc_gfs_err_c'])} | {_ms(err['fc_icon_err_c'])} | {_ms(err['era5_err_c'])} | {flagged} |")
    lines += [""]
    for k, label in (("fc_err_c", "IFS"), ("fc_gfs_err_c", "GFS"), ("fc_icon_err_c", "ICON"), ("era5_err_c", "ERA5")):
        cold = [r[k] for r in rows if r[k] is not None and r["use_in_fit"] == "yes" and r["obs_tmin_c"] <= 4.0]
        warm = [r[k] for r in rows if r[k] is not None and r["use_in_fit"] == "yes" and r["obs_tmin_c"] > 4.0]
        lines.append(f"- {label}, all stations: observed ≤ 4 °C {_ms(cold)}; > 4 °C {_ms(warm)}")
    lines += ["",
              "(Selecting on the observed value biases these two numbers apart; they are shown for orientation only.)", "",
              "## Evidence for the frost tail (rows used in fit)", "",
              "Cold nights cluster in spells and stations move together, so the number of separate spells, not "
              "the number of rows, sets how sure a validation can be.", "",
              "| Observed minimum | region | station-nights | distinct nights | cold spells | with GFS | with ICON |",
              "|---|---|---|---|---|---|---|"]
    used_rows = [r for r in rows if r["use_in_fit"] == "yes"]
    for th in (4.0, 2.0, 0.0):
        for label, keep in (("all", lambda r: True), ("Rajasthan", lambda r: r["region"] == "Rajasthan")):
            sel = [r for r in used_rows if keep(r) and r["obs_tmin_c"] <= th]
            nights = [r["night"] for r in sel]
            lines.append(f"| ≤ {th:g} °C | {label} | {len(sel)} | {len(set(nights))} | {cold_spells(nights)} | "
                         f"{sum(1 for r in sel if r['fc_gfs_tmin_c'] is not None)} | "
                         f"{sum(1 for r in sel if r['fc_icon_tmin_c'] is not None)} |")
    lines += ["", "## Forecast archive start (first hour returned)", ""]
    lines += [f"- {k}: {v}" for k, v in sorted(stats["fc_first"].items())] or ["- none"]
    lines += ["", "## Missing NOAA station-years", ""]
    lines += [f"- {m}" for m in stats["isd_missing"]] or ["- none"]
    ok = sum(1 for p in stats["press"] if p[4])
    lines += ["", f"## Cross-check against the press CSV: {ok} of {len(stats['press'])} mornings match within {PRESS_MATCH_C} °C", "",
              "| Station | morning | press | NOAA KA | match |", "|---|---|---|---|---|"]
    for s, m, vals, o, good in sorted(stats["press"]):
        lines.append(f"| {s} | {m} | {'; '.join(f'{v:g}' for v in vals)} | {'–' if o is None else f'{o:g}'} | {'yes' if good else '**no**'} |")
    flagged = [r for r in rows if r["qc_flags"]]
    lines += ["", f"## Flagged station-nights ({len(flagged)}; excluded from fitting: "
              f"{sum(1 for r in flagged if r['use_in_fit'] == 'no')})", "",
              "Neighbour outliers alone are kept (real cold pockets and warm towns); see `fit_ok`.", "",
              "| Station | night | obs tmin | flags | used |", "|---|---|---|---|---|"]
    for r in flagged:
        lines.append(f"| {r['station']} | {r['night']} | {r['obs_tmin_c']} | {'; '.join(r['qc_flags'])} | {r['use_in_fit']} |")
    text = "\n".join(lines) + "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return text


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    repo = Path(__file__).resolve().parents[2]
    ap.add_argument("--cache", type=Path, required=True, help="download cache (keep outside the repo)")
    ap.add_argument("--out", type=Path, default=repo / "fixtures/obs_station_pairs_nw_india.csv")
    ap.add_argument("--qc", type=Path, default=repo / "model/tools/station_pairs_qc.md")
    ap.add_argument("--press", type=Path, default=repo / "fixtures/obs_rajasthan_tmin_multistation.csv")
    ap.add_argument("--winters", default="2017-2024", help="first years of winters, e.g. 2017-2024")
    a = ap.parse_args(argv)
    lo, hi = (int(x) for x in a.winters.split("-"))
    winters = list(range(lo, hi + 1))
    rows, stats = build(a.cache, winters, a.press)
    write_csv(rows, a.out, winters)
    write_qc(rows, stats, a.qc, winters)
    print(f"{len(rows)} station-nights -> {a.out}\nquality report -> {a.qc}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
