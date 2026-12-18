from bedrock import rewrite_alert


class FakeBedrock:
    def __init__(self, response=None, error=None):
        self.response = response
        self.error = error
        self.calls = []

    def converse(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        if self.response is not None:
            return self.response
        return {"output": {"message": {"content": [{"text": "सरल संदेश -0.9°C, 05:00, 22:00, 77%"}]}}}


def test_converse_request_shape_and_response():
    client = FakeBedrock()
    result = rewrite_alert("template text", "hi", client=client, model_id="test-model")
    assert result is not None and "-0.9" in result
    (call,) = client.calls
    assert call["modelId"] == "test-model"
    assert call["messages"] == [{"role": "user", "content": [{"text": "template text"}]}]
    assert call["inferenceConfig"] == {"temperature": 0.3, "maxTokens": 300}
    assert "Hindi" in call["system"][0]["text"]


def test_english_prompt_is_selected():
    client = FakeBedrock()
    rewrite_alert("template", "en", client=client, model_id="m")
    assert "English" in client.calls[0]["system"][0]["text"]


def test_errors_and_empty_response_return_none():
    assert rewrite_alert("t", client=FakeBedrock(error=RuntimeError("down")), model_id="m") is None
    empty = {"output": {"message": {"content": [{"text": "   "}]}}}
    assert rewrite_alert("t", client=FakeBedrock(response=empty), model_id="m") is None
    assert rewrite_alert("", client=FakeBedrock(), model_id="m") is None


def test_forced_bad_rewrite_adds_invented_number():
    result = rewrite_alert(
        "तापमान -0.9°C, समय 05:00 और 22:00, संभावना 77%।",
        "hi",
        client=FakeBedrock(error=AssertionError("client must not be called")),
        force_bad_rewrite=True,
    )
    assert result is not None
    assert any(tok not in {"-0.9", "05:00", "22:00", "77"} for tok in ("10", "999", "987654") if tok in result)
