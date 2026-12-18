import json
import sys
from pathlib import Path

import pytest

MODEL_DIR = Path(__file__).resolve().parents[1]
REPO = MODEL_DIR.parent
FIXTURES = REPO / "fixtures"
CONTRACTS = REPO / "contracts"
sys.path.insert(0, str(MODEL_DIR))

REPLAY_KEYS = ("temperature_2m", "dew_point_2m", "relative_humidity_2m", "cloud_cover", "cloud_cover_low",
               "wind_speed_10m", "soil_temperature_0cm", "is_day")


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def replay_ingest(histfc_name: str, night: str, observed_min: float) -> dict:
    """Build a replay ingest output from a raw historical-forecast fixture (17:00 -> 09:00, 17 h).
    Stands in for the ingest Lambda's replay path until that exists."""
    h = load(FIXTURES / histfc_name)["hourly"]
    i0 = h["time"].index(f"{night}T17:00")
    return {"fieldId": "f_7Kx2ab", "mode": "replay", "lat": 27.99, "lon": 74.95,
            "fetchedAt": "2026-12-18T15:02:11+05:30", "timezone": "Asia/Kolkata",
            "hourly": {"time": h["time"][i0:i0 + 17], **{k: h[k][i0:i0 + 17] for k in REPLAY_KEYS}},
            "ensemble": None, "observed": {"minT2m": observed_min, "source": "ERA5"}}


@pytest.fixture(scope="session")
def model_validator():
    from jsonschema import Draft202012Validator
    return Draft202012Validator(load(CONTRACTS / "model_output.schema.json"))


@pytest.fixture(scope="session")
def ingest_validator():
    from jsonschema import Draft202012Validator
    return Draft202012Validator(load(CONTRACTS / "ingest_output.schema.json"))
