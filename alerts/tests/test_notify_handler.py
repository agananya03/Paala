import copy
import json
from datetime import datetime

import pytest
from jsonschema import Draft202012Validator

from config import IST
from handler import NotifyDeps, NotifyError, handle_alert
from polly import PollyAudio


class ConditionalCheckFailed(Exception):
    def __init__(self):
        self.response = {"Error": {"Code": "ConditionalCheckFailedException"}}


class FakeAlertsTable:
    def __init__(self):
        self.items = {}

    def put_item(self, Item, ConditionExpression=None):
        key = (Item["fieldId"], Item["alertKey"])
        if ConditionExpression == "attribute_not_exists(alertKey)" and key in self.items:
            raise ConditionalCheckFailed()
        self.items[key] = copy.deepcopy(Item)

    def get_item(self, Key):
        key = (Key["fieldId"], Key["alertKey"])
        return {"Item": copy.deepcopy(self.items[key])} if key in self.items else {}


class Recorder:
    def __init__(self, result=None, error=None):
        self.result = result
        self.error = error
        self.calls = []

    def __call__(self, *args, **kwargs):
        self.calls.append((args, kwargs))
        if self.error:
            raise self.error
        return self.result


def make_deps(**overrides):
    deps = NotifyDeps(
        alerts_table=FakeAlertsTable(),
        rewrite=Recorder(None),
        synthesize_audio=Recorder(PollyAudio("audio/2026-12-17/f_7Kx2ab_HIGH_hi.mp3", b"mp3")),
        send_telegram_message=Recorder({}),
        send_telegram_audio=Recorder({}),
        send_email=Recorder("sent"),
        emit_metric=Recorder(None),
        clock=lambda: datetime(2026, 12, 17, 16, 31, 10, tzinfo=IST),
    )
    for key, value in overrides.items():
        setattr(deps, key, value)
    return deps


def schema_validator(repo_root):
    return Draft202012Validator(json.loads((repo_root / "contracts" / "alert_payload.schema.json").read_text(encoding="utf-8")))


def test_high_alert_full_flow_validates_schema(model_sample, field_sample, repo_root):
    field = {**field_sample, "telegramChatId": 12345, "email": "farmer@example.com"}
    deps = make_deps()
    result = handle_alert({"model": model_sample, "field": field}, deps)
    assert list(schema_validator(repo_root).iter_errors(result)) == []
    assert result["alertId"] == "a_20261217_f_7Kx2ab_HIGH"
    assert result["textFinal"] == result["textTemplate"]
    assert result["audioS3Key"] == "audio/2026-12-17/f_7Kx2ab_HIGH_hi.mp3"
    assert result["channels"] == {"telegram": "sent", "email": "sent"}
    assert result["sentAt"] == "2026-12-17T16:31:10+05:30"
    assert len(deps.rewrite.calls) == 1
    assert len(deps.synthesize_audio.calls) == 1
    assert len(deps.send_telegram_message.calls) == 1
    assert len(deps.send_telegram_audio.calls) == 1
    assert len(deps.send_email.calls) == 1
    metrics = [args[0] for args, _ in deps.emit_metric.calls]
    assert metrics == ["Paala/AlertsSent"]
    assert len(deps.alerts_table.items) == 1


def test_bad_rewrite_is_replaced_by_template_and_metric_emitted(model_sample, field_sample, repo_root):
    bad = "[BEDROCK] " + "INVALID 10% नुकसान"
    deps = make_deps(rewrite=Recorder(bad))
    result = handle_alert({"model": model_sample, "field": field_sample}, deps)
    assert result["textFinal"] == result["textTemplate"]
    assert result["guard"]["passed"] is False
    assert "10" in result["guard"]["rejectedReason"]
    assert list(schema_validator(repo_root).iter_errors(result)) == []
    metrics = [args[0] for args, _ in deps.emit_metric.calls]
    assert "Paala/GuardRejections" in metrics


def test_good_rewrite_is_used(model_sample, field_sample):
    # Build a valid rewrite from the rendered template itself.
    from templates import render_alert
    template_text = render_alert(model_sample, field_sample)
    deps = make_deps(rewrite=Recorder(template_text))
    result = handle_alert({"model": model_sample, "field": field_sample}, deps)
    assert result["textFinal"] == template_text
    assert result["guard"]["passed"] is True


def test_duplicate_high_skips_second_delivery(model_sample, field_sample, repo_root):
    field = {**field_sample, "telegramChatId": 12345, "email": "farmer@example.com"}
    deps = make_deps()
    first = handle_alert({"model": model_sample, "field": field}, deps)
    second = handle_alert({"model": model_sample, "field": field}, deps)
    assert first == second
    assert len(deps.rewrite.calls) == 1
    assert len(deps.synthesize_audio.calls) == 1
    assert len(deps.send_telegram_message.calls) == 1
    assert len(deps.emit_metric.calls) == 1
    assert list(schema_validator(repo_root).iter_errors(second)) == []


def test_medium_then_high_both_send(model_sample, field_sample):
    medium = copy.deepcopy(model_sample)
    medium["summary"]["level"] = "MEDIUM"
    medium["facts"]["pFrostPct"] = "35"
    deps = make_deps()
    field = {**field_sample, "telegramChatId": 1}
    handle_alert({"model": medium, "field": field}, deps)
    handle_alert({"model": model_sample, "field": field}, deps)
    assert len(deps.send_telegram_message.calls) == 2
    assert set(deps.alerts_table.items) == {("f_7Kx2ab", "night#2026-12-17#MEDIUM"), ("f_7Kx2ab", "night#2026-12-17#HIGH")}


def test_no_telegram_or_email_is_skipped(model_sample, field_sample):
    deps = make_deps()
    result = handle_alert({"model": model_sample, "field": field_sample}, deps)
    assert result["channels"] == {"telegram": "skipped", "email": "skipped"}
    assert deps.send_telegram_message.calls == []
    assert deps.send_email.calls == []


def test_channel_failures_do_not_raise(model_sample, field_sample, repo_root):
    field = {**field_sample, "telegramChatId": 1, "email": "a@b"}
    deps = make_deps(
        send_telegram_message=Recorder(error=RuntimeError("tg down")),
        send_email=Recorder(error=RuntimeError("sns down")),
    )
    result = handle_alert({"model": model_sample, "field": field}, deps)
    assert result["channels"] == {"telegram": "failed", "email": "failed"}
    assert list(schema_validator(repo_root).iter_errors(result)) == []


def test_audio_failure_still_sends_text(model_sample, field_sample):
    field = {**field_sample, "telegramChatId": 1}
    deps = make_deps(synthesize_audio=Recorder(error=RuntimeError("polly down")))
    result = handle_alert({"model": model_sample, "field": field}, deps)
    assert result["audioS3Key"] is None
    assert result["channels"]["telegram"] == "sent"
    assert len(deps.send_telegram_message.calls) == 1
    assert deps.send_telegram_audio.calls == []


def test_rewrite_exception_falls_back_to_template(model_sample, field_sample):
    deps = make_deps(rewrite=Recorder(error=RuntimeError("bedrock down")))
    result = handle_alert({"model": model_sample, "field": field_sample}, deps)
    assert result["textFinal"] == result["textTemplate"]
    assert result["guard"]["passed"] is True


def test_stale_or_low_level_input_raises(model_sample, field_sample):
    stale = copy.deepcopy(model_sample)
    stale["stale"] = True
    with pytest.raises(NotifyError):
        handle_alert({"model": stale, "field": field_sample}, make_deps())
    low = copy.deepcopy(model_sample)
    low["summary"]["level"] = "LOW"
    with pytest.raises(NotifyError):
        handle_alert({"model": low, "field": field_sample}, make_deps())


def test_mismatched_field_id_raises(model_sample, field_sample):
    field = {**field_sample, "fieldId": "f_other1"}
    with pytest.raises(NotifyError):
        handle_alert({"model": model_sample, "field": field}, make_deps())
