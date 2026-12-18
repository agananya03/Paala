import json

import pytest

import telegram
from telegram import TelegramError, get_bot_token, send_audio, send_message


class FakeSSM:
    def __init__(self, token="SECRET-TOKEN"):
        self.token = token
        self.calls = []

    def get_parameter(self, **kwargs):
        self.calls.append(kwargs)
        if self.token is None:
            raise RuntimeError("missing param")
        return {"Parameter": {"Value": self.token}}


class FakeTransport:
    def __init__(self, status=200, payload=None):
        self.status = status
        self.payload = payload if payload is not None else {"ok": True, "result": {}}
        self.calls = []

    def __call__(self, url, body, headers):
        self.calls.append({"url": url, "body": body, "headers": headers})
        return self.status, json.dumps(self.payload).encode()


def test_get_bot_token_reads_secure_parameter():
    ssm = FakeSSM()
    assert get_bot_token(ssm_client=ssm, parameter_name="/paala/telegram/token") == "SECRET-TOKEN"
    assert ssm.calls == [{"Name": "/paala/telegram/token", "WithDecryption": True}]


def test_send_message_posts_json_to_telegram():
    transport = FakeTransport()
    result = send_message(123, "नमस्ते", token="TOKEN", transport=transport)
    assert result["ok"] is True
    call = transport.calls[0]
    assert call["url"] == "https://api.telegram.org/botTOKEN/sendMessage"
    assert json.loads(call["body"]) == {"chat_id": 123, "text": "नमस्ते"}
    assert call["headers"]["Content-Type"] == "application/json"


def test_send_audio_posts_multipart():
    transport = FakeTransport()
    result = send_audio(123, b"mp3data", "alert.mp3", token="TOKEN", transport=transport)
    assert result["ok"] is True
    call = transport.calls[0]
    assert call["url"].endswith("/sendAudio")
    assert call["headers"]["Content-Type"].startswith("multipart/form-data; boundary=")
    assert b'name="chat_id"\r\n\r\n123' in call["body"]
    assert b'filename="alert.mp3"' in call["body"]
    assert b"mp3data" in call["body"]


def test_telegram_error_response_is_sanitised():
    transport = FakeTransport(status=400, payload={"ok": False, "description": "Bad Request"})
    with pytest.raises(TelegramError, match="Bad Request") as exc_info:
        send_message(123, "hi", token="TOKEN", transport=transport)
    assert "TOKEN" not in str(exc_info.value)


def test_send_audio_rejects_empty_bytes():
    with pytest.raises(TelegramError, match="audio"):
        send_audio(123, b"", "a.mp3", token="TOKEN", transport=FakeTransport())


def test_default_transport_errors_do_not_leak_token(monkeypatch):
    def boom(*_args, **_kwargs):
        raise telegram.TelegramError("Telegram HTTP request failed")

    monkeypatch.setattr(telegram, "_urllib_transport", boom)
    with pytest.raises(TelegramError) as exc_info:
        send_message(1, "hi", token="TOKEN")
    assert "TOKEN" not in str(exc_info.value)
