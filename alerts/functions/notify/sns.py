"""SNS email delivery adapter (P4)."""
import logging
from typing import Any

from config import env

logger = logging.getLogger(__name__)

DEFAULT_SUBJECT = "Paala frost alert"


class SnsError(RuntimeError):
    """Raised when publishing an email alert fails."""


def _default_client():
    import boto3

    return boto3.client("sns")


def send_email(
    email: str | None,
    text: str,
    *,
    subject: str = DEFAULT_SUBJECT,
    sns_client: Any | None = None,
    topic_arn: str | None = None,
) -> str:
    """Publish alert text as email. Returns ``sent`` or ``skipped``; raises SnsError."""
    if not email:
        return "skipped"
    arn = topic_arn or env("ALERT_EMAIL_TOPIC_ARN")
    if not arn:
        return "skipped"
    if not isinstance(text, str) or not text.strip():
        raise SnsError("email alert text is empty")
    try:
        client = sns_client or _default_client()
        client.publish(TopicArn=arn, Subject=subject[:100], Message=text)
    except Exception as exc:  # noqa: BLE001
        raise SnsError("SNS publish failed") from exc
    logger.info("Alert email published to SNS")
    return "sent"
