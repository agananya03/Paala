"""Night summary: minimum canopy temperature, frost probability, risk level."""
from dataclasses import dataclass, asdict
from typing import Optional

import numpy as np

from .config import LEVELS, ONSET_P, Params
from .stage import Stage


@dataclass(frozen=True)
class Summary:
    minCanopy: Optional[float]
    coldestHour: Optional[str]
    frostOnset: Optional[str]
    frostHours: int
    pFrostNight: float
    risk: float
    level: str

    def to_dict(self) -> dict:
        return asdict(self)


def level_for(risk: float) -> str:
    for name, threshold in LEVELS:
        if risk >= threshold:
            return name
    return "NONE"


def assess(hourly: dict, stage: Stage, p: Params) -> Summary:
    """hourly = {"time": [16 local hours], "tCanopy": (16,), "pFrost": (16,)} for 18:00 -> 09:00.

    NaN hours are ignored for min/max; if every hour is NaN the summary is empty (level NONE).
    The level is taken from the ROUNDED risk, so the displayed number and the level always agree.
    """
    times = hourly["time"]
    tc = np.asarray(hourly["tCanopy"], dtype=float)
    pf = np.asarray(hourly["pFrost"], dtype=float)

    has_t, has_p = ~np.isnan(tc), ~np.isnan(pf)
    min_canopy = round(float(np.nanmin(tc)), 1) if has_t.any() else None
    coldest = times[int(np.nanargmin(tc))] if has_t.any() else None
    onset_idx = np.flatnonzero(has_p & (np.nan_to_num(pf) >= ONSET_P))
    onset = times[int(onset_idx[0])] if onset_idx.size else None
    frost_hours = int(np.sum(has_t & (np.nan_to_num(tc, nan=1.0) <= 0.0)))

    p_night = round(float(np.nanmax(pf)), 2) if has_p.any() else 0.0
    risk = round(p_night * stage.weight, 2)
    return Summary(min_canopy, coldest, onset, frost_hours, p_night, risk, level_for(risk))
