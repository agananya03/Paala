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
7. **Payload** matches `contracts/alert_payload.schema.json`; `sentAt` is IST +05:30.

## Telegram webhook

`alerts/functions/telegram_webhook/handler.py` handles `POST /telegram/webhook` (P2 routing):
- requires `X-Telegram-Bot-Api-Secret-Token` matching SSM
  `/paala/telegram/webhook_secret` (override via `TELEGRAM_WEBHOOK_SECRET_PARAM`);
- `/start f_xxx` looks up `paala-fields`, stores numeric `telegramChatId`, replies in field
  language (`आपका खेत जुड़ गया ✅` / `Your field is linked ✅`);
- invalid secret → 401; database/token failures → 500; never logs token or secret.

## Environment variables / IAM expected from P2

- `FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE` (globals)
- `AUDIO_BUCKET`, `ALERT_EMAIL_TOPIC_ARN`
- `BEDROCK_MODEL_ID`, `POLLY_VOICE_ID`
- SSM `/paala/telegram/token`, `/paala/telegram/webhook_secret` (WithDecryption)
- Notify IAM: Bedrock Converse/InvokeModel, Polly SynthesizeSpeech, S3 PutObject,
  SNS Publish, DynamoDB alerts Put/Get/Update, SSM GetParameter, CloudWatch PutMetricData
- Webhook IAM: DynamoDB fields Get/Update, SSM GetParameter

## Local verification

```bash
py -m pytest alerts/tests -q
```

Tests use in-memory fakes and mocked HTTP/AWS clients; no credentials required. Real
Bedrock/Polly/Telegram/SNS checks happen after P2 wires env/IAM/SSM and the webhook route.
