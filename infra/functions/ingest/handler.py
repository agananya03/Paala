"""Ingest Lambda (P1). Event {"field": {...}, "mode": "live"|"replay", "night": "YYYY-MM-DD"} -> ingest
output (contracts/ingest_output.schema.json). Standard library only (boto3 for fixture mode comes with
the Lambda runtime).

live    65 h from 17:00 of `night` (tonight and the next two nights, for the soil-preparation outlook),
        deterministic forecast + 71-member ensemble (tagged icon / gfs).
        Starting at 17:00 (not "now") keeps the whole night in the data even for runs after midnight.
both    daily Tmax/Tmin from the field's sowing date to the night (forecast archive) for growing degree
        days; best effort: if it fails the run goes on with daily = null and the model uses DAS.
replay  historical forecast ("as issued") for 17:00 `night` -> 09:00 next day; ensemble null;
        observed = ERA5 (models=era5, so the label is true) minimum over 18:00 -> 09:00.
fixture env INGEST_FIXTURE=1: return a saved ingest output instead of calling Open-Meteo, from
        FIXTURE_PATH (local file) or s3://FIXTURE_BUCKET/FIXTURE_KEY (live) / FIXTURE_KEY_REPLAY.
        Fixtures are stamped fetched-now (else the model calls them stale); a live one also moves to tonight.
"""
import json
import os
from datetime import date, datetime, time, timedelta, timezone

import openmeteo as om

IST = timezone(timedelta(hours=5, minutes=30), "IST")
LIVE_HOURS = 65            # 17:00 night -> 09:00 three mornings later: tonight + 2 outlook nights (18:00-09:00)
REPLAY_HOURS = 17          # 17:00 -> 09:00
NIGHT_START = time(17)


def lambda_handler(event, context=None):
    field, mode = event["field"], event.get("mode", "live")
    if mode not in ("live", "replay"):
        raise ValueError(f"mode must be live or replay, got {mode!r}")
    now = _now()
    night = date.fromisoformat(event["night"]) if event.get("night") else default_night(now)

    if os.environ.get("INGEST_FIXTURE") == "1":
        return from_fixture(field, mode, night, now)
    if mode == "live":
        return ingest_live(field, night, now)
    return ingest_replay(field, night, now)


def _now() -> datetime:
    return datetime.now(IST).replace(microsecond=0)


def default_night(now: datetime) -> date:
    """Same rule as list_fields: before noon belongs to the previous evening's night."""
    return now.date() if now.hour >= 12 else now.date() - timedelta(days=1)


def envelope(field: dict, mode: str, now: datetime) -> dict:
    return {"fieldId": field["fieldId"], "mode": mode, "lat": float(field["lat"]), "lon": float(field["lon"]),
            "fetchedAt": now.isoformat(), "timezone": "Asia/Kolkata"}


# ---------------------------------------------------------------------------------------------------
def ingest_live(field: dict, night: date, now: datetime) -> dict:
    start = datetime.combine(night, NIGHT_START)
    times = om.hour_axis(start, LIVE_HOURS)
    base = {**om.base_params(field["lat"], field["lon"]), **om.window_params(start, LIVE_HOURS)}

    fc = om.get_json(om.FORECAST_URL, {**base, "hourly": ",".join(om.HOURLY)})
    ens_raw = om.get_json(om.ENSEMBLE_URL, {**base, "hourly": ",".join(om.ENS_VARS), "models": om.ENS_MODELS})
    return {**envelope(field, "live", now),
            "hourly": om.pick_hourly(fc, times),
            "ensemble": om.parse_members(ens_raw, times),   # None if no complete member -> model uses sigma
            "observed": None,
            "daily": fetch_daily(field, night)}


def ingest_replay(field: dict, night: date, now: datetime) -> dict:
    start = datetime.combine(night, NIGHT_START)
    times = om.hour_axis(start, REPLAY_HOURS)
    days = {"start_date": night.isoformat(), "end_date": (night + timedelta(days=1)).isoformat()}
    base = om.base_params(field["lat"], field["lon"])

    hf = om.get_json(om.HISTFC_URL, {**base, **days, "hourly": ",".join(om.HOURLY)})
    era = om.get_json(om.ARCHIVE_URL, {**base, **days, "hourly": "temperature_2m", "models": "era5"})
    obs_min = om.overnight_min(era, start + timedelta(hours=1))
    if obs_min is None:   # ERA5 lags ~5 days; contract needs a number in replay
        raise om.OpenMeteoError(f"no ERA5 data yet for night {night}")
    return {**envelope(field, "replay", now),
            "hourly": om.pick_hourly(hf, times),
            "ensemble": None,
            "observed": {"minT2m": obs_min, "source": "ERA5"},
            "daily": fetch_daily(field, night)}


def fetch_daily(field: dict, night: date):
    """Daily Tmax/Tmin from sowing to the night, or None. Never raises: crop stage is not worth failing a
    frost run for (Step Functions would retry the whole ingest), so any error means daily = null."""
    try:
        sowing = date.fromisoformat(str(field.get("sowingDate", "")))
    except ValueError:
        return None
    if sowing > night or (night - sowing).days + 1 > om.MAX_DAILY_DAYS:
        return None
    params = {**om.base_params(field["lat"], field["lon"]), "start_date": sowing.isoformat(),
              "end_date": night.isoformat(), "daily": ",".join(om.DAILY)}
    try:
        return om.pick_daily(om.get_json(om.HISTFC_URL, params), sowing, night)
    except Exception as e:  # network, HTTP, timeout, malformed body: all mean "no daily"
        print(f"daily history unavailable for {field.get('fieldId')}: {e}")
        return None


# ---------------------------------------------------------------------------------------------------
def read_fixture(mode: str) -> dict:
    if os.environ.get("FIXTURE_PATH"):
        with open(os.environ["FIXTURE_PATH"], encoding="utf-8") as f:
            return json.load(f)
    key = os.environ.get("FIXTURE_KEY_REPLAY" if mode == "replay" else "FIXTURE_KEY")
    if not key:
        raise RuntimeError(f"fixture mode: no fixture configured for mode {mode!r}")
    import boto3  # only needed here; present in the Lambda runtime
    body = boto3.client("s3").get_object(Bucket=os.environ["FIXTURE_BUCKET"], Key=key)["Body"].read()
    return json.loads(body)


def from_fixture(field: dict, mode: str, night: date, now: datetime) -> dict:
    data = read_fixture(mode)
    if data.get("mode") != mode:
        raise RuntimeError(f"fixture is mode {data.get('mode')!r}, event asked for {mode!r}")
    data.update(fieldId=field["fieldId"], lat=float(field["lat"]), lon=float(field["lon"]))
    if mode == "live":   # move the saved night to tonight, so a fixture run looks like a fresh forecast
        shift = datetime.combine(night, NIGHT_START) - datetime.fromisoformat(data["hourly"]["time"][0])
        data["hourly"]["time"] = [(datetime.fromisoformat(t) + shift).strftime(om.FMT)
                                  for t in data["hourly"]["time"]]
    # both modes: the saved copy is served now. Without this a replay fixture turns "stale" 6 h after it was
    # saved and the model gives no advice (an archived forecast for a past night doesn't age).
    data["fetchedAt"] = now.isoformat()
    return data
