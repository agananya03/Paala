"""Offline checks for temporal and geographic separation in the outlook backtest."""
import importlib
from io import StringIO
from types import SimpleNamespace

import numpy as np
import pytest

from conftest import MODEL_DIR


@pytest.fixture
def winter(monkeypatch):
    monkeypatch.syspath_prepend(str(MODEL_DIR / "tools"))
    return importlib.import_module("winter_backtest")


def test_hourly_proxy_uses_only_clean_minima_from_next_morning(winter):
    rows = StringIO("A,20260101,TMIN,37,H,,2,\nA,20260102,TMIN,12,H,X,2,\n"
                    "A,20260103,TMIN,22,,,2,\nB,20260104,TMIN,10,H,,2,\n")
    assert winter.hourly_minima(rows, "A") == {"2025-12-31": 3.7}


def test_time_and_location_exclusions(winter):
    d = SimpleNamespace(winter=np.array([2022, 2023, 2024, 2025]), st=np.array([0, 1, 0, 0]),
                        fam=np.zeros(4, dtype=int), y=np.arange(4))
    parts = [(d, np.zeros(4), np.ones(4))]
    assert winter.prior_lead(parts, 2022, []) is None
    assert winter.prior_lead(parts, 2024, [1]).n.tolist() == [1, 0, 0]
    assert winter.prior_lead(parts, 2026, []).n.tolist() == [3, 0, 0]


def test_missing_forecast_features_do_not_use_later_weather(winter, monkeypatch):
    rows, names, regions, _ = winter.fb.load_rows(winter.PAIRS)
    base = winter.fb.rows_to_data(rows, names, regions)
    row = next(r.copy() for r in rows if r["night"].startswith("2025-01") and r["fc_d1_tmin_c"])
    for key, ahead in winter.fb.lead_cov(1).items():
        row[key], row[ahead] = "999", ""
    monkeypatch.setattr(winter.fb, "fit", lambda data, kind: None)
    monkeypatch.setattr(winter.fb, "predict", lambda fit, d: (d.fc, np.ones(len(d))))
    [(test, _, _)] = winter.earlier_predictions(base, [row], 1)
    np.testing.assert_allclose(test.x[0, :4], base.x[base.winter < 2024, :4].mean(axis=0))


def test_warning_counts(winter):
    result = winter.score(np.array([4, 3, 6, 8]), np.array([3, 9, 2, 10]), np.ones(4))
    assert result[:4] == (4, 1, 1, 1)


def test_shift_selection_requires_support_and_no_regressions(winter):
    full = (300, 5, 4, 11, 0.02, 1.1)
    half = (300, 6, 3, 11, 0.02, 1.1)
    zero = (300, 7, 2, 12, 0.01, 1.1)
    assert winter.choose_shift([]) == 1
    assert winter.choose_shift([{1: full, 0.5: half, 0: zero}]) == 0.5
    worse = (300, 6, 3, 11, 0.03, 1.1)
    assert winter.choose_shift([{1: full, 0.5: worse, 0: zero}]) == 1
    assert winter.choose_shift([{w: full for w in winter.SHIFT_WEIGHTS}]) == 1
    thin = {w: (299, *s[1:]) for w, s in [(1, full), (0.5, half), (0, zero)]}
    assert winter.choose_shift([thin]) == 1


def test_matching_keeps_only_complete_station_nights_and_respects_holdout(winter):
    data = SimpleNamespace(st=np.repeat([0, 1, 2], [3, 3, 2]), night=np.repeat("2024-12-01", 8),
                           fam=np.array([0, 1, 2, 0, 1, 2, 0, 1]), y=np.repeat([2, 7, 2], [3, 3, 2]))
    mu = np.array([10, 0, 0, 10, 10, 10, 0, 0])
    adj = {key: dict.fromkeys(winter.fb.FAMILIES, 0) for key in ("mean_shift_c", "extra_sd_c")}
    results = winter.matched_probabilities(data, mu, np.ones(8), adj, [])
    assert results["IFS"][:4] == (2, 0, 1, 0)
    assert results["Equal average"][:4] == (2, 1, 0, 0)
    assert winter.matched_probabilities(data, mu, np.ones(8), adj, [1])["IFS"][:4] == (1, 0, 0, 0)
    assert winter.matched_probabilities(data, mu, np.ones(8), adj, [2]) == {}
    data.y[0] = 5
    with pytest.raises(ValueError, match="Inconsistent"):
        winter.matched_probabilities(data, mu, np.ones(8), adj, [])


def test_weights_protect_each_hit_and_reduce_false_alarms(winter):
    y = np.array([2, 3] + [8] * 298)
    p = np.array([[0.8, 0, 0], [0, 0.8, 0]] + [[0, 0, 0.9]] * 298)
    weights = winter.choose_weights(y, p)
    assert np.isclose(weights.sum(), 1) and np.all(weights > 0)
    assert winter.warning_scores(y, p @ weights)[:4] == (300, 2, 0, 0)
    np.testing.assert_equal(winter.choose_weights(y[:-1], p[:-1]), winter.EQUAL)
    np.testing.assert_equal(winter.choose_weights(y + 10, p), winter.EQUAL)
    # Removing these false alarms would necessarily sacrifice the first hit.
    p[2:] = p[0]
    np.testing.assert_equal(winter.choose_weights(y, p), winter.EQUAL)


def test_second_forecast_floor_preserves_training_hits(winter):
    y = np.array([2] + [8] * 299)
    p = np.array([[0.8, 0.11, 0.0]] + [[0.9, 0.01, 0.0]] * 299)
    assert winter.support_floor(y, p) == 0.1
    assert winter.support_floor(y[:-1], p[:-1]) == 0
    assert winter.support_floor(y + 10, p) == 0
    p[0, 1] = 0.02
    assert winter.support_floor(y, p) == 0


def test_weight_history_excludes_future_proxy_and_held_stations(winter, monkeypatch):
    data = SimpleNamespace(st=np.repeat([0, 1], 3), night=np.repeat("2025-12-01", 6),
                           fam=np.tile([0, 1, 2], 2), y=np.repeat([2, 7], 3), winter=np.full(6, 2025))
    adj = {key: dict.fromkeys(winter.fb.FAMILIES, 0) for key in ("mean_shift_c", "extra_sd_c")}
    history = [(year, st, value, [0.1] * 3) for year, st, value in
               [(2024, 0, 1), (2024, 1, 2), (2025, 0, 3), (2026, 0, 4)]]
    seen = []

    def capture(y, p):
        seen.extend(y)
        return winter.EQUAL

    monkeypatch.setattr(winter, "choose_weights", capture)
    results = winter.matched_probabilities(data, np.zeros(6), np.ones(6), adj, [1], history)
    assert seen == [1] and len(history) == 4
    assert results["Weighted (equal fallback)"] == results["Equal average"]


def test_supplements_join_without_changing_day_one(winter):
    rows, _, _, _ = winter.fb.load_rows(winter.PAIRS)
    original = [r["fc_d1_tmin_c"] for r in rows]
    winter.supplement(rows, None)
    assert original == [r["fc_d1_tmin_c"] for r in rows]
    assert any(r.get("fc_d3_tmin_c") for r in rows)
    assert len(winter.external_rows(None)) == 600
