import pytest

from sns import SnsError, send_email


class FakeSNS:
    def __init__(self, error=None):
        self.error = error
        self.calls = []

    def publish(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return {"MessageId": "1"}


def test_publish_when_email_and_topic_present():
    client = FakeSNS()
    status = send_email("farmer@example.com", "पाला चेतावनी", sns_client=client, topic_arn="arn:topic")
    assert status == "sent"
    assert client.calls[0]["TopicArn"] == "arn:topic"
    assert client.calls[0]["Message"] == "पाला चेतावनी"
    assert client.calls[0]["Subject"] == "Paala frost alert"


def test_skips_without_email_or_topic():
    client = FakeSNS()
    assert send_email(None, "text", sns_client=client, topic_arn="arn:topic") == "skipped"
    assert send_email("a@b", "text", sns_client=client, topic_arn=None) == "skipped"
    assert client.calls == []


def test_publish_error_raises_sns_error():
    with pytest.raises(SnsError):
        send_email("a@b", "text", sns_client=FakeSNS(error=RuntimeError("down")), topic_arn="arn:topic")
