"""model/tools/checkin_feedback.py: check-in replies -> verification and per-field offsets."""
import importlib.util
import json
import math
import sys
from datetime import date

import numpy as np
import pytest

from conftest import MODEL_DIR
from paala_model import correction as cr

_spec = importlib.util.spec_from_file_location("checkin_feedback", MODEL_DIR / "tools" / "checkin_feedback.py")
cf = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = cf
_spec.loader.exec_module(cf)


def _run(fid, night, min_canopy, p, sigma=1.9, issued="16:30", mode="live"):
    out = {"fieldId": fid, "night": night, "issuedAt": f"{night}T{issued}:00+05:30", "stale": False,
           "summary": {"minCanopy": min_canopy, "pFrostNight": p, "level": "MEDIUM"}, "params": {"sigma": sigma}}
    return {"fieldId": fid, "mode": mode, "status": "SUCCEEDED", "output": json.dumps(out)}


def _checkin(fid, night, frost, action="nothing", damage="none"):
    return {"fieldId": fid, "alertKey": f"checkin#{night}", "kind": "checkin", "night": night,
            "answers": {"frost": frost, "action": action, "damage": damage}}


def _synthetic(true_offset, n, seed=1, fid="f_cold01"):
    """Nights where the field really is `true_offset` C away from Paala's canopy forecast."""
    rng = np.random.default_rng(seed)
    runs, cis = [], []
    for k in range(n):
        night = date.fromordinal(date(2026, 12, 1).toordinal() + k).isoformat()
        mu = rng.uniform(-1.5, 4.0)
        frost = (mu + true_offset + rng.normal(0, 1.0)) < 0
        runs.append(_run(fid, night, round(mu, 1), 0.5))
        cis.append(_checkin(fid, night, "yes" if frost else "no"))
    return cf.join(cis, runs)


def test_a_cold_field_gets_a_negative_offset_and_a_warm_one_positive():
    c = cr.coefficients()
    tau2 = c["station_sd_tau_c"] ** 2
    cold = cf.field_offset(_synthetic(-2.0, 120), tau2, tau2)
    warm = cf.field_offset(_synthetic(+2.0, 120, seed=2), tau2, tau2)
    assert cold["offset_c"] < -1.0 and warm["offset_c"] > 1.0 and cold["ready"] and warm["ready"]
    assert cold["offset_sd_c"] < cold["prior_sd_c"]


def test_few_replies_stay_near_zero():
    few = cf.field_offset(_synthetic(-2.0, 3), 1.0, 1.0)
    many = cf.field_offset(_synthetic(-2.0, 120), 1.0, 1.0)
    assert abs(few["offset_c"]) < abs(many["offset_c"]) and not few["ready"]


def test_irrigated_and_unsure_nights_are_not_judged():
    runs = [_run("f_abcd01", "2026-12-0%d" % d, 1.0, 0.4) for d in (1, 2, 3)]
    cis = [_checkin("f_abcd01", "2026-12-01", "no", action="irrigated"),
           _checkin("f_abcd01", "2026-12-02", "unsure"),
           _checkin("f_abcd01", "2026-12-03", "yes")]
    nights = cf.join(cis, runs)
    assert [n.judged for n in nights] == [False, False, True]
    assert cf.field_offset(nights, 1.0, 1.0)["nights"] == 1 and cf.calibration(nights)["nights"] == 1


def test_join_uses_the_last_live_run_of_the_night_and_skips_replay():
    runs = [_run("f_abcd01", "2026-12-01", 3.0, 0.1, issued="16:30"),
            _run("f_abcd01", "2026-12-01", -1.0, 0.7, issued="20:30"),
            _run("f_abcd01", "2026-12-01", 9.0, 0.0, issued="23:00", mode="replay")]
    (n,) = cf.join([_checkin("f_abcd01", "2026-12-01", "yes")], runs)
    assert (n.min_canopy, n.p_frost) == (-1.0, 0.7)


def test_reads_dynamodb_typed_scan_output(tmp_path):
    typed = {"Items": [{"fieldId": {"S": "f_abcd01"}, "kind": {"S": "checkin"}, "night": {"S": "2026-12-01"},
                        "answers": {"M": {"frost": {"S": "yes"}}}, "photoFileIds": {"L": []},
                        "lat": {"N": "27.99"}}]}
    p = tmp_path / "scan.json"
    p.write_text(json.dumps(typed), encoding="utf-8")
    (item,) = cf.read_items(p)
    assert item == {"fieldId": "f_abcd01", "kind": "checkin", "night": "2026-12-01",
                    "answers": {"frost": "yes"}, "photoFileIds": [], "lat": 27.99}


def test_place_variance_is_what_the_model_already_has():
    c = cr.coefficients()
    fatehpur = cf.place_var_for({"lat": 27.99, "lon": 74.95}, c)
    elsewhere = cf.place_var_for({"lat": 26.91, "lon": 75.79}, c)
    assert fatehpur == pytest.approx(c["sites"][0]["offset_sd_c"] ** 2)
    assert elsewhere == pytest.approx(c["station_sd_tau_c"] ** 2) and elsewhere > fatehpur


def test_a_cold_pocket_near_the_calibrated_station_can_still_be_learned():
    """Near Fatehpur the station offset is known to +-0.4 C, but a field in a hollow is not the station."""
    c = cr.coefficients()
    nights = _synthetic(-2.0, 120, seed=5)
    o = cf.field_offset(nights, cf.place_var_for({"lat": 27.99, "lon": 74.95}, c), c["station_sd_tau_c"] ** 2)
    assert o["offset_c"] < -1.3


# ---------------- the model side: frostOffsetC on the field record ----------------
def _det():
    t = np.linspace(11.0, 3.0, 16)
    return {"temperature_2m": t, "dew_point_2m": t - 8, "cloud_cover": np.zeros(16),
            "cloud_cover_low": np.zeros(16), "wind_speed_10m": np.ones(16)}


def test_model_adds_a_learned_field_offset_and_uses_its_sd():
    night = date(2026, 1, 10)
    base = cr.for_night(night, 26.91, 75.79, _det())
    learned = cr.for_night(night, 26.91, 75.79, _det(), field_offset=(-1.5, 0.6))
    assert learned.shift == pytest.approx(base.shift - 1.5)
    assert learned.sigma < base.sigma                       # the field's own record replaces tau


def test_implausible_field_offsets_are_ignored():
    assert cr.usable_field_offset({"frostOffsetC": -1.2, "frostOffsetSdC": 0.7}) == (-1.2, 0.7)
    for bad in ({}, {"frostOffsetC": -1.2}, {"frostOffsetC": 9.0, "frostOffsetSdC": 0.5},
                {"frostOffsetC": "x", "frostOffsetSdC": 0.5}, {"frostOffsetC": 1.0, "frostOffsetSdC": 0}):
        assert cr.usable_field_offset(bad) is None
