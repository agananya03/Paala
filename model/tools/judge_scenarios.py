"""Build the guest walkthrough from the January archive, without AWS or live alerts."""
import json
import sys
from copy import deepcopy
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "model"))
sys.path.insert(0, str(ROOT / "alerts/functions/notify"))
from paala_model.run import run
from templates import render_alert, SUPPORTED_LEVELS

DEST = ROOT / "web/lib/judgeScenarios.json"


def generate():
    def load(kind):
        path = ROOT / f"fixtures/{kind}_replay_2026-01-24.json"
        return json.loads(path.read_text(encoding="utf-8"))

    archive, field = load("ingest_output"), load("field")
    issued = datetime.fromisoformat(archive["fetchedAt"]) + timedelta(seconds=36)
    farms = [
        ("Evening pump", field),
        ("Late pump", dict(field, powerStart="23:00", powerEnd="04:00")),
        ("Later sowing", dict(field, sowingDate="2026-01-01")),
    ]
    scenarios = []
    for weather in ("Recorded forecast", "Colder air", "Overcast", "Breezy"):
        ingest = deepcopy(archive)
        h = ingest["hourly"]
        if weather == "Colder air":
            for key in ("temperature_2m", "dew_point_2m"):
                h[key] = [v - 2 for v in h[key]]
        elif weather == "Overcast":
            for key in ("cloud_cover", "cloud_cover_low"):
                h[key] = [100] * len(h[key])
        elif weather == "Breezy":
            h["wind_speed_10m"] = [6] * len(h["time"])
        for farm, inputs in farms:
            result = run(ingest, inputs, now=issued)
            summary, action = result["summary"], result["action"]
            message = None
            if summary["level"] in SUPPORTED_LEVELS:
                message = render_alert(result, dict(inputs, name="फतेहपुर का उदाहरण"))
            scenarios.append(dict(
                weather=weather, farm=farm, night=result["night"], sowing=inputs["sowingDate"],
                power=inputs["powerStart"] + "–" + inputs["powerEnd"], stage=result["stage"]["name"],
                weight=result["stage"]["weight"], risk=summary["risk"], level=summary["level"],
                probability=summary["pFrostNight"], action=action["type"],
                deadline=result["facts"].get("latestStart"), message=message,
                air=[row["t2m"] for row in result["hourly"]],
                crop=[row["tCanopy"] for row in result["hourly"]],
            ))
    return scenarios


if __name__ == "__main__":
    DEST.write_text(json.dumps(generate(), ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
