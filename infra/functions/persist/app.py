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

    _table.put_item(Item=item)
    return {"ok": True, "fieldId": item["fieldId"], "runKey": item["runKey"], "runId": item["runId"]}
