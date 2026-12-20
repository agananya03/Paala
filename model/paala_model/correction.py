"""Forecast bias correction v2: fitted on 23 IMD stations, winters 2017-18 .. 2024-25 (numpy only).

Coefficients come from model/tools/fit_bias.py (model M3w, see model/tools/bias_fit_report.md) and are
read from correction_v2.json next to this file. For one night and one forecast family f (ifs = Paala's
deterministic forecast, icon / gfs = the ensemble members) the observed 2 m screen minimum is

    N(fc + shift_f, sd_f^2)
    shift_f  = offset_f + slope * (8 - fc)/5 + sum_k b_k z_k + lead_f + site offset
    sd_f     = sqrt((sd0_f * exp(sum_j g_j z_j))^2 + extra_f^2)

where fc is that forecast's overnight minimum and z are the standardised night covariates (mean wind,
total and low cloud, dew-point depression, clear-calm index) of the deterministic forecast.

Site offset: near a site with its own record (Fatehpur) its offset is added and its uncertainty kept;
anywhere else the offset is unknown, so the regional mean is used and the spread widened by tau, the
station-to-station sd. Outside Nov-Feb (not fitted) no shift is applied and the spread is wide.

Field offset: once a field has enough morning check-in replies, model/tools/checkin_feedback.py estimates
its own offset d ~ N(m, s^2) relative to this correction; written to the field record (frostOffsetC,
frostOffsetSdC) it is added to the shift and its sd replaces the place uncertainty it was learned against.

Lead time: the fit uses the first hours of each forecast run; Paala decides ~14 h before the coldest hour.
lead_f and extra_f are the mean shift and extra spread measured on forecasts issued K days earlier
(lead_time_by_day in the JSON; bias_fit_report.md sections 3b, 3c). K = 1 is tonight; the soil-preparation
outlook uses K = 2, 3 for the next two nights. Files without the table fall back to lead_time (K = 1).

Ensemble members: when the ingest says which system each member comes from (ensemble.family, contract
v1.1), each member gets its own system's shift and spread. Without it, each member gets the member-count-
weighted mix of the two (40 ICON-EPS : 31 GEFS). The member kernel is sized so that member spread + kernel
matches the fitted spread.
"""
import json
import math
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Optional

import numpy as np

from .config import SIGMA_MEMBER, distance_km

PATH = Path(__file__).with_name("correction_v2.json")
CANOPY_SD = 0.5             # C, canopy-formula uncertainty added to every spread (as in v1)
CLEAR_CALM_WIND = 3.0       # m/s, same e-folding wind as in the fitted clear-calm index
MAX_FIELD_OFFSET = 6.0      # C; a learned field offset beyond this is a data problem, not a cold pocket
MAX_FIELD_SD = 5.0


@lru_cache(maxsize=4)
def coefficients(path: Path = PATH) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def night_covariates(t2m, td, cloud, cloud_low, wind) -> dict:
    """Night means over the 16 h window, as in training. Cloud in %, wind in m/s."""
    t2m, td, cloud, cloud_low, wind = (np.asarray(v, dtype=float) for v in (t2m, td, cloud, cloud_low, wind))
    w, cc, ccl = np.nanmean(wind), np.nanmean(cloud) / 100.0, np.nanmean(cloud_low) / 100.0
    return {"wind": float(w), "cloud": float(cc), "cloud_low": float(ccl), "dpd": float(np.nanmean(t2m - td)),
            "clear_calm": float((1.0 - cc) * (1.0 - ccl) * math.exp(-w / CLEAR_CALM_WIND))}


def lead_for(c: dict, lead_days: int) -> dict:
    """Lead adjustment for a forecast issued `lead_days` days before the decision."""
    by_day = c.get("lead_time_by_day") or {}
    return by_day.get(str(lead_days)) or c.get("lead_time") or {}


def family_shift_sd(family: str, fc_min, cov: dict, c: dict, lead_days: int = 1) -> tuple:
    """(shift, sd) for one family without any site offset; fc_min may be an array (one per member)."""
    fc_min = np.asarray(fc_min, dtype=float)
    z = {k: (cov[k] - c["covariate_mean"][k]) / c["covariate_sd"][k] for k in c.get("per_sd_of", {})}
    shift = (c["family_offset_c"][family] + c["slope_per_5c_below_8c"] * (8.0 - fc_min) / 5.0
             + sum(c["per_sd_of"][k] * z[k] for k in z))
    zs = {k: (cov[k] - c["covariate_mean"][k]) / c["covariate_sd"][k] for k in c.get("log_sd_per_sd_of", {})}
    sd = c["family_sd_c"][family] * math.exp(sum(c["log_sd_per_sd_of"][k] * zs[k] for k in zs))
    lead = lead_for(c, lead_days)
    shift = shift + lead.get("mean_shift_c", {}).get(family, 0.0)
    sd = math.hypot(sd, lead.get("extra_sd_c", {}).get(family, 0.0))
    return shift, sd


def site_for(lat: float, lon: float, c: dict) -> Optional[dict]:
    for s in c["sites"]:
        if distance_km(lat, lon, s["lat"], s["lon"]) <= s["radius_km"]:
            return s
    return None


@dataclass(frozen=True)
class Correction:
    site: Optional[str]                    # calibrated site name, or None (regional mean, wider spread)
    in_season: bool
    shift: float                           # deterministic (IFS) shift added to T2m, C
    sigma: float                           # deterministic spread incl. site and canopy uncertainty, C
    member_shift: Optional[np.ndarray]     # one shift per ensemble member, C
    member_sigma: Optional[float]          # per-member kernel incl. canopy uncertainty, C
    version: str


def usable_field_offset(field: Optional[dict]) -> Optional[tuple]:
    """(m, s) from a field record's frostOffsetC / frostOffsetSdC, or None if absent or implausible."""
    if not field:
        return None
    try:
        m, s = float(field["frostOffsetC"]), float(field["frostOffsetSdC"])
    except (KeyError, TypeError, ValueError):
        return None
    if not (math.isfinite(m) and math.isfinite(s) and abs(m) <= MAX_FIELD_OFFSET and 0 < s <= MAX_FIELD_SD):
        return None
    return m, s


def for_night(night: date, lat: float, lon: float, det: dict, members: Optional[dict] = None,
              c: Optional[dict] = None, field_offset: Optional[tuple] = None, lead_days: int = 1) -> Correction:
    """lead_days: 1 for tonight, 2 / 3 for the outlook nights. det / members: 16 h night windows. det has temperature_2m, dew_point_2m, cloud_cover, cloud_cover_low,
    wind_speed_10m (1-D); members has temperature_2m as (members, hours) and optionally "family", a list
    with "icon" / "gfs" per member row."""
    c = c or coefficients()
    tau2 = c["station_sd_tau_c"] ** 2
    site = site_for(lat, lon, c)
    site_offset = site["offset_c"] if site else 0.0
    site_var = site["offset_sd_c"] ** 2 if site else tau2
    if field_offset is not None:           # learned from this field's check-ins, on top of the place offset
        site_offset += field_offset[0]
        site_var = field_offset[1] ** 2
    in_season = night.month in c["season_months"]
    cov = night_covariates(det["temperature_2m"], det["dew_point_2m"], det["cloud_cover"],
                           det["cloud_cover_low"], det["wind_speed_10m"])
    fc_det = float(np.nanmin(np.asarray(det["temperature_2m"], dtype=float)))

    if not in_season:                      # not fitted outside Nov-Feb: no shift, wide spread
        _, sd = family_shift_sd("ifs", fc_det, {k: c["covariate_mean"][k] for k in cov}, c, lead_days)
        wide = math.sqrt(sd ** 2 + tau2 + CANOPY_SD ** 2)
        n = None if members is None else len(members["temperature_2m"])
        return Correction(None, False, 0.0, wide, None if n is None else np.zeros(n),
                          None if n is None else wide, c["version"])

    shift, sd = family_shift_sd("ifs", fc_det, cov, c, lead_days)
    sigma = math.sqrt(sd ** 2 + site_var + CANOPY_SD ** 2)

    member_shift = member_sigma = None
    if members is not None:
        t = np.asarray(members["temperature_2m"], dtype=float)
        fc_m = np.nanmin(t, axis=1)
        family = members.get("family")
        if family is not None and len(family) == len(fc_m) and set(family) <= set(c["family_offset_c"]):
            parts = [family_shift_sd(f, fc, cov, c, lead_days) for f, fc in zip(family, fc_m)]
            member_shift = np.array([s for s, _ in parts]) + site_offset
            target2 = float(np.mean([sd ** 2 for _, sd in parts])) + site_var
        else:                              # family unknown: member-count-weighted mix of the two
            mix = c["ensemble_mix"]
            total = sum(mix.values())
            mparts = {f: family_shift_sd(f, fc_m, cov, c, lead_days) for f in mix}
            member_shift = sum(mix[f] / total * mparts[f][0] for f in mix) + site_offset
            target2 = sum(mix[f] / total * mparts[f][1] ** 2 for f in mix) + site_var
        spread2 = float(np.var(fc_m + member_shift)) if len(fc_m) > 1 else 0.0
        kernel = math.sqrt(max(target2 - spread2, SIGMA_MEMBER ** 2))
        member_sigma = math.sqrt(kernel ** 2 + CANOPY_SD ** 2)
    return Correction(site["name"] if site else None, True, float(shift + site_offset), sigma,
                      member_shift, member_sigma, c["version"])
