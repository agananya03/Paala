import base64
import copy
import hashlib
import importlib.util
import json
import time
from pathlib import Path

_WEBHOOK_PATH = Path(__file__).resolve().parents[1] / "functions" / "telegram_webhook" / "handler.py"
_SPEC = importlib.util.spec_from_file_location("paala_telegram_webhook_handler", _WEBHOOK_PATH)
_MODULE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_MODULE)
handle_update = _MODULE.handle_update


LINK_TOKEN = "A" * 32


def start_payload(field_id, token=LINK_TOKEN):
    encoded_id = base64.urlsafe_b64encode(field_id.encode()).decode().rstrip("=")
    return f"{encoded_id}_{token}"


def linked_field(field_id="f_7Kx2ab", lang="hi"):
    return {
        "fieldId": field_id,
        "lang": lang,
        "name": "Field",
        "telegramLinkTokenHash": hashlib.sha256(LINK_TOKEN.encode()).hexdigest(),
        "telegramLinkExpiresAt": int(time.time()) + 3600,
    }


class ConditionalCheckFailed(Exception):
    response = {"Error": {"Code": "ConditionalCheckFailedException"}}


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

    def update_item(self, Key, UpdateExpression, ConditionExpression, ExpressionAttributeValues):
        if self.update_error:
            raise RuntimeError("ddb write down")
        item = self.items[Key["fieldId"]]
        values = ExpressionAttributeValues
        if (
            item.get("telegramLinkTokenHash") != values[":tokenHash"]
            or item.get("telegramLinkExpiresAt", 0) <= values[":now"]
        ):
            raise ConditionalCheckFailed()
        self.updates.append((Key, UpdateExpression, ConditionExpression, values))
        item["telegramChatId"] = values[":chat"]
        item.pop("telegramLinkTokenHash", None)
        item.pop("telegramLinkExpiresAt", None)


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
    table = FakeFieldsTable({"f_7Kx2ab": linked_field()})
    transport = FakeTransport()
    result = handle_update(event(f"/start {start_payload('f_7Kx2ab')}"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200
    assert len(table.updates) == 1
    assert table.updates[0][0] == {"fieldId": "f_7Kx2ab"}
    assert "REMOVE telegramLinkTokenHash, telegramLinkExpiresAt" in table.updates[0][1]
    assert table.updates[0][2] == "telegramLinkTokenHash = :tokenHash AND telegramLinkExpiresAt > :now"
    assert table.items["f_7Kx2ab"]["telegramChatId"] == 98765
    assert len(transport.calls) == 1
    assert "आपका खेत जुड़ गया" in json.loads(transport.calls[0]["body"])["text"]
    assert transport.calls[0]["url"].endswith("/botBOT-TOKEN/sendMessage")


def test_single_use_link_cannot_link_a_second_chat():
    table = FakeFieldsTable({"f_7Kx2ab": linked_field()})
    first = handle_update(
        event(f"/start {start_payload('f_7Kx2ab')}", chat_id=100),
        fields_table=table,
        ssm=FakeSSM(),
        transport=FakeTransport(),
    )
    second_transport = FakeTransport()
    second = handle_update(
        event(f"/start {start_payload('f_7Kx2ab')}", chat_id=200),
        fields_table=table,
        ssm=FakeSSM(),
        transport=second_transport,
    )
    assert first["statusCode"] == second["statusCode"] == 200
    assert table.items["f_7Kx2ab"]["telegramChatId"] == 100
    assert len(table.updates) == 1
    assert "already used" in json.loads(second_transport.calls[0]["body"])["text"]


def test_wrong_and_expired_link_tokens_are_rejected():
    wrong_table = FakeFieldsTable({"f_7Kx2ab": linked_field()})
    wrong_transport = FakeTransport()
    handle_update(
        event(f"/start {start_payload('f_7Kx2ab', token='B' * 32)}"),
        fields_table=wrong_table,
        ssm=FakeSSM(),
        transport=wrong_transport,
    )
    assert wrong_table.updates == []

    expired = linked_field()
    expired["telegramLinkExpiresAt"] = int(time.time()) - 1
    expired_table = FakeFieldsTable({"f_7Kx2ab": expired})
    expired_transport = FakeTransport()
    handle_update(
        event(f"/start {start_payload('f_7Kx2ab')}"),
        fields_table=expired_table,
        ssm=FakeSSM(),
        transport=expired_transport,
    )
    assert expired_table.updates == []
    assert "expired" in json.loads(expired_transport.calls[0]["body"])["text"]


def test_link_payload_parser_handles_urlsafe_underscores():
    payload = start_payload("f_7Kx2ab", token="_" * 32)
    assert _MODULE._decode_link_payload(payload) == ("f_7Kx2ab", "_" * 32)


def test_english_field_gets_english_reply():
    table = FakeFieldsTable({"f_7Kx2ab": linked_field(lang="en")})
    transport = FakeTransport()
    handle_update(event(f"/start {start_payload('f_7Kx2ab')}"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert "Your field is linked" in json.loads(transport.calls[0]["body"])["text"]


def test_unknown_field_replies_without_update():
    table = FakeFieldsTable({})
    transport = FakeTransport()
    result = handle_update(event(f"/start {start_payload('f_missing')}"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200
    assert table.updates == []
    assert "Field not found" in json.loads(transport.calls[0]["body"])["text"]


def test_invalid_or_missing_field_link():
    table = FakeFieldsTable({"f_7Kx2ab": linked_field()})
    transport = FakeTransport()
    result = handle_update(event("/start not-a-field"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200
    assert table.updates == []
    assert "Invalid or expired field link" in json.loads(transport.calls[0]["body"])["text"]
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
    no_header = event(f"/start {start_payload('f_7Kx2ab')}", headers={})
    assert handle_update(no_header, fields_table=table, ssm=ssm)["statusCode"] == 401
    wrong = event(f"/start {start_payload('f_7Kx2ab')}", secret="WRONG")
    assert handle_update(wrong, fields_table=table, ssm=ssm)["statusCode"] == 401


def test_header_lookup_is_case_insensitive():
    table = FakeFieldsTable({"f_7Kx2ab": linked_field()})
    transport = FakeTransport()
    result = handle_update(
        event(f"/start {start_payload('f_7Kx2ab')}", headers={"X-Telegram-Bot-Api-Secret-Token": "WEBHOOK-SECRET"}),
        fields_table=table,
        ssm=FakeSSM(),
        transport=transport,
    )
    assert result["statusCode"] == 200 and len(table.updates) == 1


def test_missing_webhook_secret_param_fails_closed():
    ssm = FakeSSM({"/paala/telegram/token": "BOT-TOKEN"})
    assert handle_update(event(f"/start {start_payload('f_7Kx2ab')}"), fields_table=FakeFieldsTable(), ssm=ssm)["statusCode"] == 500


def test_base64_body_and_invalid_body():
    table = FakeFieldsTable({"f_7Kx2ab": linked_field()})
    transport = FakeTransport()
    raw = json.dumps({"message": {"chat": {"id": 5}, "text": f"/start {start_payload('f_7Kx2ab')}"}})
    ev = event("", headers={"x-telegram-bot-api-secret-token": "WEBHOOK-SECRET"}, body_override=base64.b64encode(raw.encode()).decode())
    ev["isBase64Encoded"] = True
    result = handle_update(ev, fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result["statusCode"] == 200 and len(table.updates) == 1
    bad = handle_update(event("", body_override="{not-json"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert bad["statusCode"] == 400


def test_database_errors_return_500_without_raising():
    transport = FakeTransport()
    result = handle_update(
        event(f"/start {start_payload('f_7Kx2ab')}"),
        fields_table=FakeFieldsTable(get_error=True),
        ssm=FakeSSM(),
        transport=transport,
    )
    assert result["statusCode"] == 500
    table = FakeFieldsTable({"f_7Kx2ab": linked_field()}, update_error=True)
    result2 = handle_update(event(f"/start {start_payload('f_7Kx2ab')}"), fields_table=table, ssm=FakeSSM(), transport=transport)
    assert result2["statusCode"] == 500
