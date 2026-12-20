from datetime import date, datetime, time

import numpy as np
import pytest

from paala_model.action import decide_action, place_on_night, reason_codes
from paala_model.config import DEFAULT
from paala_model.risk import Summary, assess, level_for
from paala_model.stage import Stage, crop_stage, gdd_sum

NIGHT = date(2026, 12, 17)
TIMES = [f"2026-12-17T{h:02d}:00" for h in range(18, 24)] + [f"2026-12-18T{h:02d}:00" for h in range(0, 10)]
FLOWERING = Stage("flowering", None, 52, 1.0)


# ---------------- stage ----------------
def test_gdd_synthetic():
    # (20+10)/2-5 = 10 ; (4+0)/2-5 < 0 -> 0 ; None day skipped
    assert gdd_sum([20, 4, None], [10, 0, 5]) == pytest.approx(10.0)


@pytest.mark.parametrize("gdd,name,weight", [(449, "vegetative", 0.4), (450, "flowering", 1.0),
                                             (899, "flowering", 1.0), (900, "pod", 0.9),
                                             (1300, "maturity", 0.3)])
def test_mustard_gdd_thresholds(gdd, name, weight):
    # one day of (Tmax+Tmin)/2 - 5 = gdd
    s = crop_stage("mustard", date(2026, 10, 26), [gdd + 5 + 1], [gdd + 5 - 1], today=NIGHT)
    assert (s.name, s.weight) == (name, weight)


@pytest.mark.parametrize("das,name", [(44, "vegetative"), (45, "flowering"), (74, "flowering"),
                                      (75, "pod"), (110, "maturity")])
def test_das_fallback(das, name):
    s = crop_stage("mustard", date(2026, 10, 1), today=date.fromordinal(date(2026, 10, 1).toordinal() + das))
    assert s.name == name and s.gdd is None and s.das == das


def test_other_crops():
    assert crop_stage("wheat", date(2026, 11, 1), today=NIGHT).weight == 0.3
    assert crop_stage("potato", date(2026, 11, 1), today=NIGHT).name == "unknown"
    with pytest.raises(ValueError):
        crop_stage("rice", date(2026, 11, 1), today=NIGHT)


# ---------------- risk ----------------
@pytest.mark.parametrize("risk,level", [(0.0, "NONE"), (0.09, "NONE"), (0.1, "LOW"), (0.19, "LOW"),
                                        (0.2, "MEDIUM"), (0.3, "MEDIUM"), (0.49, "MEDIUM"), (0.5, "HIGH"), (1.0, "HIGH")])
def test_level_boundaries(risk, level):
    assert level_for(risk) == level


def _night(tc, pf):
    return {"time": TIMES, "tCanopy": np.array(tc, float), "pFrost": np.array(pf, float)}


def test_onset_is_first_hour_at_or_above_0_3():
    pf = [0.0] * 8 + [0.29, 0.30, 0.6, 0.2] + [0.0] * 4
    tc = [5.0] * 9 + [0.4, -0.5, 0.8] + [5.0] * 4
    s = assess(_night(tc, pf), FLOWERING, DEFAULT)
    assert s.frostOnset == TIMES[9]
    assert s.coldestHour == TIMES[10] and s.minCanopy == -0.5
    assert s.frostHours == 1 and s.pFrostNight == 0.6 and s.level == "HIGH"


def test_stage_weight_lowers_risk():
    s = assess(_night([0.0] * 16, [0.6] * 16), Stage("maturity", None, 130, 0.3), DEFAULT)
    assert s.risk == 0.18 and s.level == "LOW"


def test_all_missing_night():
    s = assess(_night([np.nan] * 16, [np.nan] * 16), FLOWERING, DEFAULT)
    assert s.minCanopy is None and s.coldestHour is None and s.level == "NONE"


# ---------------- action ----------------
def _summary(level, onset=None):
    return Summary(-0.9, "2026-12-18T05:00", onset, 3, 0.77, 0.77, level)


NOW = datetime(2026, 12, 17, 16, 30)


def test_window_before_deadline_irrigate():
    a = decide_action(_summary("HIGH", "2026-12-18T03:00"), (time(18), time(23)), NOW, NIGHT)
    assert a.type == "IRRIGATE_LIGHT" and a.latestStart == "2026-12-17T22:00"


def test_early_onset_moves_deadline():
    a = decide_action(_summary("HIGH", "2026-12-18T01:00"), (time(18), time(23)), NOW, NIGHT)
    assert a.latestStart == "2026-12-17T21:00"


def test_window_ends_before_deadline_uses_window_end_floored():
    a = decide_action(_summary("MEDIUM"), (time(17), time(20, 30)), NOW, NIGHT)
    assert a.type == "IRRIGATE_LIGHT" and a.latestStart == "2026-12-17T20:00"


def test_window_after_deadline_conflict():
    a = decide_action(_summary("HIGH", "2026-12-18T03:00"), (time(23), time(2)), NOW, NIGHT)
    assert a.type == "IRRIGATE_LIGHT_POWER_CONFLICT" and a.latestStart == "2026-12-17T22:00"
    assert a.powerWindow == {"start": "2026-12-17T23:00", "end": "2026-12-18T02:00"}


def test_low_watch_none_none():
    assert decide_action(_summary("LOW"), (time(18), time(23)), NOW, NIGHT).type == "WATCH"
    a = decide_action(_summary("NONE"), (time(18), time(23)), NOW, NIGHT)
    assert a.type == "NONE" and a.latestStart is None


def test_power_window_placement():
    assert place_on_night(time(4), NIGHT) == datetime(2026, 12, 18, 4)
    assert place_on_night(time(18), NIGHT) == datetime(2026, 12, 17, 18)


def test_reason_codes():
    assert reason_codes(0, 10, 1.2, 3.0, -2.0, "flowering") == ["CLEAR_SKY", "LOW_WIND", "DRY_AIR", "FLOWERING"]
    assert reason_codes(60, 100, 4.0, 3.0, 2.0, "pod") == []
    assert reason_codes(None, None, None, None, None, "flowering") == ["FLOWERING"]


# ---------------- daily history -> GDD stage (contract v1.1) ----------------
def test_daily_history_gives_a_gdd_stage():
    from paala_model.run import daily_since_sowing
    sow, night = date(2026, 1, 1), date(2026, 1, 10)
    days = [date(2026, 1, d).isoformat() for d in range(1, 11)]
    daily = {"time": days, "temperature_2m_max": [25.0] * 10, "temperature_2m_min": [5.0] * 10}
    tmax, tmin = daily_since_sowing(daily, sow, night)
    assert crop_stage("mustard", sow, tmax, tmin, today=night).gdd == pytest.approx(10 * 10.0)


def test_up_to_three_missing_days_are_filled_more_means_das():
    from paala_model.run import daily_since_sowing
    sow, night = date(2026, 1, 1), date(2026, 1, 10)
    days = [date(2026, 1, d).isoformat() for d in range(1, 11)]
    hi = [25.0] * 10
    hi[3] = hi[4] = hi[5] = None
    tmax, tmin = daily_since_sowing({"time": days, "temperature_2m_max": hi, "temperature_2m_min": [5.0] * 10},
                                    sow, night)
    assert len(tmax) == 10 and tmax[4] == pytest.approx(25.0)       # filled with the mean of the others
    hi[6] = None
    assert daily_since_sowing({"time": days, "temperature_2m_max": hi, "temperature_2m_min": [5.0] * 10},
                              sow, night) == (None, None)


def test_history_that_misses_the_sowing_days_is_not_used():
    from paala_model.run import daily_since_sowing
    days = [date(2026, 1, d).isoformat() for d in range(6, 11)]       # starts 5 days after sowing
    daily = {"time": days, "temperature_2m_max": [25.0] * 5, "temperature_2m_min": [5.0] * 5}
    assert daily_since_sowing(daily, date(2026, 1, 1), date(2026, 1, 10)) == (None, None)
    assert daily_since_sowing(None, date(2026, 1, 1), date(2026, 1, 10)) == (None, None)
