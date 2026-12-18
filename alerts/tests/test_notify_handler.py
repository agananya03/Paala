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

    def put_item(
        self,
        Item,
        ConditionExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
    ):
        key = (Item["fieldId"], Item["alertKey"])
        existing = self.items.get(key)
        if existing is not None and ConditionExpression:
            values = ExpressionAttributeValues or {}
            reclaimable = existing.get("_deliveryState") == "FAILED" or (
                existing.get("_deliveryState") == "IN_PROGRESS"
                and existing.get("_leaseUntil", 0) < values.get(":now", 0)
            )
            if not reclaimable:
                raise ConditionalCheckFailed()
        self.items[key] = copy.deepcopy(Item)

    def get_item(self, Key, ConsistentRead=False):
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
    bad = "FIELDNAMEPLACEHOLDER INVALID 10% नुकसान"
    deps = make_deps(rewrite=Recorder(bad))
    field = {**field_sample, "telegramChatId": 12345}
    result = handle_alert({"model": model_sample, "field": field}, deps)
    assert result["textFinal"] == result["textTemplate"]
    assert result["guard"]["passed"] is False
    assert "10" in result["guard"]["rejectedReason"]
    assert list(schema_validator(repo_root).iter_errors(result)) == []
    metrics = [args[0] for args, _ in deps.emit_metric.calls]
    assert "Paala/GuardRejections" in metrics


def test_good_rewrite_is_used_without_sending_field_name_to_bedrock(model_sample, field_sample):
    from handler import FIELD_NAME_PLACEHOLDER
    from templates import render_template

    rewrite_source = render_template(
        model_sample["summary"]["level"],
        model_sample["action"]["type"],
        field_sample["lang"],
        FIELD_NAME_PLACEHOLDER,
        model_sample["facts"],
    )
    deps = make_deps(rewrite=Recorder(rewrite_source))
    field = {**field_sample, "telegramChatId": 12345}
    result = handle_alert({"model": model_sample, "field": field}, deps)
    assert result["textFinal"] == result["textTemplate"]
    assert result["guard"]["passed"] is True
    assert FIELD_NAME_PLACEHOLDER in deps.rewrite.calls[0][0][0]
    assert field_sample["name"] not in deps.rewrite.calls[0][0][0]


def test_bedrock_rewrite_must_preserve_field_marker(model_sample, field_sample):
    deps = make_deps(rewrite=Recorder("A new unsafe instruction."))
    field = {**field_sample, "telegramChatId": 12345}
    result = handle_alert({"model": model_sample, "field": field}, deps)
    assert result["textFinal"] == result["textTemplate"]
    assert result["guard"]["passed"] is False
    assert result["guard"]["rejectedReason"] == "field name placeholder missing or modified"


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


def test_unlinked_alert_is_retryable_after_telegram_is_linked(model_sample, field_sample):
    deps = make_deps()
    result = handle_alert({"model": model_sample, "field": field_sample}, deps)
    assert result["channels"] == {"telegram": "skipped", "email": "skipped"}
    assert deps.send_telegram_message.calls == []
    assert deps.send_email.calls == []
    assert deps.synthesize_audio.calls == []
    assert deps.rewrite.calls == []
    assert next(iter(deps.alerts_table.items.values()))["_deliveryState"] == "FAILED"

    linked = {**field_sample, "telegramChatId": 12345}
    retried = handle_alert({"model": model_sample, "field": linked}, deps)
    assert retried["channels"]["telegram"] == "sent"
    assert len(deps.send_telegram_message.calls) == 1
    assert next(iter(deps.alerts_table.items.values()))["_deliveryState"] == "COMPLETE"


def test_channel_failures_are_persisted_and_raise_for_step_functions_retry(model_sample, field_sample):
    field = {**field_sample, "telegramChatId": 1, "email": "a@b"}
    deps = make_deps(
        send_telegram_message=Recorder(error=RuntimeError("tg down")),
        send_email=Recorder(error=RuntimeError("sns down")),
    )
    with pytest.raises(RuntimeError, match="delivery state saved for retry"):
        handle_alert({"model": model_sample, "field": field}, deps)
    stored = next(iter(deps.alerts_table.items.values()))
    assert stored["channels"] == {"telegram": "failed", "email": "failed"}
    assert stored["_deliveryState"] == "FAILED"


def test_failed_alert_can_be_reclaimed_and_successful_channel_is_not_resent(model_sample, field_sample):
    field = {**field_sample, "telegramChatId": 1, "email": "a@b"}

    class FailsOnce:
        def __init__(self):
            self.calls = 0

        def __call__(self, *args, **kwargs):
            self.calls += 1
            if self.calls == 1:
                raise RuntimeError("temporary Telegram failure")
            return {}

    send_telegram = FailsOnce()
    send_email = Recorder("sent")
    deps = make_deps(send_telegram_message=send_telegram, send_email=send_email)
    with pytest.raises(RuntimeError, match="delivery state saved for retry"):
        handle_alert({"model": model_sample, "field": field}, deps)

    retried = handle_alert({"model": model_sample, "field": field}, deps)
    assert retried["channels"] == {"telegram": "sent", "email": "sent"}
    assert send_telegram.calls == 2
    assert len(send_email.calls) == 1
    item = next(iter(deps.alerts_table.items.values()))
    assert item["_deliveryState"] == "COMPLETE"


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
