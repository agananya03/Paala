"""Telegram webhook Lambda (P4): handles a one-time /start link credential.

Routed from API Gateway HTTP API ``POST /telegram/webhook`` (P2 wiring).
Verifies Telegram's secret-token header, atomically consumes the expiring
link token before storing a chat id, and replies in the field's language.
Self-contained for Lambda packaging; never logs bot credentials or link tokens.
"""
import base64
import hashlib
import hmac
import json
import logging
import os
import re
import time
import urllib.error
import urllib.request
from typing import Any, Callable

logger = logging.getLogger(__name__)

FIELD_ID_RE = re.compile(r"^f_[A-Za-z0-9_-]{4,21}$")
LINK_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{32}$")
START_RE = re.compile(r"^/start(?:@\w+)?(?:\s+(\S+))?$")
TOKEN_PARAM_DEFAULT = "/paala/telegram/token"
SECRET_PARAM_DEFAULT = "/paala/telegram/webhook_secret"
TELEGRAM_API = "https://api.telegram.org"
TIMEOUT_S = 10

Transport = Callable[[str, bytes, dict[str, str]], tuple[int, bytes]]


def _response(status: int, body: dict | None = None) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body or {}),
    }


def _default_table():
    import boto3

    return boto3.resource("dynamodb").Table(os.environ["FIELDS_TABLE"])


def _default_ssm():
    import boto3

    return boto3.client("ssm")


def _read_param(ssm: Any, name: str) -> str | None:
    try:
        response = ssm.get_parameter(Name=name, WithDecryption=True)
        return response.get("Parameter", {}).get("Value")
    except Exception as exc:  # noqa: BLE001
        logger.warning("SSM parameter read failed for %s: %s", name, type(exc).__name__)
        return None


def _header(event: dict, name: str) -> str | None:
    headers = event.get("headers") or {}
    target = name.lower()
    for key, value in headers.items():
        if str(key).lower() == target:
            return value
    return None


def _body(event: dict) -> dict | None:
    raw = event.get("body")
    if raw is None:
        return None
    if event.get("isBase64Encoded"):
        try:
            raw = base64.b64decode(raw).decode("utf-8")
        except Exception:  # noqa: BLE001
            return None
    try:
        parsed = json.loads(raw) if isinstance(raw, str) else raw
    except Exception:  # noqa: BLE001
        return None
    return parsed if isinstance(parsed, dict) else None


def _is_conditional_failure(exc: Exception) -> bool:
    response = getattr(exc, "response", None)
    if not isinstance(response, dict):
        return False
    return response.get("Error", {}).get("Code") == "ConditionalCheckFailedException"


def _decode_link_payload(payload: str | None) -> tuple[str, str] | None:
    """Decode the field id and one-time token carried by Telegram /start.

    The payload uses URL-safe base64 for the field id plus a 24-byte random
    token. Telegram limits start payloads to 64 URL-safe characters.
    """
    # The token has a fixed 32-character base64url form. Parse from the end
    # so underscores inside either base64url segment remain unambiguous, and
    # allow already-created field ids of the older shorter format.
    if not isinstance(payload, str) or len(payload) < 35 or len(payload) > 64:
        return None
    separator = len(payload) - 33
    if payload[separator] != "_":
        return None
    encoded_field_id, token = payload[:separator], payload[separator + 1:]
    if not encoded_field_id or not LINK_TOKEN_RE.fullmatch(token):
        return None
    try:
        padding = "=" * (-len(encoded_field_id) % 4)
        decoded = base64.b64decode(encoded_field_id + padding, altchars=b"-_", validate=True)
        field_id = decoded.decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return None
    if not FIELD_ID_RE.fullmatch(field_id):
        return None
    return field_id, token


def _urllib_transport(url: str, body: bytes, headers: dict[str, str]) -> tuple[int, bytes]:
    request = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, exc.read()
        except Exception:  # noqa: BLE001
            return exc.code, b""
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError(f"Telegram HTTP request failed: {type(exc).__name__}") from None


def _send_message(
    chat_id: int,
    text: str,
    token: str,
    transport: Transport | None = None,
) -> None:
    body = json.dumps({"chat_id": chat_id, "text": text}).encode("utf-8")
    transport = transport or _urllib_transport
    status, payload = transport(
        f"{TELEGRAM_API}/bot{token}/sendMessage",
        body,
        {"Content-Type": "application/json"},
    )
    if not 200 <= status < 300:
        logger.warning("Telegram reply failed with HTTP %s", status)
        return
    try:
        parsed = json.loads(payload.decode("utf-8"))
    except Exception:  # noqa: BLE001
        parsed = {}
    if not parsed.get("ok"):
        logger.warning("Telegram reply was not ok")


def handle_update(
    event: dict,
    *,
    fields_table: Any | None = None,
    ssm: Any | None = None,
    transport: Transport | None = None,
) -> dict:
    """Process one API Gateway HTTP API event from Telegram."""
    supplied_secret = _header(event, "X-Telegram-Bot-Api-Secret-Token")
    if not supplied_secret:
        return _response(401, {"error": "missing secret token"})

    ssm = ssm or _default_ssm()
    secret_param = os.environ.get("TELEGRAM_WEBHOOK_SECRET_PARAM", SECRET_PARAM_DEFAULT)
    expected_secret = _read_param(ssm, secret_param)
    if not expected_secret:
        logger.warning("Webhook secret parameter unavailable")
        return _response(500, {"error": "webhook secret unavailable"})
    if not hmac.compare_digest(supplied_secret, expected_secret):
        return _response(401, {"error": "invalid secret token"})

    update = _body(event)
    if update is None:
        return _response(400, {"error": "invalid update body"})

    message = update.get("message")
    if not isinstance(message, dict):
        return _response(200, {"ok": True})

    chat_id = (message.get("chat") or {}).get("id")
    if isinstance(chat_id, bool) or not isinstance(chat_id, int):
        return _response(200, {"ok": True})

    match = START_RE.match((message.get("text") or "").strip())
    if not match:
        return _response(200, {"ok": True})

    token = _read_param(ssm, os.environ.get("TELEGRAM_TOKEN_PARAM", TOKEN_PARAM_DEFAULT))
    if not token:
        logger.warning("Telegram bot token unavailable")
        return _response(500, {"error": "bot token unavailable"})

    credential = _decode_link_payload(match.group(1))
    if credential is None:
        _send_message(chat_id, "Invalid or expired field link. Please create a new setup link.", token, transport)
        return _response(200, {"ok": True})
    field_id, link_token = credential
    token_hash = hashlib.sha256(link_token.encode("ascii")).hexdigest()

    table = fields_table or _default_table()
    try:
        existing = table.get_item(Key={"fieldId": field_id}).get("Item")
    except Exception as exc:  # noqa: BLE001
        logger.warning("field lookup failed: %s", type(exc).__name__)
        return _response(500, {"error": "field lookup failed"})

    if not existing:
        _send_message(
            chat_id,
            "Field not found. Please create the field again on Paala.",
            token,
            transport,
        )
        return _response(200, {"ok": True})

    stored_hash = existing.get("telegramLinkTokenHash")
    expires_at = existing.get("telegramLinkExpiresAt")
    if (
        not isinstance(stored_hash, str)
        or not hmac.compare_digest(stored_hash, token_hash)
        or not isinstance(expires_at, (int, float))
        or expires_at <= int(time.time())
    ):
        _send_message(chat_id, "This field link has expired or was already used. Create a new link.", token, transport)
        return _response(200, {"ok": True})

    try:
        table.update_item(
            Key={"fieldId": field_id},
            UpdateExpression="SET telegramChatId = :chat REMOVE telegramLinkTokenHash, telegramLinkExpiresAt",
            ConditionExpression="telegramLinkTokenHash = :tokenHash AND telegramLinkExpiresAt > :now",
            ExpressionAttributeValues={
                ":chat": chat_id,
                ":tokenHash": token_hash,
                ":now": int(time.time()),
            },
        )
    except Exception as exc:  # noqa: BLE001
        if _is_conditional_failure(exc):
            _send_message(chat_id, "This field link has expired or was already used. Create a new link.", token, transport)
            return _response(200, {"ok": True})
        logger.warning("field link update failed: %s", type(exc).__name__)
        return _response(500, {"error": "field update failed"})

    reply = "Your field is linked ✅" if existing.get("lang") == "en" else "आपका खेत जुड़ गया ✅"
    try:
        _send_message(chat_id, reply, token, transport)
    except Exception as exc:  # noqa: BLE001 - link is already saved
        logger.warning("Telegram confirmation failed: %s", type(exc).__name__)
    return _response(200, {"ok": True})


def lambda_handler(event, context=None):
    return handle_update(event)
