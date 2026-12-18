"""Model Lambda (python3.12, arm64, 512 MB, 60 s). Handler: handler.lambda_handler

Event (from the state machine): {"ingest": <ingest output>, "field": <field record, incl. runId>}
Returns: model output (contracts/model_output.schema.json). Errors are raised: Step Functions
catches them and records a failed run.
"""
from paala_model.run import run


def lambda_handler(event, context):
    return run(event["ingest"], event["field"])
