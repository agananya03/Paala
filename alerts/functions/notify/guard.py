"""Number-preservation guard for AI-rewritten alerts (P4).

The guard compares numbers/times in a Bedrock rewrite against the approved
template and the model's facts. A rewrite passes only when it:
- contains no number not present in the template (invented number),
- keeps the required facts (minCanopy, coldestHour, latestStart),
- is shorter than twice the template length.

Devanagari digits, Unicode minus, time formatting (``5:00``/``5 बजे`` ->
``05:00``) and decimal formatting (``-0.30`` -> ``-0.3``) are normalised
before comparison.
"""
import re
from dataclasses import dataclass
from typing import Mapping

DEVANAGARI_TRANS = str.maketrans("०१२३४५६७८९", "0123456789")

# Alternation order matters: consume time phrases before plain numbers.
_TOKEN_RE = re.compile(
    r"(?P<baje>(?<![\d:])(?P<baje_hour>[01]?\d|2[0-3])\s*(?:बजे|baje|bje))"
    r"|(?P<clock>(?<![\d:])(?P<clock_hour>[01]?\d|2[0-3]):(?P<clock_minute>[0-5]\d)(?!\d))"
    r"|(?P<number>[-−]?\d+(?:\.\d+)?)"
)

REQUIRED_FACTS = ("minCanopy", "coldestHour", "latestStart")


@dataclass(frozen=True)
class GuardResult:
    passed: bool
    numbers_found: list[str]
    rejected_reason: str | None

    def to_dict(self) -> dict:
        """JSON-ready shape matching contracts/alert_payload.schema.json."""
        return {
            "passed": self.passed,
            "numbersFound": list(self.numbers_found),
            "rejectedReason": self.rejected_reason,
        }


def _normalize_number(raw: str) -> str:
    """Canonical numeric form: strip leading zeros/trailing decimal zeros."""
    raw = raw.replace("−", "-")
    sign = ""
    if raw.startswith("-"):
        sign = "-"
        raw = raw[1:]

    if "." in raw:
        integer, fraction = raw.split(".", 1)
    else:
        integer, fraction = raw, ""

    integer = integer.lstrip("0") or "0"
    fraction = fraction.rstrip("0")
    canon = f"{integer}.{fraction}" if fraction else integer

    # -0 and -0.0 mean zero.
    if sign == "-" and canon == "0":
        sign = ""
    return f"{sign}{canon}"


def _normalize_clock(hour: str, minute: str) -> str:
    return f"{int(hour):02d}:{minute}"


def extract(text: str) -> set[str]:
    """Extract normalised number/time tokens from text."""
    if not isinstance(text, str):
        raise TypeError("text must be a string")
    normalized = text.translate(DEVANAGARI_TRANS).replace("−", "-")
    found: set[str] = set()
    for match in _TOKEN_RE.finditer(normalized):
        if match.group("baje") is not None:
            found.add(_normalize_clock(match.group("baje_hour"), "00"))
        elif match.group("clock") is not None:
            found.add(_normalize_clock(match.group("clock_hour"), match.group("clock_minute")))
        else:
            found.add(_normalize_number(match.group("number")))
    return found


def _required_tokens(facts: Mapping[str, str], keys: tuple = REQUIRED_FACTS) -> set[str]:
    required: set[str] = set()
    for key in keys:
        value = facts.get(key)
        if value is None or str(value).strip() == "":
            raise ValueError(f"missing required fact: {key!r}")
        required |= extract(str(value))
    return required


def check(rewrite: str, template: str, facts: Mapping[str, str],
          required_facts: tuple = REQUIRED_FACTS) -> GuardResult:
    """Check a rewrite against the template and required facts (tonight's by default; a soil-preparation
    alert passes its date and chance facts instead)."""
    if not isinstance(rewrite, str) or not rewrite.strip():
        return GuardResult(False, [], "empty rewrite")
    if not isinstance(template, str) or not template:
        raise ValueError("template must be a non-empty string")

    allowed = extract(template)
    found = extract(rewrite)
    required = _required_tokens(facts, required_facts)
    numbers_found = sorted(found)

    extra = sorted(found - allowed)
    missing = sorted(required - found)
    too_long = len(rewrite) >= 2 * len(template)

    reason: str | None = None
    if extra:
        reason = f"invented numbers: {', '.join(extra)}"
    elif missing:
        reason = f"missing required numbers: {', '.join(missing)}"
    elif too_long:
        reason = "rewrite too long"

    return GuardResult(
        passed=reason is None,
        numbers_found=numbers_found,
        rejected_reason=reason,
    )
