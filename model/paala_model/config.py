"""Model parameters and fixed thresholds.

dTmax / w0 / soilBlend are ESTIMATES from literature ranges (canopy 2-4 C below screen temperature on
clear calm nights). bias / sigma: without explicit params, run() computes them per night from the fitted
v2 correction (correction.py, correction_v2.json: 23 IMD stations, 2017-25); DEFAULT keeps the v1
values (Fatehpur, 15 nights) and is used only when params are passed explicitly. Bump `version`
whenever a number here changes.
"""
import math
from dataclasses import asdict, dataclass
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


DEFAULT = Params()          # v1 constants; run() replaces bias / sigma / version per night (correction.py)


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance (haversine), km."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(a))


SIGMA_MEMBER = 0.8          # C, per-member kernel with explicit params; the floor of the v2 kernel

# risk levels (risk = pFrostNight x stage weight); checked from the top. MEDIUM is where Paala advises
# irrigation: 0.2 from the cost-loss analysis (model/tools/decision_value_report.md): money alone says
# act above ~0.09, water and trust costs push it up; 0.2 stays near the best value for both and gives ~1.5
# false alarms per field-winter (0.09: ~3.8). Was 0.3 until v2.1 (caught 43 % of frost nights, 0.2: 62 %).
LEVELS = (("HIGH", 0.5), ("MEDIUM", 0.2), ("LOW", 0.1))
ONSET_P = 0.3               # frostOnset = first hour with p >= this

# night window: 18:00 on `night` -> 09:00 next day, 16 hourly rows
NIGHT_START_HOUR = 18
NIGHT_HOURS = 16

# action
LATEST_START_CAP_HOUR = 22  # never advise starting irrigation later than 22:00
ONSET_LEAD_HOURS = 4        # start at least 4 h before frost onset (rule of thumb, see docs/model.md)

# soil-preparation outlook: the nights after tonight looked at (1 = tomorrow night). FAO, Frost Protection
# (2005) ch. 6: wet dry soil "a day or two early" before a frost night so it drains; moist (not saturated)
# soil stores and conducts more of the day's heat. The forecasts for these nights are 2 and 3 days old at
# the 16:30 decision, and correction.py widens the spread for that (lead_time_by_day).
OUTLOOK_NIGHTS = (1, 2)
PREPARE_LEVELS = ("MEDIUM", "HIGH")    # an outlook night at these levels triggers PREPARE_SOIL

# staleness
STALE_AFTER_HOURS = 6
MAX_NULLS_OVERNIGHT = 3
