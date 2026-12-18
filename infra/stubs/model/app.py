"""STUB model. Returns a hard-coded HIGH-frost output shaped like
contracts/model_output.schema.json. Replaced by P1's real Lambda."""


def lambda_handler(event, context):
    field = event["field"]
    ingest = event["ingest"]
    return {
        "fieldId": field["fieldId"],
        "mode": ingest["mode"],
        "runId": field.get("runId", "r_stub"),
        "issuedAt": "2026-12-18T16:30:41+05:30",
        "stale": False,
        "night": "2026-12-18",
        "crop": field.get("crop", "mustard"),
        "stage": {"name": "flowering", "gdd": 612.4, "das": 52, "weight": 1.0},
        "hourly": [
            {"time": "2026-12-19T04:00", "t2m": 2.6, "deltaT": 2.9, "tCanopy": -0.3, "pFrost": 0.58}
        ],
        "summary": {
            "minCanopy": -0.3,
            "coldestHour": "2026-12-19T05:00",
            "frostOnset": "2026-12-19T03:00",
            "frostHours": 4,
            "pFrostNight": 0.62,
            "risk": 0.62,
            "level": "HIGH",
        },
        "action": {
            "type": "IRRIGATE_LIGHT",
            "latestStart": "2026-12-18T22:00",
            "powerWindow": {"start": "2026-12-18T18:00", "end": "2026-12-18T23:00"},
            "reasonCodes": ["CLEAR_SKY", "LOW_WIND", "FLOWERING"],
        },
        "facts": {
            "minCanopy": "-0.3", "coldestHour": "05:00", "frostOnset": "03:00",
            "latestStart": "22:00", "pFrostPct": "62", "frostHours": "4",
        },
        "observed": ingest.get("observed"),
        "params": {"dTmax": 4.0, "w0": 3.0, "soilBlend": 0.3, "sigma": 1.2, "bias": -0.8, "version": "stub"},
    }
