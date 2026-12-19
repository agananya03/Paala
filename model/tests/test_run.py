import copy
import json
import subprocess
import sys
from datetime import datetime, timedelta

import pytest

from conftest import FIXTURES, MODEL_DIR, load, replay_ingest
from paala_model.config import IST, Params
from paala_model.run import DEMO_FIELD, run

SAMPLE_IN = load(FIXTURES / "ingest_output_sample.json")
SAMPLE_OUT = load(FIXTURES / "model_output_sample.json")
ISSUED = datetime(2026, 12, 17, 16, 30, 41, tzinfo=IST)

REPLAYS = [  # (fixture, night, ERA5 overnight min used as 'observed')
    ("om_histfc_2026-01-11_12.json", "2026-01-11", 3.0),
    ("om_histfc_2026-01-24_25.json", "2026-01-24", 3.1),
    ("om_histfc_2026-01-25_26.json", "2026-01-25", 3.3),
]
REPLAY_FIELD = {**DEMO_FIELD, "sowingDate": "2025-11-05", "runId": "r_test01"}


def _errors(validator, obj):
    return [f"{'/'.join(map(str, e.path))}: {e.message}" for e in validator.iter_errors(obj)]


def test_sample_output_is_schema_valid(model_validator):
    assert _errors(model_validator, run(SAMPLE_IN, DEMO_FIELD, now=ISSUED)) == []


def test_sample_reproduces_hand_built_sample():
    """run() must give the same numbers the sample generator computed for P2/P3/P4. The sample was made
    with params v0.3.0 (it says so in its "params"), so it is reproduced with those, not today's defaults."""
    out = run(SAMPLE_IN, DEMO_FIELD, p=Params(**SAMPLE_OUT["params"]), now=ISSUED)
    for key in ("hourly", "summary", "action", "facts", "night", "runId", "issuedAt", "params"):
        assert out[key] == SAMPLE_OUT[key], key


def test_replay_24_25_jan_dips_below_zero_with_measured_bias(model_validator):
    """Done criterion: with the v1.0.0 (measured) bias the IMD -2.7 C night replays as frost."""
    ingest = load(FIXTURES / "ingest_output_replay_2026-01-24.json")
    out = run(ingest, REPLAY_FIELD, now=ISSUED)
    assert _errors(model_validator, out) == []
    assert out["params"]["version"] == "1.0.0"
    assert out["summary"]["minCanopy"] < 0 and out["summary"]["level"] == "HIGH"
    assert out["action"]["type"] == "IRRIGATE_LIGHT"


@pytest.mark.parametrize("fixture,night,obs", REPLAYS)
def test_replay_is_schema_valid(fixture, night, obs, model_validator, ingest_validator):
    ingest = replay_ingest(fixture, night, obs)
    assert _errors(ingest_validator, ingest) == []
    out = run(ingest, REPLAY_FIELD, now=ISSUED)
    assert _errors(model_validator, out) == []
    assert out["mode"] == "replay" and out["night"] == night and out["observed"]["minT2m"] == obs
    assert out["stale"] is False                     # replay judges age against its own fetch
    assert len(out["hourly"]) == 16 and out["hourly"][0]["time"] == f"{night}T18:00"


def test_old_data_is_stale_and_gives_no_advice(model_validator):
    out = run(SAMPLE_IN, DEMO_FIELD, now=ISSUED + timedelta(hours=7))
    assert out["stale"] is True
    assert out["summary"]["level"] == "NONE" and out["action"]["type"] == "NONE"
    assert _errors(model_validator, out) == []


def test_six_hours_is_not_yet_stale():
    fetched = datetime.fromisoformat(SAMPLE_IN["fetchedAt"])
    assert run(SAMPLE_IN, DEMO_FIELD, now=fetched + timedelta(hours=6))["stale"] is False


def test_four_overnight_nulls_is_stale():
    ingest = copy.deepcopy(SAMPLE_IN)
    i = ingest["hourly"]["time"].index("2026-12-18T01:00")
    for k in range(4):
        ingest["hourly"]["wind_speed_10m"][i + k] = None
    assert run(ingest, DEMO_FIELD, now=ISSUED)["stale"] is True


def test_three_overnight_nulls_is_not_stale():
    ingest = copy.deepcopy(SAMPLE_IN)
    i = ingest["hourly"]["time"].index("2026-12-18T01:00")
    for k in range(3):
        ingest["hourly"]["wind_speed_10m"][i + k] = None
    out = run(ingest, DEMO_FIELD, now=ISSUED)
    assert out["stale"] is False
    assert out["hourly"][7]["tCanopy"] is None       # 01:00 row has no value, not a fake one


def test_no_ensemble_falls_back_to_sigma(model_validator):
    ingest = copy.deepcopy(SAMPLE_IN)
    ingest["ensemble"] = None
    out = run(ingest, DEMO_FIELD, now=ISSUED)
    assert _errors(model_validator, out) == []
    assert out["summary"]["level"] == "HIGH"


def test_live_run_before_noon_is_last_night():
    ingest = copy.deepcopy(SAMPLE_IN)
    ingest["fetchedAt"] = "2026-12-18T03:00:05+05:30"
    out = run(ingest, DEMO_FIELD, now=datetime(2026, 12, 18, 3, 0, 40, tzinfo=IST))
    assert out["night"] == "2026-12-17"


def test_cli_prints_valid_output(model_validator):
    r = subprocess.run([sys.executable, "-m", "paala_model.run", str(FIXTURES / "ingest_output_sample.json")],
                       cwd=MODEL_DIR, capture_output=True, text=True, check=True)
    out = json.loads(r.stdout)
    assert _errors(model_validator, out) == [] and out["stale"] is False


def test_handler():
    sys.path.insert(0, str(MODEL_DIR))
    from handler import lambda_handler
    out = lambda_handler({"ingest": SAMPLE_IN, "field": {**DEMO_FIELD, "runId": "r_x"}}, None)
    assert out["runId"] == "r_x"


# ---------------------------------------------------------------------------------------------------
# the measured bias applies only near Fatehpur
from paala_model.config import CALIBRATION_RADIUS_KM, DEFAULT, UNCALIBRATED_SIGMA, distance_km, params_for  # noqa: E402


def test_distance_km_is_sane():
    assert distance_km(27.99, 74.95, 27.99, 74.95) == 0
    assert 140 < distance_km(27.99, 74.95, 26.91, 75.79) < 150          # Fatehpur -> Jaipur ~145 km


def test_params_near_fatehpur_keep_the_measured_bias():
    assert params_for(28.10, 75.05) == DEFAULT                          # ~15 km away
    assert DEFAULT.bias == -3.6


def test_params_far_away_drop_the_bias_and_widen_sigma():
    p = params_for(30.90, 75.85)                                        # Ludhiana, Punjab
    assert (p.bias, p.sigma, p.version) == (0.0, UNCALIBRATED_SIGMA, DEFAULT.version)


@pytest.mark.parametrize("lat,lon,bias", [(27.99, 74.95, -3.6), (26.91, 75.79, 0.0)])
def test_run_picks_params_from_the_field_location(lat, lon, bias, model_validator):
    ingest = {**load(FIXTURES / "ingest_output_replay_2026-01-24.json"), "lat": lat, "lon": lon}
    out = run(ingest, REPLAY_FIELD, now=ISSUED)
    assert _errors(model_validator, out) == []
    assert out["params"]["bias"] == bias
    if bias == 0.0:   # same weather, no Fatehpur cold-pocket correction -> no frost warning
        assert out["summary"]["minCanopy"] > 1 and out["summary"]["level"] in ("NONE", "LOW")


def test_explicit_params_are_never_overridden():
    ingest = {**load(FIXTURES / "ingest_output_replay_2026-01-24.json"), "lat": 30.9, "lon": 75.85}
    assert run(ingest, REPLAY_FIELD, p=DEFAULT, now=ISSUED)["params"]["bias"] == -3.6
    assert CALIBRATION_RADIUS_KM == 25.0
