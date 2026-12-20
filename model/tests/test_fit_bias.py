"""Offline tests for model/tools/fit_bias.py (no network, synthetic data)."""
import importlib.util
import math
import sys
from pathlib import Path

import numpy as np
import pytest

_path = Path(__file__).resolve().parents[1] / "tools" / "fit_bias.py"
_spec = importlib.util.spec_from_file_location("fit_bias", _path)
fb = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = fb
_spec.loader.exec_module(fb)


def test_incomplete_outlook_fit_cannot_replace_runtime():
    enough = fb.Lead(np.zeros(3), np.zeros(3), np.full(3, fb.MIN_LEAD_ROWS))
    thin = fb.Lead(np.zeros(3), np.zeros(3), np.array([300, 299, 300]))
    with pytest.raises(ValueError, match="day 2 ifs"):
        fb.require_outlook_data({1: enough})
    with pytest.raises(ValueError, match="day 3 gfs"):
        fb.require_outlook_data({1: enough, 2: enough, 3: thin})
    fb.require_outlook_data({1: enough, 2: enough, 3: enough})


def test_erf_and_normal_cdf_match_math():
    xs = np.linspace(-4, 4, 81)
    assert np.max(np.abs(fb._erf(xs) - np.array([math.erf(x) for x in xs]))) < 2e-7
    assert abs(fb.norm_cdf(0.0) - 0.5) < 1e-9


def test_crps_closed_form_matches_numerical_integral():
    mu, sigma, y = 1.0, 2.0, -0.5
    t = np.linspace(-30, 30, 200001)
    F = fb.norm_cdf((t - mu) / sigma)
    numeric = np.trapezoid((F - (t >= y)) ** 2, t)
    assert abs(float(fb.crps_normal(mu, sigma, y)) - numeric) < 1e-4


def _synthetic(n_st=6, nights=400, seed=1, offsets=(-2.0, 1.0, 0.5), station_sd=1.5):
    """Observed = forecast + family offset + station offset - 2*clear_calm + noise (sd 1 or 2 if clear)."""
    rng = np.random.default_rng(seed)
    u = rng.normal(0, station_sd, n_st)
    rows = []
    for s in range(n_st):
        for i in range(nights):
            w = 2017 + i // 100
            cc, wind = rng.uniform(0, 1), rng.uniform(0, 5)
            cal = float(fb.clear_calm(wind, cc, 0.0))
            truth = rng.normal(8, 4)
            noise = rng.normal(0, 1.0 + 1.0 * cal)
            row = {"station": f"S{s}", "night": f"{w}-12-{1 + i % 28:02d}", "obs_tmin_c": truth,
                   "fc_wind_night_ms": wind, "fc_cc_night_pct": cc * 100, "fc_cclow_night_pct": 0.0,
                   "fc_dpd_night_c": rng.uniform(2, 10)}
            obs_minus = offsets  # forecast = truth - offset - u + 2*cal - noise
            for fam, off in zip(fb.FAMILIES, obs_minus):
                row[fb.FC_COL[fam]] = truth - off - u[s] + 2.0 * cal - noise
            rows.append(row)
    stations = [f"S{s}" for s in range(n_st)]
    return fb.rows_to_data(rows, stations, {s: "Rajasthan" for s in stations}), u


def test_m1_recovers_family_offsets():
    d, _ = _synthetic()
    off = fb.describe_fit(fb.fit(d, "M1"))["mean"]["family_offset_c"]
    # offsets include the mean station and weather effect, so compare differences between families
    assert abs((off["ifs"] - off["gfs"]) - (-3.0)) < 0.1
    assert abs((off["icon"] - off["gfs"]) - (-0.5)) < 0.1


def test_m3_recovers_condition_effects_and_station_offsets():
    # (M3's family offsets are at a forecast of 8 C; its shared slope absorbs part of the gap between
    # families whose forecasts sit at different levels, so they are not compared here)
    d, u = _synthetic()
    m = fb.fit(d, "M3")
    desc = fb.describe_fit(m)
    assert desc["mean"]["per_sd_of"]["clear_calm"] < -0.3            # clearer, calmer -> colder than forecast
    assert desc["sigma"]["log_sd_per_sd_of"]["clear_calm"] > 0.05     # ... and less predictable
    assert np.corrcoef(m.u, u)[0, 1] > 0.99


def test_unknown_station_gets_wider_spread_and_no_offset():
    d, _ = _synthetic()
    m = fb.fit(d, "M2")
    mu_k, sig_k = fb.predict(m, d, use_station=True)
    mu_u, sig_u = fb.predict(m, d, use_station=False)
    assert np.all(sig_u > sig_k)
    assert np.allclose(sig_u ** 2, sig_k ** 2 + m.tau2)
    assert m.tau2 > 0.5                                                # true station sd is 1.5


def test_station_beyond_training_list_is_treated_as_unknown():
    d, _ = _synthetic(n_st=3)
    m = fb.fit(d, "M2")
    e = d.take(np.arange(5))
    e.st = np.full(5, 3)                                              # index past the fitted stations
    mu, sig = fb.predict(m, e)
    assert np.all(np.isfinite(mu)) and np.allclose(sig ** 2, np.exp(2 * m.gamma[e.fam]) + m.tau2)


def test_family_not_in_training_cannot_be_predicted():
    d, _ = _synthetic()
    m = fb.fit(d.take(np.flatnonzero(d.fam == 0)), "M1")
    mu, _ = fb.predict(m, d)
    assert np.all(np.isnan(mu[d.fam != 0])) and np.all(np.isfinite(mu[d.fam == 0]))


def test_forward_never_trains_on_the_test_winter_or_later(monkeypatch):
    d, _ = _synthetic()
    seen = []
    real_fit = fb.fit

    def spy(train, kind, *a, **k):
        seen.append(int(train.winter.max()))
        return real_fit(train, kind, *a, **k)

    monkeypatch.setattr(fb, "fit", spy)
    h = fb.forward(d, winters=(2019, 2020))
    assert max(seen) <= 2019 and set(np.unique(h.data.winter)) == {2019, 2020}
    assert all(s < 2020 for s in seen[len(seen) // 2:])


def test_unseen_site_leaves_the_station_out(monkeypatch):
    d, _ = _synthetic()
    real_fit = fb.fit

    def spy(train, kind, *a, **k):
        assert 2 not in set(train.st.tolist())
        return real_fit(train, kind, *a, **k)

    monkeypatch.setattr(fb, "fit", spy)
    h = fb.unseen_site(d, ["S2"], winters=(2019,))
    assert set(h.data.st.tolist()) == {2}


def test_recency_weights_halve_every_two_winters():
    w = fb.recency_weights(np.array([2020, 2022, 2024]))
    assert np.allclose(w, [0.25, 0.5, 1.0])


def test_block_bootstrap_interval_contains_mean_and_detects_a_clear_gain():
    rng = np.random.default_rng(0)
    blocks = np.repeat(np.arange(50), 20)
    a = rng.normal(1.0, 0.3, 1000)
    b = a + 0.2 + rng.normal(0, 0.3, 1000)
    mean, lo, hi = fb.boot_diff(a, b, blocks, reps=500)
    assert lo <= mean <= hi and hi < 0


def test_fit_lead_recovers_shift_and_extra_spread():
    rng = np.random.default_rng(11)
    n = 6000
    fam = np.repeat([0, 1, 2], n // 3)
    sig0 = rng.uniform(1.0, 2.0, n)
    true_delta, true_extra = np.array([0.3, -0.5, 0.0]), np.array([0.8, 1.2, 0.0])
    r = rng.normal(true_delta[fam], np.sqrt(sig0 ** 2 + true_extra[fam] ** 2))
    lead = fb.fit_lead(r, sig0, fam)
    assert np.allclose(lead.delta, true_delta, atol=0.1)
    assert np.allclose(lead.extra, true_extra, atol=0.2)


def test_fit_lead_never_narrows_and_skips_thin_families():
    rng = np.random.default_rng(5)
    sig0 = np.full(1000, 2.0)
    r = rng.normal(0, 1.0, 1000)                    # residuals narrower than the stated spread
    fam = np.r_[np.zeros(900, int), np.ones(100, int)]
    lead = fb.fit_lead(r, sig0, fam)
    assert lead.extra[0] == 0.0                     # extra spread is >= 0: the day-0 spread is a floor
    assert (lead.delta[1], lead.extra[1], lead.n[1]) == (0.0, 0.0, 100)   # below MIN_LEAD_ROWS


def test_lead_crossfit_never_uses_the_weeks_it_scores():
    d, _ = _synthetic()
    mu0, sig0 = d.fc.copy(), np.full(len(d), 1.5)
    y_far = d.y.copy()
    k = d.block == d.block[0]
    d.y[k] += 50.0                                  # one week of absurd residuals
    mu1, _ = fb.lead_crossfit(d, mu0, sig0)
    assert np.all(np.abs(mu1[k] - mu0[k]) < 5.0)    # its own outliers did not move its adjustment
    d.y[:] = y_far
