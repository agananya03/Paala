import json
from conftest import MODEL_DIR, REPO


def test_judge_scenarios_reproduce_model_and_alerts(monkeypatch):
    monkeypatch.syspath_prepend(str(MODEL_DIR / "tools"))
    import judge_scenarios as scenarios

    rows = scenarios.generate()
    assert rows == json.loads(scenarios.DEST.read_text(encoding="utf-8"))
    assert len({(r["weather"], r["farm"]) for r in rows}) == len(rows) == 12
    replay = json.loads((REPO / "alerts/functions/notify/chat_demo.json").read_text(encoding="utf-8"))
    assert rows[0]["probability"] == replay["summary"]["pFrostNight"]
    assert rows[0]["deadline"] == replay["facts"]["latestStart"]
    for row in rows:
        assert len(row["air"]) == len(row["crop"]) == 16
        assert bool(row["message"]) == (row["level"] in {"MEDIUM", "HIGH"})
