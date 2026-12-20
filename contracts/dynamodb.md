# Contract: DynamoDB tables

Owner: P2. Frozen Thu 10 PM; changes need a PR approved by 2 people.

All tables use `PAY_PER_REQUEST` billing. Resource names are prefixed `paala-`. JSON keys are camelCase.

## Account ownership

The API assigns `ownerId` from the Cognito access token subject verified by API Gateway.
The fields table has a sparse `byOwner` index keyed by `ownerId` with `name` and `createdAt`
projected alongside the primary key. Existing unowned fields require verified migration.
Do not assign them to the first account presenting a field ID. The optional `telegramCode`
is consumed atomically when the first Telegram chat links to a field.

Replay runs retain their initiating `ownerId` during both success and failure updates.
Live run reads check ownership against the field. Ownerless replays are private and unavailable.

## Tables

| Table | Keys | Attributes | Notes |
| --- | --- | --- | --- |
| `paala-fields` | PK `fieldId` | name, lat, lon, crop, sowingDate, powerStart, powerEnd, lang, email, phone?, callOptIn?, telegramChatId, createdAt, active, frostOffsetC?, frostOffsetSdC?, frostOffsetNights? | GSI `byChat` on `telegramChatId` |
| `paala-runs` | PK `fieldId`, SK `runKey` | runId, mode, night, level, risk, status, output (JSON, ~6 KB), ttl | GSI `byRunId` on `runId`. Live runs expire after 14 days (TTL attribute `ttl`) |
| `paala-alerts` | PK `fieldId`, SK `alertKey` | alert payload (see `alert_payload.schema.json`); morning check-in items (`kind = checkin`) | Dedupe: one alert per field per night per level; one check-in per field per night |

## Key formats

- `fieldId`: `f_` + 6-char nanoid, e.g. `f_7Kx2ab`
- `paala-runs` `runKey`:
  - live: `live#2026-12-17T16:30`
  - replay: `replay#2026-01-25#r_ab12`
- `paala-alerts` `alertKey`: `night#2026-12-17#HIGH`; morning check-in: `checkin#2026-12-17`

## Attribute details

### paala-fields

| Attribute | Type | Example |
| --- | --- | --- |
| fieldId | S (PK) | `f_7Kx2ab` |
| name | S | `Rameshwar's field` |
| lat, lon | N | 27.99, 74.95 |
| crop | S | `mustard` / `potato` / `chickpea` / `wheat` |
| sowingDate | S (ISO date) | `2025-11-05` |
| powerStart, powerEnd | S (HH:MM) | `18:00`, `23:00` |
| lang | S | `hi` / `en` |
| email | S (optional) | |
| phone | S (optional, E.164) | `+919876543210`: number for phone-call alerts. Set at setup or with `PATCH /fields/{fieldId}` |
| callOptIn | BOOL (optional) | true only when the farmer agreed to calls; never true without `phone` |
| telegramChatId | N or S (set by /start webhook) | |
| createdAt | S (ISO-8601 +05:30) | |
| active | BOOL | true |
| frostOffsetC | N (optional) | `-1.4`: this field's own canopy offset in °C, learned from check-in replies by `model/tools/checkin_feedback.py`; the model adds it. Negative = colder than forecast |
| frostOffsetSdC | N (optional) | `0.5`: its uncertainty; required with frostOffsetC, else both are ignored |
| frostOffsetNights | N (optional) | `12`: judged nights it rests on (written only at ≥ 8) |

The three offset attributes are written by an operator (or a later job) from the tool's `checkin_offsets.json`. The API does not return them; `list_fields` passes them to the model with the rest of the record.

### paala-runs

| Attribute | Type | Notes |
| --- | --- | --- |
| fieldId | S (PK) | |
| runKey | S (SK) | see formats above |
| runId | S | e.g. `r_20261217T1630_f_7Kx2`, GSI `byRunId` partition key |
| mode | S | `live` / `replay` |
| night | S (ISO date) | |
| level | S | `NONE` / `LOW` / `MEDIUM` / `HIGH` |
| risk | N | |
| status | S | `RUNNING` / `SUCCEEDED` / `FAILED` |
| output | S (JSON string) | full model output, ~6 KB |
| observed | S (JSON string, optional) | replay only |
| error | S (optional) | set by RecordFailure |
| ttl | N (epoch seconds) | live runs: now + 14 days. Replay runs: no ttl |

### paala-alerts

| Attribute | Type | Notes |
| --- | --- | --- |
| fieldId | S (PK) | |
| alertKey | S (SK) | `night#{night}#{level}` |
| (payload) | | alertId, level, lang, textTemplate, textFinal, guard, audioS3Key, channels, sentAt |

Check-in items (`alertKey = checkin#<night>`, written by the Telegram check-in, `docs/alerts.md`): kind `checkin`, night, lang, alertLevel (the night's alert level or null), step (`frost` / `action` / `damage` / `photo` / `done` / `send_failed`), answers (`frost`: yes / no / unsure, `action`: irrigated / sprayed / smoke / nothing, `damage`: none / mild / severe), photoFileIds (Telegram file ids, max 3), askedAt, answeredAt, channel? (`call` when asked by phone; answers then come from key presses, same words).

Alert items may also carry `callAck = will_irrigate` and `callAckAt` (farmer pressed 2 on the evening call).
Test-call items (`alertKey = testcall#<IST date>#<1..3>`, kind `testcall`, at): one per "Call me now", at most 3 a day.

## Dedupe rule

Notify writes to `paala-alerts` with a conditional put (`attribute_not_exists(alertKey)`).
MEDIUM then HIGH on the same night sends twice. A second HIGH on the same night is skipped.

## GSIs

| Table | Index | Partition key | Projection |
| --- | --- | --- | --- |
| paala-fields | `byChat` | telegramChatId | ALL |
| paala-runs | `byRunId` | runId | ALL |

## Env vars

`FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE` are set on all Lambdas by P2.
