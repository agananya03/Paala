"""Model parameters and fixed thresholds.

dTmax / w0 / soilBlend are ESTIMATES from literature ranges (canopy 2-4 C below screen temperature on
clear calm nights); bias / sigma are to be MEASURED in the Saturday backtest. Bump `version` whenever
a number here changes.
"""
from dataclasses import dataclass, asdict
from datetime import timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))


@dataclass(frozen=True)
class Params:
    dTmax: float = 4.0      # C, max canopy radiative depression (clear, calm, dry night)
    w0: float = 3.0         # m/s, wind e-folding scale
    soilBlend: float = 0.3  # alpha, weight of soil surface temperature
    sigma: float = 1.2      # C, canopy temperature uncertainty without an ensemble
    bias: float = 0.0       # C, added to T2m (measured: mean(observed - forecast))
    version: str = "0.3.0"

    def to_dict(self) -> dict:
        return asdict(self)


DEFAULT = Params()

SIGMA_MEMBER = 0.8          # C, per-member sigma when the ensemble carries the spread

# risk levels (risk = pFrostNight x stage weight); checked from the top
LEVELS = (("HIGH", 0.5), ("MEDIUM", 0.3), ("LOW", 0.1))
ONSET_P = 0.3               # frostOnset = first hour with p >= this

# night window: 18:00 on `night` -> 09:00 next day, 16 hourly rows
NIGHT_START_HOUR = 18
NIGHT_HOURS = 16

# action
LATEST_START_CAP_HOUR = 22  # never advise starting irrigation later than 22:00
ONSET_LEAD_HOURS = 4        # start at least 4 h before frost onset (rule of thumb, see docs/model.md)

# staleness
STALE_AFTER_HOURS = 6
MAX_NULLS_OVERNIGHT = 3
