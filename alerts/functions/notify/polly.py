"""Polly MP3 synthesis and S3 upload (P4)."""
import logging
from dataclasses import dataclass
from typing import Any, Mapping

from config import env

logger = logging.getLogger(__name__)

MAX_TEXT_CHARS = 1500
LANGUAGE_CODES = {"hi": "hi-IN", "en": "en-IN"}
DEFAULT_VOICES = (("Kajal", "neural"), ("Aditi", "standard"))


class PollyError(RuntimeError):
    """Raised when audio generation/upload fails; the handler degrades to text."""


@dataclass(frozen=True)
class PollyAudio:
    s3_key: str
    audio_bytes: bytes


def _default_clients():
    import boto3

    return boto3.client("polly"), boto3.client("s3")


def _voice_candidates(voice_id: str | None) -> list[tuple[str, str]]:
    if not voice_id or voice_id == "Kajal":
        return list(DEFAULT_VOICES)
    if voice_id == "Aditi":
        return [("Aditi", "standard")]
    return [(voice_id, "neural"), ("Aditi", "standard")]


def audio_key(night: str, field_id: str, level: str, lang: str) -> str:
    return f"audio/{night}/{field_id}_{level}_{lang}.mp3"


def synthesize_audio(
    text: str,
    night: str,
    field_id: str,
    level: str,
    lang: str,
    *,
    polly_client: Any | None = None,
    s3_client: Any | None = None,
    bucket: str | None = None,
    voice_id: str | None = None,
) -> PollyAudio:
    """Synthesize ``text`` with Polly, upload MP3 to S3 and return key + bytes."""
    if not isinstance(text, str) or not text.strip():
        raise PollyError("alert text is empty")
    if len(text) > MAX_TEXT_CHARS:
        raise PollyError(f"alert text exceeds {MAX_TEXT_CHARS} characters")

    language = lang if lang in LANGUAGE_CODES else "hi"
    language_code = LANGUAGE_CODES[language]
    selected_voice = voice_id or env("POLLY_VOICE_ID")
    target_bucket = bucket or env("AUDIO_BUCKET")
    if not target_bucket:
        raise PollyError("AUDIO_BUCKET is not configured")

    polly, s3 = (polly_client, s3_client)
    if polly is None or s3 is None:
        default_polly, default_s3 = _default_clients()
        polly = polly or default_polly
        s3 = s3 or default_s3

    audio_bytes: bytes | None = None
    last_error: Exception | None = None
    for voice, engine in _voice_candidates(selected_voice):
        try:
            response = polly.synthesize_speech(
                Text=text,
                VoiceId=voice,
                Engine=engine,
                LanguageCode=language_code,
                OutputFormat="mp3",
            )
            stream = response.get("AudioStream")
            data = stream.read() if stream is not None else b""
            if not data:
                raise PollyError("Polly returned empty audio")
            audio_bytes = data
            break
        except Exception as exc:  # noqa: BLE001 - try the fallback voice
            last_error = exc
            logger.warning("Polly voice %s/%s failed: %s", voice, engine, type(exc).__name__)

    if audio_bytes is None:
        raise PollyError("Polly synthesis failed for all voices") from last_error

    key = audio_key(night, field_id, level, language)
    try:
        s3.put_object(
            Bucket=target_bucket,
            Key=key,
            Body=audio_bytes,
            ContentType="audio/mpeg",
        )
    except Exception as exc:  # noqa: BLE001
        raise PollyError("S3 upload failed") from exc
    return PollyAudio(s3_key=key, audio_bytes=audio_bytes)
