import io

import pytest

from polly import PollyAudio, PollyError, audio_key, synthesize_audio

TEXT = "पाला चेतावनी -0.9°C 05:00 22:00 77%"


class FakePolly:
    def __init__(self, fail_voices=()):
        self.fail_voices = set(fail_voices)
        self.calls = []

    def synthesize_speech(self, **kwargs):
        self.calls.append(kwargs)
        if kwargs["VoiceId"] in self.fail_voices:
            raise RuntimeError("voice unavailable")
        return {"AudioStream": io.BytesIO(b"mp3-bytes")}


class FakeS3:
    def __init__(self, error=None):
        self.error = error
        self.objects = {}

    def put_object(self, **kwargs):
        if self.error:
            raise self.error
        self.objects[(kwargs["Bucket"], kwargs["Key"])] = kwargs


def test_synthesize_uploads_mp3_at_expected_key():
    polly, s3 = FakePolly(), FakeS3()
    result = synthesize_audio(TEXT, "2026-12-17", "f_7Kx2ab", "HIGH", "hi", polly_client=polly, s3_client=s3, bucket="bucket")
    assert isinstance(result, PollyAudio)
    assert result.s3_key == "audio/2026-12-17/f_7Kx2ab_HIGH_hi.mp3"
    assert result.audio_bytes == b"mp3-bytes"
    call = polly.calls[0]
    assert call["VoiceId"] == "Kajal" and call["Engine"] == "neural"
    assert call["LanguageCode"] == "hi-IN" and call["OutputFormat"] == "mp3"
    stored = s3.objects[("bucket", result.s3_key)]
    assert stored["ContentType"] == "audio/mpeg" and stored["Body"] == b"mp3-bytes"


def test_falls_back_to_aditi_standard_when_kajal_fails():
    polly, s3 = FakePolly(fail_voices={"Kajal"}), FakeS3()
    result = synthesize_audio(TEXT, "2026-12-17", "f_7Kx2ab", "HIGH", "hi", polly_client=polly, s3_client=s3, bucket="b")
    assert result.s3_key.endswith(".mp3")
    assert [(c["VoiceId"], c["Engine"]) for c in polly.calls] == [("Kajal", "neural"), ("Aditi", "standard")]


def test_all_voices_and_s3_failure_raise_polly_error():
    polly, s3 = FakePolly(fail_voices={"Kajal", "Aditi"}), FakeS3()
    with pytest.raises(PollyError):
        synthesize_audio(TEXT, "2026-12-17", "f_7Kx2ab", "HIGH", "hi", polly_client=polly, s3_client=s3, bucket="b")
    polly2, s3_fail = FakePolly(), FakeS3(error=RuntimeError("s3 down"))
    with pytest.raises(PollyError, match="S3 upload"):
        synthesize_audio(TEXT, "2026-12-17", "f_7Kx2ab", "HIGH", "hi", polly_client=polly2, s3_client=s3_fail, bucket="b")


def test_long_or_empty_text_rejected_without_aws():
    with pytest.raises(PollyError, match="exceeds"):
        synthesize_audio("x" * 1501, "2026-12-17", "f_7Kx2ab", "HIGH", "hi", polly_client=FakePolly(), s3_client=FakeS3(), bucket="b")
    with pytest.raises(PollyError, match="empty"):
        synthesize_audio("  ", "2026-12-17", "f_7Kx2ab", "HIGH", "hi", polly_client=FakePolly(), s3_client=FakeS3(), bucket="b")


def test_audio_key_format():
    assert audio_key("2026-12-17", "f_7Kx2ab", "HIGH", "hi") == "audio/2026-12-17/f_7Kx2ab_HIGH_hi.mp3"
