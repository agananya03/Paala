# Paala — Implementation Plan & Work Split

Dec 17, 2026 · @parvati

Four people build Paala in parallel from Thursday 10 PM: everyone agrees the interfaces together from 8–10 PM, then works only in their own folder against saved data until fixed checkpoints on Friday and Saturday.

## How to use this doc

- Everyone reads Phase 0 tonight. Phase 0 is done together, Thu 8–10 PM. After that, nobody waits for anyone until a checkpoint.
- Items marked **VERIFY** are facts not yet tested (API field names, model availability). Each is a 2–5 minute check with an owner and a fallback.
- Each person owns their folder, commits, writeup section and video segment, so individual work is visible to the fast-track selectors.
- Hand your section of this doc (plus Phase 0) to your coding agent. Tell it: do not change anything in `contracts/`; if something seems wrong, stop and report it.

## Summary: person × phase

| Phase (IST) | P1 — Data & model | P2 — Orchestration | P3 — Full-stack app | P4 — Alerts & AI |
| --- | --- | --- | --- | --- |
| Thu 8–10 PM · Phase 0 (together) | Pull fixtures; ingest + model-output schemas | AWS setup, repo, SAM skeleton; DynamoDB + Step Functions shapes | API contract (OpenAPI), wireframes | Alert schema, Telegram bot, verify Bedrock + Polly |
| Thu 10 PM–2 AM | canopy.py + tests; ingest normaliser on fixtures | SAM deploy: tables, stub Lambdas, state machine skeleton | Next.js scaffold + onboarding form (mock); API Lambda with POST /fields | Hindi/English templates + number guard + tests |
| Fri 8 AM–1 PM | stage.py, risk.py, action.py, run.py | list\_fields + persist; Map, retries and catch with stubs | Tonight card + chart; GET /fields/{id} and /tonight | Polly → S3, Telegram sendAudio, /start webhook |
| **C1 · Fri 1 PM** | Each module passes its own tests on fixtures |  |  |  |
| Fri 2–6 PM | Ensemble probability, stale flag; ingest replay path (historical forecast + ERA5) | Schedules (disabled), dashboard draft, IAM per function | POST /replay + GET /runs; replay page; Hindi/English | Bedrock rewrite + guard fallback, SNS email, dedupe |
| Fri 7–11 PM | Package ingest + model Lambdas; hand to P2 | Wire real Lambdas into the state machine | Deploy API; point UI at it | notify in pipeline; webhook live |
| **C2 · Fri 9 PM** | E2E on fixtures in AWS: fixture → model → DynamoDB → Hindi audio on a phone |  |  |  |
| Sat 8 AM–3 PM | Backtest: bias + σ on Dec 2025–Jan 2026; freeze params | Schedules live, dashboard, alarms, replay execution path | Amplify deploy, mobile polish, “What Paala is not” | Hindi voice tuning, demo chat, guard edge cases |
| **C3 · Sat 3 PM** | Live E2E: real Open-Meteo → website + Telegram; replay of 25–26 Jan works |  |  |  |
| Sat 3–9 PM | Methods section, edge-case tests | Least-privilege IAM, cost check, e2e script | Replay error band, accessibility, /health | Alert wording review, README skeleton |
| **C4 · Sat 9 PM** | Feature freeze: bug fixes and stretch only |  |  |  |
| Sat 9 PM–1 AM | Stretch: Paala Patrika data; blog section | Stretch: tehsil ranking; blog section | Stretch: Patrika page; blog section | Stretch: OGG voice; blog section |
| Sun 8 AM–12 PM | Fixes; writeup §Model | Fixes; writeup §Infra; final deploy | Fixes; writeup §App | Fixes; writeup §Alerts; README final |
| **Sun 12 PM** | Code freeze, tag v1.0 |  |  |  |
| Sun 12–6 PM | Record own segment | Record own segment (AWS console) | Record own segment (UI) | Record own segment (alert on phone) |
| Sun 6–11:59 PM | Whoever finishes first stitches the video; all review; repo public; submit by 9 PM |  |  |  |

The load is balanced: each role has one hard problem (P1 the model maths, P2 Step Functions debugging, P3 wiring the site to the real API, P4 the AI number guard and Telegram), owns 3–5 AWS services to explain in interviews, and takes an equal share of video, writeup and blog.

## Phase 0 — Contracts first (Thu 8–10 PM, all four)

By 10 PM, `contracts/` and `fixtures/` are committed to `main`. After that nobody needs anyone else to start.

### Repo structure

```
paala/
├── contracts/        # ALL — frozen at 10 PM Thu; changes need a PR approved by 2 people
│   ├── openapi.yaml                  (P3 leads)
│   ├── model_output.schema.json      (P1 leads)
│   ├── ingest_output.schema.json     (P1 leads)
│   ├── alert_payload.schema.json     (P4 leads)
│   ├── sfn_io.md                     (P2 leads)
│   └── dynamodb.md                   (P2 leads)
├── fixtures/         # ALL — real saved data
│   ├── om_live_fatehpur.json
│   ├── om_ensemble_live_fatehpur.json
│   ├── om_histfc_2026-01-11_12.json
│   ├── om_histfc_2026-01-25_26.json
│   ├── om_era5_2025-12-01_2026-01-31.json
│   ├── ingest_output_sample.json
│   ├── model_output_sample.json      # hand-written in Phase 0, replaced by real output Fri
│   └── alert_payload_sample.json
├── model/            # P1: paala_model/{canopy,stage,risk,action,run,config}.py, handler.py, tests/, notebooks/backtest.ipynb
├── infra/            # P2: template.yaml, statemachine/paala.asl.json, functions/{list_fields,persist}/ · P1: functions/ingest/ · P3: functions/api/
├── alerts/           # P4: functions/notify/{handler,templates,guard,bedrock,polly,telegram}.py, functions/telegram_webhook/
├── web/              # P3: Next.js app
├── docs/             # writeup sections: model.md, infra.md, design.md, alerts.md, video_script.md
└── README.md
```

**Git rules**

- Branches `p1/model-*`, `p2/infra-*`, `p3/web-*`, `p4/alerts-*`. Merge to `main` by PR; self-merge inside your own folder; one reviewer for `contracts/`, `fixtures/` or anyone else's folder.
- Commit small and often with real messages. The git history must match event dates, and it is your proof of individual work.
- Create the repo after 8 PM Thursday. Nothing written earlier goes in.
- Never force-push `main`.

### Fixtures (P1, first 30 minutes)

Field coordinate: Fatehpur, Sikar ≈ 27.99° N, 74.95° E (VERIFY on a map; use the agricultural research station area).

```bash
# Live forecast (2 days, hourly, IST, wind in m/s)
curl -s "https://api.open-meteo.com/v1/forecast?latitude=27.99&longitude=74.95&hourly=temperature_2m,dew_point_2m,relative_humidity_2m,cloud_cover,cloud_cover_low,wind_speed_10m,soil_temperature_0cm,shortwave_radiation,is_day&wind_speed_unit=ms&timezone=Asia%2FKolkata&forecast_days=2" > fixtures/om_live_fatehpur.json

# Ensemble members (for probability)
curl -s "https://ensemble-api.open-meteo.com/v1/ensemble?latitude=27.99&longitude=74.95&hourly=temperature_2m,dew_point_2m,cloud_cover,wind_speed_10m&models=icon_seamless,gfs_seamless&wind_speed_unit=ms&timezone=Asia%2FKolkata&forecast_days=2" > fixtures/om_ensemble_live_fatehpur.json

# Historical forecast (short-lead, as issued) for the demo nights; repeat with 2026-01-25..26
curl -s "https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=27.99&longitude=74.95&start_date=2026-01-11&end_date=2026-01-12&hourly=temperature_2m,dew_point_2m,relative_humidity_2m,cloud_cover,cloud_cover_low,wind_speed_10m,soil_temperature_0cm,shortwave_radiation,is_day&wind_speed_unit=ms&timezone=Asia%2FKolkata" > fixtures/om_histfc_2026-01-11_12.json

# ERA5 reanalysis ("observed") for the backtest — note the different soil variable name
curl -s "https://archive-api.open-meteo.com/v1/archive?latitude=27.99&longitude=74.95&start_date=2025-12-01&end_date=2026-01-31&hourly=temperature_2m,dew_point_2m,cloud_cover,wind_speed_10m,soil_temperature_0_to_7cm&wind_speed_unit=ms&timezone=Asia%2FKolkata" > fixtures/om_era5_2025-12-01_2026-01-31.json
```

**VERIFY (P1):**

- Open-Meteo spells it `dew_point_2m`, not `dewpoint_2m`. Check every requested key exists and no array is all `null`.
- Assume the ensemble API has no `soil_temperature_0cm`; the model takes soil temperature from the deterministic forecast only.
- The historical forecast is stitched from the first hours of each model run: a short-range forecast as issued, not the full forecast issued at 5 PM. Say this in the video.
- There is no historical ensemble, so replay uses the deterministic forecast plus calibrated σ for probability.

### Contract: ingest output (P1 produces and consumes; P2 wires it into the pipeline)

```json
{
  "fieldId": "f_7Kx2",
  "mode": "live",
  "lat": 27.99, "lon": 74.95,
  "fetchedAt": "2026-12-17T16:30:05+05:30",
  "timezone": "Asia/Kolkata",
  "hourly": {
    "time": ["2026-12-17T17:00", "...36 entries, local time"],
    "temperature_2m": [12.1], "dew_point_2m": [1.3], "relative_humidity_2m": [48],
    "cloud_cover": [5], "cloud_cover_low": [0], "wind_speed_10m": [1.8],
    "soil_temperature_0cm": [10.4], "is_day": [1]
  },
  "ensemble": {
    "members": 70,
    "temperature_2m": [["36 values per member"]],
    "dew_point_2m": [[]], "cloud_cover": [[]], "wind_speed_10m": [[]]
  },
  "observed": null
}
```

- `mode` is `live` or `replay`. In replay, `ensemble` is `null` and `observed` holds `{ "minT2m": -1.4, "source": "ERA5" }`.
- Staleness clock = `fetchedAt` (stale if the last successful fetch is over 6 h old). VERIFY whether Open-Meteo returns a model-run time; if yes, use it instead.

### Contract: model output (P1 produces; P2, P3, P4 consume)

```json
{
  "fieldId": "f_7Kx2", "mode": "live",
  "runId": "r_20261217T1630_f_7Kx2",
  "issuedAt": "2026-12-17T16:30:41+05:30",
  "stale": false,
  "night": "2026-12-17",
  "crop": "mustard",
  "stage": { "name": "flowering", "gdd": 612.4, "das": 52, "weight": 1.0 },
  "hourly": [
    { "time": "2026-12-18T04:00", "t2m": 2.6, "deltaT": 2.9, "tCanopy": -0.3, "pFrost": 0.58 }
  ],
  "summary": {
    "minCanopy": -0.3, "coldestHour": "2026-12-18T05:00",
    "frostOnset": "2026-12-18T03:00", "frostHours": 4,
    "pFrostNight": 0.62, "risk": 0.62, "level": "HIGH"
  },
  "action": {
    "type": "IRRIGATE_LIGHT",
    "latestStart": "2026-12-17T22:00",
    "powerWindow": { "start": "2026-12-17T18:00", "end": "2026-12-17T23:00" },
    "reasonCodes": ["CLEAR_SKY", "LOW_WIND", "FLOWERING"]
  },
  "facts": {
    "minCanopy": "-0.3", "coldestHour": "05:00", "frostOnset": "03:00",
    "latestStart": "22:00", "pFrostPct": "62", "frostHours": "4"
  },
  "observed": null,
  "params": { "dTmax": 4.0, "w0": 3.0, "soilBlend": 0.3, "sigma": 1.2, "bias": -0.8, "version": "0.3.0" }
}
```

- `level`: `NONE | LOW | MEDIUM | HIGH`. `action.type`: `NONE | WATCH | IRRIGATE_LIGHT | IRRIGATE_LIGHT_POWER_CONFLICT`.
- `facts` holds the only numbers allowed in any alert text, already formatted as strings.
- `hourly` covers 18:00 → 09:00 of the night (16 entries).

### Contract: alert payload (P4 builds in notify)

```json
{
  "alertId": "a_20261217_f_7Kx2_HIGH",
  "fieldId": "f_7Kx2", "night": "2026-12-17", "level": "HIGH", "lang": "hi",
  "textTemplate": "...",
  "textFinal": "...",
  "guard": { "passed": true, "numbersFound": ["-0.3", "05:00", "22:00"], "rejectedReason": null },
  "audioS3Key": "audio/2026-12-17/f_7Kx2_HIGH_hi.mp3",
  "channels": { "telegram": "sent", "email": "sent" },
  "sentAt": "2026-12-17T16:31:10+05:30"
}
```

### Contract: API endpoints (P3 leads, in `openapi.yaml`)

| Method & path | Request | Response |
| --- | --- | --- |
| `POST /fields` | name, lat, lon, crop (mustard / potato / chickpea / wheat), sowingDate, powerWindow {start, end}, lang (hi / en), email? | fieldId, telegramLink `https://t.me/<bot>?start=<fieldId>` |
| `GET /fields/{fieldId}` | — | field record + telegramLinked |
| `GET /fields/{fieldId}/tonight` | — | latest live model output, or 404 `{status: "pending"}` |
| `POST /replay` | fieldId? or lat, lon, crop, sowingDate, night, powerWindow | runId, status RUNNING |
| `GET /runs/{runId}` | — | status RUNNING / SUCCEEDED / FAILED, output?, observed? |
| `POST /telegram/webhook` | Telegram update | 200 |
| `GET /health` | — | ok, lastLiveRun |

### DynamoDB tables (P2, in `dynamodb.md`)

| Table | Keys | Attributes | Notes |
| --- | --- | --- | --- |
| `paala-fields` | PK `fieldId` | name, lat, lon, crop, sowingDate, powerStart, powerEnd, lang, email, telegramChatId, createdAt, active | GSI `byChat` on telegramChatId |
| `paala-runs` | PK `fieldId`, SK `runKey` = `live#2026-12-17T16:30` or `replay#2026-01-25#r_ab12` | runId, mode, night, level, risk, status, output (JSON, \~6 KB), ttl | GSI `byRunId`; live runs expire after 14 days |
| `paala-alerts` | PK `fieldId`, SK `alertKey` = `night#2026-12-17#HIGH` | alert payload | Dedupe: one alert per field per night per level |

All tables PAY\_PER\_REQUEST.

### Step Functions shapes (P2, in `sfn_io.md`)

1. Start input: scheduler sends `{"mode":"live","trigger":"rate3h"|"daily1630"}`; replay API sends `{"mode":"replay","runId":"r_ab12","field":{...},"night":"2026-01-25"}`.
2. `ListFields` (Lambda) returns `{"fields":[...]}`. In replay, a Pass state wraps the inline field into the same shape.
3. `Map` over fields (MaxConcurrency 5). Each iteration:
   1. `Ingest` (Lambda): field + mode + night → ingest output. Retry 3× with backoff 2 s / 4 s / 8 s.
   2. `Model` (Lambda): ingest output + field → model output.
   3. `Persist` (Lambda): writes `paala-runs`, passes model output through.
   4. `ShouldAlert` (Choice): mode is live AND level is MEDIUM or HIGH AND stale is false.
   5. `Notify` (Lambda): model output + field → alert payload. Retry 2×.
4. Catch on every task → `RecordFailure` (writes a failed run) so one bad field never kills the run.
5. Type: STANDARD, so the execution graph and history can be filmed.

### Env vars and secrets

| Name | Where | Owner |
| --- | --- | --- |
| `FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE` | all Lambdas | P2 |
| `AUDIO_BUCKET` | notify | P2 creates, P4 uses |
| `STATE_MACHINE_ARN` | api | P2 |
| `TELEGRAM_BOT_TOKEN` | SSM `/paala/telegram/token` (SecureString) | P4 |
| `TELEGRAM_BOT_USERNAME` | notify, api | P4 |
| `BEDROCK_MODEL_ID` | notify, e.g. `apac.amazon.nova-lite-v1:0` (VERIFY) | P4 |
| `POLLY_VOICE_ID` | notify: Kajal (neural) or Aditi (standard) | P4 |
| `ALERT_EMAIL_TOPIC_ARN` | notify | P2 creates, P4 uses |
| `INGEST_FIXTURE` | ingest: 1 = read fixture from S3 | P1 |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_USE_MOCKS` | Amplify env | P3 |

Naming: resources prefixed `paala-`; Python `snake_case`; JSON keys `camelCase`; absolute times ISO-8601 with `+05:30`; times shown to users as `HH:MM`.

### Phase 0 VERIFY checklist (done by 10 PM)

| Check | Owner | Fallback if it fails |
| --- | --- | --- |
| Open-Meteo variable names and ensemble variables | P1 | Drop the missing variable or the ensemble; deterministic + σ |
| Bedrock: enable Nova Lite; test Converse from ap-south-1 (may need the `apac.` cross-region profile) | P4 | Another Bedrock model; else template only + a canned bad rewrite to demo the guard |
| Polly: `hi-IN`, voice Kajal, engine neural | P4 | Aditi, standard engine |
| Telegram bot via @BotFather; test `sendMessage` + `sendAudio` with an MP3 | P4 | Email alerts + audio player on the website |
| Amplify Hosting available in our region on this account | P3 | S3 + CloudFront static hosting |
| SAM CLI on all laptops; AWS profile works | P2 | One person deploys; others use `sam local invoke` |

## Ownership split

| Role | Owns | AWS services they explain | Consumes (mocked until checkpoint) | Produces | Tests alone with |
| --- | --- | --- | --- | --- | --- |
| **P1 — Data & model** | `model/` (paala\_model/\*, handler.py, tests, backtest notebook), `infra/functions/ingest/` (live, replay, ERA5, fixture mode), model params, `docs/model.md` | Lambda (Python, numpy), S3 fixture mode | Raw Open-Meteo fixtures | Ingest output + model output matching the schemas; calibrated `config.py`; backtest charts | `pytest model/tests infra/functions/ingest`; `python -m paala_model.run fixtures/ingest_output_sample.json` |
| **P2 — Orchestration** | `infra/template.yaml`, `infra/statemachine/`, `list_fields`, `persist`, DynamoDB tables, EventBridge schedules, IAM, CloudWatch dashboard + alarms, `scripts/e2e.sh`, `docs/infra.md` | Step Functions, EventBridge Scheduler, DynamoDB, CloudWatch, SAM | Stub Lambdas for ingest, model, notify until C2 | Deployed stack, state machine ARN, dashboard | `sam build && sam local invoke`; stub execution in the console |
| **P3 — Full-stack app** | `web/` (Next.js, onboarding, Tonight card, chart, replay page, i18n), `infra/functions/api/` (fields, tonight, replay, runs, health), Amplify hosting, `docs/design.md` | API Gateway, Lambda (API), Amplify | `openapi.yaml` + sample model output via a mock layer; DynamoDB items written by hand | Deployed site + API URL | `npm run dev` with `NEXT_PUBLIC_USE_MOCKS=1`; `sam local start-api` |
| **P4 — Alerts & AI** | `alerts/` (notify: templates, Bedrock rewrite, number guard, Polly, Telegram, SNS; telegram\_webhook), Telegram bot, dedupe, `docs/alerts.md`, README final | Bedrock, Polly, S3, SNS, SSM Parameter Store | Sample model output + a fake field record | Alert payload; Hindi audio in S3; Telegram message on a real phone | `pytest alerts/tests`; local script sends to the team test chat |

Shared equally by all four: each records their own video segment, writes their own writeup and blog section, and reviews one other person’s PR per day. Whoever finishes first on Sunday stitches the video (about an hour).

## Timeline per person

Times are IST. DoD = definition of done.

### Thu 10 PM – 2 AM

| Person | Tasks | DoD / artifact |
| --- | --- | --- |
| P1 | `canopy.py` (ΔT and canopy temperature per hour), `config.py` defaults, tests for the worked example; ingest normaliser that turns the raw fixtures into the ingest schema | `pytest` green; worked example gives 0.82 °C ± 0.01; normaliser output validates |
| P2 | SAM template: 3 tables, S3 bucket, SNS topic, stub Lambdas (ingest, model, notify), state machine with Map + Choice; deploy to ap-south-1 | `sam deploy` succeeds; manual execution green with stubs |
| P3 | Next.js (App Router, TS, Tailwind); routes `/`, `/setup`, `/field/[id]`, `/replay`; mock layer; onboarding form with Leaflet map pin; API Lambda with `POST /fields` | Form submits to mock; `sam local start-api` creates a field |
| P4 | `templates.py` (hi/en per level); `guard.py` + tests incl. Devanagari digits and bad rewrites | `pytest` green; guard rejects all bad samples |

### Fri 8 AM – 1 PM

| Person | Tasks | DoD / artifact |
| --- | --- | --- |
| P1 | `stage.py` (GDD), `risk.py` (levels), `action.py` (deadline + power window), `run.py` assembling the output; live ingest Lambda calling Open-Meteo | Output from the ingest sample validates; `sam local invoke` of ingest returns valid output for Fatehpur |
| P2 | `list_fields`, `persist`; Map over fields, retries (ingest 3×, notify 2×), Catch → RecordFailure, all on stubs | A stub execution shows a retry and a caught failure without killing the Map |
| P3 | Tonight card: level badge, coldest hour, latest irrigation time, canopy curve (Recharts) with 0 °C line and frost band; API `GET /fields/{id}` and `GET /tonight` | Renders the sample at 375 px width; endpoints return hand-written DynamoDB items |
| P4 | `polly.py` (MP3 to S3), `telegram.py` (sendMessage + sendAudio), webhook handling `/start f_xxx` | Real phone gets Hindi text + playable audio from a local script |

**C1 · Fri 1 PM (15-minute call):** each person shows their module working alone on fixtures. Anyone behind applies the cut list for their module.

### Fri 2 PM – 6 PM

| Person | Tasks | DoD / artifact |
| --- | --- | --- |
| P1 | Ensemble probability; stale flag; replay path in model (no ensemble → σ); replay ingest (historical forecast + ERA5 observed minimum) | Live fixture gives pFrost per hour; replay ingest + model give `mode: replay` output with `observed` |
| P2 | EventBridge schedules defined (disabled until C3); CloudWatch dashboard draft; IAM policy per function | Schedules visible in console; dashboard shows stub executions |
| P3 | API `POST /replay` (starts execution, writes RUNNING) + `GET /runs/{id}`; replay page (presets 12 Jan and 25–26 Jan 2026, curve + observed marker); Hindi/English dictionary | Replay page works on mocks in both languages; endpoints callable with curl |
| P4 | `bedrock.py` (Converse rewrite) + guard fallback; SNS email; dedupe on `paala-alerts` | Guard blocks a forced bad rewrite; email arrives; a second HIGH on the same night is skipped |

### Fri 7 PM – 11 PM

| Person | Tasks | DoD / artifact |
| --- | --- | --- |
| P1 | `handler.py` wraps `run.py`; ingest + model packaged (numpy only, no pandas/scipy); hand-off note in the PR | Both invoke locally with valid output; P2 can deploy them |
| P2 | Replace stubs with P1’s ingest + model and P4’s notify; final IAM | Full execution green in console |
| P3 | Deploy the API with the stack; `NEXT_PUBLIC_USE_MOCKS=0`; field setup gives a real Telegram link | A real field created from the site |
| P4 | Deploy notify + webhook; set Telegram webhook to API Gateway | `/start` from a phone links the field (chatId stored) |

**C2 · Fri 9 PM — E2E on fixtures in AWS.** Ingest in fixture mode (`INGEST_FIXTURE=1` reads the live fixture from S3) → model → DynamoDB → Choice → notify → Hindi audio on a phone. If this fails, all four fix it before anything else.

### Sat 8 AM – 3 PM

| Person | Tasks | DoD / artifact |
| --- | --- | --- |
| P1 | Backtest notebook: bias and σ from historical forecast vs ERA5 over Dec 2025–Jan 2026; check the two demo nights; freeze params v1.0.0 | Charts in `docs/img/`; params committed |
| P2 | Enable schedules: `rate(3 hours)` + `cron(30 16 * * ? *)` in Asia/Kolkata; dashboard final; alarm on failed executions; replay execution path end to end | A scheduled run fires on its own and shows on the dashboard |
| P3 | Amplify deploy from `main`; “What Paala is not”; stale state (“data is old, no advice”); loading/error states | Public URL works on a phone |
| P4 | Hindi wording reviewed by the team; Polly voice tuning; demo Telegram chat for the Rameshwar persona; guard edge cases | Alerts sound natural; guard tests cover all cases |

**C3 · Sat 3 PM — live E2E.** Real Open-Meteo → website shows tonight for Fatehpur; replay of 25–26 Jan runs from the site; a live alert reaches Telegram. If tonight isn’t frosty, lower the threshold on a test field to prove the path, then restore it.

### Sat 3 PM – 9 PM

| Person | Tasks | DoD / artifact |
| --- | --- | --- |
| P1 | Methods section; error-band numbers for the video; edge-case tests | `docs/model.md` done |
| P2 | Least-privilege IAM review; cost check (should be about ₹0); `scripts/e2e.sh` | Clean `sam deploy`; e2e script passes; another member deploys from a fresh clone |
| P3 | Replay error-band view (forecast min vs observed min ± σ); accessibility (contrast, size, Hindi font); `GET /health` | Lighthouse accessibility ≥ 90 |
| P4 | Final alert wording; README skeleton; video script with shot list (each person fills their own segment) | `docs/video_script.md` + README skeleton |

Each person records a rough cut of their own video segment by 9 PM.

**C4 · Sat 9 PM — feature freeze.** After this, only bug fixes, docs, video, and stretch goals if C3 was fully green.

### Sat 9 PM – 1 AM (stretch, optional)

- P1 + P3: Paala Patrika — the morning-after record (forecast as issued vs ERA5 minimum, hours below 0 °C) as a page + PDF in S3.
- P2: tehsil “hectares at risk” job, only if boundary and crop-area data are already in hand.
- P4: OGG/Opus voice notes via an ffmpeg layer.
- Everyone: draft your own Builder Center blog section.

### Sunday

1. 8 AM–12 PM: bug fixes; each person writes their own writeup section in `docs/`.
2. 12 PM: code freeze; tag `v1.0`.
3. 12–6 PM: each person records their own segment; whoever finishes first stitches the video; upload to YouTube unlisted; check playback in a signed-out browser.
4. 6–11:59 PM: repo public, README final, writeup, submission form, blog published. Aim to submit by 9 PM.

## Module implementation details

### P1 — Data & frost model (ingest + model)

**Worked example (one hour, 04:00).** Inputs: T₂ₘ = 3.0 °C, dew point T\_d = −1.0 °C, cloud\_cover = 10 %, cloud\_cover\_low = 0 %, wind = 1.2 m/s, soil\_temperature\_0cm = 0.5 °C. Params: ΔT\_max = 4.0 °C, w₀ = 3.0 m/s, soil blend α = 0.3, σ = 1.2 °C, bias b = 0.

1. Effective cloud c = max(low, 0.5 × total) / 100 = 0.05 → f\_cloud = 1 − c = 0.95. Low cloud traps outgoing longwave radiation; high cloud matters less, hence the 0.5 weight.
2. Wind f\_wind = exp(−wind / w₀) = exp(−0.4) = 0.670. Wind mixes warmer air down and breaks the cold surface layer.
3. Humidity f\_hum = clamp((T₂ₘ − T\_d) / 5, 0.3, 1) = 0.80. Near saturation, dew and frost release latent heat and slow cooling.
4. ΔT = 4.0 × 0.95 × 0.670 × 0.80 = 2.04 °C. Night only (`is_day == 0`); daytime ΔT = 0.
5. Radiative canopy estimate = (T₂ₘ + b) − ΔT = 0.96 °C.
6. Blend with soil surface: T\_canopy = 0.7 × 0.96 + 0.3 × 0.5 = 0.82 °C.
7. Probability (single forecast) p = Φ(−0.82 / 1.2) = Φ(−0.68) ≈ 0.25.
8. With the ensemble: T\_canopy per member (members use the deterministic soil temperature), then p = mean of Φ(−T\_canopy,m / 0.8) over members. The smaller σ is because member spread already carries part of the uncertainty.

Same night with 50 % low cloud: f\_cloud = 0.5, ΔT ≈ 1.07, canopy ≈ 1.5 °C, p ≈ 0.10. That is why cloudy nights rarely frost.

```latex
\begin{aligned}
f_{cloud} &= 1 - \max(cc_{low},\ 0.5\,cc_{total})/100 \\
f_{wind} &= e^{-u_{10}/w_0} \\
f_{hum} &= \mathrm{clamp}\big((T_{2m}-T_d)/5,\ 0.3,\ 1\big) \\
\Delta T &= \Delta T_{max}\, f_{cloud}\, f_{wind}\, f_{hum}\ [\text{night}] \\
T_{can} &= (1-\alpha)(T_{2m} + b - \Delta T) + \alpha\, T_{soil0} \\
p &= \Phi(-T_{can}/\sigma)
\end{aligned}
```

**Crop stage (`stage.py`).** GDD with base 5 °C: Σ max(0, (Tmax + Tmin)/2 − 5) from sowing date to today, using daily Tmax/Tmin from the Open-Meteo archive (past days) + forecast (today). Mustard thresholds are approximate; P1 confirms them against a KVK/ICAR package-of-practices table and cites it in `docs/model.md`. Fallback if the GDD fetch fails: days after sowing (flowering ≈ 45–75 DAS). Wheat gets weight 0.3; potato and chickpea one weight table each; mustard is the demo crop.

| Mustard stage | GDD | Risk weight |
| --- | --- | --- |
| Vegetative | < 450 | 0.4 |
| Flowering | 450–900 | 1.0 |
| Pod formation | 900–1300 | 0.9 |
| Maturity | > 1300 | 0.3 |

**Risk and level (`risk.py`).**

- pFrostNight = max hourly p from 18:00 to 09:00; risk = pFrostNight × stage weight.
- Level: HIGH if risk ≥ 0.5, MEDIUM if ≥ 0.3, LOW if ≥ 0.1, else NONE.
- frostOnset = first hour with p ≥ 0.3; coldestHour = hour of minimum canopy temperature.

**Action (`action.py`).** Light evening irrigation is the standard IMD/KVK advice: wet soil stores and releases more heat overnight.

- latestStart = min(22:00, frostOnset − 4 h), then intersected with the farmer's power window.
- Window overlaps \[now, latestStart\] → `IRRIGATE_LIGHT` (deadline = the earlier of latestStart and window end).
- Window starts after latestStart → `IRRIGATE_LIGHT_POWER_CONFLICT`: "your power comes too late tonight; contact your KVK". No invented chemical advice.
- LOW → `WATCH`; NONE → `NONE`.
- reasonCodes: `CLEAR_SKY` (c < 0.2), `LOW_WIND` (u < 2 m/s), `DRY_AIR` (T − T\_d > 4), `FLOWERING`.

**Staleness (`run.py`).** stale = data older than 6 h, or more than 3 nulls overnight in any required array. If stale: level NONE, action NONE, and the UI says "Data is old: no advice right now."

**Calibration and backtest (`notebooks/backtest.ipynb`, Saturday).**

1. T₂ₘ bias and σ (data-driven): for each night 1 Dec 2025–31 Jan 2026 (\~60 nights), compare the historical-forecast overnight minimum with the ERA5 minimum. bias = mean(observed − forecast); σ\_T = std of residuals. Spot-check the press-reported Fatehpur minima (−0.4 °C on 12 Jan 2026, −1.4 °C on 26 Jan 2026). ERA5 is coarse, so it will be smoother than a station.
2. ΔT (canopy offset) cannot be observed with free data. Use the literature range (plant surfaces 2–4 °C below screen temperature on clear, calm nights), set ΔT\_max = 4 °C, and run a sensitivity check (ΔT\_max = 2, 3, 4, 5). State this limitation openly.
3. σ used in p = sqrt(σ\_T² + 0.5²) to add canopy-model uncertainty; expect about 1.0–1.5 °C.
4. Outputs: forecast-vs-ERA5 scatter with ±σ band; curves for the two demo nights; a hits / misses / false alarms table (nights with ERA5 min ≤ 2 °C vs level ≥ MEDIUM).

**Lambda config:** Python 3.12, arm64, 512 MB, 60 s. numpy only; Φ via `math.erf`; `jsonschema` in dev dependencies only.

```python
def delta_t(t2m, td, cc_total, cc_low, wind, is_day, p: Params) -> np.ndarray
def canopy_temp(t2m, td, cc_total, cc_low, wind, soil0, is_day, p: Params) -> np.ndarray
def frost_prob(t_can_members: np.ndarray, sigma: float) -> np.ndarray   # (members, hours) -> (hours,)
def crop_stage(crop: str, sowing_date: date, daily_tmax, daily_tmin) -> Stage
def assess(hourly: dict, stage: Stage, p: Params) -> Summary
def decide_action(summary: Summary, power_window: tuple[time, time], now: datetime) -> Action
def run(ingest: dict, field: dict, p: Params = DEFAULT) -> dict          # returns model_output
```

### P2 — Orchestration and IaC

**SAM template outline (`infra/template.yaml`)**

```yaml
Transform: AWS::Serverless-2016-10-31
Globals:
  Function: { Runtime: python3.12, Architectures: [arm64], Timeout: 30, MemorySize: 256 }
  # env: FIELDS_TABLE, RUNS_TABLE, ALERTS_TABLE
Resources:
  FieldsTable:  DynamoDB, PAY_PER_REQUEST, PK fieldId, GSI byChat
  RunsTable:    DynamoDB, PK fieldId + SK runKey, GSI byRunId, TTL ttl
  AlertsTable:  DynamoDB, PK fieldId + SK alertKey
  AudioBucket:  S3, block public access, delete objects after 30 days
  AlertTopic:   SNS topic (email to Vikas)
  ListFieldsFn: functions/list_fields  — DynamoDBReadPolicy Fields
  IngestFn:     functions/ingest       — no AWS perms (outbound HTTPS); S3 read for fixture mode
  ModelFn:      ../model, handler.lambda_handler, 512 MB, 60 s
  PersistFn:    functions/persist      — DynamoDBCrudPolicy Runs
  NotifyFn:     ../alerts/functions/notify, 512 MB, 60 s — bedrock:InvokeModel/Converse, polly:SynthesizeSpeech,
                S3Crud AudioBucket, SNSPublish AlertTopic, DynamoDBCrud Alerts, DynamoDBRead Fields, ssm:GetParameter /paala/telegram/*
  WebhookFn:    ../alerts/functions/telegram_webhook — DynamoDBCrud Fields, ssm:GetParameter
  ApiFn:        functions/api          — DynamoDBCrud Fields/Runs, states:StartExecution
  HttpApi:      CORS for the Amplify domain + localhost:3000
  PaalaStateMachine: Type STANDARD, statemachine/paala.asl.json, LambdaInvoke on each fn
    Events:
      Every3h:   ScheduleV2, rate(3 hours),            input {"mode":"live","trigger":"rate3h"}
      Daily1630: ScheduleV2, cron(30 16 * * ? *), Asia/Kolkata, input {"mode":"live","trigger":"daily1630"}
  Dashboard:       executions succeeded/failed, Lambda errors + p90 duration, Paala/AlertsSent, Paala/GuardRejections
  FailedExecAlarm: → AlertTopic
Outputs: ApiUrl, StateMachineArn, AudioBucketName
```

Deploy: `cd infra && sam build && sam deploy --guided` the first time (region ap-south-1, stack `paala`), then `sam deploy`.

**Ingest Lambda (owned by P1; P2 wires it into the state machine)**

- Live: forecast (next 36 h) + ensemble; normalise to the ingest schema; plain lists.
- Replay: historical-forecast API for `night` and the next day, 17:00 → 09:00; `ensemble: null`; fetch the ERA5 minimum for the same night into `observed`.
- `INGEST_FIXTURE=1` reads the fixture from S3 (for C2, and as a fallback if Open-Meteo is down while recording).
- Retries live in Step Functions, not in code, so the graph shows them.

**API Lambda (owned by P3)** — one function, routed by `routeKey`

- `POST /fields`: validate, create `fieldId` (`f_` + 6-char nanoid), put item, return the Telegram deep link.
- `POST /replay`: build replay input, `StartExecution`, put a RUNNING item in `paala-runs` keyed by runId, return runId.
- `GET /runs/{runId}`: query GSI `byRunId`, return status, output and observed.

**CloudWatch dashboard:** executions succeeded/failed (1 h), Lambda errors and p90 duration per function, `Paala/AlertsSent`, `Paala/GuardRejections`, latest run age. This is the screen filmed for "it runs unattended".

### P3 — Full-stack app (website + API Lambda)

- Stack: Next.js App Router, TypeScript, Tailwind, Recharts, react-leaflet + OpenStreetMap tiles, a simple `hi.json` / `en.json` dictionary, Noto Sans Devanagari.
- `/` landing: one-sentence pitch; buttons "Set up my field" and "See a real frost night"; "What Paala is not" (not an IMD warning, not an insurance claim).
- `/setup`: map pin (default Fatehpur), crop, sowing date, power window (two time pickers), language, email → Telegram link button + QR code.
- `/field/[id]` Tonight card: level badge (NONE / LOW / MEDIUM / HIGH colours); "Coldest at 05:00, about −0.3 °C near the crop"; "Start light irrigation before 22:00"; stage chip; last-updated time; stale state; chart 18:00 → 09:00 with T₂ₘ line, canopy line, 0 °C reference and a shaded frost-probability band; audio player for the alert.
- `/replay`: presets 12 Jan 2026 and 25–26 Jan 2026 for Fatehpur; same chart plus an observed marker and ±σ band; caption "Short-range forecast as issued. Observed minimum: ERA5 reanalysis / press-reported station value."
- `lib/api.ts` switches between the real API and local fixture JSON via `NEXT_PUBLIC_USE_MOCKS`.
- Replay polls `GET /runs/{id}` every 2 s, timeout 60 s.
- Hosting: Amplify Hosting from GitHub `main`, app root `web/`. Fallback: static export to S3 + CloudFront.

### P4 — Alerts, Bedrock guard, Polly, Telegram

**Fixed templates (`templates.py`)** — HIGH level shown; MEDIUM ("watch tonight") and POWER\_CONFLICT variants follow the same pattern. Every number comes only from `facts`.

```text
⚠ पाला चेतावनी — {fieldName}
आज रात आपकी फसल के पास तापमान लगभग {minCanopy}°C तक गिर सकता है।
सबसे ठंडा समय: सुबह {coldestHour} बजे। पाले की संभावना: {pFrostPct}%।
सलाह: रात {latestStart} बजे से पहले हल्की सिंचाई शुरू करें।
(यह अनुमान है, IMD की आधिकारिक चेतावनी नहीं। अपने KVK से भी पुष्टि करें।)

⚠ Frost warning — {fieldName}
Tonight the temperature near your crop may drop to about {minCanopy}°C.
Coldest around {coldestHour}. Chance of frost: {pFrostPct}%.
Advice: start a light irrigation before {latestStart}.
(This is an estimate, not an official IMD warning. Check with your KVK.)
```

**Bedrock rewrite (`bedrock.py`).** Converse API, `BEDROCK_MODEL_ID`, temperature 0.3, max 300 tokens. System prompt: "Rewrite this farmer alert in simple, warm, spoken Hindi a village farmer understands. Keep every number and time exactly as written. Do not add any new number, time, chemical or advice. Output only the rewritten message."

**Number guard (`guard.py`)** — the feature shown on camera.

```python
DEVANAGARI = str.maketrans("०१२३४५६७८९", "0123456789")
NUM_RE = re.compile(r"[-−]?\d{1,2}:\d{2}|[-−]?\d+(?:\.\d+)?")

def extract(text: str) -> set[str]:
    t = text.translate(DEVANAGARI).replace("−", "-")
    return {normalize(n) for n in NUM_RE.findall(t)}   # "5:00" -> "05:00", "-0.30" -> "-0.3"

def check(rewrite: str, template: str, facts: dict) -> GuardResult:
    allowed  = extract(template)
    found    = extract(rewrite)
    required = {facts["minCanopy"], facts["coldestHour"], facts["latestStart"]}
    extra    = found - allowed      # invented numbers
    missing  = required - found     # dropped numbers
    passed   = not extra and not missing and len(rewrite) < 2 * len(template)
    return GuardResult(passed, sorted(found), reason=...)
```

- Failed guard → send `textTemplate`; log the rejection and put metric `Paala/GuardRejections`.
- Tests: Devanagari digits pass; "5 बजे" vs "05:00" normalised; an invented "10%" rejected; a dropped deadline rejected; extra advice with a number ("2 लीटर") rejected.
- A "force bad rewrite" flag injects a hallucinated number so the video can show the guard blocking it.

**Polly (`polly.py`).** `SynthesizeSpeech(Text=textFinal, VoiceId="Kajal", Engine="neural", LanguageCode="hi-IN", OutputFormat="mp3")` → S3 `audio/{night}/{fieldId}_{level}_{lang}.mp3`. Fallback: Aditi, standard engine. Keep text under about 1,500 characters. VERIFY Kajal neural in ap-south-1.

**Telegram (`telegram.py`, webhook)**

1. Create the bot with @BotFather (`/newbot`, e.g. `PaalaAlertBot`); token in SSM.
2. Set the webhook: `curl "https://api.telegram.org/bot$TOKEN/setWebhook?url=$API_URL/telegram/webhook&secret_token=$SECRET"`; the handler checks the `X-Telegram-Bot-Api-Secret-Token` header.
3. `/start f_7Kx2` → look up the field, store `telegramChatId`, reply in the field's language ("आपका खेत जुड़ गया ✅").
4. Alert: `sendMessage` (text) then `sendAudio` (MP3 uploaded from S3 bytes). `sendVoice` needs OGG with Opus, which Polly doesn't output, so an ffmpeg conversion layer is stretch only.

**Dedupe and email.** Conditional put on `paala-alerts` with key `night#{night}#{level}` (`attribute_not_exists`): MEDIUM then HIGH on the same night sends twice; HIGH again is skipped. SNS email to Vikas; he must confirm the subscription email.

## Testing and demo plan

### Unit tests

| Module | Tests |
| --- | --- |
| canopy.py | Worked example = 0.82 °C; daytime ΔT = 0; overcast → ΔT < 0.5; wind 6 m/s → ΔT < 0.5 |
| risk.py | Level boundaries at 0.1 / 0.3 / 0.5; onset = first hour ≥ 0.3 |
| action.py | Power window before deadline; window after deadline → conflict; no frost → NONE |
| stage.py | GDD sums on synthetic temperatures; thresholds; DAS fallback |
| run.py | Output validates against the schema for all 3 fixtures; stale flag |
| guard.py | The bad-rewrite cases listed under P4 |
| ingest | Normalises live and historical fixtures to the schema; null handling |
| api | Create field → get field → tonight returns 404 pending |
| web | Component renders the sample output; Hindi toggle switches every visible string |

### End-to-end script (`scripts/e2e.sh`, P2)

```bash
FIELD=$(curl -s -X POST $API/fields -d @scripts/rameshwar.json | jq -r .fieldId)
aws stepfunctions start-execution --state-machine-arn $SM --input '{"mode":"live","trigger":"e2e"}'
sleep 45
curl -s $API/fields/$FIELD/tonight | jq '.summary'
RUN=$(curl -s -X POST $API/replay -d '{"lat":27.99,"lon":74.95,"crop":"mustard","sowingDate":"2025-11-05","night":"2026-01-25","powerWindow":{"start":"18:00","end":"23:00"}}' | jq -r .runId)
sleep 30; curl -s $API/runs/$RUN | jq '{status, min: .output.summary.minCanopy, observed}'
```

Run it at C2, C3 and before code freeze.

### Three-minute video: shot list

| Time | Shot | Footage owner |
| --- | --- | --- |
| 0:00–0:20 | Hook: "12 January 2026. Fatehpur hit −0.4 °C. Rameshwar's mustard was flowering." Map + persona card | P4 |
| 0:20–0:40 | Vikas sets up the field on his phone: setup page → Telegram link → bot says "आपका खेत जुड़ गया" | P3 + P4 |
| 0:40–1:20 | Replay 25–26 Jan 2026 (model v2.1): canopy curve dips to about −1.1 °C, "coldest 05:00", 73 % chance of frost → HIGH, "irrigate before 21:00", Hindi voice note plays; the observed marker is ERA5's 2 m minimum (3.3 °C, a 9 km grid that runs warm on clear calm nights); say that the Met Centre station read 0.1 °C that morning | P3 + P1 |
| 1:20–1:40 | Tonight, live: today's real run for Fatehpur | P3 |
| 1:40–2:25 | AWS on screen: EventBridge schedules → Step Functions graph (green, with a retry) → DynamoDB item → Polly MP3 in S3 → Bedrock guard rejecting an invented number → CloudWatch dashboard | P2 + P4 |
| 2:25–2:45 | The model in 20 s: ΔT diagram, backtest chart, hits/misses table | P1 |
| 2:45–3:00 | "What Paala is not" + team names and roles | P4 |

Each person records their own segment at 1080p with a large cursor; whoever finishes first stitches them. Burn in subtitles for spoken Hindi. Keep the total at 2:58 or less.

### README, writeup and blog

- **README:** pitch, video link, live URL, architecture diagram, deploy steps (`sam deploy`, Amplify), how the model works, limitations, "What Paala is not", AI tools used, credits and licences (Open-Meteo data is CC BY 4.0 and needs attribution), team and who built what.
- **Submission writeup:** Rameshwar's 6 PM decision, what we built, where AWS fits, what is measured vs estimated.
- **Builder Center blog**, one first-person section each:
  1. P4 — the problem and persona; why a number isn't a decision.
  2. P1 — the frost model, calibration and honest limits.
  3. P2 — the unattended pipeline and what fought back.
  4. P3 — designing for a farmer's son on a phone, Hindi first.
  5. P4 — the Bedrock number guard and Polly voice.
  6. All — what we'd do next.

## Risk register

| # | Risk | Early warning | Fallback | Owner |
| --- | --- | --- | --- | --- |
| 1 | Open-Meteo variable missing or renamed | Phase 0 fixture has nulls or a 400 error | Drop the variable (α = 0) or the ensemble; model runs on T₂ₘ, cloud, wind | P1 |
| 2 | Bedrock model not enabled or not in ap-south-1 | Phase 0 Converse call fails | Cross-region profile; another Bedrock model; else template only + canned bad-rewrite demo | P4 |
| 3 | Telegram audio or webhook problems | MP3 won’t play or /start isn’t received | sendAudio with MP3; long-polling script for the demo; email + website audio player | P4 |
| 4 | Amplify not available in our region on a new account | Console offers another region or errors | Use the offered region, or S3 + CloudFront | P3 |
| 5 | Step Functions debugging eats Friday night | C2 not green by 10 PM | All four swarm; simplify to a linear chain with one demo field | P2 |
| 6 | Model looks wrong (no frost on a known frost night) | Replay of 25–26 Jan shows min canopy above 2 °C | Check units (m/s vs km/h) and time zones; show the honest error band; tune ΔT\_max within the literature range and say so | P1 |
| 7 | No frost on live nights during recording week | Forecast shows mild nights | Lead with replay nights; show live run as “LOW tonight”; prove the alert path on a labelled test field with a temporary threshold | P4 |
| 8 | Git history or last-minute submission problems | Commits squashed or misdated; slow upload | Never force-push main; submit by 9 PM Sunday; check the video plays signed-out | P2 |

Also watch AWS credit use (check Billing on Saturday), Open-Meteo rate limits (one call per field per run is fine) and the SNS subscription confirmation email.

## Cut list

Drop in this order if behind at a checkpoint.

**Behind at C1 (Fri 1 PM)**

1. Ensemble probability → single forecast + σ.
2. GDD stage → days-after-sowing stage.
3. Bedrock rewrite → template only (keep the guard code and its tests for the writeup).

**Behind at C2 (Fri 9 PM)**

4. Map over many fields → one hard-coded demo field.
5. SNS email → Telegram only.
6. Full bilingual UI → Hindi + English on the Tonight card only, the rest in English.

**Behind at C3 (Sat 3 PM)**

7. Live scheduled runs → manual execution for the video (schedules stay configured and shown).
8. Replay from the website → replay from console or script; the UI shows the stored result.
9. Polly → text-only Telegram, plus one pre-generated MP3 for the demo.

**Never cut:** the frost model with replay of a real night, one alert reaching a phone, the Step Functions graph in the video, “What Paala is not”, and the honest error band.

**Stretch, only after C4 if everything is green:** Paala Patrika, tehsil hectares-at-risk ranking, OGG/Opus voice notes, potato and chickpea crop tables.
