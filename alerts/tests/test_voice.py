"""Voice Lambda (Twilio phone calls): outbound calls, signature check, key presses."""
import copy
import importlib.util
import json
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlencode

import pytest

VOICE_DIR = Path(__file__).resolve().parents[1] / "functions" / "voice"
if str(VOICE_DIR) not in sys.path:
    sys.path.append(str(VOICE_DIR))
import ivr  # noqa: E402
import twilio  # noqa: E402

_SPEC = importlib.util.spec_from_file_location("paala_voice_handler", VOICE_DIR / "handler.py")
voice = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(voice)

BASE = "https://api.example.com"
NOW = datetime(2026, 1, 24, 13, 0, tzinfo=timezone.utc)  # 18:30 IST
PHONE = "+919876543210"
TOKEN = "AUTH-TOKEN"


class ConditionalFailed(Exception):
    response = {"Error": {"Code": "ConditionalCheckFailedException"}}


class FakeTable:
    def __init__(self, items=(), sort_key="alertKey"):
        self.sort_key = sort_key
        self.items = {self._key(i): copy.deepcopy(i) for i in items}
        self.updates = []

    def _key(self, item):
        return (item["fieldId"], item[self.sort_key]) if self.sort_key else item["fieldId"]

    def get_item(self, Key):
        item = self.items.get(self._key(Key))
        return {"Item": copy.deepcopy(item)} if item else {}

    def put_item(self, Item, ConditionExpression=None):
        if ConditionExpression and self._key(Item) in self.items:
            raise ConditionalFailed()
        self.items[self._key(Item)] = copy.deepcopy(Item)

    def update_item(self, Key, UpdateExpression, ExpressionAttributeValues, ExpressionAttributeNames=None,
                    ConditionExpression=None):
        self.updates.append({"key": Key, "expr": UpdateExpression, "values": ExpressionAttributeValues,
                             "names": ExpressionAttributeNames or {}})


class FakeSSM:
    def __init__(self, ok=True):
        self.ok = ok

    def get_parameter(self, Name, WithDecryption=True):
        values = {"/paala/twilio/account_sid": "AC123", "/paala/twilio/auth_token": TOKEN,
                  "/paala/twilio/from_number": "+15005550006"}
        if not self.ok:
            raise RuntimeError("missing")
        return {"Parameter": {"Value": values[Name]}}


class FakeTwilio:
    def __init__(self, status=201, payload=None):
        self.status, self.payload = status, payload if payload is not None else {"sid": "CA1"}
        self.calls = []

    def __call__(self, url, body, headers):
        self.calls.append({"url": url, "form": {k: v[0] for k, v in parse_qs(body.decode()).items()}, "headers": headers})
        return self.status, json.dumps(self.payload).encode()


def field(**extra):
    base = {"fieldId": "f_7Kx2ab", "lang": "hi", "phone": PHONE, "callOptIn": True, "active": True}
    return {**base, **extra}


def alert_item(level="HIGH"):
    return {"fieldId": "f_7Kx2ab", "alertKey": f"night#2026-01-24#{level}", "lang": "hi",
            "textFinal": "आज रात पाला पड़ सकता है। 21:00 से पहले हल्की सिंचाई करें।"}


def deps(fields=(), alerts=(), transport=None, ssm=None):
    return voice.VoiceDeps(fields_table=FakeTable(fields, sort_key=None), alerts_table=FakeTable(alerts),
                           ssm=ssm or FakeSSM(), transport=transport or FakeTwilio(), clock=lambda: NOW, base_url=BASE)


def parse(twiml):
    return ET.fromstring(twiml)  # raises if the XML is not well formed


# ---------------------------------------------------------------- Twilio client


def test_signature_matches_twilio_documented_example():
    # Worked example from https://www.twilio.com/docs/usage/security ("Explore the algorithm yourself").
    url = "https://example.com/myapp.php?foo=1&bar=2"
    params = {"Digits": "1234", "To": "+18005551212", "From": "+14158675310",
              "Caller": "+14158675310", "CallSid": "CA1234567890ABCDE"}
    expected = "L/OH5YylLD5NRKLltdqwSvS0BnU="
    assert twilio.signature("12345", url, params) == expected
    assert twilio.valid_signature("12345", url, params, expected)
    assert not twilio.valid_signature("12345", url, {**params, "Digits": "9"}, expected)
    assert not twilio.valid_signature("12345", url, params, None)


def test_place_call_reports_trial_error_code():
    creds = twilio.Credentials("AC123", TOKEN, "+15005550006")
    fake = FakeTwilio(status=400, payload={"code": 21219, "message": "not verified"})
    result = twilio.place_call(creds, PHONE, "<Response/>", fake)
    assert not result.ok and result.error == "21219"
    assert fake.calls[0]["url"].endswith("/Accounts/AC123/Calls.json")
    assert fake.calls[0]["headers"]["Authorization"].startswith("Basic ")


# ---------------------------------------------------------------- outbound calls


def test_alert_call_speaks_guarded_text_with_menu():
    d = deps([field()], [alert_item()])
    out = voice.handle({"action": "alert_call", "fieldId": "f_7Kx2ab", "night": "2026-01-24", "level": "HIGH"}, d)
    assert out == {"status": "called", "callSid": "CA1"}
    form = d.transport.calls[0]["form"]
    assert form["To"] == PHONE and form["From"] == "+15005550006"
    root = parse(form["Twiml"])
    gather = root.find("Gather")
    assert gather.get("numDigits") == "1"
    assert gather.get("action") == f"{BASE}/voice/alert?f=f_7Kx2ab&n=2026-01-24&l=HIGH"
    spoken = " ".join(s.text for s in root.iter("Say"))
    assert "21:00" in spoken and "1 दबाएँ" in spoken
    assert all(s.get("language") == "hi-IN" for s in root.iter("Say"))


@pytest.mark.parametrize("override", [{"callOptIn": False}, {"phone": None}, {"active": False}])
def test_alert_call_respects_consent(override):
    d = deps([field(**override)], [alert_item()])
    out = voice.handle({"action": "alert_call", "fieldId": "f_7Kx2ab", "night": "2026-01-24", "level": "HIGH"}, d)
    assert out["status"] == "skipped" and d.transport.calls == []


def test_missing_credentials_fail_softly():
    d = deps([field()], [alert_item()], ssm=FakeSSM(ok=False))
    out = voice.handle({"action": "alert_call", "fieldId": "f_7Kx2ab", "night": "2026-01-24", "level": "HIGH"}, d)
    assert out == {"status": "failed", "reason": "no_credentials"}


def test_checkin_call_only_after_claim():
    d = deps([field()])
    ev = {"action": "checkin_call", "fieldId": "f_7Kx2ab", "night": "2026-01-24"}
    assert voice.handle(ev, d)["status"] == "skipped"
    d.alerts_table.put_item({"fieldId": "f_7Kx2ab", "alertKey": "checkin#2026-01-24", "lang": "hi", "step": "frost"})
    assert voice.handle(ev, d)["status"] == "called"
    root = parse(d.transport.calls[0]["form"]["Twiml"])
    assert root.find("Gather").get("action").endswith("/voice/checkin?f=f_7Kx2ab&n=2026-01-24&s=frost")


def test_test_call_is_limited_to_three_a_day():
    d = deps([field()])
    statuses = [voice.handle({"action": "test_call", "fieldId": "f_7Kx2ab"}, d)["status"] for _ in range(4)]
    assert statuses == ["called", "called", "called", "rate_limited"]
    assert voice.handle({"action": "test_call", "fieldId": "f_missing1"}, d)["status"] == "not_found"
    assert voice.handle({"action": "test_call", "fieldId": "bad id"}, d)["status"] == "invalid"


# ---------------------------------------------------------------- webhook


def webhook(path, query, digits, token=TOKEN, signed=True):
    body = urlencode({"CallSid": "CA1", "Digits": digits})
    raw_query = urlencode(query)
    sig = twilio.signature(token, f"{BASE}{path}?{raw_query}", {"CallSid": "CA1", "Digits": digits})
    return {"requestContext": {"http": {"method": "POST", "path": path}}, "rawPath": path,
            "rawQueryString": raw_query, "queryStringParameters": query, "body": body,
            "headers": {"X-Twilio-Signature": sig} if signed else {}}


def test_webhook_rejects_unsigned_and_forged_requests():
    d = deps([field()], [alert_item()])
    q = {"f": "f_7Kx2ab", "n": "2026-01-24", "l": "HIGH"}
    assert voice.handle(webhook("/voice/alert", q, "9", signed=False), d)["statusCode"] == 403
    assert voice.handle(webhook("/voice/alert", q, "9", token="WRONG"), d)["statusCode"] == 403
    assert d.fields_table.updates == []


def test_alert_keys_repeat_ack_and_stop():
    d = deps([field()], [alert_item()])
    q = {"f": "f_7Kx2ab", "n": "2026-01-24", "l": "HIGH"}
    again = voice.handle(webhook("/voice/alert", q, "1"), d)
    assert again["statusCode"] == 200 and "21:00" in again["body"]
    voice.handle(webhook("/voice/alert", q, "2"), d)
    assert d.alerts_table.updates[0]["values"][":a"] == "will_irrigate"
    stop = voice.handle(webhook("/voice/alert", q, "9"), d)
    assert "कॉल नहीं करेगा" in stop["body"]
    assert d.fields_table.updates[0]["values"] == {":f": False}


def test_checkin_keys_save_same_answers_as_telegram():
    item = {"fieldId": "f_7Kx2ab", "alertKey": "checkin#2026-01-24", "lang": "hi", "step": "frost", "answers": {}}
    d = deps([field()], [item])
    q = {"f": "f_7Kx2ab", "n": "2026-01-24", "s": "frost"}
    bad = voice.handle(webhook("/voice/checkin", q, "7"), d)
    assert d.alerts_table.updates == [] and "s=frost" in bad["body"]  # asked again
    nxt = voice.handle(webhook("/voice/checkin", q, "1"), d)
    up = d.alerts_table.updates[0]
    assert up["names"] == {"#s": "frost"} and up["values"][":a"] == "yes" and up["values"][":c"] == "call"
    assert "s=action" in nxt["body"]
    done = voice.handle(webhook("/voice/checkin", {**q, "s": "damage"}, "3"), d)
    assert d.alerts_table.updates[-1]["values"][":a"] == "severe" and "धन्यवाद" in done["body"]


def test_every_script_is_valid_twiml_in_both_languages():
    for lang in ("hi", "en"):
        parse(ivr.alert_twiml("Frost <likely> & cold", lang, BASE, "f_7Kx2ab", "2026-01-24", "HIGH"))
        parse(ivr.checkin_twiml(lang, BASE, "f_7Kx2ab", "2026-01-24"))
        parse(ivr.test_twiml(lang))
        for step, keys in ivr.CHECKIN_KEYS.items():
            for digit in list(keys) + ["0"]:
                parse(ivr.checkin_reply(step, digit, lang, BASE, "f_7Kx2ab", "2026-01-24")[0])
