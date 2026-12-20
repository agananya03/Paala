"""Morning-after check-in: wording/buttons, the 08:00 sender, and webhook replies."""
import copy
import importlib.util
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

import checkin
import checkin_send

_WEBHOOK_PATH = Path(__file__).resolve().parents[1] / "functions" / "telegram_webhook" / "handler.py"
_SPEC = importlib.util.spec_from_file_location("paala_webhook_for_checkin", _WEBHOOK_PATH)
_WEBHOOK = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_WEBHOOK)

IST = timezone(timedelta(hours=5, minutes=30))
MORNING = datetime(2026, 1, 25, 8, 0, tzinfo=IST)  # asks about night 2026-01-24
CHAT = 98765


class ConditionalFailed(Exception):
    response = {"Error": {"Code": "ConditionalCheckFailedException"}}


class FakeTable:
    """In-memory DynamoDB table keyed by (fieldId, alertKey) or fieldId."""

    def __init__(self, items=None, sort_key="alertKey"):
        self.sort_key = sort_key
        self.items = {}
        for item in items or []:
            self.items[self._key(item)] = copy.deepcopy(item)

    def _key(self, item):
        return (item["fieldId"], item.get(self.sort_key)) if self.sort_key else item["fieldId"]

    def get_item(self, Key):
        item = self.items.get(self._key(Key))
        return {"Item": copy.deepcopy(item)} if item else {}

    def put_item(self, Item, ConditionExpression=None):
        if ConditionExpression and self._key(Item) in self.items:
            raise ConditionalFailed()
        self.items[self._key(Item)] = copy.deepcopy(Item)

    def scan(self, FilterExpression=None, ExclusiveStartKey=None, **kwargs):
        reachable = lambda i: "telegramChatId" in i or i.get("callOptIn") is True  # noqa: E731
        return {"Items": [copy.deepcopy(i) for i in self.items.values() if reachable(i)]}

    def query(self, IndexName, KeyConditionExpression, ExpressionAttributeValues):
        chat = ExpressionAttributeValues[":chat"]
        return {"Items": [copy.deepcopy(i) for i in self.items.values() if i.get("telegramChatId") == chat]}


class FakeSSM:
    def get_parameter(self, Name, WithDecryption=True):
        values = {"/paala/telegram/token": "BOT-TOKEN", "/paala/telegram/webhook_secret": "WEBHOOK-SECRET"}
        return {"Parameter": {"Value": values[Name]}}


class FakeTransport:
    def __init__(self, ok=True):
        self.ok = ok
        self.calls = []

    def __call__(self, url, body, headers):
        self.calls.append({"method": url.rsplit("/", 1)[-1], "body": json.loads(body)})
        return (200, b'{"ok": true}') if self.ok else (400, b'{"ok": false}')

    def methods(self):
        return [c["method"] for c in self.calls]


def field(field_id="f_7Kx2ab", lang="hi", chat=CHAT, **extra):
    return {"fieldId": field_id, "name": "Rameshwar's field", "crop": "mustard",
            "sowingDate": "2025-11-05", "lang": lang, "telegramChatId": chat, **extra}


# ---------------------------------------------------------------- pure helpers


def test_callback_round_trip_and_length():
    data = checkin.encode_callback("f_7Kx2ab", "2026-01-24", "action", "irrigated")
    assert data == "ci|f_7Kx2ab|20260124|action|irrigated"
    assert checkin.decode_callback(data) == {
        "fieldId": "f_7Kx2ab", "night": "2026-01-24", "step": "action", "answer": "irrigated"}
    longest = checkin.encode_callback("f_" + "x" * 21, "2026-01-24", "action", "irrigated")
    assert len(longest.encode()) <= 64


@pytest.mark.parametrize("data", [
    None, "", "ci|f_7Kx2ab|20260124|frost", "xx|f_7Kx2ab|20260124|frost|yes",
    "ci|bad|20260124|frost|yes", "ci|f_7Kx2ab|20261399|frost|yes",
    "ci|f_7Kx2ab|20260124|frost|maybe", "ci|f_7Kx2ab|20260124|mood|yes",
])
def test_decode_rejects_bad_callbacks(data):
    assert checkin.decode_callback(data) is None


def test_morning_asks_about_previous_ist_night():
    assert checkin.night_for_morning(MORNING) == "2026-01-24"
    # 02:00 UTC on the 25th is already 07:30 IST on the 25th
    assert checkin.night_for_morning(datetime(2026, 1, 25, 2, 0, tzinfo=timezone.utc)) == "2026-01-24"


def test_first_message_hindi_buttons():
    text, keyboard = checkin.first_message(field(), "2026-01-24", alerted=True)
    assert "24/01" in text and "पाले की चेतावनी" in text and "पाला" in text
    labels = [b["text"] for b in keyboard["inline_keyboard"][0]]
    assert labels == ["हाँ", "नहीं", "पता नहीं"]


def test_closing_message_adds_patwari_note_only_for_heavy_damage():
    assert "पटवारी" in checkin.closing_message("hi", "severe")
    assert "patwari" not in checkin.closing_message("en", "mild")
    assert "not an insurance" in checkin.closing_message("en", "severe")


def test_photos_capped_at_three():
    item = {"step": "photo", "photoFileIds": []}
    for n in range(4):
        item = checkin.add_photo(item, f"p{n}")
    assert item["photoFileIds"] == ["p0", "p1", "p2"] and item["step"] == "done"


# ---------------------------------------------------------------- 08:00 sender


def sender_deps(fields, alerts=(), transport=None, should_ask=None):
    return checkin_send.SendDeps(
        fields_table=FakeTable(fields, sort_key=None),
        alerts_table=FakeTable(alerts),
        ssm=FakeSSM(),
        transport=transport or FakeTransport(),
        clock=lambda: MORNING,
        should_ask=should_ask,
    )


def test_sender_asks_alerted_field_and_claims_item():
    alert = {"fieldId": "f_7Kx2ab", "alertKey": "night#2026-01-24#HIGH"}
    deps = sender_deps([field(), field("f_other1", chat=111)], [alert])
    counts = checkin_send.run(deps)
    assert counts == {"night": "2026-01-24", "linked": 2, "asked": 1, "skipped": 1, "duplicate": 0, "failed": 0}
    item = deps.alerts_table.items[("f_7Kx2ab", "checkin#2026-01-24")]
    assert item["step"] == "frost" and item["alertLevel"] == "HIGH" and item["answers"] == {}
    sent = deps.transport.calls[0]["body"]
    assert sent["chat_id"] == CHAT and sent["reply_markup"]["inline_keyboard"]


def test_sender_never_asks_twice():
    alert = {"fieldId": "f_7Kx2ab", "alertKey": "night#2026-01-24#MEDIUM"}
    deps = sender_deps([field()], [alert])
    checkin_send.run(deps)
    counts = checkin_send.run(deps)
    assert counts["duplicate"] == 1 and len(deps.transport.calls) == 1


def test_sender_uses_injected_policy_and_skips_inactive():
    deps = sender_deps([field(), field("f_off123", chat=222, active=False)], should_ask=lambda f, lvl, n: True)
    counts = checkin_send.run(deps)
    assert counts["asked"] == 1 and counts["skipped"] == 1
    text = deps.transport.calls[0]["body"]["text"]
    assert "आपके खेत का हाल बताइए" in text and "चेतावनी" not in text  # no alert -> plain intro


def test_sender_marks_failed_send():
    deps = sender_deps([field()], transport=FakeTransport(ok=False), should_ask=lambda f, lvl, n: True)
    counts = checkin_send.run(deps)
    assert counts["failed"] == 1
    assert deps.alerts_table.items[("f_7Kx2ab", "checkin#2026-01-24")]["step"] == "send_failed"


# ---------------------------------------------------------------- webhook replies


def webhook_event(update):
    return {"headers": {"X-Telegram-Bot-Api-Secret-Token": "WEBHOOK-SECRET"}, "body": json.dumps(update)}


def tap(data, chat=CHAT):
    return webhook_event({"update_id": 2, "callback_query": {
        "id": "cb1", "data": data, "message": {"message_id": 55, "chat": {"id": chat}}}})


def open_item(step="frost", answers=None):
    item = checkin.new_item(field(), "2026-01-24", "HIGH", MORNING)
    item.update({"step": step, "answers": answers or {}})
    return item


def call(event, fields, alerts, transport):
    return _WEBHOOK.handle_update(event, fields_table=fields, alerts_table=alerts, ssm=FakeSSM(),
                                  transport=transport, clock=lambda: MORNING)


def test_tap_records_answer_and_shows_next_question():
    fields, alerts, tr = FakeTable([field()], sort_key=None), FakeTable([open_item()]), FakeTransport()
    resp = call(tap("ci|f_7Kx2ab|20260124|frost|yes"), fields, alerts, tr)
    assert resp["statusCode"] == 200
    item = alerts.items[("f_7Kx2ab", "checkin#2026-01-24")]
    assert item["answers"] == {"frost": "yes"} and item["step"] == "action"
    assert tr.methods() == ["answerCallbackQuery", "editMessageText"]
    edit = tr.calls[1]["body"]
    assert edit["message_id"] == 55 and edit["text"] == "कल रात आपने क्या किया?"


def test_last_tap_closes_with_photo_prompt():
    fields = FakeTable([field()], sort_key=None)
    alerts = FakeTable([open_item("damage", {"frost": "yes", "action": "nothing"})])
    tr = FakeTransport()
    call(tap("ci|f_7Kx2ab|20260124|damage|severe"), fields, alerts, tr)
    item = alerts.items[("f_7Kx2ab", "checkin#2026-01-24")]
    assert item["step"] == "photo" and item["answers"]["damage"] == "severe"
    closing = tr.calls[1]["body"]
    assert "reply_markup" not in closing and "पटवारी" in closing["text"]


def test_tap_from_another_chat_is_ignored():
    fields, alerts, tr = FakeTable([field()], sort_key=None), FakeTable([open_item()]), FakeTransport()
    call(tap("ci|f_7Kx2ab|20260124|frost|yes", chat=4242), fields, alerts, tr)
    assert alerts.items[("f_7Kx2ab", "checkin#2026-01-24")]["answers"] == {}
    assert tr.methods() == ["answerCallbackQuery"]


def test_old_button_says_expired():
    fields, alerts, tr = FakeTable([field()], sort_key=None), FakeTable([open_item("action")]), FakeTransport()
    call(tap("ci|f_7Kx2ab|20260124|frost|no"), fields, alerts, tr)
    assert alerts.items[("f_7Kx2ab", "checkin#2026-01-24")]["answers"] == {}
    assert tr.calls[0]["body"]["text"] == "यह सवाल पुराना हो गया है"


def photo_event(chat=CHAT):
    return webhook_event({"update_id": 3, "message": {"chat": {"id": chat}, "photo": [
        {"file_id": "small", "width": 90}, {"file_id": "large", "width": 1280}]}})


def test_photo_attaches_largest_size_to_open_checkin():
    fields = FakeTable([field()], sort_key=None)
    alerts = FakeTable([open_item("photo", {"frost": "yes", "action": "nothing", "damage": "mild"})])
    tr = FakeTransport()
    call(photo_event(), fields, alerts, tr)
    assert alerts.items[("f_7Kx2ab", "checkin#2026-01-24")]["photoFileIds"] == ["large"]
    assert tr.calls[0]["body"]["text"] == "📷 फ़ोटो मिल गई, धन्यवाद!"


def test_photo_without_open_checkin_is_ignored():
    fields, alerts, tr = FakeTable([field()], sort_key=None), FakeTable([open_item("frost")]), FakeTransport()
    resp = call(photo_event(), fields, alerts, tr)
    assert resp["statusCode"] == 200 and tr.calls == []


def test_sender_calls_phone_only_farmers():
    started = []
    phone_only = {"fieldId": "f_phone01", "lang": "hi", "sowingDate": "2025-11-05",
                  "phone": "+919876543210", "callOptIn": True}
    deps = sender_deps([phone_only], should_ask=lambda f, lvl, n: True)
    deps.start_call = started.append
    deps.ssm = None  # no Telegram token needed when nobody is on Telegram
    counts = checkin_send.run(deps)
    assert counts["asked"] == 1 and deps.transport.calls == []
    assert started == [{"action": "checkin_call", "fieldId": "f_phone01", "night": "2026-01-24"}]
    assert deps.alerts_table.items[("f_phone01", "checkin#2026-01-24")]["channel"] == "call"
