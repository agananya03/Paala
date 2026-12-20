"""Local pipeline check (no AWS): Ingest (fixture mode) -> Model -> validate against the contract.

Mirrors the state machine wiring in statemachine/paala.asl.json:
  Ingest payload {field, mode, night}  ->  Model payload {ingest, field}  ->  ShouldAlert paths.

Usage (from the repo root):
  python infra/scripts/local_pipeline_check.py [--mode live|replay] [--fixture PATH]

Dev-only dependencies: numpy (model) and jsonschema (validation).
"""
import argparse
import importlib.util
import json
import os
import sys
from decimal import Decimal
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
INGEST_DIR = REPO / "infra" / "functions" / "ingest"
MODEL_DIR = REPO / "model"
DEFAULT_FIXTURES = {
    "live": REPO / "fixtures" / "ingest_output_sample.json",
    "replay": REPO / "fixtures" / "ingest_output_replay_2026-01-24.json",
}
FIELD_EVENT = REPO / "infra" / "events" / "field_demo.json"
SCHEMA = REPO / "contracts" / "model_output.schema.json"


def load_module(name: str, path: Path, extra_path: Path):
    """Both Lambdas are called handler.py, so load each under its own module name."""
    sys.path.insert(0, str(extra_path))
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def from_dynamo(attr: dict):
    """Minimal DynamoDB-JSON -> plain JSON (S, N, BOOL, NULL, M, L)."""
    (t, v), = attr.items()
    if t == "S":
        return v
    if t == "N":
        d = Decimal(v)
        return int(d) if d == d.to_integral_value() and "." not in v else float(d)
    if t == "BOOL":
        return bool(v)
    if t == "NULL":
        return None
    if t == "M":
        return {k: from_dynamo(x) for k, x in v.items()}
    if t == "L":
        return [from_dynamo(x) for x in v]
    raise ValueError(f"unsupported DynamoDB type {t!r}")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Local Ingest -> Model -> schema check (no AWS)")
    ap.add_argument("--mode", choices=["live", "replay"], default="live")
    ap.add_argument("--fixture", help="ingest OUTPUT fixture (default depends on --mode)")
    a = ap.parse_args(argv)

    try:
        import jsonschema
    except ImportError:
        print("jsonschema missing: pip install jsonschema", file=sys.stderr)
        return 2

    fixture = Path(a.fixture) if a.fixture else DEFAULT_FIXTURES[a.mode]
    field = {k: from_dynamo(v) for k, v in json.loads(FIELD_EVENT.read_text(encoding="utf-8")).items()}

    judge_replay = a.mode == "replay" and not a.fixture
    if judge_replay:
        field = json.loads((REPO / "fixtures/field_replay_2026-01-24.json").read_text(encoding="utf-8"))

    # 1. Ingest in fixture mode (same code path as INGEST_FIXTURE=1 in Lambda, but local file)
    os.environ["INGEST_FIXTURE"] = "1"
    os.environ["FIXTURE_PATH"] = str(fixture)
    ingest_mod = load_module("ingest_handler", INGEST_DIR / "handler.py", INGEST_DIR)
    night = None
    if a.mode == "replay":   # replay night = the fixture's night (first hourly time)
        night = json.loads(fixture.read_text(encoding="utf-8"))["hourly"]["time"][0][:10]
    ingest_event = {"field": field, "mode": a.mode, **({"night": night} if night else {})}
    ingest_out = ingest_mod.lambda_handler(ingest_event, None)

    # 2. Model, payload shaped exactly like the ASL "Model" state
    model_mod = load_module("model_handler", MODEL_DIR / "handler.py", MODEL_DIR)
    model_out = model_mod.lambda_handler({"ingest": ingest_out, "field": field}, None)

    # Must survive the Lambda JSON round-trip (no numpy types etc.)
    model_out = json.loads(json.dumps(model_out))

    # 3. Contract validation
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    errors = sorted(jsonschema.Draft202012Validator(schema).iter_errors(model_out), key=lambda e: list(e.path))
    for e in errors:
        print(f"SCHEMA ERROR at /{'/'.join(map(str, e.path))}: {e.message}", file=sys.stderr)

    if judge_replay:
        expected = json.loads((REPO / "alerts/functions/notify/chat_demo.json").read_text(encoding="utf-8"))
        for key in ("stage", "summary", "facts", "action"):
            if model_out.get(key) != expected[key]:
                print(f"Replay mismatch in {key}", file=sys.stderr)
                return 1
        print("Public chat replay matches the pipeline")

    # 4. What ShouldAlert would see
    level, stale = model_out["summary"]["level"], model_out["stale"]
    prepare = ((model_out.get("outlook") or {}).get("prepare") or {}).get("type")
    alert = a.mode == "live" and stale is False and (level in ("MEDIUM", "HIGH") or prepare == "PREPARE_SOIL")
    print(f"fixture     : {fixture.relative_to(REPO)}")
    print(f"night       : {model_out['night']}  (stage {model_out['stage']['name']})")
    print(f"level       : {level}")
    print(f"stale       : {stale}")
    print(f"action.type : {model_out['action']['type']}")
    print(f"prepare     : {prepare or '-'}")
    print(f"ShouldAlert : {'Notify' if alert else 'NoAlert'}")
    print(f"schema      : {'OK' if not errors else f'{len(errors)} error(s)'}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
