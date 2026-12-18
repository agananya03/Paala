"""Conditional-put dedupe for paala-alerts (P4).

Dedupe key: PK fieldId, SK ``night#{night}#{level}``.
A claim-first conditional put prevents duplicate side effects; the payload
is updated after channels/audio are attempted.
"""
from typing import Any


def alert_key(night: str, level: str) -> str:
    return f"night#{night}#{level}"


def alert_id(night: str, field_id: str, level: str) -> str:
    return f"a_{night.replace('-', '')}_{field_id}_{level}"


def _is_conditional_failure(exc: Exception) -> bool:
    response = getattr(exc, "response", None)
    if not isinstance(response, dict):
        return False
    code = response.get("Error", {}).get("Code")
    return code == "ConditionalCheckFailedException"


def claim_alert(table: Any, field_id: str, key: str, payload: dict) -> bool:
    """Put a new alert item only if alertKey does not exist yet.

    Returns True when this caller claimed the alert, False for a duplicate.
    """
    item = {**payload, "fieldId": field_id, "alertKey": key}
    try:
        table.put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(alertKey)",
        )
        return True
    except Exception as exc:  # noqa: BLE001 - inspect ConditionalCheckFailed
        if _is_conditional_failure(exc):
            return False
        raise


def get_alert(table: Any, field_id: str, key: str) -> dict | None:
    """Fetch an existing alert item, returning only payload fields."""
    response = table.get_item(Key={"fieldId": field_id, "alertKey": key})
    item = response.get("Item")
    if not item:
        return None
    return {k: v for k, v in item.items() if k != "alertKey"}


def update_alert(table: Any, field_id: str, key: str, payload: dict) -> None:
    """Overwrite the claimed alert item with the final payload."""
    table.put_item(Item={**payload, "fieldId": field_id, "alertKey": key})
