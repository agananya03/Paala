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


def _payload_fields(item: dict) -> dict:
    """Strip internal delivery metadata from the public alert contract."""
    return {k: v for k, v in item.items() if k != "alertKey" and not k.startswith("_")}


def claim_alert(
    table: Any,
    field_id: str,
    key: str,
    payload: dict,
    *,
    now: int,
    lease_seconds: int = 300,
) -> bool:
    """Atomically claim a new alert or reclaim a failed/expired delivery.

    ``_deliveryState`` and ``_leaseUntil`` are storage-only attributes. A
    crashed invocation becomes reclaimable after its lease; a known failure
    is immediately retryable by the Step Functions retry or next scheduled run.
    """
    item = {
        **payload,
        "fieldId": field_id,
        "alertKey": key,
        "_deliveryState": "IN_PROGRESS",
        "_leaseUntil": now + lease_seconds,
    }
    try:
        table.put_item(
            Item=item,
            ConditionExpression=(
                "attribute_not_exists(alertKey) OR #deliveryState = :failed "
                "OR (#deliveryState = :inProgress AND #leaseUntil < :now)"
            ),
            ExpressionAttributeNames={
                "#deliveryState": "_deliveryState",
                "#leaseUntil": "_leaseUntil",
            },
            ExpressionAttributeValues={
                ":failed": "FAILED",
                ":inProgress": "IN_PROGRESS",
                ":now": now,
            },
        )
        return True
    except Exception as exc:  # noqa: BLE001 - inspect ConditionalCheckFailed
        if _is_conditional_failure(exc):
            return False
        raise


def get_alert(table: Any, field_id: str, key: str) -> dict | None:
    """Fetch an existing alert item, returning only public payload fields."""
    response = table.get_item(
        Key={"fieldId": field_id, "alertKey": key},
        ConsistentRead=True,
    )
    item = response.get("Item")
    if not item:
        return None
    return _payload_fields(item)


def update_alert(
    table: Any,
    field_id: str,
    key: str,
    payload: dict,
    *,
    delivery_state: str,
) -> None:
    """Persist final payload and storage-only delivery state."""
    item = {
        **payload,
        "fieldId": field_id,
        "alertKey": key,
        "_deliveryState": delivery_state,
        "_leaseUntil": 0,
    }
    table.put_item(Item=item)
