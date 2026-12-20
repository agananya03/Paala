"""Persist (P2): writes the model output to paala-runs.
Input:  {model, field, mode, night, runId, runKey}
Output: small ack. The state machine keeps the model output in its own state."""
import json
import os
import time
from decimal import Decimal

import boto3

_table = boto3.resource("dynamodb").Table(os.environ["RUNS_TABLE"])
LIVE_TTL_SECONDS = 14 * 24 * 3600


def lambda_handler(event, context):
    model = event["model"]
    mode = event["mode"]

    item = {
        "fieldId": event["field"]["fieldId"],
        "runKey": event["runKey"],
        "runId": event["runId"],
        "mode": mode,
        "night": event["night"],
        "level": model["summary"]["level"],
        "risk": Decimal(str(model["summary"]["risk"])),
        "status": "SUCCEEDED",
        "output": json.dumps(model),
    }
    if model.get("observed"):
        item["observed"] = json.dumps(model["observed"])
    if mode == "live":
        item["ttl"] = int(time.time()) + LIVE_TTL_SECONDS

    if mode == "replay":
        # Preserve the owner recorded by the API before Step Functions started.
        attrs = {k: v for k, v in item.items() if k not in ("fieldId", "runKey")}
        _table.update_item(
            Key={"fieldId": item["fieldId"], "runKey": item["runKey"]},
            UpdateExpression="SET " + ", ".join(f"#{k} = :{k}" for k in attrs),
            ExpressionAttributeNames={f"#{k}": k for k in attrs},
            ExpressionAttributeValues={f":{k}": v for k, v in attrs.items()},
        )
    else:
        _table.put_item(Item=item)
    return {"ok": True, "fieldId": item["fieldId"], "runKey": item["runKey"], "runId": item["runId"]}
