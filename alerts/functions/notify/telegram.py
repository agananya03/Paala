"""Telegram Bot API sender (P4), stdlib-only HTTP plus SSM token lookup."""
import json
import logging
import urllib.error
import urllib.request
import uuid
from typing import Any, Callable

from config import env

logger = logging.getLogger(__name__)

TOKEN_PARAM_DEFAULT = "/paala/telegram/token"
API_BASE = "https://api.telegram.org"
TIMEOUT_S = 10

# transport(url, body_bytes, headers) -> (status_code, response_body_bytes)
Transport = Callable[[str, bytes, dict[str, str]], tuple[int, bytes]]


class TelegramError(RuntimeError):
    """Sanitised Telegram error (never includes the bot token/URL)."""


def _urllib_transport(url: str, body: bytes, headers: dict[str, str]) -> tuple[int, bytes]:
    request = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as exc:
        try:
            body_bytes = exc.read()
        except Exception:  # noqa: BLE001
            body_bytes = b""
        return exc.code, body_bytes
    except Exception as exc:  # noqa: BLE001
        raise TelegramError(f"Telegram HTTP request failed: {type(exc).__name__}") from None


def _default_ssm_client():
    import boto3

    return boto3.client("ssm")


def get_bot_token(
    *,
    ssm_client: Any | None = None,
    parameter_name: str | None = None,
) -> str:
    """Read the bot token from SSM Parameter Store (SecureString)."""
    name = parameter_name or env("TELEGRAM_TOKEN_PARAM", TOKEN_PARAM_DEFAULT)
    try:
        ssm = ssm_client or _default_ssm_client()
        response = ssm.get_parameter(Name=name, WithDecryption=True)
        token = response["Parameter"]["Value"]
    except Exception as exc:  # noqa: BLE001
        raise TelegramError("failed to read Telegram bot token") from None
    if not token:
        raise TelegramError("Telegram bot token is empty")
    return token


def _parse_response(status: int, body: bytes, action: str) -> dict:
    try:
        payload = json.loads(body.decode("utf-8"))
    except Exception:  # noqa: BLE001
        payload = {}
    if not 200 <= status < 300 or not payload.get("ok"):
        description = payload.get("description") or f"HTTP {status}"
        raise TelegramError(f"Telegram {action} failed: {description}")
    return payload


def _api_url(token: str, method: str) -> str:
    return f"{API_BASE}/bot{token}/{method}"


def send_message(
    chat_id: int | str,
    text: str,
    *,
    token: str | None = None,
    ssm_client: Any | None = None,
    transport: Transport | None = None,
) -> dict:
    """Send a plain-text Telegram message."""
    if not isinstance(text, str) or not text.strip():
        raise TelegramError("message text is empty")
    token = token or get_bot_token(ssm_client=ssm_client)
    body = json.dumps({"chat_id": chat_id, "text": text}).encode("utf-8")
    transport = transport or _urllib_transport
    status, response = transport(
        _api_url(token, "sendMessage"),
        body,
        {"Content-Type": "application/json"},
    )
    return _parse_response(status, response, "sendMessage")


def send_audio(
    chat_id: int | str,
    audio_bytes: bytes,
    filename: str,
    *,
    token: str | None = None,
    ssm_client: Any | None = None,
    transport: Transport | None = None,
) -> dict:
    """Send an MP3 audio file using multipart/form-data."""
    if not isinstance(audio_bytes, (bytes, bytearray)) or not audio_bytes:
        raise TelegramError("audio bytes are empty")
    token = token or get_bot_token(ssm_client=ssm_client)
    boundary = f"----paala{uuid.uuid4().hex}"
    safe_filename = (filename or "alert.mp3").replace('"', "").replace("\r", "").replace("\n", "")
    parts = [
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="chat_id"\r\n\r\n'
        f"{chat_id}\r\n".encode("utf-8"),
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="audio"; filename="{safe_filename}"\r\n'
        f"Content-Type: audio/mpeg\r\n\r\n".encode("utf-8"),
        bytes(audio_bytes),
        f"\r\n--{boundary}--\r\n".encode("utf-8"),
    ]
    body = b"".join(parts)
    transport = transport or _urllib_transport
    status, response = transport(
        _api_url(token, "sendAudio"),
        body,
        {"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    return _parse_response(status, response, "sendAudio")
