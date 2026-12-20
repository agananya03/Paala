"""Cost-loss arithmetic of model/tools/decision_value.py."""
import importlib.util
import sys

import numpy as np
import pytest

from conftest import MODEL_DIR

_spec = importlib.util.spec_from_file_location("decision_value", MODEL_DIR / "tools" / "decision_value.py")
dv = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = dv
_spec.loader.exec_module(dv)

EVENT = np.array([True, False, False, False, True, False, False, False, False, False])   # base rate 0.2


def test_perfect_forecast_is_worth_one_and_climate_zero():
    for a in (0.05, 0.1, 0.5):
        assert dv.relative_value(EVENT.copy(), EVENT, a) == pytest.approx(1.0)
        best_fixed = np.ones_like(EVENT) if a < EVENT.mean() else np.zeros_like(EVENT)
        assert dv.relative_value(best_fixed, EVENT, a) == pytest.approx(0.0)


def test_false_alarms_cost_alpha_and_misses_cost_one():
    act = np.array([True, True, False, False, False, False, False, False, False, False])  # 1 hit, 1 false, 1 miss
    assert dv.expense(act, EVENT, 0.1) == pytest.approx((2 * 0.1 + 1) / 10)


def test_cost_loss_ratio_from_economics():
    e = {"yield_q_ha": 10.0, "price_rs_q": 5000.0, "loss_fraction": 0.2, "saved_share": 0.5,
         "irrigation_cost_rs_ha": 500.0}
    assert dv.cost_loss_ratio(e) == pytest.approx(500.0 / (0.5 * 0.2 * 10 * 5000))
    assert dv.cost_loss_ratio(dv.ECON_HIGH) < dv.cost_loss_ratio(dv.ECON) < dv.cost_loss_ratio(dv.ECON_LOW)
