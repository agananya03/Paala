"""Morning check-in sender Lambda (P4), scheduled at 08:00 IST.

For every field linked to Telegram, or opted in to phone calls, decides (``checkin.should_ask``) whether to ask
about last night, claims ``paala-alerts`` item ``checkin#<night>`` so a retry never
asks twice, and sends the first question with tap-to-answer buttons.
The webhook (``handler.py``) records the answers. Fields without Telegram but with
``callOptIn`` get the same questions as a phone call (Voice Lambda, Twilio key presses).
"""
import logging
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable

import checkin

logger = logging.getLogger(__name__)

TOKEN_PARAM_DEFAULT = "/paala/telegram/token"
ALERT_LEVELS = ("HIGH", "MEDIUM")  # highest first


@dataclass
class SendDeps:
    fields_table: Any = None
    alerts_table: Any = None
    ssm: Any = None
    transport: checkin.Transport | None = None
    clock: Callable[[], datetime] | None = None
    should_ask: Callable[[dict, str | None, str], bool] | None = None
    start_call: Callable[[dict], Any] | None = None


def _table(env_name: str):
    import boto3

    return boto3.resource("dynamodb").Table(os.environ[env_name])


def _token(ssm: Any) -> str | None:
    name = os.environ.get("TELEGRAM_TOKEN_PARAM", TOKEN_PARAM_DEFAULT)
    try:
        return ssm.get_parameter(Name=name, WithDecryption=True)["Parameter"]["Value"] or None
    except Exception as exc:  # noqa: BLE001
        logger.warning("SSM token read failed: %s", type(exc).__name__)
        return None


def start_call(event: dict) -> None:
    import json

    import boto3

    boto3.client("lambda").invoke(
        FunctionName=os.environ["VOICE_FUNCTION"], InvocationType="Event", Payload=json.dumps(event).encode("utf-8")
    )


def by_call(field: dict) -> bool:
    """Asked by phone call: opted in with a number and not linked to Telegram (Telegram wins)."""
    return field.get("telegramChatId") in (None, "") and field.get("callOptIn") is True and bool(field.get("phone"))


def linked_fields(table: Any) -> list[dict]:
    """All fields reachable for a check-in: Telegram chat id, or phone calls (paginated scan)."""
    items, kwargs = [], {"FilterExpression": "attribute_exists(telegramChatId) OR callOptIn = :t",
                         "ExpressionAttributeValues": {":t": True}}
    while True:
        page = table.scan(**kwargs)
        items.extend(page.get("Items", []))
        if "LastEvaluatedKey" not in page:
            return items
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def alert_level_for(table: Any, field_id: str, night: str) -> str | None:
    for level in ALERT_LEVELS:
        item = table.get_item(Key={"fieldId": field_id, "alertKey": f"night#{night}#{level}"}).get("Item")
        if item:
            return level
    return None


def _claim(table: Any, item: dict) -> bool:
    try:
        table.put_item(Item=item, ConditionExpression="attribute_not_exists(alertKey)")
        return True
    except Exception as exc:  # noqa: BLE001
        code = (getattr(exc, "response", None) or {}).get("Error", {}).get("Code")
        if code == "ConditionalCheckFailedException":
            return False
        raise


def run(deps: SendDeps | None = None) -> dict:
    deps = deps or SendDeps()
    now = (deps.clock or (lambda: datetime.now(timezone.utc)))()
    night = checkin.night_for_morning(now)
    decide = deps.should_ask or checkin.should_ask
    fields_table = deps.fields_table or _table("FIELDS_TABLE")
    alerts_table = deps.alerts_table or _table("ALERTS_TABLE")

    counts = {"night": night, "linked": 0, "asked": 0, "skipped": 0, "duplicate": 0, "failed": 0}
    fields = linked_fields(fields_table)
    counts["linked"] = len(fields)
    if not fields:
        return counts

    token = None
    if any(not by_call(f) for f in fields):
        token = _token(deps.ssm or __import__("boto3").client("ssm"))
        if not token:
            raise RuntimeError("Telegram bot token unavailable")

    for field in fields:
        field_id = field.get("fieldId")
        try:
            level = alert_level_for(alerts_table, field_id, night)
            if field.get("active") is False or not decide(field, level, night):
                counts["skipped"] += 1
                continue
            item = checkin.new_item(field, night, level, now)
            if not _claim(alerts_table, item):
                counts["duplicate"] += 1
                continue
            if by_call(field):
                item["channel"] = "call"
                alerts_table.put_item(Item=item)
                (deps.start_call or start_call)({"action": "checkin_call", "fieldId": field_id, "night": night})
                counts["asked"] += 1
                continue
            text, keyboard = checkin.first_message(field, night, alerted=level is not None)
            sent = checkin.call_api(
                "sendMessage",
                {"chat_id": int(field["telegramChatId"]), "text": text, "reply_markup": keyboard},
                token,
                deps.transport,
            )
            if not sent:
                alerts_table.put_item(Item={**item, "step": "send_failed"})
                counts["failed"] += 1
                continue
            counts["asked"] += 1
        except Exception as exc:  # noqa: BLE001 - one field must not stop the others
            logger.warning("check-in for %s failed: %s", field_id, type(exc).__name__)
            counts["failed"] += 1
    logger.info("check-in summary %s", counts)
    return counts


def lambda_handler(event, context=None):
    return run()
