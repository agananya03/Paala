"""STUB ingest. Replaced by P1's real Lambda at ~Fri 7 PM.
Test hooks (to prove retry + catch in the graph):
  field name contains FAILFIELD -> always raises (caught -> RecordFailure)
  field name contains FLAKY     -> fails ~60% of calls (shows retries)"""
import random


def lambda_handler(event, context):
    field = event["field"]
    name = field.get("name", "")
    if "FAILFIELD" in name:
        raise RuntimeError("stub ingest: forced failure")
    if "FLAKY" in name and random.random() < 0.6:
        raise RuntimeError("stub ingest: flaky failure")

    return {
        "fieldId": field["fieldId"],
        "mode": event["mode"],
        "lat": field.get("lat", 27.99),
        "lon": field.get("lon", 74.95),
        "fetchedAt": "2026-12-18T16:30:05+05:30",
        "timezone": "Asia/Kolkata",
        "hourly": {"time": ["2026-12-18T17:00"], "temperature_2m": [12.1]},
        "ensemble": None,
        "observed": {"minT2m": -1.4, "source": "ERA5"} if event["mode"] == "replay" else None,
    }
