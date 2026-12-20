import json
import sys
from datetime import datetime
from pathlib import Path

import pytest

INGEST_DIR = Path(__file__).resolve().parents[1]
REPO = INGEST_DIR.parents[2]
FIXTURES, CONTRACTS = REPO / "fixtures", REPO / "contracts"
sys.path.insert(0, str(INGEST_DIR))          # ingest's handler/openmeteo first
sys.path.append(str(REPO / "model"))         # paala_model, for the ingest -> model checks

import openmeteo as om  # noqa: E402


def load(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def _slice(raw, keep):
    h = raw["hourly"]
    idx = [i for i, t in enumerate(h["time"]) if keep(t)]
    return {**raw, "hourly": {k: [v[i] for i in idx] for k, v in h.items()}}


class FakeOpenMeteo:
    """Stands in for om.get_json: answers from saved fixtures, honouring start_hour/end_hour and
    start_date/end_date the way the real API does (only hours it has are returned)."""

    def __init__(self, era5_override=None):
        self.calls = []
        self.era5_override = era5_override

    def __call__(self, url, params):
        self.calls.append((url, dict(params)))
        if url == om.FORECAST_URL:
            raw = load("om_live_fatehpur.json")
        elif url == om.ENSEMBLE_URL:
            raw = load("om_ensemble_live_fatehpur.json")
        elif url == om.HISTFC_URL and "daily" in params:      # sowing -> night Tmax/Tmin
            raw = load("om_daily_fatehpur.json")
            d = raw["daily"]
            idx = [i for i, t in enumerate(d["time"]) if params["start_date"] <= t <= params["end_date"]]
            return {**raw, "daily": {k: [v[i] for i in idx] for k, v in d.items()}}
        elif url == om.HISTFC_URL:
            raw = load(f"om_histfc_{params['start_date']}_{params['end_date'][-2:]}.json")
        elif url == om.ARCHIVE_URL:
            raw = self.era5_override or load("om_era5_2025-12-01_2026-01-31.json")
        else:
            raise AssertionError(url)
        if "start_hour" in params:
            return _slice(raw, lambda t: params["start_hour"] <= t <= params["end_hour"])
        return _slice(raw, lambda t: params["start_date"] <= t[:10] <= params["end_date"])

    def params_for(self, url):
        return [p for u, p in self.calls if u == url]


@pytest.fixture
def fake(monkeypatch):
    f = FakeOpenMeteo()
    monkeypatch.setattr(om, "get_json", f)
    return f


@pytest.fixture
def clock(monkeypatch):
    import handler

    def set_now(iso):
        monkeypatch.setattr(handler, "_now", lambda: datetime.fromisoformat(iso))
    return set_now


def _validator(name):
    from jsonschema import Draft202012Validator
    schema = json.loads((CONTRACTS / name).read_text(encoding="utf-8"))
    return Draft202012Validator(schema)


@pytest.fixture(scope="session")
def ingest_validator():
    return _validator("ingest_output.schema.json")


@pytest.fixture(scope="session")
def model_validator():
    return _validator("model_output.schema.json")


FIELD = {"fieldId": "f_7Kx2ab", "name": "Rameshwar - mustard", "lat": 27.99, "lon": 74.95, "crop": "mustard",
         "sowingDate": "2025-11-05", "powerStart": "18:00", "powerEnd": "23:00", "lang": "hi"}
