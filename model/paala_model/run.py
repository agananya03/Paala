"""Ingest output + field record -> model output (contracts/model_output.schema.json).

CLI:  python -m paala_model.run <ingest.json> [--field field.json] [--now 2026-12-17T16:30:41+05:30]
Without --now the run is timed 36 s after the ingest's fetchedAt, so saved fixtures never look stale.
"""
import argparse
import json
import math
import sys
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta
from typing import Optional

import numpy as np

from . import correction
from .action import decide_action, decide_prepare, reason_codes
from .canopy import canopy_temp, delta_t, frost_prob
from .config import (DEFAULT, IST, MAX_NULLS_OVERNIGHT, NIGHT_HOURS, NIGHT_START_HOUR, OUTLOOK_NIGHTS,
                     SIGMA_MEMBER, STALE_AFTER_HOURS, Params)
from .risk import Summary, assess
from .stage import crop_stage

FMT = "%Y-%m-%dT%H:%M"
MAX_MISSING_DAYS = 3        # daily history gaps filled before GDD gives up and DAS is used
REQUIRED = ("temperature_2m", "dew_point_2m", "cloud_cover", "cloud_cover_low", "wind_speed_10m",
            "soil_temperature_0cm", "is_day")

DEMO_FIELD = {"fieldId": "f_7Kx2ab", "name": "Rameshwar's field", "lat": 27.99, "lon": 74.95,
              "crop": "mustard", "sowingDate": "2026-10-26", "powerStart": "18:00", "powerEnd": "23:00",
              "lang": "hi"}


# ---------------------------------------------------------------------------------------------------
def night_of(ingest: dict) -> date:
    """Which night this run is for.

    replay: ingest starts at 17:00 of the night.
    live: same rule as P2's list_fields: a run before noon belongs to the previous evening's night.
    """
    if ingest["mode"] == "replay":
        return date.fromisoformat(ingest["hourly"]["time"][0][:10])
    fetched = datetime.fromisoformat(ingest["fetchedAt"])
    return fetched.date() if fetched.hour >= 12 else fetched.date() - timedelta(days=1)


def night_times(night: date) -> list:
    start = datetime.combine(night, time(NIGHT_START_HOUR))
    return [(start + timedelta(hours=k)).strftime(FMT) for k in range(NIGHT_HOURS)]


def _window(values, index: dict, times: list) -> np.ndarray:
    """Pick the night hours out of a full series; hours not in the data become NaN."""
    return np.array([values[index[t]] if t in index and values[index[t]] is not None else np.nan
                     for t in times], dtype=float)


def _r(x, nd=1):
    """Round for output; NaN -> None."""
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), nd)


# ---------------------------------------------------------------------------------------------------
def is_stale(fetched_at: datetime, issued_at: datetime, night_inputs: dict) -> bool:
    """Contract: stale if issued_at - fetched_at > 6 h, OR more than 3 nulls (NaN) overnight in a
    required array. night_inputs maps each name in REQUIRED to its 16-hour night window (np.ndarray,
    NaN = missing). Stale forces level NONE and action NONE: Paala never advises on old data.
    """
    # exactly 6 h is still fresh; a negative age (fetch stamped after issue, e.g. replay) is not stale
    if issued_at - fetched_at > timedelta(hours=STALE_AFTER_HOURS):
        return True
    # counted per array: 2 gaps in wind + 2 in cloud is still usable, 4 gaps in one array is not
    return any(int(np.isnan(arr).sum()) > MAX_NULLS_OVERNIGHT for arr in night_inputs.values())


def daily_since_sowing(daily: Optional[dict], sowing: date, night: date) -> tuple:
    """Daily Tmax/Tmin lists for sowing .. night, or (None, None) to fall back to days after sowing.

    GDD is a sum, so a missing day would undercount it: up to MAX_MISSING_DAYS gaps are filled with the mean
    of the days present; more gaps, or a history that does not start at sowing, means no GDD at all."""
    if not daily or sowing > night:
        return None, None
    have = {t: (hi, lo) for t, hi, lo in zip(daily["time"], daily["temperature_2m_max"],
                                             daily["temperature_2m_min"]) if hi is not None and lo is not None}
    days = [(sowing + timedelta(days=k)).isoformat() for k in range((night - sowing).days + 1)]
    missing = [d for d in days if d not in have]
    if len(missing) > MAX_MISSING_DAYS or len(missing) == len(days):
        return None, None
    present = [have[d] for d in days if d in have]
    fill = (sum(h for h, _ in present) / len(present), sum(l for _, l in present) / len(present))
    pairs = [have.get(d, fill) for d in days]
    return [h for h, _ in pairs], [l for _, l in pairs]


def format_facts(summary: Summary, action: dict) -> dict:
    """The only numbers alerts may use. Temps 1 decimal (never '-0.0'), times HH:MM, percent int.
    Keys whose value is null are left out."""
    def temp(x):
        s = f"{x:.1f}"
        return "0.0" if s == "-0.0" else s

    out = {
        "minCanopy": temp(summary.minCanopy) if summary.minCanopy is not None else None,
        "coldestHour": summary.coldestHour[11:16] if summary.coldestHour else None,
        "frostOnset": summary.frostOnset[11:16] if summary.frostOnset else None,
        "latestStart": action["latestStart"][11:16] if action["latestStart"] else None,
        "pFrostPct": str(math.floor(summary.pFrostNight * 100 + 0.5)),
        "frostHours": str(summary.frostHours),
    }
    return {k: v for k, v in out.items() if v is not None}


# ---------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class NightInputs:
    w: dict                # deterministic 16 h windows, REQUIRED names
    p: Params              # params used (correction applied unless given explicitly)
    dT: np.ndarray
    tcan: np.ndarray
    p_hour: np.ndarray


def night_inputs(ingest: dict, field: dict, night: date, times: list, p: Optional[Params],
                 lead_days: int = 1) -> NightInputs:
    """Correction, canopy temperature and hourly frost probability for one night of the ingest.
    lead_days: how old the forecast for this night is at the 16:30 decision (1 tonight, 2 / 3 outlook)."""
    h = ingest["hourly"]
    index = {t: i for i, t in enumerate(h["time"])}
    w = {k: _window(h[k], index, times) for k in REQUIRED}

    ens = ingest.get("ensemble")
    m = None
    if ens:
        # members carry their own T, Td, cloud, wind; low cloud, soil and is_day come from the
        # deterministic forecast (the ensemble API has none of them)
        m = {k: np.array([_window(row, index, times) for row in ens[k]])
             for k in ("temperature_2m", "dew_point_2m", "cloud_cover", "wind_speed_10m")}
        if ens.get("family"):
            m["family"] = list(ens["family"])

    # no explicit params -> the fitted v2 correction for this night, place, forecast family and lead
    # (correction.py); explicit params are used as given, one bias and sigma for every member
    corr = None
    if p is None:
        corr = correction.for_night(night, float(ingest["lat"]), float(ingest["lon"]), w, m,
                                    field_offset=correction.usable_field_offset(field), lead_days=lead_days)
        p = replace(DEFAULT, bias=round(corr.shift, 2), sigma=round(corr.sigma, 2), version=corr.version)

    dT = delta_t(w["temperature_2m"], w["dew_point_2m"], w["cloud_cover"], w["cloud_cover_low"],
                 w["wind_speed_10m"], w["is_day"], p)
    tcan = canopy_temp(w["temperature_2m"], w["dew_point_2m"], w["cloud_cover"], w["cloud_cover_low"],
                       w["wind_speed_10m"], w["soil_temperature_0cm"], w["is_day"], p)

    if m is not None:
        bias_m = None if corr is None else corr.member_shift[:, None]
        tcan_m = canopy_temp(m["temperature_2m"], m["dew_point_2m"], m["cloud_cover"], w["cloud_cover_low"],
                             m["wind_speed_10m"], w["soil_temperature_0cm"], w["is_day"], p, bias=bias_m)
        p_hour = frost_prob(tcan_m, SIGMA_MEMBER if corr is None else corr.member_sigma)
    else:
        p_hour = frost_prob(tcan, p.sigma)
    return NightInputs(w, p, dT, tcan, p_hour)


def covers(ingest: dict, times: list) -> bool:
    """The ingest has every REQUIRED array for these hours, with at most MAX_NULLS_OVERNIGHT gaps each."""
    h = ingest["hourly"]
    index = {t: i for i, t in enumerate(h["time"])}
    return all(int(np.isnan(_window(h[k], index, times)).sum()) <= MAX_NULLS_OVERNIGHT for k in REQUIRED)


def build_outlook(ingest: dict, field: dict, night: date, stage, action: dict, stale: bool,
                  explicit: Optional[Params] = None) -> dict:
    """The next OUTLOOK_NIGHTS nights, each through the same pipeline as tonight with the error of a 2- or
    3-day-old forecast, plus the soil-preparation decision. A night the ingest does not fully cover (an
    older 36 h ingest, gaps) is left out. Tonight's crop stage is used: it moves little in two days."""
    nights = []
    if not stale:
        for k in OUTLOOK_NIGHTS:
            later = night + timedelta(days=k)
            times = night_times(later)
            if not covers(ingest, times):
                continue
            n = night_inputs(ingest, field, later, times, explicit, lead_days=k + 1)
            s = assess({"time": times, "tCanopy": n.tcan, "pFrost": n.p_hour}, stage, n.p)
            nights.append({"night": later.isoformat(), "leadDays": k + 1, "minCanopy": s.minCanopy,
                           "coldestHour": s.coldestHour, "pFrostNight": s.pFrostNight, "risk": s.risk,
                           "level": s.level})
    return {"nights": nights, "prepare": decide_prepare(action["type"], nights, night)}


def outlook_facts(outlook: Optional[dict]) -> dict:
    """Display strings for the soil-preparation advice (dates DD/MM, chance in percent); empty when none."""
    if not outlook or outlook["prepare"]["type"] != "PREPARE_SOIL":
        return {}
    pr = outlook["prepare"]
    target = next(n for n in outlook["nights"] if n["night"] == pr["forNight"])
    dm = lambda iso: f"{iso[8:10]}/{iso[5:7]}"
    return {"prepareFor": dm(pr["forNight"]), "prepareBy": dm(pr["byDate"]),
            "preparePFrostPct": str(math.floor(target["pFrostNight"] * 100 + 0.5))}


# ---------------------------------------------------------------------------------------------------
def run(ingest: dict, field: dict, p: Optional[Params] = None, now: Optional[datetime] = None) -> dict:
    issued = (now or datetime.now(IST)).astimezone(IST).replace(microsecond=0)
    p_explicit = p
    fetched = datetime.fromisoformat(ingest["fetchedAt"])
    night = night_of(ingest)
    times = night_times(night)

    n = night_inputs(ingest, field, night, times, p, lead_days=1)
    w, p, dT, tcan, p_hour = n.w, n.p, n.dT, n.tcan, n.p_hour

    stale = is_stale(fetched, issued, w)
    sowing = date.fromisoformat(field["sowingDate"])
    tmax, tmin = daily_since_sowing(ingest.get("daily"), sowing, night)
    stage = crop_stage(field["crop"], sowing, tmax, tmin, today=night)
    summary = assess({"time": times, "tCanopy": tcan, "pFrost": p_hour}, stage, p)
    if stale:
        summary = Summary(**{**summary.to_dict(), "level": "NONE"})

    reasons = []
    if summary.coldestHour:
        i = times.index(summary.coldestHour)
        reasons = reason_codes(*(_r(w[k][i], 2) for k in ("cloud_cover_low", "cloud_cover", "wind_speed_10m",
                                                          "temperature_2m", "dew_point_2m")), stage.name)
    # replay is judged as if issued at 17:00 on the night; live uses the real time
    decided_at = datetime.combine(night, time(17)) if ingest["mode"] == "replay" else issued
    power = (time.fromisoformat(field["powerStart"]), time.fromisoformat(field["powerEnd"]))
    action = decide_action(summary, power, decided_at, night, reasons).to_dict()
    outlook = None if ingest["mode"] == "replay" else build_outlook(ingest, field, night, stage, action, stale,
                                                                     explicit=p_explicit)

    run_id = field.get("runId") or f"r_{issued:%Y%m%dT%H%M}_{field['fieldId']}"
    return {
        "fieldId": field["fieldId"],
        "mode": ingest["mode"],
        "runId": run_id,
        "issuedAt": issued.isoformat(),
        "stale": stale,
        "night": night.isoformat(),
        "crop": field["crop"],
        "stage": stage.to_dict(),
        "hourly": [{"time": t, "t2m": _r(w["temperature_2m"][k]), "deltaT": _r(dT[k]),
                    "tCanopy": _r(tcan[k]), "pFrost": _r(p_hour[k], 2)} for k, t in enumerate(times)],
        "summary": summary.to_dict(),
        "action": action,
        "facts": {**format_facts(summary, action), **outlook_facts(outlook)},
        "observed": ingest.get("observed"),
        "params": p.to_dict(),
        **({} if outlook is None else {"outlook": outlook}),
    }


# ---------------------------------------------------------------------------------------------------
def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("ingest")
    ap.add_argument("--field", help="field record JSON (default: Rameshwar demo field)")
    ap.add_argument("--now", help="issue time, ISO-8601 with offset (default: fetchedAt + 36 s)")
    a = ap.parse_args(argv)

    with open(a.ingest, encoding="utf-8") as f:
        ingest = json.load(f)
    field = DEMO_FIELD
    if a.field:
        with open(a.field, encoding="utf-8") as f:
            field = json.load(f)
    now = (datetime.fromisoformat(a.now) if a.now
           else datetime.fromisoformat(ingest["fetchedAt"]) + timedelta(seconds=36))
    json.dump(run(ingest, field, now=now), sys.stdout, indent=2, ensure_ascii=False)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
