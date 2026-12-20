"""Morning-after frost check-in (P4): shared wording, buttons and state.

Every morning Paala asks linked farmers three tap-to-answer questions about the
night before (frost seen? what did you do? any damage?) plus an optional photo.
Replies become field-level labels for the model.

Used by both Lambdas that ship from this folder:
- ``checkin_send.py`` (scheduled, 08:00 IST) sends the first question;
- ``handler.py`` (Telegram webhook) records each button tap and photo.

Storage: one item per field per night in ``paala-alerts``
(PK ``fieldId``, SK ``alertKey = checkin#<night>``), next to that night's alerts.
"""
import json
import logging
import re
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

logger = logging.getLogger(__name__)

IST = timezone(timedelta(hours=5, minutes=30))
TELEGRAM_API = "https://api.telegram.org"
TIMEOUT_S = 10
CALLBACK_PREFIX = "ci"
CALLBACK_MAX_BYTES = 64  # Telegram limit for callback_data
MAX_PHOTOS = 3

FIELD_ID_RE = re.compile(r"^f_[A-Za-z0-9_-]{4,21}$")
NIGHT_COMPACT_RE = re.compile(r"^\d{8}$")

# Steps in order; each maps to its allowed answers (stored as given).
STEPS = ("frost", "action", "damage")
ANSWERS = {
    "frost": ("yes", "no", "unsure"),
    "action": ("irrigated", "sprayed", "smoke", "nothing"),
    "damage": ("none", "mild", "severe"),
}
STEP_PHOTO = "photo"  # after the three questions: waiting for optional photos
STEP_DONE = "done"

Transport = Callable[[str, bytes, dict[str, str]], tuple[int, bytes]]

TEXT = {
    "hi": {
        "intro_alerted": "🌅 सुप्रभात! कल रात ({date}) हमने आपके खेत के लिए पाले की चेतावनी भेजी थी। "
        "आपके जवाब से Paala बेहतर बनेगा।",
        "intro_plain": "🌅 सुप्रभात! कल रात ({date}) आपके खेत का हाल बताइए। आपके जवाब से Paala बेहतर बनेगा।",
        "q_frost": "क्या सुबह फसल या ज़मीन पर पाला (सफ़ेद बर्फ़ जैसी परत) दिखा?",
        "q_action": "कल रात आपने क्या किया?",
        "q_damage": "क्या फूलों या फलियों पर नुकसान दिख रहा है?",
        "frost.yes": "हाँ",
        "frost.no": "नहीं",
        "frost.unsure": "पता नहीं",
        "action.irrigated": "सिंचाई की",
        "action.sprayed": "छिड़काव किया",
        "action.smoke": "धुआँ किया",
        "action.nothing": "कुछ नहीं",
        "damage.none": "नहीं",
        "damage.mild": "थोड़ा",
        "damage.severe": "ज़्यादा",
        "thanks": "धन्यवाद 🙏 आपके जवाब दर्ज हो गए।",
        "photo_prompt": "चाहें तो फूलों या फलियों की 1–3 फ़ोटो यहीं भेजें। यह ज़रूरी नहीं है।",
        "severe_note": "नुकसान ज़्यादा हो तो फ़ोटो संभालकर रखें और पटवारी या तहसील को सूचना दें। "
        "Paala पर भेजी फ़ोटो बीमा या मुआवज़े का दावा नहीं है।",
        "photo_saved": "📷 फ़ोटो मिल गई, धन्यवाद!",
        "expired": "यह सवाल पुराना हो गया है",
    },
    "en": {
        "intro_alerted": "🌅 Good morning! Last night ({date}) we sent a frost warning for your field. "
        "Your answers help Paala get better.",
        "intro_plain": "🌅 Good morning! Tell us about last night ({date}) at your field. "
        "Your answers help Paala get better.",
        "q_frost": "Did you see frost (a white, icy layer) on the crop or ground this morning?",
        "q_action": "What did you do last night?",
        "q_damage": "Can you see any damage on the flowers or pods?",
        "frost.yes": "Yes",
        "frost.no": "No",
        "frost.unsure": "Not sure",
        "action.irrigated": "Irrigated",
        "action.sprayed": "Sprayed",
        "action.smoke": "Smoke",
        "action.nothing": "Nothing",
        "damage.none": "None",
        "damage.mild": "A little",
        "damage.severe": "A lot",
        "thanks": "Thank you 🙏 Your answers are saved.",
        "photo_prompt": "If you like, send 1–3 photos of the flowers or pods here. This is optional.",
        "severe_note": "If the damage is heavy, keep your photos and inform the patwari or tehsil office. "
        "Photos sent to Paala are not an insurance or compensation claim.",
        "photo_saved": "📷 Photo received, thank you!",
        "expired": "This question has expired",
    },
}


def lang_of(field: dict) -> str:
    return "en" if field.get("lang") == "en" else "hi"


def t(lang: str, key: str, **kwargs: Any) -> str:
    text = TEXT.get(lang, TEXT["hi"])[key]
    return text.format(**kwargs) if kwargs else text


def checkin_key(night: str) -> str:
    return f"checkin#{night}"


def night_for_morning(now: datetime) -> str:
    """The night a morning check-in asks about: the IST calendar day before ``now``."""
    return (now.astimezone(IST).date() - timedelta(days=1)).isoformat()


def recent_nights(now: datetime, days: int = 2) -> list[str]:
    """Nights whose check-in may still receive a photo, newest first."""
    today = now.astimezone(IST).date()
    return [(today - timedelta(days=d)).isoformat() for d in range(1, days + 1)]


def display_date(night: str) -> str:
    d = date.fromisoformat(night)
    return f"{d.day:02d}/{d.month:02d}"


# ---------------------------------------------------------------- who is asked


def in_frost_season(night: str) -> bool:
    """Rabi frost window in north-west India: December to February."""
    return date.fromisoformat(night).month in (12, 1, 2)


def days_after_sowing(field: dict, night: str) -> int | None:
    try:
        return (date.fromisoformat(night) - date.fromisoformat(field["sowingDate"])).days
    except (KeyError, TypeError, ValueError):
        return None


def should_ask(field: dict, alert_level: str | None, night: str) -> bool:
    """Decide whether this field gets a check-in about ``night``.

    ``alert_level`` is the highest alert Paala sent that night ("HIGH", "MEDIUM") or None.
    Helpers: ``in_frost_season(night)``, ``days_after_sowing(field, night)``.
    """
    # TODO(human): choose who is asked. This stand-in asks only fields that got an alert,
    # which measures false alarms but can never catch a frost Paala missed. The feedback tool
    # (model/tools/checkin_feedback.py) also needs quiet nights to learn a field's offset.
    return alert_level is not None


# ---------------------------------------------------------------- callbacks


def encode_callback(field_id: str, night: str, step: str, answer: str) -> str:
    data = f"{CALLBACK_PREFIX}|{field_id}|{night.replace('-', '')}|{step}|{answer}"
    if len(data.encode("utf-8")) > CALLBACK_MAX_BYTES:
        raise ValueError("callback data too long")
    return data


def decode_callback(data: Any) -> dict | None:
    """Parse ``ci|<fieldId>|<yyyymmdd>|<step>|<answer>``; None if anything is off."""
    if not isinstance(data, str):
        return None
    parts = data.split("|")
    if len(parts) != 5 or parts[0] != CALLBACK_PREFIX:
        return None
    _, field_id, compact, step, answer = parts
    if not FIELD_ID_RE.match(field_id) or not NIGHT_COMPACT_RE.match(compact):
        return None
    if step not in ANSWERS or answer not in ANSWERS[step]:
        return None
    try:
        night = date(int(compact[:4]), int(compact[4:6]), int(compact[6:])).isoformat()
    except ValueError:
        return None
    return {"fieldId": field_id, "night": night, "step": step, "answer": answer}


def next_step(step: str) -> str:
    index = STEPS.index(step)
    return STEPS[index + 1] if index + 1 < len(STEPS) else STEP_PHOTO


def question(step: str, lang: str, field_id: str, night: str) -> tuple[str, dict]:
    """Question text and inline keyboard (one row of buttons) for ``step``."""
    buttons = [
        {"text": t(lang, f"{step}.{answer}"), "callback_data": encode_callback(field_id, night, step, answer)}
        for answer in ANSWERS[step]
    ]
    return t(lang, f"q_{step}"), {"inline_keyboard": [buttons]}


def first_message(field: dict, night: str, alerted: bool) -> tuple[str, dict]:
    lang = lang_of(field)
    intro = t(lang, "intro_alerted" if alerted else "intro_plain", date=display_date(night))
    text, keyboard = question("frost", lang, field["fieldId"], night)
    return f"{intro}\n\n{text}", keyboard


def closing_message(lang: str, damage: str | None) -> str:
    parts = [t(lang, "thanks"), t(lang, "photo_prompt")]
    if damage == "severe":
        parts.append(t(lang, "severe_note"))
    return "\n\n".join(parts)


def new_item(field: dict, night: str, alert_level: str | None, asked_at: datetime) -> dict:
    return {
        "fieldId": field["fieldId"],
        "alertKey": checkin_key(night),
        "kind": "checkin",
        "night": night,
        "lang": lang_of(field),
        "alertLevel": alert_level,
        "step": "frost",
        "answers": {},
        "photoFileIds": [],
        "askedAt": asked_at.astimezone(IST).isoformat(timespec="seconds"),
    }


def apply_answer(item: dict, step: str, answer: str, now: datetime) -> dict:
    """Return the item with ``step`` answered and moved on to the next step."""
    updated = dict(item)
    updated["answers"] = {**(item.get("answers") or {}), step: answer}
    updated["step"] = next_step(step)
    updated["answeredAt"] = now.astimezone(IST).isoformat(timespec="seconds")
    return updated


def add_photo(item: dict, file_id: str) -> dict:
    updated = dict(item)
    photos = list(item.get("photoFileIds") or [])
    if file_id not in photos:
        photos.append(file_id)
    updated["photoFileIds"] = photos[:MAX_PHOTOS]
    if len(updated["photoFileIds"]) >= MAX_PHOTOS:
        updated["step"] = STEP_DONE
    return updated


def largest_photo_id(message: dict) -> str | None:
    """Telegram sends several sizes of one photo; the last is the largest."""
    photos = message.get("photo")
    if not isinstance(photos, list) or not photos:
        return None
    file_id = (photos[-1] or {}).get("file_id")
    return file_id if isinstance(file_id, str) and file_id else None


# ---------------------------------------------------------------- Telegram API


def _urllib_transport(url: str, body: bytes, headers: dict[str, str]) -> tuple[int, bytes]:
    request = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, exc.read()
        except Exception:  # noqa: BLE001
            return exc.code, b""
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError(f"Telegram HTTP request failed: {type(exc).__name__}") from None


def call_api(method: str, payload: dict, token: str, transport: Transport | None = None) -> bool:
    """POST one Bot API method; True when Telegram answers ok. Never logs the token."""
    transport = transport or _urllib_transport
    status, raw = transport(
        f"{TELEGRAM_API}/bot{token}/{method}",
        json.dumps(payload).encode("utf-8"),
        {"Content-Type": "application/json"},
    )
    try:
        ok = 200 <= status < 300 and bool(json.loads(raw.decode("utf-8")).get("ok"))
    except Exception:  # noqa: BLE001
        ok = False
    if not ok:
        logger.warning("Telegram %s failed with HTTP %s", method, status)
    return ok
