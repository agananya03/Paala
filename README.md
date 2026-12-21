# Paala — Field-Level Frost Prediction & Crop Protection

> **Know tonight whether frost can hurt your crop — and what to do before it arrives.**

Paala is an AI-powered, field-level frost risk prediction and alert platform built for Indian farmers. It turns open weather forecasts into a simple, actionable decision for **one specific field**: how cold the crop will get, when the coldest hour is, and whether to start light irrigation before frost.

Built for **WeMakeDevs × AWS Winter Hacks (Dec 2026)** by **Team Polar Bear**.

- **Live site:** https://paala.vercel.app
- **Judge walkthrough:** [`docs/judge-demo.md`](docs/judge-demo.md)
- **Model details:** [`docs/model.md`](docs/model.md)
- **Architecture & costs:** [`docs/operations.md`](docs/operations.md)
- **Alerts & AI:** [`docs/alerts.md`](docs/alerts.md)
- **Validation results:** [`docs/validation.md`](docs/validation.md)

---

## The Problem

A district weather bulletin says “frost is possible this week.” A farmer standing in a flowering mustard field needs a different answer at 5 PM:

1. **Will frost hit my field tonight?**
2. **How cold will it get near the crop, and when?**
3. **What should I do before the electricity window closes?**

Air temperature measured 2 metres above ground is not the same as the temperature at the leaf surface. On clear, calm, dry nights, leaves radiate heat to the sky and get colder than the air. Paala models that canopy temperature, combines it with crop growth stage and the farmer’s power window, and delivers a clear warning in Hindi or English — as a web dashboard, a Telegram text + voice note, an email, or a phone call.

---

## Features

### Farmer Web App (Next.js / TypeScript)

- **Hindi-first, bilingual UI** — every page and action is available in **हिन्दी** and **English** with a language toggle and Noto Sans Devanagari typography.
- **Field onboarding (`/setup`)** — 5-step flow: map pin with OpenStreetMap/Leaflet, current-location & speech-to-text helpers, crop selection (mustard, wheat, potato, chickpea), sowing date, power window, email, phone/call opt-in, and Telegram linking via QR code + deep link.
- **Tonight Dashboard (`/field/[id]`)** — the main farmer screen:
  - Risk level badge: `NONE / LOW / MEDIUM / HIGH`
  - Plain-language verdict and advice (irrigation deadline or power-window conflict)
  - Estimated minimum canopy temperature + coldest hour
  - Frost probability, frost hours, crop stage (GDD/DAS)
  - Hourly temperature + frost-probability chart (Recharts) with 0 °C line
  - Hour-by-hour night timeline (power window, frost zone, irrigate-by, coldest hour)
  - Next-night outlook and soil-preparation advice for a riskier night ahead
  - “No water available” alternative advice
  - Web Speech “Listen” button and alert audio player
  - Stale-data protection: no advice when data is old
  - Offline/saved-forecast fallback when disconnected
  - Downloadable offline copy for low-connectivity areas
- **History tab** — past nights, what Paala said vs what the farmer saw next morning, hits/misses/false alarms, morning check-in report and photos.
- **Settings tab** — update field name, sowing date, power hours, language, email, phone, call opt-in, Telegram link/QR, and trigger a test call.
- **Historical Replay (`/replay`)** — replay real frost nights using historical forecasts as issued + ERA5 observed minimum, with forecast curve, observed marker, ±σ uncertainty band and an honest caption about ERA5.
- **Judge Simulation (`/judges#simulate`)** — 12 scenarios across field setups and weather conditions without an account, with a cost calculator.
- **Local cold-risk map (`/area`)** — pick a village/spot on the map and see nearby overnight cold risk and weather.
- **Frost guide (`/guide`), Help/FAQ (`/help`), How it works (`/how-it-works`), Track record (`/track-record`)** — farmer education and transparent validation results.
- **3D field intro** — scroll-driven animated story of a Fatehpur mustard field cooling below 0 °C, with a lightweight static fallback for low-power devices/reduced motion.
- **Dark/Bloom UI look** — rich visual default with an accessible classic light mode, keyboard focus styling, big touch targets and mobile-first layout.
- **FREE: Ask Paala chat** — grounded Q&A assistant available on every page; uses the current field’s fresh forecast when signed in, or the historical demo night otherwise.

### AI-Powered Alerts (Python / AWS)

- **Fixed Hindi/English templates** for HIGH, MEDIUM and power-conflict warnings, plus soil-preparation alerts.
- **Amazon Bedrock (Nova Lite) rewrite** — rewrites alert text in warm, simple farmer-friendly language.
- **Number-preservation guard** — normalizes Devanagari digits, times and decimals; rejects invented numbers, dropped deadlines or overlong rewrites; falls back to the safe template.
- **Amazon Polly Hindi voice** — neural Hindi MP3 (Kajal, Aditi fallback), uploaded to S3.
- **Telegram delivery** — text message + playable MP3 voice note.
- **SNS email delivery** — optional email alerts.
- **Phone call delivery (Twilio via Voice Lambda)** — evening alert call, keypad actions (hear again / will irrigate / stop calls) and morning check-in for basic phones.
- **Telegram webhook linking** — `/start f_<field>_<code>` verifies the one-time field code and secret token, stores the chat ID and replies in the farmer’s language.
- **Morning-after check-in** — automated 8 AM Telegram/call questions about frost seen, action taken and damage; answers feed back into the model evaluation.
- **Alert deduplication** — DynamoDB conditional writes ensure one alert per field/night/level.
- **CloudWatch metrics & dashboard** — pipeline executions, Lambda errors/duration, `Paala/AlertsSent`, `Paala/GuardRejections`.

### Frost & Data Pipeline

- **Open-Meteo live ingest** — deterministic forecast + 71-member ensemble (ICON-EPS + GEFS).
- **Replay ingest** — historical forecast as issued + ERA5 overnight minimum.
- **Canopy frost model** — radiative cooling model with cloud, wind, humidity and soil heat blend; ensemble frost probability; GDD/DAS crop stage risk weights; staleness checks.
- **Step Functions orchestration** — ListFields → Map(Ingest → Model → Persist → ShouldAlert → Notify) with retries, catch blocks, failed-run recording and per-field isolation.
- **Calibration & backtest** — bias/spread calibration against IMD station data and ERA5; validated across 5,934 GFS station-nights.

---

## Architecture

```mermaid
flowchart TD
    subgraph Farmer["Farmer / Browser"]
        WEB["Next.js 16 Web App<br/>(TypeScript, Tailwind, Recharts, Leaflet)"]
        TG["Telegram App<br/>(@Paala_Bot)"]
        PHONE["Phone / Email"]
    end

    subgraph Edge["AWS Edge & API"]
        COG["Amazon Cognito<br/>User Pool + Hosted UI"]
        APIGW["Amazon API Gateway<br/>HTTP API"]
        APIL["API Lambda<br/>Node.js / TypeScript<br/>Fields · Tonight · Replay · Runs<br/>History · Chat · Test-call"]
    end

    subgraph Orch["Orchestration & Scheduling"]
        SCHED["Amazon EventBridge Scheduler<br/>Every3h · Daily 16:30 IST · Morning 08:00 IST"]
        SFN["AWS Step Functions<br/>paala-pipeline (STANDARD)<br/>Map + Retry + Catch"]
    end

    subgraph Model["Data & Frost Model"]
        ING["Ingest Lambda<br/>Open-Meteo live / historical / ERA5"]
        MODEL["Model Lambda<br/>Python + NumPy<br/>Canopy temp · Probability · Risk · Action"]
        PERSIST["Persist Lambda<br/>writes paala-runs"]
    end

    subgraph Alerts["Alerts & AI"]
        NOTIFY["Notify Lambda<br/>Templates → Bedrock → Guard<br/>Dedupe → Polly → Telegram/SNS/Call"]
        CHAT["Chat Lambda<br/>Grounded Ask Paala"]
        WEBHOOK["Telegram Webhook Lambda<br/>/start linking · Check-in answers"]
        CHECKIN["Check-in Sender Lambda<br/>08:00 IST questions"]
        VOICE["Voice Lambda<br/>Twilio alert & check-in calls"]
    end

    subgraph Data["Data & Storage"]
        DDB[("Amazon DynamoDB<br/>paala-fields · paala-runs · paala-alerts")]
        S3AUDIO[("Amazon S3<br/>Polly MP3 audio bucket")]
        S3FIX[("Amazon S3<br/>fixtures (demo/replay)")]
        SSM["AWS Systems Manager<br/>Parameter Store<br/>Telegram & Twilio secrets"]
    end

    subgraph AI["AWS AI & Messaging"]
        BEDROCK["Amazon Bedrock<br/>Nova Lite (Converse)"]
        POLLY["Amazon Polly<br/>Hindi neural voice"]
        SNS["Amazon SNS<br/>paala-alerts email topic"]
    end

    subgraph Obs["Observability & IaC"]
        CW["Amazon CloudWatch<br/>Dashboard · Alarms · Metrics · Logs"]
        SAM["AWS SAM / CloudFormation<br/>single template deploy"]
    end

    WEB -->|"Sign in (standard mode)"| COG
    WEB -->|"HTTPS REST"| APIGW
    COG -.->|"JWT authorizer"| APIGW
    APIGW --> APIL
    APIL -->|"field ownership / runs"| DDB
    APIL -->|"start replay"| SFN
    APIL -->|"ask about field"| CHAT
    APIL -->|"test call"| VOICE

    SCHED -->|"live run every 3 h / 16:30 IST"| SFN
    SFN --> ING
    SFN --> MODEL
    SFN --> PERSIST
    SFN --> NOTIFY
    ING -->|"forecast + 71-member ensemble"| OPENMETEO["Open-Meteo APIs<br/>forecast · ensemble · historical · ERA5"]
    ING --> S3FIX
    PERSIST --> DDB
    NOTIFY --> BEDROCK
    NOTIFY --> POLLY
    POLLY --> S3AUDIO
    NOTIFY -->|"sendMessage + sendAudio"| TG
    NOTIFY -->|"publish"| SNS
    NOTIFY -->|"async invoke"| VOICE
    NOTIFY -->|"dedupe / alert payload"| DDB
    NOTIFY --> SSM
    WEBHOOK -->|"link field / check-in"| DDB
    WEBHOOK --> SSM
    CHAT --> BEDROCK
    CHECKIN --> TG
    CHECKIN --> VOICE
    VOICE --> PHONE
    SNS --> PHONE
    APIGW --> WEBHOOK
    APIL -->|"Bedrock chat"| BEDROCK
    SFN -.-> CW
    APIL -.-> CW
    NOTIFY -.-> CW
```

### Live forecast flow

1. **Schedule or manual trigger** starts `paala-pipeline` in Step Functions (`{"mode":"live",...}`).
2. **ListFields** scans active fields from `paala-fields`.
3. **Map** runs each field independently (max concurrency 5):
   - **Ingest** fetches the Open-Meteo forecast + 71-member ensemble and normalizes the data.
   - **Model** computes hourly canopy temperature, 71-member frost probability, risk level, action deadline and facts.
   - **Persist** writes the output to `paala-runs` (live runs expire after 14 days).
   - **ShouldAlert** sends only live, fresh, non-stale `MEDIUM`/`HIGH` runs to Notify.
   - **Notify** claims dedupe, renders template, tries Bedrock rewrite, validates with the number guard, generates Polly audio, sends Telegram + email + optional call, and stores the alert.
4. Failures are caught per field → `RecordFailure` writes a `FAILED` run and the Map continues for other fields.

### Replay flow

- API `POST /public/replay` or `POST /replay` starts a replay execution; Map runs ingest (historical forecast + ERA5) → model → persist.
- Replay is never alerted (`ShouldAlert` checks `mode == "live"`).
- The website polls `GET /runs/{runId}` or `GET /public/runs/{runId}` and renders the forecast curve, observed ERA5 minimum and ±σ band.

### Alert delivery channels

| Channel | Implementation | When used |
|---|---|---|
| Telegram text + voice | Notify Lambda → Telegram Bot API (Polly MP3) | Field is linked via `/start` |
| Email | Notify Lambda → SNS topic `paala-alerts` | Field has email + confirmed subscription |
| Phone call | Notify Lambda → Voice Lambda → Twilio | Field has phone + `callOptIn: true` + Twilio SSM config |
| Web dashboard | Next.js → API Gateway → DynamoDB | Always after a successful live run |

---

## Model Overview

The frost model is pure Python + NumPy (`model/paala_model/`) and also runs as a Lambda.

### Canopy temperature

```text
c        = max(cloud_cover_low, 0.5 × cloud_cover_total) / 100
f_cloud  = 1 − c                         # clouds trap outgoing longwave heat
f_wind   = exp(−wind / w0)               # wind mixes warmer air down
f_hum    = clamp((T2m − Td) / 5, 0.3, 1) # humid air slows cooling

ΔT       = ΔTmax × f_cloud × f_wind × f_hum × [is_day == 0]
T_canopy = (1 − α) × (T2m + bias − ΔT) + α × T_soil_0

p_frost  = Φ(−T_canopy / σ)
```

- With the 71-member ensemble, `T_canopy` is computed per member and `p` is the mean probability across members (member σ = 0.8 °C); the deterministic forecast + fitted σ is used for replay.
- **Risk** = `p_frost_night × stage.weight`, with `p_frost_night = max hourly pFrost` from 18:00 → 09:00.
- **Levels:** `HIGH ≥ 0.50`, `MEDIUM ≥ 0.30`, `LOW ≥ 0.10`, else `NONE`.
- **Crop stages:** Mustard uses GDD thresholds (vegetative / flowering / pod / maturity) or DAS fallback; wheat weight 0.3; potato/chickpea configurable.
- **Action:** latest start = `min(22:00, frostOnset − 4 h)`, intersected with power window:
  - `IRRIGATE_LIGHT` — usable power window overlaps the deadline;
  - `IRRIGATE_LIGHT_POWER_CONFLICT` — power arrives too late, contact KVK;
  - `WATCH` — LOW risk; `NONE` — no action / stale.
- **Staleness:** data older than 6 h or >3 overnight nulls in a required input array → `stale: true`, level `NONE`, action `NONE`. The API also retires stale live advice at noon IST / after 6 h.
- **Facts:** formatted strings (`minCanopy`, `coldestHour`, `latestStart`, `pFrostPct`, `frostHours`) are the **only numbers** allowed in alert text; the number guard enforces this.

### Measured validation

![Average absolute station temperature error in °C, raw versus corrected. IFS 1.54 to 1.40, GFS 3.49 to 1.55, ICON 1.66 to 1.49.](docs/validation.svg)

Walk-forward evaluation across **5,934 GFS station-nights** (no future data in training):

| GFS warning rule | Cold nights caught | Missed | False alarms |
|---|---:|---:|---:|
| Raw minimum ≤ 4 °C | 8 | 238 | 4 |
| Corrected minimum ≤ 4 °C | 97 | 149 | 54 |
| Corrected probability ≥ 20% | 168 | 78 | 265 |

Correction caught **89 additional cold nights** at the cost of 50 more false alarms vs raw threshold. Full winter tables for IFS/GFS/ICON are in [`docs/validation.md`](docs/validation.md). These results test the base forecast correction against station air temperatures; field frost, crop damage and yield saved are not independently measured.

### What Paala is not

- **Not an official IMD warning.** Paala is an advisory estimate.
- **Not an insurance or compensation assessment.**
- **Not a measurement of leaf temperature** — canopy temperature is modelled; only forecast bias/spread are calibrated against stations.
- **Not a replacement for local KVK advice.**

---

## AWS Services Used

| Service | Role in Paala |
|---|---|
| **AWS Lambda** | Python functions for ingest, model, persist, alerts, Telegram webhook/check-in, voice; Node.js/TypeScript API Lambda |
| **AWS Step Functions (STANDARD)** | `paala-pipeline` workflow: ListFields → Map(Ingest → Model → Persist → ShouldAlert → Notify) with retries/catches |
| **Amazon DynamoDB** | `paala-fields`, `paala-runs` (GSI `byRunId`, TTL), `paala-alerts` (conditional-put dedupe) |
| **Amazon API Gateway (HTTP API)** | REST API for fields, tonight, replay, runs, history, chat, health |
| **Amazon Cognito** | User pool, hosted UI, OAuth PKCE login, JWT authorizer, per-owner field access |
| **Amazon EventBridge Scheduler** | `Every3h`, `Daily1630` IST forecast runs; `Morning0800` check-in |
| **Amazon S3** | Polly MP3 audio storage (30-day lifecycle), fixture bucket for demo mode |
| **Amazon SNS** | `paala-alerts` topic for email alerts |
| **Amazon Bedrock (Nova Lite)** | Alert rewriting via Converse + grounded Ask Paala chat |
| **Amazon Polly** | Hindi neural voice (Kajal; Aditi fallback) |
| **Amazon CloudWatch** | Dashboard, failed-execution alarm, custom metrics (`Paala/AlertsSent`, `Paala/GuardRejections`), Lambda logs |
| **AWS SAM / CloudFormation** | Single IaC template for all infrastructure |
| **AWS Systems Manager Parameter Store** | Telegram bot token/webhook secret, Twilio credentials |

**AWS open-source stack used:** AWS SAM CLI (`sam build`/`sam deploy`), AWS SDK for JavaScript v3, Python `boto3`, esbuild (bundles the TypeScript Lambda), Node.js/Python Lambda runtimes.

---

## Repository Structure

```text
Paala/
├── contracts/                  # Frozen contracts & JSON schemas
│   ├── openapi.yaml            # HTTP API contract
│   ├── alert_payload.schema.json
│   ├── ingest_output.schema.json
│   ├── model_output.schema.json
│   ├── dynamodb.md
│   └── sfn_io.md
├── fixtures/                   # Real Open-Meteo / ERA5 / IMD fixtures & samples
│   ├── om_*.json
│   ├── model_output_sample.json
│   ├── ingest_output_*.json
│   └── obs_*.csv
├── model/                      # P1: Frost model (Python + NumPy)
│   ├── paala_model/            # canopy, stage, risk, action, run, config
│   ├── handler.py              # Model Lambda entry
│   ├── tools/                  # calibration & validation scripts
│   └── tests/
├── infra/                      # P2: Infrastructure & orchestration
│   ├── template.yaml           # SAM template (Lambdas, DynamoDB, API, Cognito, S3, SNS, Scheduler, CloudWatch)
│   ├── statemachine/paala.asl.json
│   ├── functions/              # ingest, list_fields, persist, api (Node/TS)
│   ├── events/                 # sample Step Functions inputs
│   └── scripts/                # readiness, cost, demo & local pipeline checks
├── alerts/                     # P4: Alerts, AI, Telegram, Voice
│   ├── functions/notify/       # templates, guard, bedrock, polly, telegram, sns, dedupe, handler, chat
│   ├── functions/telegram_webhook/  # linking, check-in, check-in sender
│   ├── functions/voice/        # Twilio IVR alert & check-in calls
│   └── tests/                  # mocked-AWS unit tests
├── web/                        # P3: Next.js App Router frontend
│   ├── app/                    # routes: /, /setup, /field/[id], /replay, /area, /guide,
│   │                           #         /help, /how-it-works, /judges, /track-record, /profile, /demo
│   ├── components/             # Tonight, charts, map, setup, chat, mono/theme, intro, settings
│   ├── lib/                    # api client, i18n, session, advice, outlook, types, scene state
│   ├── mocks/                  # local sample model outputs
│   └── tests/                  # Vitest + React Testing Library
├── docs/                       # Design, model, alerts, validation, operations, readiness
└── README.md
```

---

## API Endpoints

Base URL: `https://<api-id>.execute-api.ap-south-1.amazonaws.com` (stack output `ApiUrl`).

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /fields` | Account / demo | List fields owned by signed-in user |
| `POST /fields` | Account / demo | Register a field, return `fieldId` + Telegram deep link |
| `GET /fields/{fieldId}` | Account / demo | Field record + `telegramLinked` + link/QR data |
| `PATCH /fields/{fieldId}` | Account / demo | Update field name, sowing date, power window, language, email, phone, call opt-in |
| `GET /fields/{fieldId}/tonight` | Account / demo | Latest fresh live model output, or `404 {"status":"pending"}` |
| `GET /fields/{fieldId}/history` | Account / demo | Past nights + morning check-in outcomes |
| `POST /fields/{fieldId}/history` | Account / demo | Submit morning frost/action report (after 8 AM IST) |
| `POST /fields/{fieldId}/test-call` | Account / demo | Trigger a test voice call (max 3/day) |
| `POST /fields/{fieldId}/chat` | Account / demo | Ask Paala about the field’s fresh forecast |
| `POST /replay` | Account / demo | Start a historical replay execution |
| `GET /runs/{runId}` | Account / demo | Poll replay/live run status + output + observed |
| `POST /public/replay` | Public | Start a fixed demo-night replay without account |
| `GET /public/runs/{runId}` | Public | Poll public demo replay |
| `POST /public/chat` | Public | Ask Paala on the historical demo night |
| `GET /health` | Public | Service health + latest successful live run |
| `POST /telegram/webhook` | Telegram secret header | Telegram `/start` linking, check-in answers, photos |
| `POST /voice/alert`, `POST /voice/checkin` | Twilio signature | Twilio voice webhooks |

Full request/response schemas: [`contracts/openapi.yaml`](contracts/openapi.yaml).

---

## Data Model

### `paala-fields`
- PK `fieldId` (`f_` + 16 random chars)
- GSI `byOwner` on `ownerId`; GSI `byChat` on `telegramChatId`
- Attributes: `name`, `lat`, `lon`, `crop`, `sowingDate`, `powerStart`, `powerEnd`, `lang`, `email`, `phone`, `callOptIn`, `telegramCode` (one-time link code), `telegramChatId`, `ownerId`, `createdAt`, `active`

### `paala-runs`
- PK `fieldId`, SK `runKey` (`live#YYYY-MM-DDTHH:MM` or `replay#night#runId`)
- GSI `byRunId` on `runId`
- Attributes: `runId`, `mode`, `night`, `level`, `risk`, `status` (`RUNNING/SUCCEEDED/FAILED`), `output` (JSON), `observed` (JSON), `error`, `notifyError`, `ownerId`, `ttl` (live runs: 14 days)

### `paala-alerts`
- PK `fieldId`, SK `alertKey` (`night#<night>#<level>`, `checkin#<night>`)
- Dedupe: conditional put `attribute_not_exists(alertKey)`; one alert per field/night/level
- Stores alert payload: `alertId`, `textTemplate`, `textFinal`, `guard`, `audioS3Key`, `channels`, `sentAt`

---

## Local Development

### Prerequisites

- Node.js 22+ (Node 26 works for the TypeScript API tests)
- Python 3.12+ with `numpy`, `jsonschema`, `pytest`
- AWS SAM CLI + AWS CLI configured for deployment
- Internet access for Open-Meteo and (optional) Bedrock/Polly

### Frontend

```bash
cd web
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

Environment variables (`web/.env.local`):

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Deployed HTTP API URL (`ApiUrl` stack output, no trailing slash) |
| `NEXT_PUBLIC_COGNITO_ISSUER` | Cognito pool issuer (`CognitoIssuer`) |
| `NEXT_PUBLIC_COGNITO_CLIENT_ID` | Cognito app client ID (`CognitoClientId`) |
| `NEXT_PUBLIC_COGNITO_DOMAIN` | Cognito hosted UI domain (`CognitoDomain`) |
| `NEXT_PUBLIC_USE_MOCKS` | `0` for real API; `1` for local sample data in dev/tests |
| `NEXT_PUBLIC_DEMO_FIELD_ID` | Optional demo field card on Home |
| `NEXT_PUBLIC_DEMO_NO_AUTH` | Set `0` to force Cognito auth; default demo branch bypasses auth outside tests |

**Demo branch note:** branch `demo/no-auth` bypasses Cognito for hackathon/demo deployment (API Gateway routes have no JWT authorizer; API Lambda uses a shared `demo-user` owner; frontend uses a demo token). For real farmer deployments use the Cognito-secured configuration and set `NEXT_PUBLIC_DEMO_NO_AUTH=0`.

### Model & fixtures (no AWS)

```bash
# Python environment: numpy, jsonschema, pytest
python -m model.paala_model.run fixtures/ingest_output_replay_2026-01-24.json \
  --field fixtures/field_replay_2026-01-24.json

python model/tools/judge_report.py        # rebuild validation chart/tables
python infra/scripts/local_pipeline_check.py --mode replay
```

### Alerts tests

```bash
py -m pytest alerts/tests -q
```

### API tests (Node built-in test runner)

```bash
cd infra/functions/api
node --test
```

Optional typecheck/build after `npm install`:

```bash
npm run typecheck
npm run build
```

### Web tests

```bash
cd web
npm test
npm run typecheck
npm run build
```

> On Node 26, Vitest can require `NODE_OPTIONS=--no-experimental-webstorage` so jsdom `localStorage` works reliably.

---

## AWS Deployment

### 1. Deploy the SAM stack

```bash
cd infra
sam build
sam deploy --guided
```

Recommended parameters:

| Parameter | Value |
|---|---|
| `WebOrigin` | `https://paala.vercel.app` (no trailing slash) |
| `TelegramBotUsername` | your bot username without `@` (e.g. `Paala_Bot`) |
| `BedrockModelId` | `us.amazon.nova-lite-v1:0` (or region-available model) |
| `BedrockRegion` | region where Bedrock Converse is available (e.g. `us-east-1`) |
| `VoiceWebhookBase` | your API URL |

Stack outputs include `ApiUrl`, `StateMachineArn`, `AudioBucketName`, `AlertTopicArn`, `FieldsTableName`, `RunsTableName`, `AlertsTableName`, `CognitoIssuer`, `CognitoClientId`, `CognitoDomain`.

**Note:** the template ships with `Every3h`, `Daily1630` and `Morning0800` schedules **DISABLED** by default. Enable them in **EventBridge → Scheduler → Schedules** after deploy, or change `State: DISABLED` to `State: ENABLED` in `infra/template.yaml` before deploying.

### 2. Seed SSM parameters

Create in **Systems Manager → Parameter Store**, region `ap-south-1`:

| Name | Type | Value |
|---|---|---|
| `/paala/telegram/token` | SecureString (or String for quick demo) | Telegram bot token from @BotFather |
| `/paala/telegram/webhook_secret` | SecureString (or String for quick demo) | random long secret used in `setWebhook` |
| `/paala/twilio/account_sid` | String | optional — Twilio Account SID |
| `/paala/twilio/auth_token` | SecureString | optional — Twilio auth token |
| `/paala/twilio/from_number` | String | optional — Twilio caller number (E.164) |

If using `SecureString`, ensure the `NotifyFn` and `TelegramWebhookFn` execution roles have `kms:Decrypt` permission (`alias/aws/ssm`).

### 3. Set the Telegram webhook

Open (replace placeholders):

```text
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<API_ID>.execute-api.ap-south-1.amazonaws.com/telegram/webhook&secret_token=<WEBHOOK_SECRET>&drop_pending_updates=true
```

Check:

```text
https://api.telegram.org/bot<BOT_TOKEN>/getWebhookInfo
```

`url` must match your `/telegram/webhook` route, `pending_update_count` should be 0, and `last_error_message` should be absent.

### 4. Optional alert channels

- **Email:** SNS → Topics → `paala-alerts` → Create subscription → Protocol `Email` → your email → confirm the subscription link.
- **Phone calls:** create the Twilio SSM parameters above; trial accounts can call only verified numbers.
- **Telegram linking:** scan the QR from Setup/Settings or open the full link `https://t.me/<bot>?start=<fieldId>_<code>`. A plain `/start` without the field code cannot link a field.

### 5. Deploy the frontend

Deploy `web/` on Vercel (or Amplify/S3), setting `NEXT_PUBLIC_API_URL`, Cognito variables (standard mode) or demo mode, and `NEXT_PUBLIC_USE_MOCKS=0`. For Amplify/Vercel, `NEXT_PUBLIC_*` variables are embedded at build time — redeploy after changing them.

### 6. Manual live run & verification

Trigger a run immediately from **Step Functions → `paala-pipeline` → Start execution**:

```json
{"mode":"live","trigger":"manual"}
```

Wait for `SUCCEEDED`, then open `/field/<fieldId>`. Run `python infra/scripts/aws_readiness.py` with AWS credentials to audit stack status, health, tables, TTL, schedules and recent executions.

---

## Testing & Verification Summary

| Area | Command | What it covers |
|---|---|---|
| Frost model & ingest | `py -m pytest model/tests infra/functions/ingest/tests -q` | Canopy formula, worked example, risk/action, staleness, ensemble/replay ingest |
| Alerts & AI | `py -m pytest alerts/tests -q` | Templates, guard normalization/rejection, Bedrock/Polly/Telegram/SNS adapters, dedupe, webhook, check-in, voice |
| API Lambda | `cd infra/functions/api && node --test` | Field routes, ownership, replay/runs, tonight freshness, history, chat, test-call, public routes |
| Web app | `cd web && npm test && npm run typecheck && npm run build` | Components, i18n, account gate, offline forecast, replay, setup, judge simulation |
| Local pipeline | `python infra/scripts/local_pipeline_check.py --mode replay` | Fixture → ingest → model end-to-end without AWS |
| Deployment audit | `python infra/scripts/aws_readiness.py` | Deployed stack health, tables, TTL, schedules, recent executions |
| Cost estimate | `python infra/scripts/estimate_cost.py` | Monthly planning estimate |

---

## Limitations & Honest Notes

- **Canopy temperature is an estimate.** Only forecast bias and spread are calibrated against station data; field frost, leaf temperature, crop damage and yield saved are not directly measured. See [`docs/model.md`](docs/model.md) and [`docs/validation.md`](docs/validation.md).
- **Paala is not an IMD warning or insurance assessment.** Always confirm locally with KVK/IMD.
- **Replay observed value is ERA5 reanalysis** (coarse grid, often warmer than a station on clear calm nights), not a field measurement or press-reported station value; the UI labels it accordingly.
- **Staleness safety:** no advice is given when data is old (>6 h), >3 overnight nulls, or live advice expires at noon IST.
- **Open-Meteo free tier:** non-commercial use, up to 10,000 calls/day; commercial deployment needs an Open-Meteo plan. Attribution: Open-Meteo data CC BY 4.0; ERA5 contains modified Copernicus information.
- **Twilio trial limits:** calls only to verified numbers, trial notice + non-Indian caller ID, 30-day trial; real rollout needs an Indian provider with KYC.
- **Demo auth bypass:** the `demo/no-auth` branch disables Cognito/JWT for the hackathon demo and uses a shared demo owner; do not use it with real farmer data. Standard deployments should keep Cognito enabled and require sign-in/ownership.
- **Schedule defaults:** schedules are disabled in the template by default; enable them after deploy (or set `State: ENABLED` and redeploy) for unattended forecasts.
- **Retention:** live runs expire after 14 days via DynamoDB TTL; check-in answers remain in `paala-alerts`; long-term data retention requires an approved policy.
- **Number guard** checks numeric preservation in AI rewrites; it cannot verify every semantic claim or guarantee an accurate explanation.

---

## Data Sources, Credits & Licences

| What | Source | Licence / terms |
|---|---|---|
| Hourly forecast, 71-member ensemble, historical forecast | [Open-Meteo](https://open-meteo.com/), from DWD ICON / ICON-EPS and NOAA GFS / GEFS | **Weather data by [Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)** |
| ERA5 reanalysis (replay observed reference) | Copernicus Climate Change Service, via Open-Meteo archive API | Contains modified Copernicus Climate Change Service information, CC BY 4.0 |
| Observed minimum temperatures at Fatehpur (calibration only) | IMD press releases/bulletins; PTI reports citing Meteorological Centre Jaipur | Facts cited with links in `fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv`; not an IMD data product |
| Station data for multi-station validation | NOAA ISD / public station records | Cited in `fixtures/obs_station_pairs_nw_india.csv` |
| Map tiles | [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | ODbL |
| Mustard growth stages (GDD) | Singh, Lallu & Singh (2014), *Indian J Plant Physiol* 19(3): 238–243, [PMC4164837](https://pmc.ncbi.nlm.nih.gov/articles/PMC4164837/) | Cited |
| Frost and irrigation background | Snyder & de Melo-Abreu (2005), *Frost Protection*, [FAO](https://www.fao.org/4/y7223e/y7223e00.htm) | Cited |

---

## Team & Roles

Built by **Team Polar Bear** for WeMakeDevs × AWS Winter Hacks 2026:

- **Data & Frost Model** — Open-Meteo ingest, canopy frost model, calibration/backtest, crop stages, risk/action logic.
- **Orchestration & Infrastructure** — SAM/CloudFormation, Step Functions, DynamoDB, API Gateway, Cognito, EventBridge Scheduler, S3, SNS, CloudWatch, IAM.
- **Full-stack App** — Next.js/TypeScript frontend, Node/TypeScript API Lambda, onboarding, Tonight dashboard, replay, i18n, accessibility.
- **Alerts & AI** — Hindi/English templates, Bedrock rewrite + ground chat, number guard, Polly voice, Telegram/SNS/Twilio delivery, dedupe, webhook & morning check-in.

See [`docs/design.md`](docs/design.md), [`docs/model.md`](docs/model.md), [`docs/alerts.md`](docs/alerts.md), [`docs/operations.md`](docs/operations.md), [`docs/judge-demo.md`](docs/judge-demo.md), and [`docs/readiness.md`](docs/readiness.md) for deeper details.
