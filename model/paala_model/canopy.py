"""Canopy temperature and frost probability (numpy + math only).

    f_cloud = 1 - max(cc_low, 0.5*cc_total)/100
    f_wind  = exp(-u10 / w0)
    f_hum   = clamp((T2m - Td)/5, 0.3, 1.0)
    dT      = dTmax * f_cloud * f_wind * f_hum * [is_day == 0]
    T_can   = (1-a)*(T2m + bias - dT) + a*T_soil0
    p       = mean over members of Phi(-T_can / sigma)

Missing inputs arrive as NaN and propagate to NaN outputs.
"""
import math

import numpy as np

from .config import Params

_erf = np.frompyfunc(math.erf, 1, 1)


def _arr(x) -> np.ndarray:
    """List with None -> float array with NaN."""
    return np.array(x, dtype=float)


def delta_t(t2m, td, cc_total, cc_low, wind, is_day, p: Params) -> np.ndarray:
    t2m, td, cc_total, cc_low, wind, is_day = map(_arr, (t2m, td, cc_total, cc_low, wind, is_day))
    f_cloud = 1.0 - np.maximum(cc_low, 0.5 * cc_total) / 100.0
    f_wind = np.exp(-wind / p.w0)
    f_hum = np.clip((t2m - td) / 5.0, 0.3, 1.0)
    night = np.where(np.isnan(is_day), np.nan, (is_day == 0).astype(float))
    return p.dTmax * f_cloud * f_wind * f_hum * night


def canopy_temp(t2m, td, cc_total, cc_low, wind, soil0, is_day, p: Params, bias=None) -> np.ndarray:
    """`bias` overrides p.bias, e.g. one shift per ensemble member as a (members, 1) array."""
    dT = delta_t(t2m, td, cc_total, cc_low, wind, is_day, p)
    a = p.soilBlend
    b = p.bias if bias is None else _arr(bias)
    return (1.0 - a) * (_arr(t2m) + b - dT) + a * _arr(soil0)


def phi(x) -> np.ndarray:
    """Standard normal CDF, Phi(x) = 0.5 * (1 + erf(x / sqrt 2))."""
    x = _arr(x)
    return 0.5 * (1.0 + _erf(x / math.sqrt(2.0)).astype(float))


def frost_prob(t_can_members: np.ndarray, sigma: float) -> np.ndarray:
    """(members, hours) -> (hours,): mean over members of P(T_can < 0).

    A single forecast is passed as shape (1, hours) or (hours,). An hour where any member is NaN
    returns NaN (missing data must not look like 'no frost').
    """
    t = _arr(t_can_members)
    if t.ndim == 1:
        t = t[None, :]
    return phi(-t / sigma).mean(axis=0)
