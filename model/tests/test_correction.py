"""Fitted v2 bias correction (paala_model/correction.py + correction_v2.json)."""
import math
from datetime import date

import numpy as np
import pytest

from paala_model import correction as cr
from paala_model.canopy import canopy_temp
from paala_model.config import DEFAULT, SIGMA_MEMBER

FATEHPUR, JAIPUR = (27.99, 74.95), (26.91, 75.79)
NIGHT = date(2026, 1, 10)


def _det(t_min=3.0, cloud=0.0, cloud_low=0.0, wind=1.0, dpd=8.0):
    t = np.linspace(t_min + 8, t_min, 16)
    return {"temperature_2m": t, "dew_point_2m": t - dpd, "cloud_cover": np.full(16, cloud),
            "cloud_cover_low": np.full(16, cloud_low), "wind_speed_10m": np.full(16, wind)}


def test_coefficients_file_is_the_fitted_v2():
    c = cr.coefficients()
    assert c["version"].startswith("2.") and c["model"] == "M3w"
    assert set(c["lead_time"]["extra_sd_c"]) == {"ifs", "gfs", "icon"}
    assert set(c["family_offset_c"]) == {"ifs", "gfs", "icon"} and c["sites"][0]["name"] == "Fatehpur"


def test_gfs_needs_more_correction_than_ifs_at_the_same_forecast():
    c = cr.coefficients()
    cov = cr.night_covariates(**{k: v for k, v in zip(
        ("t2m", "td", "cloud", "cloud_low", "wind"),
        (_det()["temperature_2m"], _det()["dew_point_2m"], np.zeros(16), np.zeros(16), np.ones(16)))})
    s_ifs, _ = cr.family_shift_sd("ifs", 3.0, cov, c)
    s_gfs, sd_gfs = cr.family_shift_sd("gfs", 3.0, cov, c)
    s_icon, _ = cr.family_shift_sd("icon", 3.0, cov, c)
    assert s_gfs < s_icon < s_ifs and s_ifs - s_gfs > 1.5
    assert sd_gfs > cr.family_shift_sd("ifs", 3.0, cov, c)[1]          # GFS is also less reliable


def test_fatehpur_adds_its_offset_elsewhere_the_spread_widens():
    c = cr.coefficients()
    near = cr.for_night(NIGHT, *FATEHPUR, _det())
    far = cr.for_night(NIGHT, *JAIPUR, _det())
    assert near.site == "Fatehpur" and far.site is None
    assert near.shift - far.shift == pytest.approx(c["sites"][0]["offset_c"])
    tau, off_sd = c["station_sd_tau_c"], c["sites"][0]["offset_sd_c"]
    assert far.sigma ** 2 - near.sigma ** 2 == pytest.approx(tau ** 2 - off_sd ** 2)


def test_outside_the_fitted_season_no_shift_and_a_wide_spread():
    out = cr.for_night(date(2026, 4, 10), *FATEHPUR, _det())
    assert (out.in_season, out.shift, out.site) == (False, 0.0, None)
    assert out.sigma > cr.for_night(NIGHT, *FATEHPUR, _det()).sigma


def test_members_get_the_weighted_family_mix_and_a_matched_kernel():
    c = cr.coefficients()
    rng = np.random.default_rng(3)
    members = {"temperature_2m": _det()["temperature_2m"][None, :] + rng.normal(0, 1.0, (71, 1))}
    out = cr.for_night(NIGHT, *FATEHPUR, _det(), members)
    fc_m = members["temperature_2m"].min(axis=1)
    cov = cr.night_covariates(_det()["temperature_2m"], _det()["dew_point_2m"], np.zeros(16), np.zeros(16),
                              np.ones(16))
    icon, _ = cr.family_shift_sd("icon", fc_m, cov, c)
    gfs, _ = cr.family_shift_sd("gfs", fc_m, cov, c)
    site = c["sites"][0]["offset_c"]
    assert np.allclose(out.member_shift, (40 * icon + 31 * gfs) / 71 + site)
    assert out.member_sigma >= math.hypot(SIGMA_MEMBER, cr.CANOPY_SD) - 1e-12


def test_wide_member_spread_shrinks_the_kernel_to_its_floor():
    members = {"temperature_2m": _det()["temperature_2m"][None, :] + np.linspace(-6, 6, 71)[:, None]}
    out = cr.for_night(NIGHT, *FATEHPUR, _det(), members)
    assert out.member_sigma == pytest.approx(math.hypot(SIGMA_MEMBER, cr.CANOPY_SD))


def test_clear_calm_index_matches_training_definition():
    cov = cr.night_covariates(np.full(16, 5.0), np.full(16, 1.0), np.full(16, 20.0), np.full(16, 10.0),
                              np.full(16, 1.5))
    assert cov["clear_calm"] == pytest.approx(0.8 * 0.9 * math.exp(-0.5))
    assert cov["dpd"] == pytest.approx(4.0)


def test_a_missing_hour_does_not_break_the_night_summary():
    d = _det()
    d["wind_speed_10m"] = d["wind_speed_10m"].copy()
    d["wind_speed_10m"][5] = np.nan
    assert np.isfinite(cr.for_night(NIGHT, *FATEHPUR, d).shift)


def test_canopy_temp_takes_one_bias_per_member():
    t = np.array([[2.0] * 3, [4.0] * 3])
    z = np.zeros((2, 3))
    out = canopy_temp(t, t - 5, z, z, np.full((2, 3), 9.0), z, np.ones((2, 3)), DEFAULT,
                      bias=np.array([[-1.0], [-3.0]]))
    a = DEFAULT.soilBlend
    assert np.allclose(out[:, 0], [(1 - a) * 1.0, (1 - a) * 1.0])        # daytime: no radiative term


@pytest.mark.parametrize("day", [1, 2, 3])
def test_lead_time_adds_its_shift_and_widens_in_quadrature(day):
    c = cr.coefficients()
    cov = {k: c["covariate_mean"][k] for k in c["covariate_mean"]}
    no_lead = {**c, "lead_time": None, "lead_time_by_day": None}
    expected = c["lead_time_by_day"][str(day)]
    if day == 1:
        for key in ("mean_shift_c", "extra_sd_c"):
            assert expected[key] == c["lead_time"][key]
    for fam in ("ifs", "gfs", "icon"):
        s1, sd1 = cr.family_shift_sd(fam, 3.0, cov, c, lead_days=day)
        s0, sd0 = cr.family_shift_sd(fam, 3.0, cov, no_lead)
        assert s1 - s0 == pytest.approx(expected["mean_shift_c"][fam])
        assert sd1 ** 2 - sd0 ** 2 == pytest.approx(expected["extra_sd_c"][fam] ** 2)


def test_tagged_members_get_their_own_system_correction():
    c = cr.coefficients()
    t = np.repeat(_det()["temperature_2m"][None, :], 4, axis=0)
    family = ["icon", "icon", "gfs", "gfs"]
    out = cr.for_night(NIGHT, *FATEHPUR, _det(), {"temperature_2m": t, "family": family})
    cov = cr.night_covariates(_det()["temperature_2m"], _det()["dew_point_2m"], np.zeros(16), np.zeros(16),
                              np.ones(16))
    site = c["sites"][0]["offset_c"]
    want = [cr.family_shift_sd(f, 3.0, cov, c)[0] + site for f in family]
    assert np.allclose(out.member_shift, want)
    assert out.member_shift[2] != pytest.approx(out.member_shift[0])     # GEFS and ICON are corrected apart


def test_bad_family_list_falls_back_to_the_mix():
    t = np.repeat(_det()["temperature_2m"][None, :], 3, axis=0)
    mixed = cr.for_night(NIGHT, *FATEHPUR, _det(), {"temperature_2m": t})
    for family in (["icon", "gfs"], ["icon", "gfs", "ecmwf"]):          # wrong length, unknown system
        out = cr.for_night(NIGHT, *FATEHPUR, _det(), {"temperature_2m": t, "family": family})
        assert np.allclose(out.member_shift, mixed.member_shift)
