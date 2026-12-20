"""What the farmer should do tonight.

latestStart = min(22:00, frostOnset - 4 h)   (22:00 if HIGH/MEDIUM without an onset)
power window overlaps [now, latestStart]  -> IRRIGATE_LIGHT, deadline = min(latestStart, window end)
otherwise                                 -> IRRIGATE_LIGHT_POWER_CONFLICT (no invented chemical advice)
LOW -> WATCH, NONE -> NONE.

Soil preparation (decide_prepare), the first of two stages: when a night in the 2-night outlook reaches
MEDIUM or HIGH and tonight needs no irrigation, advise wetting dry soil by the day before that night, so it
drains in time (FAO, Frost Protection 2005, ch. 6: "a day or two early"). Tonight's irrigation advice is the
second stage and always wins: one message per evening, and irrigating tonight wets the soil anyway.

Power-window times are placed on the night: 12:00-23:59 on `night`, 00:00-11:59 on the next day,
so a 22:00-02:00 window works. The deadline is floored to a full hour (earlier = safer).
"""
from dataclasses import dataclass, asdict, field
from datetime import date, datetime, time, timedelta
from typing import Optional, Sequence

from .config import LATEST_START_CAP_HOUR, ONSET_LEAD_HOURS, PREPARE_LEVELS
from .risk import Summary

FMT = "%Y-%m-%dT%H:%M"


@dataclass(frozen=True)
class Action:
    type: str
    latestStart: Optional[str]
    powerWindow: dict
    reasonCodes: list = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


def place_on_night(t: time, night: date) -> datetime:
    day = night if t.hour >= 12 else night + timedelta(days=1)
    return datetime.combine(day, t)


def reason_codes(cc_low, cc_total, wind, t2m, td, stage_name: str) -> list:
    """Why tonight is risky, evaluated at the coldest hour. Missing values give no code."""
    codes = []
    if cc_low is not None and cc_total is not None and max(cc_low, 0.5 * cc_total) / 100 < 0.2:
        codes.append("CLEAR_SKY")
    if wind is not None and wind < 2.0:
        codes.append("LOW_WIND")
    if t2m is not None and td is not None and t2m - td > 4.0:
        codes.append("DRY_AIR")
    if stage_name == "flowering":
        codes.append("FLOWERING")
    return codes


def decide_action(summary: Summary, power_window: tuple, now: datetime, night: date,
                  reasons: Sequence[str] = ()) -> Action:
    """now must be naive local IST time (or tz-aware; tzinfo is dropped)."""
    now = now.replace(tzinfo=None)
    pw_start, pw_end = (place_on_night(t, night) for t in power_window)
    if pw_end <= pw_start:  # e.g. 18:00-18:00: treat as no usable window
        pw_end = pw_start
    window = {"start": pw_start.strftime(FMT), "end": pw_end.strftime(FMT)}

    if summary.level == "NONE":
        return Action("NONE", None, window, list(reasons))
    if summary.level == "LOW":
        return Action("WATCH", None, window, list(reasons))

    latest = datetime.combine(night, time(LATEST_START_CAP_HOUR))
    if summary.frostOnset:
        latest = min(latest, datetime.strptime(summary.frostOnset, FMT) - timedelta(hours=ONSET_LEAD_HOURS))

    if pw_start <= latest and pw_end >= now and pw_end > pw_start:
        deadline = min(latest, pw_end).replace(minute=0)
        return Action("IRRIGATE_LIGHT", deadline.strftime(FMT), window, list(reasons))
    return Action("IRRIGATE_LIGHT_POWER_CONFLICT", latest.strftime(FMT), window, list(reasons))


IRRIGATE_TYPES = ("IRRIGATE_LIGHT", "IRRIGATE_LIGHT_POWER_CONFLICT")


def decide_prepare(tonight_type: str, outlook_nights: Sequence[dict], night: date) -> dict:
    """{"type": "PREPARE_SOIL", "forNight", "byDate", "level"} for the earliest risky outlook night, else
    {"type": "NONE", ...null}. outlook_nights: dicts with "night" (ISO date) and "level", in date order."""
    none = {"type": "NONE", "forNight": None, "byDate": None, "level": None}
    if tonight_type in IRRIGATE_TYPES:
        return none
    for n in outlook_nights:
        if n["level"] in PREPARE_LEVELS:
            target = date.fromisoformat(n["night"])
            by = max(target - timedelta(days=1), night)
            return {"type": "PREPARE_SOIL", "forNight": target.isoformat(), "byDate": by.isoformat(),
                    "level": n["level"]}
    return none
