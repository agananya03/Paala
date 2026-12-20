"""Open-Meteo fetch + normalise for the ingest Lambda. Standard library only.

HTTP errors are raised, never retried here: Step Functions owns retries (3x, 2/4/8 s) so they show
in the execution graph.
"""
import json
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from typing import Optional

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ENSEMBLE_URL = "https://ensemble-api.open-meteo.com/v1/ensemble"
HISTFC_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"

HOURLY = ("temperature_2m", "dew_point_2m", "relative_humidity_2m", "cloud_cover", "cloud_cover_low",
          "wind_speed_10m", "soil_temperature_0cm", "is_day")
ENS_VARS = ("temperature_2m", "dew_point_2m", "cloud_cover", "wind_speed_10m")
ENS_MODELS = "icon_seamless,gfs_seamless"   # returned as icon_seamless_eps (40) + ncep_gefs_seamless (31)
DAILY = ("temperature_2m_max", "temperature_2m_min")
MAX_DAILY_DAYS = 250                        # contract cap on daily history (sowing -> night)
FAMILY_TAGS = (("icon", "icon"), ("gefs", "gfs"), ("gfs", "gfs"))   # key substring -> contract family

TIMEOUT_S = 10
FMT = "%Y-%m-%dT%H:%M"


class OpenMeteoError(RuntimeError):
    pass


def get_json(url: str, params: dict) -> dict:
    query = urllib.parse.urlencode(params, safe=",:")
    req = urllib.request.Request(f"{url}?{query}", headers={"User-Agent": "paala-ingest/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
            body = json.load(resp)
    except urllib.error.HTTPError as e:
        try:
            reason = json.load(e).get("reason", "")
        except Exception:  # body not JSON
            reason = ""
        raise OpenMeteoError(f"{url} -> HTTP {e.code} {reason}".strip()) from e
    if body.get("error"):
        raise OpenMeteoError(f"{url} -> {body.get('reason')}")
    return body


def base_params(lat: float, lon: float) -> dict:
    return {"latitude": lat, "longitude": lon, "wind_speed_unit": "ms", "timezone": "Asia/Kolkata"}


def hour_axis(start: datetime, hours: int) -> list:
    return [(start + timedelta(hours=k)).strftime(FMT) for k in range(hours)]


def window_params(start: datetime, hours: int) -> dict:
    return {"start_hour": start.strftime(FMT), "end_hour": (start + timedelta(hours=hours - 1)).strftime(FMT)}


# ---------------------------------------------------------------------------------------------------
def pick_hourly(raw: dict, times: list, keys=HOURLY) -> dict:
    """Plain lists on our exact time axis. Hours the API did not return become None (the model's
    staleness check counts them). A requested variable missing entirely is an error."""
    h = raw.get("hourly") or {}
    idx = {t: i for i, t in enumerate(h.get("time", []))}
    if not any(t in idx for t in times):
        raise OpenMeteoError(f"no requested hours in response ({times[0]} .. {times[-1]})")
    out = {"time": list(times)}
    for k in keys:
        if k not in h:
            raise OpenMeteoError(f"variable {k!r} missing from response")
        out[k] = [h[k][idx[t]] if t in idx else None for t in times]
    return out


def member_family(suffix: str) -> Optional[str]:
    """'_member07_ncep_gefs_seamless' -> 'gfs', '_icon_seamless_eps' -> 'icon'; None if unrecognised."""
    for tag, family in FAMILY_TAGS:
        if tag in suffix:
            return family
    return None


def parse_members(raw: dict, times: list, night_hours: int = 16) -> Optional[dict]:
    """Ensemble response -> {"members": n, "family": [...], var: [[...]*hours]*n}.

    Member series are found from the temperature keys: "temperature_2m_icon_seamless_eps" (control) and
    "temperature_2m_member07_ncep_gefs_seamless" (perturbed); controls are kept. A member missing a
    variable, or with a gap during the night itself (18:00 -> 09:00 = window hours 1..16), is dropped
    so a gap never looks like 'no frost'; gaps outside the night stay as None. Returns None if no
    member is left. "family" (icon / gfs per kept member) is left out if any kept member's model is
    unrecognised, so the model never applies the wrong system's correction.
    """
    h = raw.get("hourly") or {}
    idx = {t: i for i, t in enumerate(h.get("time", []))}
    night = slice(1, 1 + night_hours)
    suffixes = sorted(k[len("temperature_2m"):] for k in h if k.startswith("temperature_2m_"))
    series = {v: [] for v in ENS_VARS}
    families = []
    for suf in suffixes:
        member = {}
        for v in ENS_VARS:
            col = h.get(v + suf)
            vals = None if col is None else [col[idx[t]] if t in idx else None for t in times]
            if vals is None or any(x is None for x in vals[night]):
                break
            member[v] = vals
        else:
            for v in ENS_VARS:
                series[v].append(member[v])
            families.append(member_family(suf))
    n = len(series["temperature_2m"])
    if not n:
        return None
    out = {"members": n}
    if all(f is not None for f in families):
        out["family"] = families
    return {**out, **series}


def pick_daily(raw: dict, first: date, last: date) -> Optional[dict]:
    """Daily Tmax/Tmin on the exact day axis first..last; days the API did not return become None.
    None if no day has both values (the model then falls back to days after sowing)."""
    d = raw.get("daily") or {}
    idx = {t: i for i, t in enumerate(d.get("time", []))}
    days = [(first + timedelta(days=k)).isoformat() for k in range((last - first).days + 1)]
    out = {"time": days}
    for k in DAILY:
        col = d.get(k) or []
        out[k] = [col[idx[t]] if t in idx and idx[t] < len(col) else None for t in days]
    if not any(hi is not None and lo is not None for hi, lo in zip(*(out[k] for k in DAILY))):
        return None
    return out


def overnight_min(raw: dict, night_start: datetime, hours: int = 16) -> Optional[float]:
    """Minimum temperature_2m over 18:00 -> 09:00 (or the given window); None if no values."""
    h = raw.get("hourly") or {}
    idx = {t: i for i, t in enumerate(h.get("time", []))}
    vals = [h["temperature_2m"][idx[t]] for t in hour_axis(night_start, hours) if t in idx]
    vals = [v for v in vals if v is not None]
    return round(min(vals), 1) if vals else None
