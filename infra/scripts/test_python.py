"""Run each Python suite in isolation because the Lambdas share module names."""
from pathlib import Path
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[2]
SUITES = ("model/tests", "alerts/tests", "infra/functions/ingest/tests", "infra/scripts/tests")


def main() -> int:
    failed = []
    for suite in SUITES:
        print(suite, flush=True)
        result = subprocess.run([sys.executable, "-m", "pytest", "-q", suite], cwd=ROOT)
        if result.returncode:
            failed.append(suite)
    if failed:
        print("Failed suites: " + ", ".join(failed), file=sys.stderr)
    return int(bool(failed))


if __name__ == "__main__":
    sys.exit(main())
