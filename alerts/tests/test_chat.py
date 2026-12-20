"""Ask Paala chat (ChatFn): grounded answers, the number guard, and the template fallback."""
import json
import re

import chat
from conftest import REPO_ROOT


def reply(text):
    return {"output": {"message": {"content": [{"text": text}]}}}


class FakeBedrock:
    def __init__(self, text=None, error=None):
        self.text, self.error, self.calls = text, error, []

    def converse(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return reply(self.text)


def demo_output():
    return json.loads(chat.DEMO_OUTPUT.read_text(encoding="utf-8"))


def test_grounded_answer_passes_and_prompt_holds_the_facts():
    bedrock = FakeBedrock("Frost is possible tonight (47%). Start a light irrigation before 22:00.")
    out = chat.answer({"question": "Will frost come tonight?", "lang": "en", "output": demo_output()},
                      client=bedrock, model_id="m")
    assert out["source"] == "bedrock" and out["guard"]["passed"]
    system = bedrock.calls[0]["system"][0]["text"]
    assert "chance of frost 47%" in system and "before 22:00" in system and "1800-180-1551" in system


def test_invented_number_falls_back_to_template():
    bedrock = FakeBedrock("Spray 50 ml of sulphur at 03:00.")
    out = chat.answer({"question": "What should I spray?", "lang": "en", "output": demo_output()},
                      client=bedrock, model_id="m")
    assert out["source"] == "template"
    assert out["guard"]["passed"] is False and "50" in out["guard"]["rejectedReason"]
    assert "47%" in out["answer"] and "22:00" in out["answer"]


def test_bedrock_failure_still_answers():
    out = chat.answer({"question": "पाला पड़ेगा?", "lang": "hi", "output": demo_output()},
                      client=FakeBedrock(error=RuntimeError("down")), model_id="m")
    assert out["source"] == "template" and "47%" in out["answer"] and out["answer"].endswith("।")


def test_public_demo_uses_the_bundled_past_night_and_says_so():
    bedrock = FakeBedrock("On the demo night the chance of frost was 47%.")
    out = chat.answer({"question": "Tonight?", "lang": "en", "demo": True}, client=bedrock, model_id="m")
    assert out["grounding"] == {"tonight": True, "demo": True, "night": "2026-01-24"}
    assert "past demo night" in bedrock.calls[0]["system"][0]["text"]


def test_no_forecast_is_said_plainly():
    out = chat.answer({"question": "Tonight?", "lang": "en", "output": None},
                      client=FakeBedrock(error=RuntimeError("x")), model_id="m")
    assert out["answer"] == chat._NO_FORECAST["en"] and out["grounding"]["tonight"] is False


def test_history_alternates_and_ends_before_the_new_question():
    bedrock = FakeBedrock("Frost is likely.")
    history = [{"role": "assistant", "text": "hi"}, {"role": "user", "text": "a"},
               {"role": "user", "text": "dup"}, {"role": "assistant", "text": "b"}, {"role": "system", "text": "x"}]
    chat.answer({"question": "c", "lang": "en", "output": demo_output(), "history": history},
                client=bedrock, model_id="m")
    roles = [m["role"] for m in bedrock.calls[0]["messages"]]
    assert roles == ["user", "assistant", "user"]
    assert bedrock.calls[0]["messages"][-1]["content"][0]["text"] == "c"


def test_empty_question_returns_tonight_summary_without_calling_bedrock():
    bedrock = FakeBedrock("x")
    out = chat.answer({"question": "  ", "lang": "en", "output": demo_output(), "fieldName": "North plot"},
                      client=bedrock, model_id="m")
    assert bedrock.calls == [] and out["answer"].startswith("North plot:")


def test_guide_numbers_match_the_website_copy():
    """The chat's condensed guide must not drift from web/lib/content.ts."""
    content = (REPO_ROOT / "web" / "lib" / "content.ts").read_text(encoding="utf-8")
    for token in ("1800-180-1551", "30 cm", "2–4 °C", "2–3 days", "5 AM"):
        assert token in content, token
        assert any(token in line for line in chat.GUIDE["en"]), token
    assert len(chat.GUIDE["en"]) == len(chat.GUIDE["hi"])
    for en, hi in zip(chat.GUIDE["en"], chat.GUIDE["hi"]):
        assert set(re.findall(r"\d+", en)) == set(re.findall(r"\d+", hi)), en


def test_local_demo_answers_the_question_without_aws():
    def ask(question, lang="en"):
        return chat.answer({"question": question, "demo": True, "lang": lang},
                           templates_only=True)["answer"]

    assert "2026-01-24" in ask("Tonight?")
    assert "फूल" in ask("फूल वाली सरसों को कैसे बचाएं?", "hi")
    assert "22:00" in ask("When should I irrigate?")
    assert "47%" not in ask("How do I protect flowering mustard?")
    assert ask("Write a poem") == chat._REFUSAL["en"]


def test_hinglish_followups_use_topic_but_never_reuse_claimed_facts():
    event = {"demo": True, "lang": "hi", "question": "Sarso mein paani kab du?"}
    assert "22:00" in chat.answer(event, templates_only=True)["answer"]
    event["history"] = [{"role": "user", "text": event["question"]},
                        {"role": "assistant", "text": "99% at 12:34"}]
    event["question"] = "Kyun?"
    assert chat.answer(event, templates_only=True)["answer"] == chat.GUIDE["hi"][4]
    event["question"] = "Kitne baje?"
    answer = chat.answer(event, templates_only=True)["answer"]
    assert "22:00" in answer and "12:34" not in answer
    event["question"] = "mitti"
    assert chat.GUIDE["hi"][5] in chat.answer(event, templates_only=True)["answer"]
    event["question"] = "football"
    assert chat.answer(event, templates_only=True)["answer"] == chat._REFUSAL["hi"]


def test_no_forecast_no_irrigation_instruction():
    event = {"question": "paani kab du?", "lang": "hi", "output": None}
    assert chat.answer(event, templates_only=True)["answer"] == chat._NO_FORECAST["hi"]
