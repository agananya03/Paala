"""Two-stage advice: the soil-preparation outlook (next two nights) and how it yields to tonight."""
from datetime import date, datetime, timedelta

import pytest

from paala_model.action import decide_prepare
from paala_model.correction import coefficients, lead_for
from paala_model.run import DEMO_FIELD, run

NIGHT = date(2026, 12, 18)
KEYS = ("temperature_2m", "dew_point_2m", "relative_humidity_2m", "cloud_cover", "cloud_cover_low",
        "wind_speed_10m", "soil_temperature_0cm", "is_day")
MILD = {"temperature_2m": 12.0, "dew_point_2m": 8.0, "relative_humidity_2m": 75.0, "cloud_cover": 90.0,
        "cloud_cover_low": 80.0, "wind_speed_10m": 4.0, "soil_temperature_0cm": 13.0}
FROSTY = {"temperature_2m": -1.0, "dew_point_2m": -9.0, "relative_humidity_2m": 50.0, "cloud_cover": 0.0,
          "cloud_cover_low": 0.0, "wind_speed_10m": 0.5, "soil_temperature_0cm": 0.0}


def live_ingest(nights: tuple, hours: int = 65) -> dict:
    """A live ingest from 17:00 on NIGHT; nights[k] is MILD or FROSTY for night k (0 = tonight)."""
    start = datetime.combine(NIGHT, datetime.min.time()) + timedelta(hours=17)
    times = [start + timedelta(hours=k) for k in range(hours)]
    hourly = {"time": [t.strftime("%Y-%m-%dT%H:%M") for t in times]}
    for key in KEYS:
        col = []
        for t in times:
            k = min((t - timedelta(hours=12)).date().toordinal() - NIGHT.toordinal(), len(nights) - 1)
            if key == "is_day":
                col.append(1 if 7 <= t.hour < 18 else 0)
            else:
                col.append(nights[max(k, 0)][key])
        hourly[key] = col
    return {"fieldId": "f_7Kx2ab", "mode": "live", "lat": 27.99, "lon": 74.95,
            "fetchedAt": "2026-12-18T16:30:00+05:30", "timezone": "Asia/Kolkata",
            "hourly": hourly, "ensemble": None, "observed": None}


NOW = datetime.fromisoformat("2026-12-18T16:30:36+05:30")


# ---------------------------------------------------------------------------------------------- decision
def test_tonight_irrigation_always_wins():
    nights = [{"night": "2026-12-19", "level": "HIGH"}]
    for t in ("IRRIGATE_LIGHT", "IRRIGATE_LIGHT_POWER_CONFLICT"):
        assert decide_prepare(t, nights, NIGHT)["type"] == "NONE"


def test_risky_tomorrow_means_wet_the_soil_today():
    p = decide_prepare("NONE", [{"night": "2026-12-19", "level": "MEDIUM"}], NIGHT)
    assert p == {"type": "PREPARE_SOIL", "forNight": "2026-12-19", "byDate": "2026-12-18", "level": "MEDIUM"}


def test_risky_night_after_means_wet_the_soil_tomorrow_and_earliest_night_wins():
    nights = [{"night": "2026-12-19", "level": "LOW"}, {"night": "2026-12-20", "level": "HIGH"}]
    assert decide_prepare("WATCH", nights, NIGHT)["byDate"] == "2026-12-19"
    nights = [{"night": "2026-12-19", "level": "MEDIUM"}, {"night": "2026-12-20", "level": "HIGH"}]
    assert decide_prepare("WATCH", nights, NIGHT)["forNight"] == "2026-12-19"


def test_low_outlook_is_no_advice():
    nights = [{"night": "2026-12-19", "level": "LOW"}, {"night": "2026-12-20", "level": "NONE"}]
    assert decide_prepare("NONE", nights, NIGHT)["type"] == "NONE"


# --------------------------------------------------------------------------------------------- lead time
def test_older_forecasts_are_never_sharper():
    c = coefficients()
    by_day = c["lead_time_by_day"]
    for fam in c["families"]:
        sds = [by_day[str(k)]["extra_sd_c"][fam] for k in (1, 2, 3)]
        assert sds == sorted(sds), (fam, sds)


def test_lead_falls_back_to_day_one_without_the_table():
    c = {"lead_time": {"mean_shift_c": {"ifs": 0.4}, "extra_sd_c": {"ifs": 0.9}}}
    assert lead_for(c, 3) == c["lead_time"]
    assert lead_for({}, 2) == {}


# ------------------------------------------------------------------------------------------- whole run
def test_quiet_tonight_frosty_tomorrow_gives_soil_preparation(model_validator):
    out = run(live_ingest((MILD, FROSTY, MILD)), DEMO_FIELD, now=NOW)
    assert not list(model_validator.iter_errors(out))
    assert out["summary"]["level"] in ("NONE", "LOW")
    nights = out["outlook"]["nights"]
    assert [n["night"] for n in nights] == ["2026-12-19", "2026-12-20"]
    assert [n["leadDays"] for n in nights] == [2, 3]
    assert nights[0]["level"] in ("MEDIUM", "HIGH") and nights[1]["level"] in ("NONE", "LOW")
    assert out["outlook"]["prepare"]["type"] == "PREPARE_SOIL"
    assert out["facts"]["prepareFor"] == "19/12" and out["facts"]["prepareBy"] == "18/12"


def test_frosty_tonight_is_irrigation_not_preparation(model_validator):
    out = run(live_ingest((FROSTY, FROSTY, FROSTY)), DEMO_FIELD, now=NOW)
    assert not list(model_validator.iter_errors(out))
    assert out["action"]["type"].startswith("IRRIGATE")
    assert out["outlook"]["prepare"]["type"] == "NONE"
    assert "prepareFor" not in out["facts"]


def test_short_ingest_has_no_outlook_nights(model_validator):
    out = run(live_ingest((MILD, FROSTY), hours=36), DEMO_FIELD, now=NOW)
    assert not list(model_validator.iter_errors(out))
    assert out["outlook"]["nights"] == [] and out["outlook"]["prepare"]["type"] == "NONE"


def test_stale_run_gives_no_outlook(model_validator):
    out = run(live_ingest((MILD, FROSTY, FROSTY)), DEMO_FIELD, now=NOW + timedelta(hours=7))
    assert out["stale"] and out["outlook"]["nights"] == [] and out["outlook"]["prepare"]["type"] == "NONE"
    assert not list(model_validator.iter_errors(out))


def test_same_frost_is_less_certain_further_ahead():
    """The outlook night carries the wider spread of an older forecast."""
    out = run(live_ingest((FROSTY, FROSTY, FROSTY)), DEMO_FIELD, now=NOW)
    ahead = {n["leadDays"]: n["pFrostNight"] for n in out["outlook"]["nights"]}
    tonight = out["summary"]["pFrostNight"]
    assert tonight >= ahead[2] >= ahead[3] - 1e-9
    assert tonight > ahead[3] or tonight == pytest.approx(1.0)


def test_replay_has_no_outlook():
    from conftest import replay_ingest
    out = run(replay_ingest("om_histfc_2026-01-24_25.json", "2026-01-24", -0.5),
              DEMO_FIELD, now=NOW)
    assert "outlook" not in out
