"""Fixed Hindi and English alert templates (P4).

Every number in the alert text comes from ``model["facts"]``. The only
placeholders are field name plus fact values; templates never compute or
invent a number. Wording is intentionally simple and includes the IMD/KVK
disclaimer.
"""
import unicodedata
from typing import Mapping

SUPPORTED_LEVELS = ("MEDIUM", "HIGH")
SUPPORTED_LANGS = ("hi", "en")
SUPPORTED_ACTIONS = ("IRRIGATE_LIGHT", "IRRIGATE_LIGHT_POWER_CONFLICT")

_TEMPLATES = {
    ("HIGH", "IRRIGATE_LIGHT", "hi"): (
        "⚠ पाला चेतावनी — {field_name}\n"
        "आज रात आपकी फसल के पास तापमान लगभग {minCanopy}°C तक गिर सकता है।\n"
        "सबसे ठंडा समय: सुबह {coldestHour} बजे। पाले की संभावना: {pFrostPct}%।\n"
        "सलाह: रात {latestStart} बजे से पहले हल्की सिंचाई शुरू करें।\n"
        "(यह अनुमान है, IMD की आधिकारिक चेतावनी नहीं। अपने KVK से भी पुष्टि करें।)"
    ),
    ("HIGH", "IRRIGATE_LIGHT_POWER_CONFLICT", "hi"): (
        "⚠ पाला चेतावनी — {field_name}\n"
        "आज रात आपकी फसल के पास तापमान लगभग {minCanopy}°C तक गिर सकता है।\n"
        "सबसे ठंडा समय: सुबह {coldestHour} बजे। पाले की संभावना: {pFrostPct}%।\n"
        "सलाह: {latestStart} बजे से पहले हल्की सिंचाई की सलाह है, लेकिन आपकी बिजली "
        "विंडो बहुत देर से है। कृपया अपने KVK से संपर्क करें।\n"
        "(यह अनुमान है, IMD की आधिकारिक चेतावनी नहीं। अपने KVK से भी पुष्टि करें।)"
    ),
    ("MEDIUM", "IRRIGATE_LIGHT", "hi"): (
        "⚠ पाला सतर्कता — {field_name}\n"
        "आज रात आपकी फसल के पास तापमान लगभग {minCanopy}°C तक गिर सकता है।\n"
        "सबसे ठंडा समय: सुबह {coldestHour} बजे। पाले की संभावना: {pFrostPct}%।\n"
        "सलाह: रात {latestStart} बजे से पहले हल्की सिंचाई शुरू करें और सतर्क रहें।\n"
        "(यह अनुमान है, IMD की आधिकारिक चेतावनी नहीं। अपने KVK से भी पुष्टि करें।)"
    ),
    ("MEDIUM", "IRRIGATE_LIGHT_POWER_CONFLICT", "hi"): (
        "⚠ पाला सतर्कता — {field_name}\n"
        "आज रात आपकी फसल के पास तापमान लगभग {minCanopy}°C तक गिर सकता है।\n"
        "सबसे ठंडा समय: सुबह {coldestHour} बजे। पाले की संभावना: {pFrostPct}%।\n"
        "सलाह: {latestStart} बजे से पहले हल्की सिंचाई की सलाह है, लेकिन आपकी बिजली "
        "विंडो बहुत देर से है। कृपया अपने KVK से संपर्क करें।\n"
        "(यह अनुमान है, IMD की आधिकारिक चेतावनी नहीं। अपने KVK से भी पुष्टि करें।)"
    ),
    ("HIGH", "IRRIGATE_LIGHT", "en"): (
        "⚠ Frost warning — {field_name}\n"
        "Tonight the temperature near your crop may drop to about {minCanopy}°C.\n"
        "Coldest around {coldestHour}. Chance of frost: {pFrostPct}%.\n"
        "Advice: start a light irrigation before {latestStart}.\n"
        "(This is an estimate, not an official IMD warning. Check with your KVK.)"
    ),
    ("HIGH", "IRRIGATE_LIGHT_POWER_CONFLICT", "en"): (
        "⚠ Frost warning — {field_name}\n"
        "Tonight the temperature near your crop may drop to about {minCanopy}°C.\n"
        "Coldest around {coldestHour}. Chance of frost: {pFrostPct}%.\n"
        "Advice: light irrigation is advised before {latestStart}, but your power "
        "window comes too late. Please contact your KVK.\n"
        "(This is an estimate, not an official IMD warning. Check with your KVK.)"
    ),
    ("MEDIUM", "IRRIGATE_LIGHT", "en"): (
        "⚠ Frost watch — {field_name}\n"
        "Tonight the temperature near your crop may drop to about {minCanopy}°C.\n"
        "Coldest around {coldestHour}. Chance of frost: {pFrostPct}%.\n"
        "Advice: start a light irrigation before {latestStart} and stay alert.\n"
        "(This is an estimate, not an official IMD warning. Check with your KVK.)"
    ),
    ("MEDIUM", "IRRIGATE_LIGHT_POWER_CONFLICT", "en"): (
        "⚠ Frost watch — {field_name}\n"
        "Tonight the temperature near your crop may drop to about {minCanopy}°C.\n"
        "Coldest around {coldestHour}. Chance of frost: {pFrostPct}%.\n"
        "Advice: light irrigation is advised before {latestStart}, but your power "
        "window comes too late. Please contact your KVK.\n"
        "(This is an estimate, not an official IMD warning. Check with your KVK.)"
    ),
}

_REQUIRED_FACTS = ("minCanopy", "coldestHour", "latestStart", "pFrostPct")
_FIELD_NAME_FALLBACK = {"hi": "आपका खेत", "en": "Your field"}


def normalize_lang(lang: str | None) -> str:
    return lang if lang in SUPPORTED_LANGS else "hi"


def safe_field_name(field_name: str | None, lang: str | None) -> str:
    """Keep user-supplied field names on one printable line and remove controls.

    Field names are untrusted input. In particular, line breaks and bidi
    overrides should not be able to disguise or inject alert instructions.
    """
    language = normalize_lang(lang)
    if not isinstance(field_name, str):
        return _FIELD_NAME_FALLBACK[language]
    bidi_controls = "\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069"
    cleaned_chars = []
    for char in field_name:
        if char in "\r\n\t":
            cleaned_chars.append(" ")
        elif unicodedata.category(char) == "Cc" or char in bidi_controls:
            continue
        else:
            cleaned_chars.append(char)
    cleaned = " ".join("".join(cleaned_chars).split())[:120]
    return cleaned or _FIELD_NAME_FALLBACK[language]


def render_template(
    level: str,
    action_type: str,
    lang: str | None,
    field_name: str | None,
    facts: Mapping[str, str],
) -> str:
    """Render the fixed alert template for a level, action and language.

    Raises:
        ValueError: if the level/action is unsupported or a required fact is
            missing/empty.
    """
    if level not in SUPPORTED_LEVELS:
        raise ValueError(f"unsupported alert level: {level!r}")
    if action_type not in SUPPORTED_ACTIONS:
        raise ValueError(f"unsupported action type: {action_type!r}")

    language = normalize_lang(lang)
    template = _TEMPLATES[(level, action_type, language)]

    values = {}
    for key in _REQUIRED_FACTS:
        value = facts.get(key)
        if value is None or str(value) == "":
            raise ValueError(f"missing required alert fact: {key!r}")
        values[key] = str(value)

    values["field_name"] = safe_field_name(field_name, language)
    return template.format(**values)


def render_alert(model: Mapping, field: Mapping) -> str:
    """Render ``textTemplate`` from a model output and field record.

    This is the convenience entry point used by the Notify handler.
    """
    level = model["summary"]["level"]
    action_type = model["action"]["type"]
    facts = model.get("facts") or {}
    return render_template(
        level=level,
        action_type=action_type,
        lang=field.get("lang", "hi"),
        field_name=field.get("name"),
        facts=facts,
    )
