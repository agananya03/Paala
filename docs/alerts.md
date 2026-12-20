# Paala — Alerts & AI Notes (P4)

## Pipeline

Step Functions calls `Notify` with `{ "model": <model output>, "field": <field record> }` only
for live, non-stale `MEDIUM`/`HIGH` runs.

1. **Templates** (`alerts/functions/notify/templates.py`) render fixed Hindi/English messages
   for HIGH/MEDIUM and `IRRIGATE_LIGHT` / `IRRIGATE_LIGHT_POWER_CONFLICT`. Every number comes
   from `model.facts`.
2. **Bedrock rewrite** (`bedrock.py`) asks Converse for simple spoken text, temperature 0.3,
   max 300 tokens. Any error/empty output returns `None` and the template is used.
   `FORCE_BAD_REWRITE=1` injects an invented percentage for the guard demo.
3. **Number guard** (`guard.py`) normalises Devanagari digits, Unicode minus, times
   (`5:00`/`5 बजे` → `05:00`) and decimals, then rejects extra numbers, missing required facts
   (`minCanopy`, `coldestHour`, `latestStart`) or rewrites ≥ 2× template length.
4. **Dedupe** (`dedupe.py`) claims `paala-alerts` with `attribute_not_exists(alertKey)` where
   `alertKey = night#<night>#<level>` before Bedrock/Polly/delivery, so a duplicate HIGH skips
   side effects. MEDIUM then HIGH on the same night sends twice.
5. **Audio** (`polly.py`) synthesises Kajal neural `hi-IN` MP3 with Aditi standard fallback,
   uploads to `AUDIO_BUCKET` at `audio/<night>/<fieldId>_<level>_<lang>.mp3`; failure degrades
   to text-only alert.
6. **Delivery** — Telegram `sendMessage` then `sendAudio` (`telegram.py`; token from SSM
   `/paala/telegram/token`), SNS email (`sns.py`) when field has email and topic ARN.
7. **Phone call** — if the field has `phone` and `callOptIn: true`, Notify hands the guarded
   `textFinal` to the Voice Lambda asynchronously (`channels.call`: `sent` = handed off). See
   "Phone calls" below.
8. **Payload** matches `contracts/alert_payload.schema.json`; `sentAt` is IST +05:30.

## Telegram webhook

`alerts/functions/telegram_webhook/handler.py` handles `POST /telegram/webhook` (P2 routing):
- requires `X-Telegram-Bot-Api-Secret-Token` matching SSM
  `/paala/telegram/webhook_secret` (override via `TELEGRAM_WEBHOOK_SECRET_PARAM`);
- `/start f_xxx` looks up `paala-fields`, stores numeric `telegramChatId`, replies in field
  language (`आपका खेत जुड़ गया ✅` / `Your field is linked ✅`);
- invalid secret → 401; database/token failures → 500; never logs token or secret.

## Morning-after check-in (field-level labels)

Farmers act as the sensors: each morning Paala asks linked farmers about the night before.
Code lives in `alerts/functions/telegram_webhook/` so the sender and the webhook share one copy
of the wording (`checkin.py`).

1. **Sender** (`checkin_send.py`, `CheckinSendFn`, 08:00 IST schedule, disabled with the others):
   scans linked fields, finds last night's alert level (`night#<night>#HIGH|MEDIUM`), asks
   `checkin.should_ask(field, alertLevel, night)` whether to ask, claims
   `paala-alerts` item `checkin#<night>` with `attribute_not_exists(alertKey)` (never asks twice),
   then sends question 1 with tap-to-answer buttons.
2. **Questions** (Hindi/English, buttons only, no typing):
   frost seen? `yes | no | unsure` → what did you do? `irrigated | sprayed | smoke | nothing` →
   damage on flowers/pods? `none | mild | severe`. The webhook edits the same message to show the
   next question.
3. **Closing:** thanks, an optional request for 1–3 photos; for `severe` damage, a note to keep
   photos and inform the patwari/tehsil, and that Paala photos are not an insurance or
   compensation claim. Everyone gets the same thanks whatever they answer (reward taking part,
   never the answer).
4. **Photos:** the webhook stores only Telegram `file_id`s (largest size, max 3) on the open
   check-in from the last two nights; images are not downloaded.

Callback data: `ci|<fieldId>|<yyyymmdd>|<step>|<answer>` (≤ 64 bytes). A tap is accepted only
from the chat linked to that field and only for the current step (older buttons answer
"expired").

Stored item (`paala-alerts`, SK `checkin#<night>`):

```json
{"fieldId": "f_7Kx2ab", "alertKey": "checkin#2026-01-24", "kind": "checkin",
 "night": "2026-01-24", "lang": "hi", "alertLevel": "HIGH",
 "step": "done", "answers": {"frost": "yes", "action": "irrigated", "damage": "mild"},
 "photoFileIds": ["AgAC..."], "askedAt": "2026-01-25T08:00:04+05:30",
 "answeredAt": "2026-01-25T08:03:41+05:30"}
```

`step` is `frost | action | damage | photo | done | send_failed`. Pair `answers.frost` with the
model output for the same field and night to get labelled nights: `model/tools/checkin_feedback.py`
does this (reliability, irrigated vs nothing, and a per-field offset the model can use; see
`docs/model.md` §7b).

The Telegram webhook must receive `callback_query` updates (the default `allowed_updates`
includes them).

## Phone calls (Twilio, for basic phones)

Code: `alerts/functions/voice/` (`VoiceFn`). Telegram needs a smartphone; a call reaches the
father's basic phone. Only fields with a phone number and `callOptIn: true` are called.

- **Evening alert call** (from Notify, MEDIUM/HIGH only): Polly `hi-IN`/`en-IN` reads the same
  guarded `textFinal` as Telegram, then: `1` hear again, `2` "I will irrigate" (stored as
  `callAck` on the alert item), `9` stop Paala's calls (sets `callOptIn` false).
- **Morning check-in call** (from CheckinSend): fields with calls but no Telegram get the same
  three questions as key presses (frost 1/2/3, action 1–4, damage 1/2/3), saved in the same
  `checkin#<night>` item with `channel: call`. The History tab and the feedback tool read them
  like Telegram answers. A wrong key repeats the question.
- **Test call** (`POST /fields/{id}/test-call`, "Call me now" in Settings): a short sample
  message, max 3 per field per day.

Key presses come back to `POST /voice/alert` and `POST /voice/checkin`; every request must carry
a valid `X-Twilio-Signature` (HMAC-SHA1 over `VOICE_WEBHOOK_BASE` + path + query + sorted form
fields, checked against Twilio's documented example in the tests), otherwise 403.

**Trial account limits (demo only):** calls only reach numbers verified in the Twilio console
(error 21219 otherwise, shown in Settings as "not yet allowed"), the caller ID is a non-Indian
Twilio number, Twilio plays a short trial notice before the message, and the trial lasts 30 days.
A real rollout needs an Indian provider with business KYC. AWS End User Messaging lists India
voice as not supported, and Amazon Connect has no Indian region and blocks outbound calls by default.

Setup (once): create the trial, verify your phone, buy/claim a Twilio number, then
`aws ssm put-parameter` for `/paala/twilio/account_sid` (String), `/paala/twilio/auth_token`
(SecureString) and `/paala/twilio/from_number` (String, E.164). Without them every call returns
`no_credentials` and alerts still go out on Telegram and email.

## Environment variables / IAM expected from P2

- `FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE` (globals)
- `AUDIO_BUCKET`, `ALERT_EMAIL_TOPIC_ARN`
- `BEDROCK_MODEL_ID`, `POLLY_VOICE_ID`
- SSM `/paala/telegram/token`, `/paala/telegram/webhook_secret` (WithDecryption)
- SSM `/paala/twilio/account_sid`, `/paala/twilio/auth_token`, `/paala/twilio/from_number`
- `VOICE_FUNCTION` on Notify, CheckinSend and the API (all three may invoke `VoiceFn`);
  `VOICE_WEBHOOK_BASE` on `VoiceFn` (the public API URL Twilio posts to)
- Notify IAM: Bedrock Converse/InvokeModel, Polly SynthesizeSpeech, S3 PutObject,
  SNS Publish, DynamoDB alerts Put/Get/Update, SSM GetParameter, CloudWatch PutMetricData
- Webhook IAM: DynamoDB fields Get/Update/Query (`byChat`), alerts Get/Put (check-in items), SSM GetParameter
- Check-in sender IAM: DynamoDB fields Scan, alerts Get/Put, SSM GetParameter, Lambda Invoke (Voice)
- Voice IAM: DynamoDB fields Get/Update, alerts Get/Put/Update, SSM GetParameter (`paala/twilio/*`)

## Local verification

```bash
py -m pytest alerts/tests -q
```

Tests use in-memory fakes and mocked HTTP/AWS clients; no credentials required. Real
Bedrock/Polly/Telegram/SNS checks happen after P2 wires env/IAM/SSM and the webhook route.
