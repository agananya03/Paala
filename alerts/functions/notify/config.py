"""Shared configuration and time helpers for the notify Lambda (P4)."""
import os
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))


def now_ist() -> datetime:
    """Current time in IST (aware datetime)."""
    return datetime.now(IST).replace(microsecond=0)


def ist_iso(moment: datetime | None = None) -> str:
    """Format an aware datetime as ISO-8601 with +05:30 (contract format)."""
    moment = (moment or now_ist()).astimezone(IST).replace(microsecond=0)
    return moment.isoformat()


def env(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    return value if value not in (None, "") else default


def require_env(name: str) -> str:
    value = env(name)
    if value is None:
        raise RuntimeError(f"required environment variable not set: {name}")
    return value


def env_flag(name: str) -> bool:
    return (os.environ.get(name) or "").strip().lower() in ("1", "true", "yes", "on")
