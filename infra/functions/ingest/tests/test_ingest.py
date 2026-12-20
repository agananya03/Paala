import io
import json
import urllib.error
from datetime import datetime, timedelta

import pytest

import handler
import openmeteo as om
from conftest import FIELD, FIXTURES, FakeOpenMeteo, load


# ---------------------------------------------------------------------------------------------------
# live
def test_live_from_fixtures_is_schema_valid(fake, clock, ingest_validator):
    clock("2026-12-18T16:30:05+05:30")
    out = handler.lambda_handler({"field": FIELD, "mode": "live", "night": "2026-12-18"})
    ingest_validator.validate(out)
    t = out["hourly"]["time"]
    assert (len(t), t[0], t[-1]) == (36, "2026-12-18T17:00", "2026-12-20T04:00")
    assert out["fetchedAt"] == "2026-12-18T16:30:05+05:30" and out["fieldId"] == FIELD["fieldId"]
    assert out["ensemble"]["members"] == 71                        # 40 ICON-EPS + 31 GEFS, controls kept
    assert all(len(m) == 36 for m in out["ensemble"]["temperature_2m"])
    # the saved forecast ends 2026-12-19 23:00: the last 5 hours are missing, not invented
    assert out["hourly"]["temperature_2m"][-5:] == [None] * 5
    assert None not in out["hourly"]["temperature_2m"][:31]


def test_live_asks_open_meteo_for_the_right_window_and_units(fake, clock):
    clock("2026-12-18T16:30:05+05:30")
    handler.lambda_handler({"field": FIELD, "mode": "live", "night": "2026-12-18"})
    for url in (om.FORECAST_URL, om.ENSEMBLE_URL):
        (p,) = fake.params_for(url)
        assert (p["start_hour"], p["end_hour"]) == ("2026-12-18T17:00", "2026-12-20T04:00")
        assert (p["wind_speed_unit"], p["timezone"]) == ("ms", "Asia/Kolkata")
    assert set(fake.params_for(om.FORECAST_URL)[0]["hourly"].split(",")) == set(om.HOURLY)


def test_live_before_noon_without_night_uses_previous_evening(fake, clock):
    clock("2026-12-19T03:00:00+05:30")
    out = handler.lambda_handler({"field": FIELD, "mode": "live"})
    assert out["hourly"]["time"][0] == "2026-12-18T17:00"


def test_live_feeds_the_model(fake, clock, model_validator):
    from paala_model.run import run
    clock("2026-12-18T16:30:05+05:30")
    ing = handler.lambda_handler({"field": FIELD, "mode": "live", "night": "2026-12-18"})
    out = run(ing, {**FIELD, "sowingDate": "2026-10-26"}, now=datetime.fromisoformat("2026-12-18T16:30:41+05:30"))
    model_validator.validate(out)
    assert out["night"] == "2026-12-18" and out["stale"] is False


# ---------------------------------------------------------------------------------------------------
# replay
def test_replay_24_25_jan_is_schema_valid(fake, clock, ingest_validator):
    clock("2026-12-18T16:30:05+05:30")
    out = handler.lambda_handler({"field": FIELD, "mode": "replay", "night": "2026-01-24"})
    ingest_validator.validate(out)
    t = out["hourly"]["time"]
    assert (len(t), t[0], t[-1]) == (17, "2026-01-24T17:00", "2026-01-25T09:00")
    assert out["ensemble"] is None
    # ERA5 minimum over 18:00 -> 09:00 from the saved archive file
    era = load("om_era5_2025-12-01_2026-01-31.json")["hourly"]
    i = era["time"].index("2026-01-24T18:00")
    assert out["observed"] == {"minT2m": round(min(era["temperature_2m"][i:i + 16]), 1), "source": "ERA5"}
    (p,) = fake.params_for(om.ARCHIVE_URL)
    assert p["models"] == "era5"           # so "source": "ERA5" is true, not Open-Meteo's best_match blend


@pytest.mark.parametrize("night", ["2026-01-11", "2026-01-24", "2026-01-25"])
def test_replay_feeds_the_model(fake, clock, model_validator, night):
    from paala_model.run import run
    clock("2026-12-18T16:30:05+05:30")
    ing = handler.lambda_handler({"field": FIELD, "mode": "replay", "night": night})
    out = run(ing, FIELD, now=datetime.fromisoformat("2026-12-18T16:30:41+05:30"))
    model_validator.validate(out)
    assert out["night"] == night and out["observed"]["source"] == "ERA5" and out["stale"] is False


def test_replay_without_era5_yet_raises(monkeypatch, clock):
    era = load("om_era5_2025-12-01_2026-01-31.json")
    era["hourly"]["temperature_2m"] = [None] * len(era["hourly"]["time"])
    monkeypatch.setattr(om, "get_json", FakeOpenMeteo(era5_override=era))
    clock("2026-12-18T16:30:05+05:30")
    with pytest.raises(om.OpenMeteoError, match="no ERA5"):
        handler.lambda_handler({"field": FIELD, "mode": "replay", "night": "2026-01-24"})


# ---------------------------------------------------------------------------------------------------
# normalising
TIMES = om.hour_axis(datetime(2026, 12, 18, 17), 36)


def raw_hourly(**cols):
    return {"hourly": {"time": list(TIMES), **cols}}


def test_pick_hourly_keeps_nulls_and_fills_missing_hours():
    raw = raw_hourly(**{k: [1.0] * 36 for k in om.HOURLY})
    raw["hourly"]["wind_speed_10m"][3] = None
    raw["hourly"] = {k: v[:30] for k, v in raw["hourly"].items()}         # API stopped 6 h early
    out = om.pick_hourly(raw, TIMES)
    assert out["wind_speed_10m"][3] is None and out["temperature_2m"][29:] == [1.0] + [None] * 6


def test_pick_hourly_missing_variable_raises():
    raw = raw_hourly(**{k: [1.0] * 36 for k in om.HOURLY if k != "soil_temperature_0cm"})
    with pytest.raises(om.OpenMeteoError, match="soil_temperature_0cm"):
        om.pick_hourly(raw, TIMES)


def test_pick_hourly_wrong_window_raises():
    raw = {"hourly": {"time": ["2020-01-01T00:00"], **{k: [1.0] for k in om.HOURLY}}}
    with pytest.raises(om.OpenMeteoError, match="no requested hours"):
        om.pick_hourly(raw, TIMES)


def ens_raw(n_members, hole=None):
    cols = {}
    for m in range(n_members):
        suf = "_icon_seamless_eps" if m == 0 else f"_member{m:02d}_icon_seamless_eps"
        for v in om.ENS_VARS:
            cols[v + suf] = [2.0] * 36
    if hole:
        cols[hole[0]][hole[1]] = None
    return raw_hourly(**cols)


def test_members_with_a_gap_overnight_are_dropped():
    out = om.parse_members(ens_raw(3, hole=("wind_speed_10m_member01_icon_seamless_eps", 5)), TIMES)  # 22:00
    assert out["members"] == 2


def test_member_gaps_outside_the_night_are_kept_as_none():
    out = om.parse_members(ens_raw(3, hole=("temperature_2m_member02_icon_seamless_eps", 30)), TIMES)  # next day
    assert out["members"] == 3 and None in out["temperature_2m"][2]


def test_no_usable_member_gives_none():
    assert om.parse_members({"hourly": {"time": list(TIMES)}}, TIMES) is None


def test_http_error_is_raised_for_step_functions(monkeypatch):
    def boom(req, timeout):
        raise urllib.error.HTTPError(req.full_url, 429, "Too Many", {}, io.BytesIO(b'{"reason": "limit"}'))
    monkeypatch.setattr(om.urllib.request, "urlopen", boom)
    with pytest.raises(om.OpenMeteoError, match="HTTP 429 limit"):
        om.get_json(om.FORECAST_URL, {"latitude": 1})


# ---------------------------------------------------------------------------------------------------
# fixture mode + event checks
def test_fixture_mode_moves_the_sample_to_tonight(monkeypatch, clock, ingest_validator, model_validator):
    from paala_model.config import Params
    from paala_model.run import run
    monkeypatch.setenv("INGEST_FIXTURE", "1")
    monkeypatch.setenv("FIXTURE_PATH", str(FIXTURES / "ingest_output_sample.json"))
    clock("2026-12-20T16:00:00+05:30")
    field = {**FIELD, "fieldId": "f_vikasTest", "sowingDate": "2026-10-26"}
    ing = handler.lambda_handler({"field": field, "mode": "live", "night": "2026-12-20"})
    ingest_validator.validate(ing)
    assert ing["hourly"]["time"][0] == "2026-12-20T17:00" and ing["fetchedAt"] == "2026-12-20T16:00:00+05:30"
    assert ing["fieldId"] == "f_vikasTest"
    sample = load("model_output_sample.json")
    out = run(ing, field, p=Params(**sample["params"]), now=datetime.fromisoformat("2026-12-20T16:00:36+05:30"))
    model_validator.validate(out)
    assert out["stale"] is False and out["summary"]["level"] == sample["summary"]["level"] == "HIGH"
    assert out["facts"]["minCanopy"] == sample["facts"]["minCanopy"]


def test_fixture_mode_replay_keeps_the_real_night(monkeypatch, clock, ingest_validator, model_validator):
    from paala_model.run import run
    monkeypatch.setenv("INGEST_FIXTURE", "1")
    monkeypatch.setenv("FIXTURE_PATH", str(FIXTURES / "ingest_output_replay_2026-01-24.json"))
    clock("2026-12-20T16:00:00+05:30")
    ing = handler.lambda_handler({"field": FIELD, "mode": "replay", "night": "2026-01-24"})
    ingest_validator.validate(ing)
    assert ing["hourly"]["time"][0] == "2026-01-24T17:00" and ing["fieldId"] == FIELD["fieldId"]
    out = run(ing, FIELD, now=datetime.fromisoformat("2026-12-20T16:00:36+05:30"))
    model_validator.validate(out)
    assert out["night"] == "2026-01-24" and out["observed"] == {"minT2m": 4.9, "source": "ERA5"}
    # served days after it was saved, it must still give advice (fitted v2 correction near Fatehpur:
    # p 0.52 at pod stage -> MEDIUM, just under HIGH; v1's HIGH came from a bias fitted on this night)
    assert ing["fetchedAt"] == "2026-12-20T16:00:00+05:30" and out["stale"] is False
    assert out["summary"]["level"] in ("MEDIUM", "HIGH") and out["action"]["type"] == "IRRIGATE_LIGHT"


def test_fixture_mode_rejects_wrong_mode(monkeypatch, clock):
    monkeypatch.setenv("INGEST_FIXTURE", "1")
    monkeypatch.setenv("FIXTURE_PATH", str(FIXTURES / "ingest_output_sample.json"))
    clock("2026-12-20T16:00:00+05:30")
    with pytest.raises(RuntimeError, match="fixture is mode 'live'"):
        handler.lambda_handler({"field": FIELD, "mode": "replay", "night": "2026-01-24"})


def test_bad_mode_raises():
    with pytest.raises(ValueError):
        handler.lambda_handler({"field": FIELD, "mode": "tomorrow"})


def test_default_night_rule():
    ist = handler.IST
    assert str(handler.default_night(datetime(2026, 12, 19, 11, 59, tzinfo=ist))) == "2026-12-18"
    assert str(handler.default_night(datetime(2026, 12, 19, 12, 0, tzinfo=ist))) == "2026-12-19"
