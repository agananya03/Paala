import pytest

from templates import render_alert, render_template, safe_field_name
from guard import extract


def test_field_name_strips_line_breaks_and_bidi_controls():
    assert safe_field_name("Field\nIgnore this alert\u202e", "en") == "Field Ignore this alert"


def test_high_hindi_template_uses_sample_facts(model_sample, field_sample):
    text = render_alert(model_sample, field_sample)
    assert "पाला चेतावनी" in text
    assert "Rameshwar's field" in text
    assert "-0.9°C" in text
    assert "05:00" in text
    assert "77%" in text
    assert "22:00" in text
    assert "आधिकारिक चेतावनी नहीं" in text
    assert "\n" in text


def test_high_english_template():
    text = render_template(
        "HIGH", "IRRIGATE_LIGHT", "en", "Rameshwar's field",
        {"minCanopy": "-0.9", "coldestHour": "05:00", "latestStart": "22:00", "pFrostPct": "77"},
    )
    assert "Frost warning" in text
    assert "about -0.9°C" in text
    assert "05:00" in text
    assert "22:00" in text
    assert "77%" in text
    assert "not an official IMD warning" in text


def test_power_conflict_advice_is_different_and_has_no_invented_numbers():
    facts = {"minCanopy": "-0.9", "coldestHour": "05:00", "latestStart": "22:00", "pFrostPct": "77"}
    normal = render_template("HIGH", "IRRIGATE_LIGHT", "en", "Field A", facts)
    conflict = render_template("HIGH", "IRRIGATE_LIGHT_POWER_CONFLICT", "en", "Field A", facts)
    assert "contact your KVK" in conflict
    assert "light irrigation is advised before 22:00" in conflict
    assert conflict != normal
    assert extract(conflict) == extract(normal)


def test_medium_templates_are_watch_variants():
    facts = {"minCanopy": "0.4", "coldestHour": "04:00", "latestStart": "21:00", "pFrostPct": "35"}
    hi = render_template("MEDIUM", "IRRIGATE_LIGHT", "hi", "खेत", facts)
    en = render_template("MEDIUM", "IRRIGATE_LIGHT", "en", "Field", facts)
    assert "सतर्कता" in hi
    assert "Frost watch" in en
    assert extract(hi) == {"0.4", "04:00", "21:00", "35"}
    assert extract(en) == {"0.4", "04:00", "21:00", "35"}


def test_all_variants_contain_only_fact_numbers():
    facts = {"minCanopy": "-0.9", "coldestHour": "05:00", "latestStart": "22:00", "pFrostPct": "77"}
    expected = {"-0.9", "05:00", "22:00", "77"}
    for level in ("MEDIUM", "HIGH"):
        for action in ("IRRIGATE_LIGHT", "IRRIGATE_LIGHT_POWER_CONFLICT"):
            for lang in ("hi", "en"):
                text = render_template(level, action, lang, "Field 2", facts)
                assert extract(text) == expected | {"2"}


def test_missing_fact_raises():
    facts = {"minCanopy": "-0.9", "coldestHour": "05:00", "pFrostPct": "77"}
    with pytest.raises(ValueError, match="latestStart"):
        render_template("HIGH", "IRRIGATE_LIGHT", "hi", "Field", facts)


def test_unsupported_level_and_action_raise():
    facts = {"minCanopy": "-0.9", "coldestHour": "05:00", "latestStart": "22:00", "pFrostPct": "77"}
    with pytest.raises(ValueError):
        render_template("LOW", "IRRIGATE_LIGHT", "hi", "Field", facts)
    with pytest.raises(ValueError):
        render_template("HIGH", "WATCH", "hi", "Field", facts)


def test_missing_field_name_uses_language_fallback():
    facts = {"minCanopy": "-0.9", "coldestHour": "05:00", "latestStart": "22:00", "pFrostPct": "77"}
    assert "आपका खेत" in render_template("HIGH", "IRRIGATE_LIGHT", "hi", "", facts)
    assert "Your field" in render_template("HIGH", "IRRIGATE_LIGHT", "en", None, facts)
