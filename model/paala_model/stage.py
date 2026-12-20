"""Crop growth stage -> frost risk weight.

GDD (base 5 C) = sum over days of max(0, (Tmax + Tmin)/2 - 5) from sowing to today.
Mustard thresholds are approximate (cite in docs/model.md; Indian mustard reaches anthesis at roughly
445-595 GDD and 50 % flowering at 544-727 GDD in published trials). If daily temperatures are not
available, the stage falls back to days after sowing (DAS); gdd is then null.

Daily Tmax/Tmin come from the ingest's optional "daily" block (contract v1.1, sowing -> night); run() falls
back to DAS when it is null or has more than 3 missing days.
"""
from dataclasses import dataclass, asdict
from datetime import date
from typing import Optional, Sequence

GDD_BASE = 5.0

# (upper bound exclusive, stage name, weight); last bound is infinity
MUSTARD_GDD = ((450, "vegetative", 0.4), (900, "flowering", 1.0), (1300, "pod", 0.9),
               (float("inf"), "maturity", 0.3))
# DAS fallback for mustard: flowering ~45-75 DAS (plan); pod/maturity bounds are rough
MUSTARD_DAS = ((45, "vegetative", 0.4), (75, "flowering", 1.0), (110, "pod", 0.9),
               (float("inf"), "maturity", 0.3))

WHEAT_WEIGHT = 0.3
# potato and chickpea have no cited table yet: no discount (weight 1.0) until one is added
UNTABLED_WEIGHT = 1.0


@dataclass(frozen=True)
class Stage:
    name: str
    gdd: Optional[float]
    das: int
    weight: float

    def to_dict(self) -> dict:
        d = asdict(self)
        d["gdd"] = None if self.gdd is None else round(self.gdd, 1)
        return d


def gdd_sum(daily_tmax: Sequence, daily_tmin: Sequence, base: float = GDD_BASE) -> Optional[float]:
    """GDD over the given days. None if no day has both values."""
    total, used = 0.0, 0
    for hi, lo in zip(daily_tmax, daily_tmin):
        if hi is None or lo is None:
            continue
        total += max(0.0, (hi + lo) / 2.0 - base)
        used += 1
    return total if used else None


def _lookup(table, value):
    for upper, name, weight in table:
        if value < upper:
            return name, weight
    raise ValueError(value)  # unreachable: last bound is inf


def crop_stage(crop: str, sowing_date: date, daily_tmax=None, daily_tmin=None,
               today: Optional[date] = None) -> Stage:
    today = today or date.today()
    das = max(0, (today - sowing_date).days)
    gdd = gdd_sum(daily_tmax, daily_tmin) if daily_tmax and daily_tmin else None

    if crop == "mustard":
        name, weight = _lookup(MUSTARD_GDD, gdd) if gdd is not None else _lookup(MUSTARD_DAS, das)
        return Stage(name, gdd, das, weight)
    if crop == "wheat":
        return Stage("unknown", gdd, das, WHEAT_WEIGHT)
    if crop in ("potato", "chickpea"):
        return Stage("unknown", gdd, das, UNTABLED_WEIGHT)
    raise ValueError(f"unknown crop {crop!r}")
