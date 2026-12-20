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


class NotifyError(ValueError):
    """Raised when Notify receives an input that must not produce an alert."""


@dataclass
class NotifyDeps:
    """Injectable dependencies; omitted values resolve to the real AWS adapters."""

    alerts_table: Any = None
    rewrite: Callable[[str, str], str | None] | None = None
    synthesize_audio: Callable[[str, str, str, str, str], Any] | None = None
    send_telegram_message: Callable[[Any, str], Any] | None = None
    send_telegram_audio: Callable[[Any, bytes, str], Any] | None = None
    send_email: Callable[[str | None, str], str] | None = None
    start_call: Callable[[dict], Any] | None = None
    emit_metric: Callable[[str], Any] | None = None
    clock: Callable[[], datetime] | None = None


def _default_table():
    import boto3

    return boto3.resource("dynamodb").Table(config.require_env("ALERTS_TABLE"))


def start_call(event: dict) -> None:
    """Hand the call to the Voice Lambda asynchronously; Twilio dials while Notify returns."""
    import json

    import boto3

    boto3.client("lambda").invoke(
        FunctionName=config.require_env("VOICE_FUNCTION"),
        InvocationType="Event",
        Payload=json.dumps(event).encode("utf-8"),
    )


def _emit(deps: NotifyDeps, name: str) -> None:
    emitter = deps.emit_metric or metrics.emit_metric
    try:
        emitter(name)
    except Exception as exc:  # noqa: BLE001 - metrics must never block an alert
        logger.warning("metric %s failed: %s", name, type(exc).__name__)


def _validate(event: dict) -> tuple[dict, dict, str, str, str, str, dict | None]:
    if not isinstance(event, dict):
        raise NotifyError("event must be a JSON object")
    model = event.get("model")
    field = event.get("field")
    if not isinstance(model, dict) or not isinstance(field, dict):
        raise NotifyError("event must contain model and field objects")

    summary = model.get("summary") or {}
    level = summary.get("level")
    prepare = None
    if level not in templates.SUPPORTED_LEVELS:
        prepare = templates.prepare_of(model)   # quiet tonight, risky night ahead: soil preparation
        if prepare is None:
            raise NotifyError(f"Notify called with unsupported level: {level!r}")
        level = prepare.get("level")
        if level not in templates.SUPPORTED_LEVELS:
            raise NotifyError(f"soil preparation with unsupported level: {level!r}")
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
    return model, field, field_id, level, night, lang, prepare


def handle_alert(event: dict, deps: NotifyDeps | None = None) -> dict:
    """Build, guard, dedupe and deliver one alert. Returns the alert payload."""
    deps = deps or NotifyDeps()
    model, field, field_id, level, night, lang, prepare = _validate(event)

    action_type = (model.get("action") or {}).get("type")
    facts = model.get("facts") or {}
    if prepare is None:
        text_template = templates.render_template(
            level=level,
            action_type=action_type,
            lang=lang,
            field_name=field.get("name"),
            facts=facts,
        )
        required, slot = guard.REQUIRED_FACTS, level
    else:
        text_template = templates.render_prepare(lang, field.get("name"), facts)
        required, slot = templates.PREPARE_REQUIRED_FACTS, templates.PREPARE_KEY

    clock = deps.clock or config.now_ist
    template_guard = guard.check(text_template, text_template, facts, required)
    payload = {
        "alertId": dedupe.alert_id(night, field_id, slot),
        "fieldId": field_id,
        "night": night,
        "level": level,
        **({} if prepare is None else {"kind": "prepare", "forNight": prepare.get("forNight")}),
        "lang": lang,
        "textTemplate": text_template,
        "textFinal": text_template,
        "guard": template_guard.to_dict(),
        "audioS3Key": None,
        "channels": {"telegram": "skipped", "email": "skipped"},
        "sentAt": config.ist_iso(clock()),
    }

    table = deps.alerts_table or _default_table()
    key = dedupe.alert_key(night, slot)
    if not dedupe.claim_alert(table, field_id, key, payload):
        existing = dedupe.get_alert(table, field_id, key)
        return existing if existing and existing.get("alertId") else payload

    # Claiming the dedupe key happens before Bedrock/Polly so a duplicate
    # execution never pays for, or triggers, another rewrite/audio generation.
    rewrite = deps.rewrite or bedrock.rewrite_alert
    try:
        candidate = rewrite(text_template, lang)
    except Exception as exc:  # noqa: BLE001 - Bedrock failure must fall back
        logger.warning("rewrite adapter failed; using template: %s", type(exc).__name__)
        candidate = None

    if isinstance(candidate, str) and candidate.strip():
        guard_result = guard.check(candidate, text_template, facts, required)
        if guard_result.passed:
            text_final = candidate
        else:
            text_final = text_template
            logger.warning("guard rejected rewrite: %s", guard_result.rejected_reason)
            _emit(deps, "Paala/GuardRejections")
    else:
        text_final = text_template
        guard_result = template_guard
    payload["textFinal"] = text_final
    payload["guard"] = guard_result.to_dict()

    # Audio generation is best-effort; failure still sends the text alert.
    audio_result = None
    audio_bytes = None
    synth = deps.synthesize_audio or polly.synthesize_audio
    try:
        audio_result = synth(text_final, night, field_id, slot, lang)
        if audio_result is not None:
            payload["audioS3Key"] = getattr(audio_result, "s3_key", None)
            audio_bytes = getattr(audio_result, "audio_bytes", None)
    except Exception as exc:  # noqa: BLE001
        logger.warning("audio generation failed; text-only alert: %s", type(exc).__name__)

    # Telegram delivery (text, then MP3 audio when available).
    telegram_status = "skipped"
    chat_id = field.get("telegramChatId")
    if chat_id not in (None, ""):
        send_text = deps.send_telegram_message or telegram.send_message
        send_audio = deps.send_telegram_audio or telegram.send_audio
        try:
            send_text(chat_id, text_final)
            telegram_status = "sent"
            if audio_bytes:
                try:
                    filename = f"{field_id}_{slot}_{lang}.mp3"
                    send_audio(chat_id, audio_bytes, filename)
                except Exception as exc:  # noqa: BLE001 - text was delivered
                    logger.warning("Telegram audio failed: %s", type(exc).__name__)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Telegram message failed: %s", type(exc).__name__)
            telegram_status = "failed"

    # Email delivery (SNS best-effort).
    email_status = "skipped"
    email = field.get("email")
    if email:
        send_email = deps.send_email or sns.send_email
        try:
            status = send_email(email, text_final)
            email_status = status if status in ("sent", "failed", "skipped") else "sent"
        except Exception as exc:  # noqa: BLE001
            logger.warning("email send failed: %s", type(exc).__name__)
            email_status = "failed"

    # Phone call (Twilio, via the Voice Lambda): only for farmers who opted in with a number.
    call_status = "skipped"
    if field.get("callOptIn") is True and field.get("phone"):
        try:
            (deps.start_call or start_call)(
                {"action": "alert_call", "fieldId": field_id, "night": night, "level": slot,
                 "text": text_final, "lang": lang}
            )
            call_status = "sent"
        except Exception as exc:  # noqa: BLE001
            logger.warning("call hand-off failed: %s", type(exc).__name__)
            call_status = "failed"

    payload["channels"] = {"telegram": telegram_status, "email": email_status, "call": call_status}
    payload["sentAt"] = config.ist_iso(clock())
    dedupe.update_alert(table, field_id, key, payload)
    _emit(deps, "Paala/AlertsSent")
    return payload


def lambda_handler(event, context=None):
    """AWS Lambda entry point."""
    return handle_alert(event, NotifyDeps())
