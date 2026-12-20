from datetime import datetime, timedelta

import numpy as np

from conftest import FIXTURES, MODEL_DIR, REPO, load
from paala_model.run import run


def test_replay_matches_public_chat():
    ingest = load(FIXTURES / "ingest_output_replay_2026-01-24.json")
    field = load(FIXTURES / "field_replay_2026-01-24.json")
    issued = datetime.fromisoformat(ingest["fetchedAt"]) + timedelta(seconds=36)
    result = run(ingest, field, now=issued)
    assert result["stage"]["name"] == "flowering"
    assert result == load(REPO / "alerts/functions/notify/chat_demo.json")


def test_warning_table_counts_threshold_and_tradeoff(monkeypatch):
    monkeypatch.syspath_prepend(str(MODEL_DIR / "tools"))
    from judge_report import compare

    observed = np.array([4., 3., 5., 7.])
    raw = np.array([4., 6., 4., 7.])
    corrected = np.array([4., 4.5, 4.5, 7.])
    scores = compare(observed, raw, corrected, np.ones(4))
    assert [row[2:] for row in scores] == [(1, 1, 1, 1), (1, 1, 0, 2), (2, 0, 1, 1)]
    assert scores[1][1] == scores[2][1] == 0.5
