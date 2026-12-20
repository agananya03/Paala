import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import aws_readiness as readiness
import collect_demo as demo


def test_health_requires_a_recent_result():
    now = datetime(2026, 12, 20, 12, tzinfo=timezone.utc)
    for hours, expected in [(6, True), (7, False), (-1, False)]:
        issued = (now - timedelta(hours=hours)).isoformat()
        assert readiness.fresh({"ok": True, "lastLiveRun": {"issuedAt": issued}}, now) is expected
    assert not readiness.fresh({"ok": True, "lastLiveRun": None}, now)


def test_capture_once_without_outbound_notifications(tmp_path, monkeypatch):
    now = datetime(2026, 12, 20, 16, 30, tzinfo=demo.ingest.IST)
    payload = json.loads((demo.REPO / "fixtures/ingest_output_sample.json").read_text(encoding="utf8"))
    output = json.loads((demo.REPO / "fixtures/model_output_sample.json").read_text(encoding="utf8"))
    output.update(night="2026-12-20", stale=False)
    calls = []

    def fetch(field, night, at):
        calls.append(at)
        assert field["sowingDate"] == "2026-11-05"
        return payload

    monkeypatch.setattr(demo.ingest, "ingest_live", fetch)
    monkeypatch.setattr(demo.model, "lambda_handler", lambda event, ctx: output)
    for minutes in (-1, 0, 15, 90):
        demo.capture(tmp_path, now + timedelta(minutes=minutes))
    assert calls == [now]
    path = tmp_path / "2026-12-20.forecast.json"
    demo.save(path, {"overwrite": True})
    assert json.loads(path.read_text())["model"] == output


def test_backfill_retries_partial_data_and_preserves_reference(tmp_path, monkeypatch):
    night = date(2026, 1, 24)
    demo.save(tmp_path / f"{night}.forecast.json", {"field": {"lat": 27.99, "lon": 74.95}})
    hours = demo.ingest.om.hour_axis(datetime(2026, 1, 24, 18), 16)
    temps = [4.9] * 15 + [None]
    raw = {"hourly": {"time": hours, "temperature_2m": temps}}
    monkeypatch.setattr(demo.ingest.om, "get_json", lambda *args: raw)
    assert demo.backfill(tmp_path, night + timedelta(days=6)) == 0
    assert demo.backfill(tmp_path, night + timedelta(days=7)) == 1
    target = tmp_path / f"{night}.era5.json"
    assert not target.exists()
    temps[-1] = 3.1
    assert demo.backfill(tmp_path, night + timedelta(days=8)) == 0
    temps[-1] = 1.0
    assert demo.backfill(tmp_path, night + timedelta(days=9)) == 0
    assert json.loads(target.read_text())["minT2m"] == 3.1


def test_reject_other_coordinates():
    with pytest.raises(ValueError):
        demo.reference(date(2026, 1, 24), {"lat": 0, "lon": 0})
