"""Read-only checks for the Paala stack. Never print field records or AWS identifiers."""
import json
import os
import re
import urllib.request
from datetime import datetime, timezone

import boto3
from botocore.exceptions import BotoCoreError, ClientError


def fresh(data, now):
    run = data.get("lastLiveRun") or {}
    try:
        issued = datetime.fromisoformat(run["issuedAt"])
        age = (now - issued).total_seconds()
    except (KeyError, ValueError, TypeError):
        return False
    return data.get("ok") is True and 0 <= age <= 21600


def audit(session):
    checks = []

    def check(name, ok):
        print("PASS" if ok else "FAIL", name)
        checks.append(ok)

    cf = session.client("cloudformation")
    stack = cf.describe_stacks(StackName="paala")["Stacks"][0]
    check("Stack deployment", stack["StackStatus"] in ("CREATE_COMPLETE", "UPDATE_COMPLETE"))
    outputs = {item["OutputKey"]: item["OutputValue"] for item in stack["Outputs"]}
    api = outputs["ApiUrl"].rstrip("/")
    if not re.fullmatch(r"https://[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com", api):
        raise ValueError("Unexpected API endpoint")
    try:
        with urllib.request.urlopen(api + "/health", timeout=10) as response:
            data = json.load(response)
        healthy = isinstance(data, dict) and fresh(data, datetime.now(timezone.utc))
    except (OSError, ValueError, TypeError):
        healthy = False
    check("Health and live result within six hours", healthy)
    ddb = session.client("dynamodb")
    for key in ("FieldsTableName", "RunsTableName", "AlertsTableName"):
        table = ddb.describe_table(TableName=outputs[key])["Table"]
        check(key, table["TableStatus"] == "ACTIVE")
    ttl = ddb.describe_time_to_live(TableName=outputs["RunsTableName"])["TimeToLiveDescription"]
    check("Run expiry", ttl.get("TimeToLiveStatus") == "ENABLED" and ttl.get("AttributeName") == "ttl")
    scheduler = session.client("scheduler")
    count = 0
    for page in cf.get_paginator("list_stack_resources").paginate(StackName="paala"):
        for resource in page["StackResourceSummaries"]:
            if resource["ResourceType"] == "AWS::Scheduler::Schedule":
                name = resource["PhysicalResourceId"].split("/")[-1]
                schedule = scheduler.get_schedule(Name=name)
                count += 1
                check(resource["LogicalResourceId"], schedule["State"] == "ENABLED")
    check("Three pipeline and check-in schedules present", count >= 3)
    sf = session.client("stepfunctions")
    recent = sf.list_executions(stateMachineArn=outputs["StateMachineArn"], maxResults=5)["executions"]
    check("Recent executions without terminal errors", bool(recent) and
          all(item["status"] in ("SUCCEEDED", "RUNNING") for item in recent))
    return int(not all(checks))


if __name__ == "__main__":
    os.environ.setdefault("AWS_EC2_METADATA_DISABLED", "true")
    try:
        raise SystemExit(audit(boto3.Session(region_name="ap-south-1")))
    except (BotoCoreError, ClientError, OSError, ValueError, KeyError, TypeError) as error:
        print("Audit incomplete:", type(error).__name__)
        raise SystemExit(2)
