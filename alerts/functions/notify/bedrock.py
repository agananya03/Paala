"""Bedrock Converse rewrite with a safe fallback signal (P4).

The handler treats ``None`` as "use the fixed template". Every exception and
empty/malformed Bedrock response therefore becomes ``None``; the alert must
still be delivered even if Bedrock is unavailable.
"""
import logging
import os
from typing import Any

from config import env
from guard import extract

logger = logging.getLogger(__name__)

DEFAULT_MODEL_ID = "us.amazon.nova-lite-v1:0"
TEMPERATURE = 0.3
MAX_TOKENS = 300

_SYSTEM_PROMPTS = {
    "hi": (
        "Rewrite this farmer alert in simple, warm, spoken Hindi a village farmer "
        "understands. Keep every number and time exactly as written. Do not add any "
        "new number, time, chemical or advice. Output only the rewritten message."
    ),
    "en": (
        "Rewrite this farmer alert in simple, warm, spoken English a village farmer "
        "understands. Keep every number and time exactly as written. Do not add any "
        "new number, time, chemical or advice. Output only the rewritten message."
    ),
}


def _default_client():
    import boto3  # Lambda runtime provides boto3

    return boto3.client("bedrock-runtime", region_name=os.environ.get("BEDROCK_REGION", "us-east-1"))


def _forced_bad_rewrite(template: str, lang: str) -> str:
    """Append a clearly invented number for the guard demo."""
    allowed = extract(template)
    for candidate in ("10", "999", "987654"):
        if candidate not in allowed:
            if lang == "en":
                return template + f"\nApply {candidate}% more water if needed."
            return template + f"\n{candidate}% à¤œà¥à¤¯à¤¾à¤¦à¤¾ à¤ªà¤¾à¤¨à¥€ à¤¡à¤¾à¤²à¥‡à¤‚à¥¤"
    return template + "\n987654% extra."


def rewrite_alert(
    template: str,
    lang: str = "hi",
    *,
    client: Any | None = None,
    model_id: str | None = None,
    force_bad_rewrite: bool | None = None,
) -> str | None:
    """Return a Bedrock rewrite, or None when Bedrock must be skipped/fallback."""
    if not isinstance(template, str) or not template.strip():
        return None

    language = "en" if lang == "en" else "hi"

    if force_bad_rewrite is None:
        from config import env_flag

        force_bad_rewrite = env_flag("FORCE_BAD_REWRITE")
    if force_bad_rewrite:
        return _forced_bad_rewrite(template, language)

    chosen_model = model_id or env("BEDROCK_MODEL_ID", DEFAULT_MODEL_ID)
    try:
        runtime = client or _default_client()
        response = runtime.converse(
            modelId=chosen_model,
            messages=[{"role": "user", "content": [{"text": template}]}],
            system=[{"text": _SYSTEM_PROMPTS[language]}],
            inferenceConfig={"temperature": TEMPERATURE, "maxTokens": MAX_TOKENS},
        )
        content = response["output"]["message"]["content"]
        text = content[0]["text"].strip()
        if not text:
            logger.warning("Bedrock returned an empty rewrite; using template")
            return None
        return text
    except Exception as exc:  # noqa: BLE001 - fallback must cover every Bedrock failure
        error = getattr(exc, "response", None)
        error = error.get("Error", {}) if isinstance(error, dict) else {}
        logger.warning(
            "Bedrock rewrite failed; using template: %s code=%s message=%s",
            type(exc).__name__,
            error.get("Code"),
            error.get("Message"),
        )
        return None
