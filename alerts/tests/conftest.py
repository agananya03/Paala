"""Shared pytest setup for P4 alert tests."""
import json
import sys
from pathlib import Path

import pytest

TESTS_DIR = Path(__file__).resolve().parent
ALERTS_DIR = TESTS_DIR.parent
REPO_ROOT = ALERTS_DIR.parent
NOTIFY_DIR = ALERTS_DIR / "functions" / "notify"
WEBHOOK_DIR = ALERTS_DIR / "functions" / "telegram_webhook"

if str(NOTIFY_DIR) not in sys.path:
    sys.path.insert(0, str(NOTIFY_DIR))
# checkin.py / checkin_send.py (the webhook handler itself is loaded by path in its tests,
# because notify also has a handler.py)
if str(WEBHOOK_DIR) not in sys.path:
    sys.path.append(str(WEBHOOK_DIR))


@pytest.fixture(scope="session")
def repo_root() -> Path:
    return REPO_ROOT


@pytest.fixture(scope="session")
def model_sample() -> dict:
    with open(REPO_ROOT / "fixtures" / "model_output_sample.json", encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="session")
def field_sample() -> dict:
    return {
        "fieldId": "f_7Kx2ab",
        "name": "Rameshwar's field",
        "lat": 27.99,
        "lon": 74.95,
        "crop": "mustard",
        "sowingDate": "2026-10-26",
        "powerStart": "18:00",
        "powerEnd": "23:00",
        "lang": "hi",
        "active": True,
    }
