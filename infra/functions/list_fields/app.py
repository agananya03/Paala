"""ListFields (P2): live mode only. Returns the active fields plus the run
context the Map needs (mode, night, runKey, and one runId per field).
Replay mode never calls this; a Pass state builds the same shape."""
import os
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Attr

IST = timezone(timedelta(hours=5, minutes=30))
_table = boto3.resource("dynamodb").Table(os.environ["FIELDS_TABLE"])


def _plain(value):
    """DynamoDB returns Decimal; Lambda cannot serialise it to JSON."""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_plain(v) for v in value]
    return value


def _scan_active():
    items, kwargs = [], {"FilterExpression": Attr("active").eq(True)}
    while True:
        resp = _table.scan(**kwargs)
        items.extend(resp.get("Items", []))
        if "LastEvaluatedKey" not in resp:
            return items
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]


def lambda_handler(event, context):
    now = datetime.now(IST)
    # A run before noon still belongs to the previous evening's night.
    night = now.date() if now.hour >= 12 else (now - timedelta(days=1)).date()
    stamp = now.strftime("%Y%m%dT%H%M")

    fields = []
    for item in _scan_active():
        field = _plain(item)
        field.pop("telegramCode", None)
        field.pop("ownerId", None)
        field["runId"] = f"r_{stamp}_{field['fieldId']}"
        fields.append(field)

    return {
        "mode": event.get("mode", "live"),
        "night": night.isoformat(),
        "runKey": f"live#{now.strftime('%Y-%m-%dT%H:%M')}",
        "fields": fields,
    }
