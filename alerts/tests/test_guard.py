import pytest

from guard import GuardResult, check, extract

FACTS = {
    "minCanopy": "-0.9",
    "coldestHour": "05:00",
    "latestStart": "22:00",
    "pFrostPct": "77",
    "frostHours": "3",
}
TEMPLATE = (
    "⚠ पाला चेतावनी — Rameshwar's field\n"
    "आज रात आपकी फसल के पास तापमान लगभग -0.9°C तक गिर सकता है।\n"
    "सबसे ठंडा समय: सुबह 05:00 बजे। पाले की संभावना: 77%।\n"
    "सलाह: रात 22:00 बजे से पहले हल्की सिंचाई शुरू करें।"
)


def test_extract_normalises_devanagari_digits_and_unicode_minus():
    assert extract("तापमान −०.९ और समय ०५:००, ७७%") == {"-0.9", "05:00", "77"}


def test_extract_normalises_time_and_decimal_formatting():
    assert extract("5:00 and 05:00, -0.30 and -0.3") == {"05:00", "-0.3"}
    assert extract("5 बजे, 05:00, 22 बजे") == {"05:00", "22:00"}
    assert extract("0.0 and -0.0 and 02.50") == {"0", "2.5"}


def test_good_template_rewrite_passes():
    result = check(TEMPLATE, TEMPLATE, FACTS)
    assert result.passed is True
    assert result.rejected_reason is None
    assert result.numbers_found == ["-0.9", "05:00", "22:00", "77"]


def test_devanagari_digits_rewrite_passes():
    rewrite = (
        "⚠ पाला चेतावनी — Rameshwar's field\n"
        "आज रात तापमान लगभग −०.९°C तक गिर सकता है।\n"
        "सबसे ठंडा समय ०५:०० बजे, पाले की संभावना ७७%।\n"
        "सलाह: रात २२:०० बजे से पहले हल्की सिंचाई शुरू करें।"
    )
    result = check(rewrite, TEMPLATE, FACTS)
    assert result.passed is True


def test_short_hour_baje_rewrite_passes_when_matching_template():
    template = "सुबह 05:00 बजे और रात 22:00 बजे। तापमान -0.9°C, 77%।"
    rewrite = "सुबह 5 बजे और रात 22 बजे। तापमान -0.9°C, 77%।"
    assert check(rewrite, template, FACTS).passed is True


def test_invented_percentage_is_rejected():
    rewrite = TEMPLATE + "\nऔर 10% ज्यादा नुकसान हो सकता है।"
    result = check(rewrite, TEMPLATE, FACTS)
    assert result.passed is False
    assert "10" in result.rejected_reason


def test_invented_advice_with_number_is_rejected():
    rewrite = TEMPLATE + "\n2 लीटर दवा डालें।"
    result = check(rewrite, TEMPLATE, FACTS)
    assert result.passed is False
    assert "2" in result.rejected_reason


def test_dropped_deadline_is_rejected():
    rewrite = (
        "⚠ पाला चेतावनी — Rameshwar's field\n"
        "आज रात तापमान लगभग -0.9°C तक गिर सकता है।\n"
        "सबसे ठंडा समय: सुबह 05:00 बजे। पाले की संभावना: 77%।\n"
        "सलाह: हल्की सिंचाई शुरू करें।"
    )
    result = check(rewrite, TEMPLATE, FACTS)
    assert result.passed is False
    assert "22:00" in result.rejected_reason


def test_dropped_temperature_is_rejected():
    rewrite = TEMPLATE.replace("-0.9", "")
    result = check(rewrite, TEMPLATE, FACTS)
    assert result.passed is False
    assert "-0.9" in result.rejected_reason


def test_dropped_frost_probability_is_rejected():
    rewrite = TEMPLATE.replace(" पाले की संभावना: 77%", "")
    result = check(rewrite, TEMPLATE, FACTS)
    assert result.passed is False
    assert "77" in result.rejected_reason


def test_empty_and_non_string_rewrite_rejected():
    assert check("   ", TEMPLATE, FACTS).passed is False
    assert check(None, TEMPLATE, FACTS).passed is False


def test_overlong_rewrite_is_rejected():
    filler = "बहुत सारा अतिरिक्त पाठ। " * 100
    result = check(TEMPLATE + filler, TEMPLATE, FACTS)
    assert result.passed is False
    assert result.rejected_reason == "rewrite too long"


def test_to_dict_returns_schema_shape():
    result = check(TEMPLATE, TEMPLATE, FACTS)
    payload = result.to_dict()
    assert set(payload) == {"passed", "numbersFound", "rejectedReason"}
    assert isinstance(result, GuardResult)


def test_missing_required_fact_raises():
    with pytest.raises(ValueError, match="latestStart"):
        check(TEMPLATE, TEMPLATE, {"minCanopy": "-0.9", "coldestHour": "05:00"})
