"""What Paala says on a phone call, and what each key press means (TwiML, Hindi/English).

Evening alert: the guarded alert text (same numbers as Telegram), then
  1 = hear it again, 2 = "I will irrigate", 9 = stop Paala's calls.
Morning check-in: the same three questions as Telegram, answered with keys, saved in the
same paala-alerts item (checkin#<night>) so the History tab and feedback tool see them.
"""
from urllib.parse import urlencode
from xml.sax.saxutils import escape

VOICE = {"hi": ("hi-IN", "Polly.Aditi"), "en": ("en-IN", "Polly.Aditi")}

TEXT = {
    "hi": {
        "hello": "नमस्ते, यह पाला है।",
        "alert_menu": "दोबारा सुनने के लिए 1 दबाएँ। अगर आप सिंचाई करेंगे तो 2 दबाएँ। पाला की कॉल बंद करने के लिए 9 दबाएँ।",
        "ack_irrigate": "धन्यवाद। बताए समय से पहले हल्की सिंचाई शुरू करें।",
        "stopped": "ठीक है, अब पाला आपको कॉल नहीं करेगा। आप सेटिंग में इसे फिर से चालू कर सकते हैं।",
        "bye": "धन्यवाद। नमस्ते।",
        "no_input": "कोई बटन नहीं दबाया गया। नमस्ते।",
        "invalid": "यह विकल्प नहीं है।",
        "q_frost": "कल रात आपके खेत में पाला दिखा? हाँ के लिए 1, नहीं के लिए 2, पक्का नहीं तो 3 दबाएँ।",
        "q_action": "कल रात आपने क्या किया? सिंचाई के लिए 1, छिड़काव के लिए 2, धुआँ के लिए 3, कुछ नहीं तो 4 दबाएँ।",
        "q_damage": "फसल को नुकसान हुआ? नहीं के लिए 1, थोड़ा के लिए 2, भारी नुकसान के लिए 3 दबाएँ।",
        "thanks": "धन्यवाद। आपके जवाब से पाला आपके खेत के लिए बेहतर बनता है।",
        "test": "नमस्ते, यह पाला की टेस्ट कॉल है। पाले का खतरा होने पर शाम को हम आपको इसी तरह कॉल करेंगे।",
        "missing": "माफ़ कीजिए, यह जानकारी अब उपलब्ध नहीं है। नमस्ते।",
    },
    "en": {
        "hello": "Hello, this is Paala.",
        "alert_menu": "Press 1 to hear this again. Press 2 if you will irrigate. Press 9 to stop calls from Paala.",
        "ack_irrigate": "Thank you. Start light irrigation before the time given.",
        "stopped": "Okay, Paala will not call you again. You can turn calls back on in Settings.",
        "bye": "Thank you. Goodbye.",
        "no_input": "No key was pressed. Goodbye.",
        "invalid": "That is not an option.",
        "q_frost": "Did you see frost in your field last night? Press 1 for yes, 2 for no, 3 if you are not sure.",
        "q_action": "What did you do last night? Press 1 for irrigation, 2 for spraying, 3 for smoke, 4 for nothing.",
        "q_damage": "Was the crop damaged? Press 1 for no, 2 for some damage, 3 for heavy damage.",
        "thanks": "Thank you. Your answers make Paala better for your field.",
        "test": "Hello, this is a test call from Paala. When frost is likely, we will call you like this in the evening.",
        "missing": "Sorry, this information is no longer available. Goodbye.",
    },
}

# Same answer words as the Telegram check-in (telegram_webhook/checkin.py ANSWERS).
CHECKIN_KEYS = {
    "frost": {"1": "yes", "2": "no", "3": "unsure"},
    "action": {"1": "irrigated", "2": "sprayed", "3": "smoke", "4": "nothing"},
    "damage": {"1": "none", "2": "mild", "3": "severe"},
}
NEXT_STEP = {"frost": "action", "action": "damage", "damage": "done"}


def lang_of(value: str | None) -> str:
    return "en" if value == "en" else "hi"


def t(lang: str, key: str) -> str:
    return TEXT[lang_of(lang)][key]


def say(text: str, lang: str) -> str:
    code, voice = VOICE[lang_of(lang)]
    return f'<Say language="{code}" voice="{voice}">{escape(text)}</Say>'


def action_url(base: str, kind: str, **params: str) -> str:
    return f"{base.rstrip('/')}/voice/{kind}?{urlencode(params)}"


def gather(inner: str, url: str, digits: int = 1) -> str:
    # escape() the URL: "&" in a query string must be "&amp;" inside an XML attribute.
    return f'<Gather input="dtmf" numDigits="{digits}" timeout="8" action="{escape(url)}" method="POST">{inner}</Gather>'


def response(*parts: str) -> str:
    return '<?xml version="1.0" encoding="UTF-8"?><Response>' + "".join(parts) + "</Response>"


def alert_twiml(text: str, lang: str, base: str, field_id: str, night: str, level: str) -> str:
    url = action_url(base, "alert", f=field_id, n=night, l=level)
    menu = gather(say(text, lang) + say(t(lang, "alert_menu"), lang), url)
    return response(say(t(lang, "hello"), lang), menu, say(t(lang, "no_input"), lang))


def alert_reply(digits: str, text: str | None, lang: str, base: str, field_id: str, night: str, level: str) -> tuple[str, str | None]:
    """TwiML for a key pressed during the alert call, and what to record ("ack" / "stop" / None)."""
    if digits == "1" and text:
        return alert_twiml(text, lang, base, field_id, night, level), None
    if digits == "2":
        return response(say(t(lang, "ack_irrigate"), lang), say(t(lang, "bye"), lang)), "ack"
    if digits == "9":
        return response(say(t(lang, "stopped"), lang)), "stop"
    if not text:
        return response(say(t(lang, "missing"), lang)), None
    url = action_url(base, "alert", f=field_id, n=night, l=level)
    return response(say(t(lang, "invalid"), lang), gather(say(t(lang, "alert_menu"), lang), url), say(t(lang, "bye"), lang)), None


def question_twiml(step: str, lang: str, base: str, field_id: str, night: str, prefix: str = "") -> str:
    url = action_url(base, "checkin", f=field_id, n=night, s=step)
    lead = say(prefix, lang) if prefix else ""
    return response(lead, gather(say(t(lang, f"q_{step}"), lang), url), say(t(lang, "no_input"), lang))


def checkin_twiml(lang: str, base: str, field_id: str, night: str) -> str:
    return question_twiml("frost", lang, base, field_id, night, prefix=t(lang, "hello"))


def checkin_reply(step: str, digits: str, lang: str, base: str, field_id: str, night: str) -> tuple[str, str | None]:
    """TwiML after a check-in key press, and the answer word to save (None = ask again)."""
    answer = CHECKIN_KEYS.get(step, {}).get(digits)
    if answer is None:
        return question_twiml(step, lang, base, field_id, night, prefix=t(lang, "invalid")), None
    nxt = NEXT_STEP[step]
    if nxt == "done":
        return response(say(t(lang, "thanks"), lang)), answer
    return question_twiml(nxt, lang, base, field_id, night), answer


def test_twiml(lang: str) -> str:
    return response(say(t(lang, "test"), lang), say(t(lang, "bye"), lang))
