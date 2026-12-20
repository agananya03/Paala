"""Print only a validated public demo forecast for the Next development server."""
import json
import sys
from contextlib import redirect_stdout
from datetime import datetime

from collect_demo import ingest, live_snapshot

if __name__ == "__main__":
    with redirect_stdout(sys.stderr):
        result = live_snapshot(datetime.now(ingest.IST).replace(microsecond=0))
    print(json.dumps(result["model"], allow_nan=False))
