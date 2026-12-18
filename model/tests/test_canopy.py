import math

import numpy as np
import pytest

from paala_model.canopy import canopy_temp, delta_t, frost_prob, phi
from paala_model.config import Params

P = Params(dTmax=4.0, w0=3.0, soilBlend=0.3, sigma=1.2, bias=0.0)
# worked example, 04:00: T2m 3.0, Td -1.0, cloud 10 %, low 0 %, wind 1.2, soil0 0.5, night
EX = dict(t2m=[3.0], td=[-1.0], cc_total=[10], cc_low=[0], wind=[1.2], is_day=[0])


def test_worked_example_delta_t():
    assert delta_t(**EX, p=P)[0] == pytest.approx(2.04, abs=0.01)


def test_worked_example_canopy_is_0_82():
    assert canopy_temp(**EX, soil0=[0.5], p=P)[0] == pytest.approx(0.82, abs=0.01)


def test_worked_example_probability():
    tc = canopy_temp(**EX, soil0=[0.5], p=P)
    assert frost_prob(tc, P.sigma)[0] == pytest.approx(0.25, abs=0.01)


def test_half_low_cloud_check():
    ex = {**EX, "cc_low": [50]}
    assert delta_t(**ex, p=P)[0] == pytest.approx(1.07, abs=0.01)
    tc = canopy_temp(**ex, soil0=[0.5], p=P)
    assert tc[0] == pytest.approx(1.5, abs=0.05)
    assert frost_prob(tc, P.sigma)[0] == pytest.approx(0.10, abs=0.01)


def test_daytime_no_depression():
    assert delta_t(**{**EX, "is_day": [1]}, p=P)[0] == 0.0


def test_overcast_small_depression():
    assert delta_t(**{**EX, "cc_total": [100], "cc_low": [90]}, p=P)[0] < 0.5


def test_windy_small_depression():
    assert delta_t(**{**EX, "wind": [6.0]}, p=P)[0] < 0.5


def test_bias_shifts_canopy():
    warm = canopy_temp(**EX, soil0=[0.5], p=P)[0]
    cold = canopy_temp(**EX, soil0=[0.5], p=Params(bias=-1.0))[0]
    assert warm - cold == pytest.approx(0.7, abs=1e-9)   # (1 - alpha) * 1.0


def test_missing_input_gives_nan():
    out = canopy_temp(**{**EX, "wind": [None]}, soil0=[0.5], p=P)
    assert math.isnan(out[0])


def test_phi_values():
    assert phi([0.0])[0] == pytest.approx(0.5)
    assert phi([1.96])[0] == pytest.approx(0.975, abs=1e-3)


def test_frost_prob_members_mean():
    members = np.array([[-5.0, 5.0], [5.0, 5.0]])     # member 1 freezes in hour 0
    p = frost_prob(members, 0.8)
    assert p.shape == (2,)
    assert p[0] == pytest.approx(0.5, abs=1e-3)
    assert p[1] == pytest.approx(0.0, abs=1e-6)


def test_frost_prob_nan_member_makes_hour_nan():
    p = frost_prob(np.array([[np.nan, 1.0], [0.0, 1.0]]), 0.8)
    assert math.isnan(p[0]) and not math.isnan(p[1])
