"""Minimal Twilio Voice client (stdlib only): place a call, check a webhook signature.

Credentials live in SSM (never in code or env): /paala/twilio/account_sid,
/paala/twilio/auth_token (SecureString) and /paala/twilio/from_number.
"""
import base64
import hashlib
import hmac
import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Callable

logger = logging.getLogger(__name__)

API_BASE = "https://api.twilio.com/2010-04-01"
PARAM_PREFIX = "/paala/twilio/"
# (url, body, headers) -> (status, response bytes); swapped out in tests.
Transport = Callable[[str, bytes, dict], tuple[int, bytes]]


@dataclass(frozen=True)
class Credentials:
    account_sid: str
    auth_token: str
    from_number: str


@dataclass(frozen=True)
class CallResult:
    ok: bool
    sid: str | None = None
    error: str | None = None  # Twilio's error code/message, e.g. 21219 (unverified number on a trial)


def load_credentials(ssm, prefix: str = PARAM_PREFIX) -> Credentials | None:
    try:
        values = {}
        for name in ("account_sid", "auth_token", "from_number"):
            values[name] = ssm.get_parameter(Name=prefix + name, WithDecryption=True)["Parameter"]["Value"]
        return Credentials(**values)
    except Exception as exc:  # noqa: BLE001 - calls are optional; never break the caller
        logger.warning("Twilio credentials unavailable: %s", type(exc).__name__)
        return None


def _urllib_transport(url: str, body: bytes, headers: dict) -> tuple[int, bytes]:
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def place_call(creds: Credentials, to: str, twiml: str, transport: Transport | None = None) -> CallResult:
    """Start an outbound call that runs ``twiml`` (inline TwiML, max 4000 chars)."""
    if len(twiml) > 4000:
        return CallResult(False, error="twiml_too_long")
    url = f"{API_BASE}/Accounts/{creds.account_sid}/Calls.json"
    body = urllib.parse.urlencode({"To": to, "From": creds.from_number, "Twiml": twiml, "Timeout": "30"}).encode()
    auth = base64.b64encode(f"{creds.account_sid}:{creds.auth_token}".encode()).decode()
    headers = {"Authorization": f"Basic {auth}", "Content-Type": "application/x-www-form-urlencoded"}
    try:
        status, raw = (transport or _urllib_transport)(url, body, headers)
    except Exception as exc:  # noqa: BLE001 - network failure
        return CallResult(False, error=type(exc).__name__)
    try:
        data = json.loads(raw or b"{}")
    except ValueError:
        data = {}
    if 200 <= status < 300 and data.get("sid"):
        return CallResult(True, sid=data["sid"])
    return CallResult(False, error=str(data.get("code") or status))


def signature(auth_token: str, url: str, params: dict[str, str]) -> str:
    """Twilio's X-Twilio-Signature: base64(HMAC-SHA1(token, url + sorted key+value pairs))."""
    payload = url + "".join(k + params[k] for k in sorted(params))
    digest = hmac.new(auth_token.encode(), payload.encode(), hashlib.sha1).digest()
    return base64.b64encode(digest).decode()


def valid_signature(auth_token: str, url: str, params: dict[str, str], received: str | None) -> bool:
    return bool(received) and hmac.compare_digest(signature(auth_token, url, params), received)
