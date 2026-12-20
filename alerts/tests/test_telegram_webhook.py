import base64
import copy
import importlib.util
import json
from pathlib import Path

_WEBHOOK_PATH = Path(__file__).resolve().parents[1] / "functions" / "telegram_webhook" / "handler.py"
_SPEC = importlib.util.spec_from_file_location("paala_telegram_webhook_handler", _WEBHOOK_PATH)
_MODULE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_MODULE)
handle_update = _MODULE.handle_update


class FakeFieldsTable:
    def __init__(self, items=None, get_error=False, update_error=False):
        self.items = copy.deepcopy(items or {})
        self.get_error = get_error
        self.update_error = update_error
        self.updates = []

    def get_item(self, Key):
        if self.get_error:
            raise RuntimeError("ddb down")
        item = self.items.get(Key["fieldId"])
        return {"Item": copy.deepcopy(item)} if item else {}

    def update_item(self, Key, UpdateExpression, ExpressionAttributeValues, ConditionExpression):
        assert "attribute_not_exists(telegramChatId)" in ConditionExpression
        if self.update_error:
            raise RuntimeError("ddb write down")
        self.updates.append((Key, UpdateExpression, ExpressionAttributeValues))
        self.items[Key["fieldId"]]["telegramChatId"] = ExpressionAttributeValues[":chat"]


class FakeSSM:
    def __init__(self, params=None):
        self.params = params if params is not None else {
            "/paala/telegram/token": "BOT-TOKEN",
            "/paala/telegram/webhook_secret": "WEBHOOK-SECRET",
        }

    def get_parameter(self, Name, WithDecryption=True):
        if Name not in self.params:
            raise RuntimeError("not found")
        return {"Parameter": {"Value": self.params[Name]}}


class FakeTransport:
    def __init__(self, status=200, payload=None):
        self.status = status
        self.payload = payload if payload is not None else {"ok": True}
        self.calls = []

    def __call__(self, url, body, headers):
        self.calls.append({"url": url, "body": body, "headers": headers})
        return self.status, json.dumps(self.payload).encode()


def event(text, chat_id=98765, secret="WEBHOOK-SECRET", headers=None, body_override=None):
    raw = json.dumps({"update_id": 1, "message": {"chat": {"id": chat_id}, "text": text}})
    if body_override is not None:
        raw = body_override
    hdrs = headers if headers is not None else {"x-telegram-bot-api-secret-token": secret}
    return {"requestContext": {"http": {"method": "POST"}}, "headers": hdrs, "body": raw, "isBase64Encoded": False}


def test_valid_start_links_field_and_replies_in_hindi():
    table = FakeFieldsTable({"f_7Kx2ab": {"fieldId": "f_7Kx2ab", "telegramCode": "a" * 32, "lang": "hi", "name": "Field"}})
    transport = FakeTransport()
    result = handle_update(event("/start f_7Kx2ab_" + "a" * 32), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200
    assert table.updates == [({"fieldId": "f_7Kx2ab"}, "SET telegramChatId = :chat REMOVE telegramCode",
                              {":chat": 98765, ":code": "a" * 32})]
    assert table.items["f_7Kx2ab"]["telegramChatId"] == 98765
    assert len(transport.calls) == 1
    assert "आपका खेत जुड़ गया" in json.loads(transport.calls[0]["body"])["text"]
    assert transport.calls[0]["url"].endswith("/botBOT-TOKEN/sendMessage")


def test_english_field_gets_english_reply():
    table = FakeFieldsTable({"f_7Kx2ab": {"fieldId": "f_7Kx2ab", "telegramCode": "a" * 32, "lang": "en"}})
    transport = FakeTransport()
    handle_update(event("/start f_7Kx2ab_" + "a" * 32), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert "Your field is linked" in json.loads(transport.calls[0]["body"])["text"]


def test_unknown_field_replies_without_update():
    table = FakeFieldsTable({})
    transport = FakeTransport()
    result = handle_update(event("/start f_missing"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200
    assert table.updates == []
    assert "Field not found" in json.loads(transport.calls[0]["body"])["text"]


def test_invalid_or_missing_field_link():
    table = FakeFieldsTable({"f_7Kx2ab": {"fieldId": "f_7Kx2ab", "telegramCode": "a" * 32, "lang": "hi"}})
    transport = FakeTransport()
    result = handle_update(event("/start not-a-field"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200
    assert table.updates == []
    assert "Invalid field link" in json.loads(transport.calls[0]["body"])["text"]
    transport2 = FakeTransport()
    result2 = handle_update(event("/start"), fields_table=table, ssm=FakeSSM(), transport=transport2)
    assert result2["statusCode"] == 200
    assert len(transport2.calls) == 1


def test_non_start_message_is_acknowledged_without_reply():
    table = FakeFieldsTable({"f_7Kx2ab": {"fieldId": "f_7Kx2ab"}})
    transport = FakeTransport()
    result = handle_update(event("hello"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200
    assert transport.calls == []
    assert table.updates == []


def test_missing_and_invalid_secret_return_401():
    table = FakeFieldsTable({})
    ssm = FakeSSM()
    no_header = event("/start f_7Kx2ab_" + "a" * 32, headers={})
    assert handle_update(no_header, fields_table=table, ssm=ssm)["statusCode"] == 401
    wrong = event("/start f_7Kx2ab_" + "a" * 32, secret="WRONG")
    assert handle_update(wrong, fields_table=table, ssm=ssm)["statusCode"] == 401


def test_header_lookup_is_case_insensitive():
    table = FakeFieldsTable({"f_7Kx2ab": {"fieldId": "f_7Kx2ab", "telegramCode": "a" * 32, "lang": "hi"}})
    transport = FakeTransport()
    result = handle_update(
        event("/start f_7Kx2ab_" + "a" * 32, headers={"X-Telegram-Bot-Api-Secret-Token": "WEBHOOK-SECRET"}),
        fields_table=table,
        ssm=FakeSSM(),
        transport=transport,
    )
    assert result["statusCode"] == 200 and len(table.updates) == 1


def test_missing_webhook_secret_param_fails_closed():
    ssm = FakeSSM({"/paala/telegram/token": "BOT-TOKEN"})
    assert handle_update(event("/start f_7Kx2ab_" + "a" * 32), fields_table=FakeFieldsTable(), ssm=ssm)["statusCode"] == 500


def test_base64_body_and_invalid_body():
    table = FakeFieldsTable({"f_7Kx2ab": {"fieldId": "f_7Kx2ab", "telegramCode": "a" * 32, "lang": "hi"}})
    transport = FakeTransport()
    raw = json.dumps({"message": {"chat": {"id": 5}, "text": "/start f_7Kx2ab_" + "a" * 32}})
    ev = event("", headers={"x-telegram-bot-api-secret-token": "WEBHOOK-SECRET"}, body_override=base64.b64encode(raw.encode()).decode())
    ev["isBase64Encoded"] = True
    result = handle_update(ev, fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200 and len(table.updates) == 1
    bad = handle_update(event("", body_override="{not-json"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert bad["statusCode"] == 400


def test_database_errors_return_500_without_raising():
    transport = FakeTransport()
    result = handle_update(
        event("/start f_7Kx2ab_" + "a" * 32),
        fields_table=FakeFieldsTable(get_error=True),
        ssm=FakeSSM(),
        transport=transport,
    )
    assert result["statusCode"] == 500
    table = FakeFieldsTable({"f_7Kx2ab": {"fieldId": "f_7Kx2ab", "telegramCode": "a" * 32, "lang": "hi"}}, update_error=True)
    result2 = handle_update(event("/start f_7Kx2ab_" + "a" * 32), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result2["statusCode"] == 500

def test_bare_id_wrong_code_and_reused_code_cannot_link_a_field():
    field = {"fieldId": "f_7Kx2ab", "telegramCode": "a" * 32}
    for payload in ("f_7Kx2ab", "f_7Kx2ab_" + "b" * 32, "f_7Kx2ab_" + "a" * 32):
        if payload.endswith("a" * 32):
            field["telegramChatId"] = 1234
        table = FakeFieldsTable({"f_7Kx2ab": field})
        handle_update(event("/start " + payload), fields_table=table, ssm=FakeSSM(), transport=FakeTransport())
        assert not table.updates
