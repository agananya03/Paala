"""Save public Fatehpur forecasts and delayed ERA5 references locally, without notifications."""
import json
import math
import os
import tempfile
from datetime import date, datetime, time, timedelta
from pathlib import Path

import jsonschema

from local_pipeline_check import FIELD_EVENT, INGEST_DIR, MODEL_DIR, REPO, from_dynamo, load_module

DATA = REPO / ".paala-data" / "fatehpur"
ingest = load_module("demo_ingest", INGEST_DIR / "handler.py", INGEST_DIR)
model = load_module("demo_model", MODEL_DIR / "handler.py", MODEL_DIR)


def validate(payload, kind):
    path = REPO / "contracts" / f"{kind}_output.schema.json"
    jsonschema.Draft202012Validator(json.loads(path.read_text(encoding="utf8"))).validate(payload)


def save(path, value):
    """Publish only a complete JSON document. Never replace an earlier forecast."""
    encoded = json.dumps(value, allow_nan=False, separators=(",", ":"))
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        file.write(encoded.encode())
    try:
        os.link(file.name, path)
    except FileExistsError:
        pass
    finally:
        Path(file.name).unlink(missing_ok=True)


def capture(directory, now):
    night = ingest.default_night(now)
    path = directory / f"{night}.forecast.json"
    if path.exists():
        return
    if now.date() != night or not time(16, 30) <= now.time() < time(18):
        print("Outside pre-night window. Skipping forecast.")
        return
    snapshot = live_snapshot(now)
    save(path, snapshot)
    print(f"Saved {night} forecast. Ingest bytes: {len(json.dumps(snapshot['ingest']).encode())}")


def live_snapshot(now):
    night = ingest.default_night(now)
    demo = json.loads(FIELD_EVENT.read_text(encoding="utf8"))
    field = {k: from_dynamo(demo[k]) for k in
             ("fieldId", "lat", "lon", "crop", "powerStart", "powerEnd", "lang")}
    if (field["fieldId"], field["lat"], field["lon"]) != ("f_demo01", 27.99, 74.95):
        raise ValueError("Expected the public Fatehpur demo location")
    # Advance the synthetic sowing date to the most recent November 5.
    sowing = date(night.year, 11, 5)
    field["sowingDate"] = sowing.replace(year=night.year - int(sowing > night)).isoformat()
    field["runId"] = f"r_{now:%Y%m%dT%H%M}_{field['fieldId']}"
    weather = ingest.ingest_live(field, night, now)
    validate(weather, "ingest")
    output = model.lambda_handler({"ingest": weather, "field": field}, None)
    validate(output, "model")
    if output["night"] != str(night) or output["mode"] != "live" or output["stale"]:
        raise ValueError("No fresh forecast for this night")
    return {"field": field, "ingest": weather, "model": output}


def reference(night, field):
    om = ingest.om
    if (field["lat"], field["lon"]) != (27.99, 74.95):
        raise ValueError("Unexpected demo coordinates")
    params = {**om.base_params(field["lat"], field["lon"]), "start_date": str(night),
              "end_date": str(night + timedelta(days=1)), "hourly": "temperature_2m", "models": "era5"}
    raw = om.get_json(om.ARCHIVE_URL, params)
    start = datetime.combine(night, time(18))
    values = om.pick_hourly(raw, om.hour_axis(start, 16), ("temperature_2m",))["temperature_2m"]
    if len(values) != 16 or any(type(x) not in (int, float) or not math.isfinite(x) for x in values):
        raise ValueError("Incomplete ERA5 reference")
    return {"night": str(night), "source": "ERA5", "minT2m": om.overnight_min(raw, start)}


def backfill(directory, today):
    failed = 0
    for path in sorted(directory.glob("*.forecast.json")):
        night = date.fromisoformat(path.name.split(".")[0])
        target = directory / f"{night}.era5.json"
        if target.exists() or (today - night).days < 7:
            continue
        try:
            field = json.loads(path.read_text(encoding="utf8"))["field"]
            save(target, reference(night, field))
        except (OSError, ValueError, KeyError, TypeError, ingest.om.OpenMeteoError) as error:
            print(f"{night} reference pending: {type(error).__name__}")
            failed += 1
    return failed


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    now = datetime.now(ingest.IST).replace(microsecond=0)
    try:
        capture(DATA, now)
    finally:
        failed = backfill(DATA, now.date())
    return int(bool(failed))


if __name__ == "__main__":
    raise SystemExit(main())
