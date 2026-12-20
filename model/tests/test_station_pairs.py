"""Offline tests for model/tools/build_station_pairs.py (no network)."""
import importlib.util
import sys
from datetime import date, datetime, timedelta

import pytest

from conftest import MODEL_DIR

_spec = importlib.util.spec_from_file_location("build_station_pairs", MODEL_DIR / "tools" / "build_station_pairs.py")
bsp = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = bsp          # @dataclass looks its module up in sys.modules
_spec.loader.exec_module(bsp)


def test_parse_tenths_and_missing():
    assert bsp.parse_tenths("+0046,1") == 4.6
    assert bsp.parse_tenths("-0007,1") == -0.7
    assert bsp.parse_tenths("+9999,9") is None
    assert bsp.parse_tenths("+0046,3") is None      # erroneous quality code
    assert bsp.parse_tenths("") is None


def test_parse_ka_minimum_and_maximum():
    assert bsp.parse_ka("240,N,+0038,1") == (24.0, "N", 3.8)
    assert bsp.parse_ka("240,M,+0160,1") == (24.0, "M", 16.0)
    assert bsp.parse_ka("240,N,-0005,1") == (24.0, "N", -0.5)
    assert bsp.parse_ka("999,9,+9999,9") is None
    assert bsp.parse_ka("240,N,+0038,7") is None     # erroneous


def test_parse_wind_calm_and_missing():
    assert bsp.parse_wind("999,9,C,0000,1") == 0.0
    assert bsp.parse_wind("140,1,N,0005,1") == 0.5
    assert bsp.parse_wind("999,9,9,9999,9") is None


def _row(dt, ka1="", ka2="", rtype="FM-12", tmp="+0046,1"):
    return {"DATE": dt, "REPORT_TYPE": rtype, "KA1": ka1, "KA2": ka2, "TMP": tmp, "DEW": "+0041,1",
            "WND": "999,9,C,0000,1"}


def test_morning_reports_uses_0300utc_synop_only():
    rows = [
        _row("2024-01-10T03:00:00", "240,M,+0160,1", "240,N,+0038,1"),
        _row("2024-01-10T12:00:00", "240,M,+0200,1", "240,N,+0010,1"),     # 12 UTC: ignored
        _row("2024-01-11T03:00:00", "240,N,-0005,1", "240,M,+0180,1"),     # order of KA fields varies
        _row("2024-01-12T03:00:00", "240,N,+0099,1", rtype="FM-15"),       # METAR: ignored
    ]
    rep = bsp.morning_reports(rows)
    assert set(rep) == {date(2024, 1, 10), date(2024, 1, 11)}
    assert rep[date(2024, 1, 10)]["tmin"] == 3.8 and rep[date(2024, 1, 10)]["tmax"] == 16.0
    assert rep[date(2024, 1, 11)]["tmin"] == -0.5 and rep[date(2024, 1, 11)]["tmax"] == 18.0
    assert rep[date(2024, 1, 10)]["wind"] == 0.0


def _hourly(start: datetime, temps: list, **extra) -> dict:
    times = [(start + timedelta(hours=k)).strftime("%Y-%m-%dT%H:%M") for k in range(len(temps))]
    h = {"time": times, "temperature_2m": temps}
    n = len(temps)
    h.update({k: extra.get(k, [0.0] * n) for k in ("dew_point_2m", "wind_speed_10m", "cloud_cover",
                                                    "cloud_cover_low", "soil_temperature_0cm")})
    return bsp.index_hourly({"hourly": h})


def test_night_window_matches_imd_0830_day():
    # 00:00 on 9 Jan .. 23:00 on 10 Jan. The IMD day for night 9 Jan is 09:00 (9th) .. 08:00 (10th): its
    # minimum is 06:00 on the 10th. A colder 09:00 on the 10th belongs to the next IMD day, but it is still
    # inside Paala's 16-hour night window (18:00 -> 09:00 inclusive, config.py), so the two minima differ.
    start = datetime(2024, 1, 9, 0)
    temps = [10.0] * 48
    temps[24 + 6] = 1.0     # 06:00 on the 10th
    temps[24 + 9] = -5.0    # 09:00 on the 10th (next IMD day, last hour of Paala's night)
    temps[8] = -4.0         # 08:00 on the 9th (previous IMD day)
    s = bsp.summarise_night(_hourly(start, temps), date(2024, 1, 9))
    assert s["fc_tmin_c"] == 1.0
    assert s["fc_tmin_hour"] == "06:00"
    assert s["fc_tmin_night_c"] == -5.0


def test_incomplete_day_gives_no_minimum():
    start = datetime(2024, 1, 9, 0)
    temps = [10.0] * 48
    temps[30] = None
    assert bsp.summarise_night(_hourly(start, temps), date(2024, 1, 9))["fc_tmin_c"] is None


def test_dew_point_depression_is_night_mean():
    start = datetime(2024, 1, 9, 0)
    temps = [5.0] * 48
    dews = [1.0] * 48
    s = bsp.summarise_night(_hourly(start, temps, dew_point_2m=dews), date(2024, 1, 9))
    assert s["fc_dpd_night_c"] == pytest.approx(4.0)


def test_winter_covers_november_to_february():
    nights = bsp.winter_nights(2023)
    assert nights[0] == date(2023, 11, 1) and nights[-1] == date(2024, 2, 29)   # leap year
    assert len(bsp.winter_nights(2024)) == 30 + 31 + 31 + 28


def test_no_station_is_the_uttar_pradesh_fatehpur():
    assert all(s.usaf != "424710" for s in bsp.STATIONS)


def _fit_row(flags, obs=1.0, fc=3.0):
    return {"obs_tmin_c": obs, "fc_tmin_c": fc, "qc_flags": list(flags)}


def test_neighbour_outlier_alone_is_kept():
    # Sikar -2.5 C on 19 Dec 2021: far below its neighbours but confirmed by the press -> real frost
    assert bsp.fit_ok(_fit_row(["neighbours median +3.1"], obs=-2.5))


def test_neighbour_outlier_contradicted_by_press_is_excluded():
    # Alwar 19 Dec 2021: NOAA 6.4, press 0.4, neighbours ~0 -> NOAA value is the error
    assert not bsp.fit_ok(_fit_row(["neighbours median +0.1", "press differs 6.0"], obs=6.4))


def test_small_press_difference_is_kept():
    assert bsp.fit_ok(_fit_row(["neighbours median +0.1", "press differs 0.5"]))
    assert bsp.fit_ok(_fit_row(["press differs 3.0"]))          # press alone does not overrule NOAA


def test_missing_values_and_impossible_minimum_are_excluded():
    assert not bsp.fit_ok(_fit_row([], obs=None))
    assert not bsp.fit_ok(_fit_row([], fc=None))
    assert not bsp.fit_ok(_fit_row(["tmin>t0830"]))


def test_cold_spells_group_nearby_nights():
    nights = ["2024-01-10", "2024-01-11", "2024-01-13", "2024-01-20", "2024-01-20", "2024-12-14"]
    assert bsp.cold_spells(nights) == 3       # 10-13 Jan (gaps <= 2 days), 20 Jan, 14 Dec
    assert bsp.cold_spells([]) == 0


def test_every_station_has_a_region_and_unique_id():
    ids = [s.usaf for s in bsp.STATIONS]
    assert len(ids) == len(set(ids))
    assert all(s.region for s in bsp.STATIONS)
    assert {s.region for s in bsp.STATIONS} >= {"Rajasthan", "Haryana", "Punjab"}


def test_models_are_not_requested_before_their_archive_starts():
    assert bsp.MODEL_FIRST_WINTER == {"default": 2017, "gfs": 2021, "icon": 2022}


def test_large_clash_with_press_is_excluded_even_without_neighbour_flag():
    # Alwar 19 Dec 2021 once more neighbours are added: NOAA 6.4, press 0.4, no neighbour flag.
    # One source has a typo and we cannot tell which, so the night is left out of fitting.
    assert not bsp.fit_ok(_fit_row(["press differs 6.0"], obs=6.4))
    assert bsp.fit_ok(_fit_row(["press differs 1.9"]))      # e.g. a press value whose date is uncertain


def test_day_ahead_fetch_strips_the_suffix_and_summarises_without_soil(monkeypatch, tmp_path):
    start = datetime(2024, 1, 9, 0)
    times = [(start + timedelta(hours=k)).strftime("%Y-%m-%dT%H:%M") for k in range(48)]
    temps = [10.0] * 48
    temps[24 + 6] = 2.0
    raw = {"hourly": {"time": times, "temperature_2m_previous_day1": temps,
                      "dew_point_2m_previous_day1": [0.0] * 48, "cloud_cover_previous_day1": [20.0] * 48,
                      "cloud_cover_low_previous_day1": [0.0] * 48, "wind_speed_10m_previous_day1": [1.0] * 48}}
    seen = {}

    def fake(url, st, first, last, hourly, cache, tag, models=None):
        seen.update(url=url, hourly=hourly, models=models)
        return raw
    monkeypatch.setattr(bsp, "openmeteo", fake)
    h = bsp.index_hourly(bsp.openmeteo_d1(bsp.STATIONS[0], date(2024, 1, 9), date(2024, 1, 10), "ecmwf_ifs025",
                                          bsp.D1_HOURLY, tmp_path, "prev1_ifs"))
    assert seen["url"] == bsp.PREVRUNS_URL and seen["models"] == "ecmwf_ifs025"
    assert all(k.endswith("_previous_day1") for k in seen["hourly"])
    s = bsp.summarise_night(h, date(2024, 1, 9))          # no soil series: soil stays None, rest is filled
    assert (s["fc_tmin_c"], s["fc_cc_night_pct"], s["fc_soil0_min_c"]) == (2.0, 20.0, None)


def test_day_ahead_archive_absent_gives_empty():
    assert bsp.day_min(bsp.index_hourly({}), datetime(2024, 1, 9, 9)) is None
    assert set(bsp.D1_SUMMARY.values()) <= set(bsp.FIELDS)
