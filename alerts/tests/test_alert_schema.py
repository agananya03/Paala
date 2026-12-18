import json

from jsonschema import Draft202012Validator


def _validator(repo_root):
    with open(repo_root / "contracts" / "alert_payload.schema.json", encoding="utf-8") as f:
        schema = json.load(f)
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def _sample(repo_root):
    with open(repo_root / "fixtures" / "alert_payload_sample.json", encoding="utf-8") as f:
        return json.load(f)


def test_sample_alert_payload_is_schema_valid(repo_root):
    validator = _validator(repo_root)
    assert list(validator.iter_errors(_sample(repo_root))) == []


def test_schema_rejects_missing_required_facts_fields(repo_root):
    validator = _validator(repo_root)
    payload = _sample(repo_root)
    payload["guard"].pop("passed")
    assert list(validator.iter_errors(payload))


def test_schema_rejects_unknown_channel_status(repo_root):
    validator = _validator(repo_root)
    payload = _sample(repo_root)
    payload["channels"]["telegram"] = "stub"
    assert list(validator.iter_errors(payload))
