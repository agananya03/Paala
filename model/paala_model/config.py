"""Model parameters and fixed thresholds.

dTmax / w0 / soilBlend are ESTIMATES from literature ranges (canopy 2-4 C below screen temperature on
clear calm nights); bias / sigma are MEASURED (model/notebooks/backtest.ipynb) and apply only near Fatehpur, see params_for(). Bump `version` whenever
a number here changes.
"""
import math
from dataclasses import asdict, dataclass, replace
from datetime import timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))


@dataclass(frozen=True)
class Params:
    # v1.0.0 (2026-12-18), model/notebooks/backtest.ipynb. bias and sigma are MEASURED at Fatehpur on 15 nights
    # (IMD bulletins + PTI, Dec 2025 - Jan 2026); dTmax, w0, soilBlend are literature estimates (not calibratable
    # without a leaf sensor). The bias is site-specific: Fatehpur is ~3.6 C colder than the forecast grid.
    dTmax: float = 4.0      # C, max canopy radiative depression (clear, calm, dry night)
    w0: float = 3.0         # m/s, wind e-folding scale
    soilBlend: float = 0.3  # alpha, weight of soil surface temperature
    sigma: float = 1.8      # C, sqrt(sigma_T^2 + 0.5^2), sigma_T = 1.71 leave-one-out error sd after bias
    bias: float = -3.6      # C, added to T2m: mean(observed - forecast) overnight minimum, Fatehpur
    version: str = "1.0.0"

    def to_dict(self) -> dict:
        return asdict(self)


DEFAULT = Params()

# The measured bias belongs to the place it was measured. Fatehpur sits in a cold pocket ~3.6 C below the
# forecast grid; applying that to a field in Punjab would invent frost. Outside the radius: no bias, and a
# wider sigma for the unknown local bias: sqrt(1.71^2 + 0.5^2 + 1.0^2) ~ 2.0 (an assumption, not measured).
CALIBRATION_SITE = (27.99, 74.95)        # Fatehpur (Sikar), where the 15 observed nights come from
CALIBRATION_RADIUS_KM = 25.0             # ~2-3 forecast grid cells: same grid bias, same plain
UNCALIBRATED_SIGMA = 2.0


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance (haversine), km."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(a))


def params_for(lat: float, lon: float, p: Params = DEFAULT) -> Params:
    """Calibrated params near the calibration site; elsewhere bias 0 and the wider uncalibrated sigma."""
    if distance_km(lat, lon, *CALIBRATION_SITE) <= CALIBRATION_RADIUS_KM:
        return p
    return replace(p, bias=0.0, sigma=max(p.sigma, UNCALIBRATED_SIGMA))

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
