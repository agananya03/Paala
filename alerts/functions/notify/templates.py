"""Fixed Hindi and English alert templates (P4).

Every number in the alert text comes from ``model["facts"]``. The only
placeholders are field name plus fact values; templates never compute or
invent a number. Wording is intentionally simple and includes the IMD/KVK
disclaimer.
"""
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

# Soil preparation, the first of the two stages (model outlook.prepare): sent on an evening that needs no
# irrigation itself, when one of the next two nights is risky. FAO (Frost Protection 2005, ch. 6): wet dry
# soil a day or two before a frost night so the water drains; moist soil stores more of the day's heat.
PREPARE_ACTION = "PREPARE_SOIL"
PREPARE_KEY = "PREPARE"            # alert record slot: night#{night}#PREPARE (never a tonight level)
_PREPARE_TEMPLATES = {
    "hi": (
        "🌱 पाले की तैयारी — {field_name}\n"
        "{prepareFor} की रात पाले की संभावना: {preparePFrostPct}%।\n"
        "सलाह: अगर मिट्टी सूखी है, तो {prepareBy} तक बिजली के समय में हल्की सिंचाई कर दें, "
        "ताकि पाले की रात से पहले पानी नीचे बैठ जाए और मिट्टी नम रहे। खेत में पानी न भरें।\n"
        "उस शाम पाला फिर से ताज़ा अनुमान भेजेगा।\n"
        "(यह अनुमान है, IMD की आधिकारिक चेतावनी नहीं। अपने KVK से भी पुष्टि करें।)"
    ),
    "en": (
        "🌱 Frost ahead — {field_name}\n"
        "Chance of frost on the night of {prepareFor}: {preparePFrostPct}%.\n"
        "Advice: if your soil is dry, give a light irrigation in your power hours by {prepareBy}, "
        "so the water drains before the cold night and the soil stays moist. Do not flood the field.\n"
        "Paala will send a fresh forecast that evening.\n"
        "(This is an estimate, not an official IMD warning. Check with your KVK.)"
    ),
}

_REQUIRED_FACTS = ("minCanopy", "coldestHour", "latestStart", "pFrostPct")
PREPARE_REQUIRED_FACTS = ("prepareFor", "prepareBy", "preparePFrostPct")
_FIELD_NAME_FALLBACK = {"hi": "आपका खेत", "en": "Your field"}


def normalize_lang(lang: str | None) -> str:
    return lang if lang in SUPPORTED_LANGS else "hi"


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

    name = (field_name or "").strip() or _FIELD_NAME_FALLBACK[language]
    values["field_name"] = name
    return template.format(**values)


def render_prepare(lang: str | None, field_name: str | None, facts: Mapping[str, str]) -> str:
    """Render the soil-preparation template. Raises ValueError if a prepare fact is missing/empty."""
    language = normalize_lang(lang)
    values = {}
    for key in PREPARE_REQUIRED_FACTS:
        value = facts.get(key)
        if value is None or str(value) == "":
            raise ValueError(f"missing required prepare fact: {key!r}")
        values[key] = str(value)
    values["field_name"] = (field_name or "").strip() or _FIELD_NAME_FALLBACK[language]
    return _PREPARE_TEMPLATES[language].format(**values)


def prepare_of(model: Mapping) -> Mapping | None:
    """The model's soil-preparation advice, or None."""
    prepare = ((model.get("outlook") or {}).get("prepare") or {})
    return prepare if prepare.get("type") == PREPARE_ACTION else None


def render_alert(model: Mapping, field: Mapping) -> str:
    """Render ``textTemplate`` from a model output and field record.

    This is the convenience entry point used by the Notify handler.
    """
    level = model["summary"]["level"]
    action_type = model["action"]["type"]
    facts = model.get("facts") or {}
    if level not in SUPPORTED_LEVELS and prepare_of(model):
        return render_prepare(field.get("lang", "hi"), field.get("name"), facts)
    return render_template(
        level=level,
        action_type=action_type,
        lang=field.get("lang", "hi"),
        field_name=field.get("name"),
        facts=facts,
    )
