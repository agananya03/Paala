"""Voice Lambda (Twilio): Paala's phone calls.

Invoked directly (async from Notify / CheckinSend, sync from the API's test-call route):
  {"action": "alert_call",   "fieldId", "night", "level"}  evening frost alert
  {"action": "checkin_call", "fieldId", "night"}           morning "did you see frost?"
  {"action": "test_call",    "fieldId"}                    "call me now" from Settings (3 per day)
And over HTTP from Twilio when the farmer presses a key:
  POST /voice/alert?f=&n=&l=      POST /voice/checkin?f=&n=&s=
Every webhook request must carry a valid X-Twilio-Signature.
"""
import base64
import logging
import os
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Callable
from urllib.parse import parse_qsl

import ivr
import twilio

logger = logging.getLogger(__name__)
IST = timezone(timedelta(hours=5, minutes=30))
FIELD_ID_RE = re.compile(r"^f_[A-Za-z0-9_-]{4,21}$")
NIGHT_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
LEVELS = ("HIGH", "MEDIUM", "PREPARE")   # alert record slots: tonight's level, or soil preparation
TEST_CALLS_PER_DAY = 3


@dataclass
class VoiceDeps:
    fields_table: Any = None
    alerts_table: Any = None
    ssm: Any = None
    transport: twilio.Transport | None = None
    clock: Callable[[], datetime] | None = None
    base_url: str | None = None


_creds_cache: dict[str, twilio.Credentials | None] = {}


def _table(env_name: str):
    import boto3

    return boto3.resource("dynamodb").Table(os.environ[env_name])


def _resolve(deps: VoiceDeps) -> VoiceDeps:
    return VoiceDeps(
        fields_table=deps.fields_table or _table("FIELDS_TABLE"),
        alerts_table=deps.alerts_table or _table("ALERTS_TABLE"),
        ssm=deps.ssm,
        transport=deps.transport,
        clock=deps.clock or (lambda: datetime.now(timezone.utc)),
        base_url=deps.base_url or os.environ.get("VOICE_WEBHOOK_BASE", ""),
    )


def _creds(deps: VoiceDeps) -> twilio.Credentials | None:
    if deps.ssm is not None:  # tests: never cache
        return twilio.load_credentials(deps.ssm)
    if "c" not in _creds_cache:
        import boto3

        _creds_cache["c"] = twilio.load_credentials(boto3.client("ssm"))
    return _creds_cache["c"]


def _now_ist(deps: VoiceDeps) -> str:
    return deps.clock().astimezone(IST).isoformat(timespec="seconds")


def _call(deps: VoiceDeps, phone: str, twiml: str) -> dict:
    creds = _creds(deps)
    if creds is None:
        return {"status": "failed", "reason": "no_credentials"}
    result = twilio.place_call(creds, phone, twiml, deps.transport)
    if result.ok:
        return {"status": "called", "callSid": result.sid}
    logger.warning("Twilio call failed: %s", result.error)
    return {"status": "failed", "reason": result.error}


# ---------------------------------------------------------------- outbound calls


def alert_call(event: dict, deps: VoiceDeps) -> dict:
    field_id, night, level = event.get("fieldId"), event.get("night"), event.get("level")
    field = deps.fields_table.get_item(Key={"fieldId": field_id}).get("Item") or {}
    if not field.get("phone") or field.get("callOptIn") is not True or field.get("active") is False:
        return {"status": "skipped", "reason": "no_call_opt_in"}
    # Notify passes the guarded text; the stored alert item is the fallback (and serves "press 1").
    text, lang = event.get("text"), event.get("lang")
    if not text:
        alert = deps.alerts_table.get_item(Key={"fieldId": field_id, "alertKey": f"night#{night}#{level}"}).get("Item") or {}
        text, lang = alert.get("textFinal"), alert.get("lang")
    if not text or level not in LEVELS or not NIGHT_RE.match(str(night)):
        return {"status": "skipped", "reason": "no_alert_text"}
    lang = ivr.lang_of(lang or field.get("lang"))
    return _call(deps, field["phone"], ivr.alert_twiml(text, lang, deps.base_url, field_id, night, level))


def checkin_call(event: dict, deps: VoiceDeps) -> dict:
    field_id, night = event.get("fieldId"), event.get("night")
    field = deps.fields_table.get_item(Key={"fieldId": field_id}).get("Item") or {}
    if not field.get("phone") or field.get("callOptIn") is not True:
        return {"status": "skipped", "reason": "no_call_opt_in"}
    item = deps.alerts_table.get_item(Key={"fieldId": field_id, "alertKey": f"checkin#{night}"}).get("Item")
    if not item:  # CheckinSend claims the item first; no item means nobody decided to ask
        return {"status": "skipped", "reason": "not_claimed"}
    lang = ivr.lang_of(item.get("lang") or field.get("lang"))
    return _call(deps, field["phone"], ivr.checkin_twiml(lang, deps.base_url, field_id, night))


def _claim_test_slot(deps: VoiceDeps, field_id: str) -> bool:
    today = deps.clock().astimezone(IST).date().isoformat()
    for slot in range(1, TEST_CALLS_PER_DAY + 1):
        try:
            deps.alerts_table.put_item(
                Item={"fieldId": field_id, "alertKey": f"testcall#{today}#{slot}", "kind": "testcall", "at": _now_ist(deps)},
                ConditionExpression="attribute_not_exists(alertKey)",
            )
            return True
        except Exception as exc:  # noqa: BLE001
            code = (getattr(exc, "response", None) or {}).get("Error", {}).get("Code")
            if code != "ConditionalCheckFailedException":
                raise
    return False


def test_call(event: dict, deps: VoiceDeps) -> dict:
    field_id = event.get("fieldId")
    field = deps.fields_table.get_item(Key={"fieldId": field_id}).get("Item")
    if not field:
        return {"status": "not_found"}
    if not field.get("phone"):
        return {"status": "no_phone"}
    if not _claim_test_slot(deps, field_id):
        return {"status": "rate_limited"}
    return _call(deps, field["phone"], ivr.test_twiml(field.get("lang")))


# ---------------------------------------------------------------- Twilio webhook


def _xml(status: int, body: str) -> dict:
    return {"statusCode": status, "headers": {"Content-Type": "text/xml; charset=utf-8"}, "body": body}


def webhook(event: dict, deps: VoiceDeps) -> dict:
    http = (event.get("requestContext") or {}).get("http") or {}
    raw_path = event.get("rawPath") or http.get("path") or ""
    raw_query = event.get("rawQueryString") or ""
    body = event.get("body") or ""
    if event.get("isBase64Encoded"):
        body = base64.b64decode(body).decode("utf-8")
    params = dict(parse_qsl(body, keep_blank_values=True))
    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    url = deps.base_url.rstrip("/") + raw_path + (f"?{raw_query}" if raw_query else "")

    creds = _creds(deps)
    if creds is None or not twilio.valid_signature(creds.auth_token, url, params, headers.get("x-twilio-signature")):
        logger.warning("voice webhook: bad or missing signature")
        return {"statusCode": 403, "headers": {"Content-Type": "text/plain"}, "body": "forbidden"}

    query = event.get("queryStringParameters") or dict(parse_qsl(raw_query))
    field_id, night = query.get("f", ""), query.get("n", "")
    if not FIELD_ID_RE.match(field_id) or not NIGHT_RE.match(night):
        return _xml(200, ivr.response())
    digits = params.get("Digits", "")
    now = _now_ist(deps)

    if raw_path.endswith("/voice/alert"):
        level = query.get("l", "")
        if level not in LEVELS:
            return _xml(200, ivr.response())
        key = {"fieldId": field_id, "alertKey": f"night#{night}#{level}"}
        alert = deps.alerts_table.get_item(Key=key).get("Item") or {}
        lang = ivr.lang_of(alert.get("lang"))
        twiml, record = ivr.alert_reply(digits, alert.get("textFinal"), lang, deps.base_url, field_id, night, level)
        if record == "ack" and alert:
            deps.alerts_table.update_item(
                Key=key,
                UpdateExpression="SET callAck = :a, callAckAt = :t",
                ExpressionAttributeValues={":a": "will_irrigate", ":t": now},
            )
        elif record == "stop":
            deps.fields_table.update_item(
                Key={"fieldId": field_id},
                UpdateExpression="SET callOptIn = :f",
                ConditionExpression="attribute_exists(fieldId)",
                ExpressionAttributeValues={":f": False},
            )
        return _xml(200, twiml)

    if raw_path.endswith("/voice/checkin"):
        step = query.get("s", "")
        if step not in ivr.CHECKIN_KEYS:
            return _xml(200, ivr.response())
        key = {"fieldId": field_id, "alertKey": f"checkin#{night}"}
        item = deps.alerts_table.get_item(Key=key).get("Item")
        if not item:
            return _xml(200, ivr.response(ivr.say(ivr.t("hi", "missing"), "hi")))
        lang = ivr.lang_of(item.get("lang"))
        twiml, answer = ivr.checkin_reply(step, digits, lang, deps.base_url, field_id, night)
        if answer is not None:
            deps.alerts_table.update_item(
                Key=key,
                UpdateExpression="SET answers.#s = :a, step = :n, answeredAt = :t, channel = :c",
                ExpressionAttributeNames={"#s": step},
                ExpressionAttributeValues={":a": answer, ":n": ivr.NEXT_STEP[step], ":t": now, ":c": "call"},
            )
        return _xml(200, twiml)

    return {"statusCode": 404, "headers": {"Content-Type": "text/plain"}, "body": "not found"}


ACTIONS = {"alert_call": alert_call, "checkin_call": checkin_call, "test_call": test_call}


def handle(event: dict, deps: VoiceDeps | None = None) -> dict:
    deps = _resolve(deps or VoiceDeps())
    if isinstance(event, dict) and "requestContext" in event:
        return webhook(event, deps)
    action = ACTIONS.get((event or {}).get("action"))
    if action is None or not FIELD_ID_RE.match(str(event.get("fieldId", ""))):
        return {"status": "invalid"}
    try:
        return action(event, deps)
    except Exception as exc:  # noqa: BLE001 - a failed call must never fail the pipeline
        logger.warning("voice %s failed: %s", event.get("action"), type(exc).__name__)
        return {"status": "failed", "reason": type(exc).__name__}


def lambda_handler(event, context=None):
    return handle(event)
