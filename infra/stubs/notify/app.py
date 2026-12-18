"""STUB notify. Replaced by P4's real Lambda. Returns an alert payload shaped
like contracts/alert_payload.schema.json. Sends nothing."""


def lambda_handler(event, context):
    model = event["model"]
    field = event["field"]
    level = model["summary"]["level"]
    return {
        "alertId": f"a_{model['night'].replace('-', '')}_{field['fieldId']}_{level}",
        "fieldId": field["fieldId"],
        "night": model["night"],
        "level": level,
        "lang": field.get("lang", "hi"),
        "textTemplate": "stub",
        "textFinal": "stub",
        "guard": {"passed": True, "numbersFound": [], "rejectedReason": None},
        "audioS3Key": None,
        "channels": {"telegram": "stub", "email": "stub"},
        "sentAt": "2026-12-18T16:31:10+05:30",
    }
