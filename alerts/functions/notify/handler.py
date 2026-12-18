"""Notify Lambda handler (P4).

Step Functions input (actual ASL): ``{"model": <model output>, "field": <field record>}``
Output: alert payload matching ``contracts/alert_payload.schema.json``.
"""
import logging
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Callable

import bedrock
import config
import dedupe
import guard
import metrics
import polly
import sns
import telegram
import templates

logger = logging.getLogger(__name__)
FIELD_NAME_PLACEHOLDER = "FIELDNAMEPLACEHOLDER"


class NotifyError(ValueError):
    """Raised when Notify receives an input that must not produce an alert."""


class NotifyDeliveryError(RuntimeError):
    """Raised after recording a retryable channel delivery failure."""


@dataclass
class NotifyDeps:
    """Injectable dependencies; omitted values resolve to the real AWS adapters."""

    alerts_table: Any = None
    rewrite: Callable[[str, str], str | None] | None = None
    synthesize_audio: Callable[[str, str, str, str, str], Any] | None = None
    send_telegram_message: Callable[[Any, str], Any] | None = None
    send_telegram_audio: Callable[[Any, bytes, str], Any] | None = None
    send_email: Callable[[str | None, str], str] | None = None
    emit_metric: Callable[[str], Any] | None = None
    clock: Callable[[], datetime] | None = None


def _default_table():
    import boto3

    return boto3.resource("dynamodb").Table(config.require_env("ALERTS_TABLE"))


def _emit(deps: NotifyDeps, name: str) -> None:
    emitter = deps.emit_metric or metrics.emit_metric
    try:
        emitter(name)
    except Exception as exc:  # noqa: BLE001 - metrics must never block an alert
        logger.warning("metric %s failed: %s", name, type(exc).__name__)


def _validate(event: dict) -> tuple[dict, dict, str, str, str, str]:
    if not isinstance(event, dict):
        raise NotifyError("event must be a JSON object")
    model = event.get("model")
    field = event.get("field")
    if not isinstance(model, dict) or not isinstance(field, dict):
        raise NotifyError("event must contain model and field objects")

    summary = model.get("summary") or {}
    level = summary.get("level")
    if level not in templates.SUPPORTED_LEVELS:
        raise NotifyError(f"Notify called with unsupported level: {level!r}")
    if model.get("stale") is True:
        raise NotifyError("Notify must not be called for stale data")

    field_id = field.get("fieldId")
    model_field_id = model.get("fieldId")
    if not field_id or field_id != model_field_id:
        raise NotifyError("field.fieldId and model.fieldId must match")
    night = model.get("night")
    if not night:
        raise NotifyError("model.night is required")
    lang = templates.normalize_lang(field.get("lang"))
    return model, field, field_id, level, night, lang


def handle_alert(event: dict, deps: NotifyDeps | None = None) -> dict:
    """Build, guard, dedupe and deliver one alert. Returns the alert payload."""
    deps = deps or NotifyDeps()
    model, field, field_id, level, night, lang = _validate(event)

    action_type = (model.get("action") or {}).get("type")
    facts = model.get("facts") or {}
    text_template = templates.render_template(
        level=level,
        action_type=action_type,
        lang=lang,
        field_name=field.get("name"),
        facts=facts,
    )
    # Do not send a farmer-supplied field name to the LLM. It is untrusted
    # input and could otherwise act as prompt injection. The marker is restored
    # only after the rewrite passes all number-preservation checks.
    rewrite_template = templates.render_template(
        level=level,
        action_type=action_type,
        lang=lang,
        field_name=FIELD_NAME_PLACEHOLDER,
        facts=facts,
    )

    clock = deps.clock or config.now_ist
    now = clock()
    template_guard = guard.check(text_template, text_template, facts)
    payload = {
        "alertId": dedupe.alert_id(night, field_id, level),
        "fieldId": field_id,
        "night": night,
        "level": level,
        "lang": lang,
        "textTemplate": text_template,
        "textFinal": text_template,
        "guard": template_guard.to_dict(),
        "audioS3Key": None,
        "channels": {"telegram": "skipped", "email": "skipped"},
        "sentAt": config.ist_iso(now),
    }

    table = deps.alerts_table or _default_table()
    key = dedupe.alert_key(night, level)
    previous = dedupe.get_alert(table, field_id, key)
    if not dedupe.claim_alert(table, field_id, key, payload, now=int(now.timestamp())):
        return previous if previous and previous.get("alertId") else payload
    previous_channels = (previous or {}).get("channels") or {}

    if field.get("telegramChatId") in (None, "") and not field.get("email"):
        # Do not pay for Bedrock or Polly without any configured delivery path.
        # Keep the claim retryable so a later run can alert after the field is linked.
        dedupe.update_alert(table, field_id, key, payload, delivery_state="FAILED")
        return payload

    # Claiming the dedupe key happens before Bedrock/Polly so a duplicate
    # execution never pays for, or triggers, another rewrite/audio generation.
    rewrite = deps.rewrite or bedrock.rewrite_alert
    try:
        candidate = rewrite(rewrite_template, lang)
    except Exception as exc:  # noqa: BLE001 - Bedrock failure must fall back
        logger.warning("rewrite adapter failed; using template: %s", type(exc).__name__)
        candidate = None

    if isinstance(candidate, str) and candidate.strip():
        if candidate.count(FIELD_NAME_PLACEHOLDER) != 1:
            guard_result = guard.GuardResult(
                False,
                sorted(guard.extract(candidate)),
                "field name placeholder missing or modified",
            )
        else:
            candidate_guard = guard.check(candidate, rewrite_template, facts)
            if candidate_guard.passed:
                restored = candidate.replace(
                    FIELD_NAME_PLACEHOLDER,
                    templates.safe_field_name(field.get("name"), lang),
                )
                guard_result = guard.check(restored, text_template, facts)
                if guard_result.passed:
                    text_final = restored
                else:
                    text_final = text_template
            else:
                guard_result = candidate_guard
        if not guard_result.passed:
            text_final = text_template
            logger.warning("guard rejected rewrite: %s", guard_result.rejected_reason)
            _emit(deps, "Paala/GuardRejections")
    else:
        text_final = text_template
        guard_result = template_guard
    payload["textFinal"] = text_final
    payload["guard"] = guard_result.to_dict()

    # Polly is useful only for a linked Telegram recipient; skip synthesis when
    # the field is not linked or Telegram was already delivered successfully.
    audio_result = None
    audio_bytes = None
    chat_id = field.get("telegramChatId")
    telegram_needs_delivery = chat_id not in (None, "") and previous_channels.get("telegram") != "sent"
    if telegram_needs_delivery:
        synth = deps.synthesize_audio or polly.synthesize_audio
        try:
            audio_result = synth(text_final, night, field_id, level, lang)
            if audio_result is not None:
                payload["audioS3Key"] = getattr(audio_result, "s3_key", None)
                audio_bytes = getattr(audio_result, "audio_bytes", None)
        except Exception as exc:  # noqa: BLE001
            logger.warning("audio generation failed; text-only alert: %s", type(exc).__name__)

    # Telegram delivery (text, then MP3 audio when available).
    telegram_status = "sent" if previous_channels.get("telegram") == "sent" else "skipped"
    if chat_id not in (None, "") and telegram_status != "sent":
        send_text = deps.send_telegram_message or telegram.send_message
        send_audio = deps.send_telegram_audio or telegram.send_audio
        try:
            send_text(chat_id, text_final)
            telegram_status = "sent"
            if audio_bytes:
                try:
                    filename = f"{field_id}_{level}_{lang}.mp3"
                    send_audio(chat_id, audio_bytes, filename)
                except Exception as exc:  # noqa: BLE001 - text delivered; retry may resend text
                    logger.warning("Telegram audio failed: %s", type(exc).__name__)
                    telegram_status = "failed"
        except Exception as exc:  # noqa: BLE001
            logger.warning("Telegram message failed: %s", type(exc).__name__)
            telegram_status = "failed"

    # SNS delivers to confirmed topic subscribers (for this demo, Vikas); it
    # does not address field.email directly. Avoid repeating a successful send.
    email_status = "sent" if previous_channels.get("email") == "sent" else "skipped"
    email = field.get("email")
    if email and email_status != "sent":
        send_email = deps.send_email or sns.send_email
        try:
            status = send_email(email, text_final)
            email_status = status if status in ("sent", "failed", "skipped") else "sent"
        except Exception as exc:  # noqa: BLE001
            logger.warning("email send failed: %s", type(exc).__name__)
            email_status = "failed"

    payload["channels"] = {"telegram": telegram_status, "email": email_status}
    payload["sentAt"] = config.ist_iso(clock())
    failed = any(status == "failed" for status in payload["channels"].values())
    delivered = any(status == "sent" for status in payload["channels"].values())
    delivery_state = "FAILED" if failed or not delivered else "COMPLETE"
    dedupe.update_alert(
        table,
        field_id,
        key,
        payload,
        delivery_state=delivery_state,
    )
    if failed:
        _emit(deps, "Paala/AlertDeliveryFailures")
        raise NotifyDeliveryError("one or more alert channels failed; delivery state saved for retry")
    if delivered:
        _emit(deps, "Paala/AlertsSent")
    return payload


def lambda_handler(event, context=None):
    """AWS Lambda entry point."""
    return handle_alert(event, NotifyDeps())
