# Paala — P3 & P4 Implementation Plan

Planning-only document. No implementation code, dependencies, schemas, contracts or AWS resources are changed by this document.

Date: 2026-12-18  
Repository inspected at: `p3` branch (`1c1e3d8`, same commit as `main`)

---

## 1. Executive Summary — Current Repository State

### What exists now

- **P1 contracts and fixtures (on `main`):**
  - `contracts/ingest_output.schema.json`
  - `contracts/model_output.schema.json`
  - `contracts/sfn_io.md`
  - `contracts/dynamodb.md`
  - `fixtures/model_output_sample.json` (live, HIGH-risk synthetic night)
  - `fixtures/ingest_output_sample.json`
  - Open-Meteo live, ensemble, historical-forecast and ERA5 fixtures.
- **P1 model and ingest implementation is not on `main`.** It is on remote branch `origin/p1/model-core` (`602fe3b`), 22 files ahead of `main`:
  - `model/paala_model/*`, `model/handler.py`, model tests
  - `infra/functions/ingest/{handler,openmeteo}.py` and tests
  - Additional replay fixtures: `fixtures/ingest_output_replay_2026-01-24.json`, `fixtures/om_histfc_2026-01-24_25.json`, `fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv`
- **P2 infrastructure skeleton:**
  - `infra/template.yaml` defines DynamoDB tables `paala-fields`, `paala-runs`, `paala-alerts`, S3 `AudioBucket`, SNS `AlertTopic`, `ListFieldsFn`, `PersistFn`, and stubs for `IngestFn`, `ModelFn`, `NotifyFn`.
  - `infra/statemachine/paala.asl.json` implements `RouteByMode → WrapReplayField/ListFields → Map(Ingest → Model → SlimState → Persist → ShouldAlert → Notify/NoAlert)` with retries, catches and failure recording.
  - `infra/functions/list_fields/app.py` and `infra/functions/persist/app.py` are real P2 functions.
  - `infra/events/*.json` contains manual event samples.
- **Local skills/tools observed:** Node `v26.14.0`, npm `11.21.3`, Python 3.14 available; `aws` and `sam` CLIs are not on PATH.

### What is missing

- **P2 integration infrastructure:** no `HttpApi`/API Gateway, no `ApiFn`, no `WebhookFn`, no API routes, no CORS, no real `NotifyFn`/`IngestFn`/`ModelFn` swaps, no notify IAM policies or env vars beyond the stub, no SSM parameter wiring, no Amplify hosting.
- **P3:** no `contracts/openapi.yaml`, no `infra/functions/api/`, no `web/`, no tests, no `docs/design.md`.
- **P4:** no `contracts/alert_payload.schema.json`, no `fixtures/alert_payload_sample.json`, no `alerts/` code or tests, no real Telegram/Bedrock/Polly/SNS integration, no webhook Lambda, no `docs/alerts.md`.
- **Repo hygiene:** `README.md` is empty; `docs/` does not exist; `AGENTS.md` and the implementation-plan markdown are untracked.

### Planning conclusion

P3 and P4 can be developed **mock-first and contract-first** against the existing P1 fixtures and P2 contracts while P1's branch is merged and P2 wires deployment. The main implementation risks are integration boundaries that are not yet specified (OpenAPI/alert schema, Node API runtime in P2's template, webhook route, state-machine/replay key lifecycle, audio URL flow, P4 env/IAM). Those are documented in Section 7 rather than silently assumed.

---

## 2. Existing Architecture and Technology Stack

### Data/model pipeline (P1/P2)

```
Scheduler (live) ─┐
POST /replay ─────┴─► Step Functions paala-pipeline (STANDARD)
                          ├─ RouteByMode
                          ├─ WrapReplayField (replay) / ListFields (live)
                          └─ Map over fields (MaxConcurrency 5)
                               ├─ Ingest   (P1)   {field, mode, night}
                               ├─ Model    (P1)   {ingest, field}
                               ├─ Persist  (P2)   writes paala-runs
                               ├─ ShouldAlert     live && MEDIUM/HIGH && !stale
                               └─ Notify   (P4)   {model, field}
```

- **Current language/runtime baseline for existing Lambdas:** Python 3.12, arm64, SAM. `infra/template.yaml` has Python globals. P1 uses Python + numpy (numpy only in model). P2 functions use Python + boto3.
- **P3 technology direction (per assignment):** Node.js/TypeScript, with a Node API Lambda and Next.js/TypeScript frontend. This requires a P2 template update for the API function runtime/build (see Section 7 and 9).
- **P4 technology:** Python with boto3, matching the existing notify stub and P1/P2 Lambdas.
- **Frontend (planned):** Next.js App Router, TypeScript, Tailwind, Recharts, react-leaflet/OpenStreetMap, simple Hindi/English dictionary, Noto Sans Devanagari. Amplify Hosting from GitHub `main` with `web/` root (or fallback static hosting; deployment owned by P2 per current assignment).
- **Data/reuse sources:**
  - `fixtures/model_output_sample.json` — live HIGH output, 16 hourly rows, `fieldId: f_7Kx2ab`, facts `{minCanopy:"-0.9", coldestHour:"05:00", latestStart:"22:00", pFrostPct:"77", frostHours:"3"}`.
  - `contracts/model_output.schema.json` — strict `additionalProperties: false`; P3 must render nullable values.
  - `contracts/dynamodb.md` and `infra/template.yaml` — table keys, GSIs, TTL.
  - `infra/statemachine/paala.asl.json` — authoritative actual Lambda input shapes.
  - `fixtures/om_histfc_2026-01-11_12.json`, `fixtures/om_histfc_2026-01-25_26.json`, `fixtures/om_era5_2025-12-01_2026-01-31.json` — replay UI presets; P1 branch adds `om_histfc_2026-01-24_25.json` and `ingest_output_replay_2026-01-24.json`.

---

## 3. P3 Module-wise Implementation Roadmap

P3 owns:
- `contracts/openapi.yaml` (P3 lead; contract file is currently missing and must be agreed with P2/P4 before freeze)
- `infra/functions/api/` (Node/TypeScript API Lambda and tests)
- `web/` (Next.js frontend and tests)
- `docs/design.md`

No P3 module should edit `infra/template.yaml`, `infra/statemachine/paala.asl.json`, P1/P2 Python functions, or existing P1/P2 contracts. API Lambda packaging requirements are handed to P2 in `infra/functions/api/README.md`.

### P3-1 — OpenAPI Contract and Shared Types

**Objective:** Define the HTTP contract for all P3 endpoints and the P4 webhook endpoint so frontend, API Lambda, P2 routing and P4 webhook all implement the same request/response shapes.

**Exact files to create**
- `contracts/openapi.yaml`
- (during P3-2) `infra/functions/api/src/types.ts` generated/maintained from this contract

Endpoints to document:
- `POST /fields`
- `GET /fields/{fieldId}`
- `GET /fields/{fieldId}/tonight`
- `POST /replay`
- `GET /runs/{runId}`
- `GET /health`
- `POST /telegram/webhook` (implementation owned by P4; route owned by P2)

**Expected input/output**
- `POST /fields`: body `{name, lat, lon, crop, sowingDate, powerWindow:{start,end}, lang, email?}` → response `{fieldId, telegramLink}`.
- `GET /fields/{fieldId}`: field record + `telegramLinked` boolean.
- `GET /fields/{fieldId}/tonight`: latest live model output object (reference `contracts/model_output.schema.json`), or `404` `{status:"pending"}`.
- `POST /replay`: `fieldId` or ad-hoc `{lat, lon, crop, sowingDate, night, powerWindow}` (exact optional combinations must be finalized in this contract) → `{runId, status:"RUNNING"}`.
- `GET /runs/{runId}`: `{status, output?, observed?, error?, notifyError?}` for `RUNNING/SUCCEEDED/FAILED`.
- `GET /health`: `{ok/status, lastLiveRun}` shape to be finalized here.
- `POST /telegram/webhook`: Telegram Update request, response `200`/`401` per P4 webhook design.

**Dependencies:** P2 confirmation of API Gateway HTTP API event shape and route keys; P4 agreement on webhook request/response; P1 model output schema for `$ref`/definition. P3-2 onward consume this contract.

**Existing schemas/fixtures to reuse:** `contracts/model_output.schema.json`; `fixtures/model_output_sample.json` for examples; existing plan endpoint table.

**AWS services:** None directly. This contract drives `HttpApi` routing configured by P2.

**Environment variables / IAM:** None.

**Tests**
- OpenAPI structural lint (e.g. Redocly/Swagger parser tooling chosen during implementation).
- Example validation: sample tonight model output validates against the referenced model schema; sample request/response objects validate.
- Review check for the expected e2e consumer fields: `POST /fields .fieldId`, `GET tonight .summary`, `POST /replay .runId`, `GET runs .status/.output/.observed`.

**Definition of Done**
- Endpoint shapes, status codes, error envelope, and nullable fields are explicit.
- P2 and P4 have reviewed/acknowledged routing and webhook shapes.
- No existing P1/P2 contract file modified.

**Local verification**
- After implementation tooling is installed, validate `contracts/openapi.yaml` with the chosen OpenAPI linter/parser; run schema validation tests from P3-2/P4.

---

### P3-2 — API Lambda Scaffold + Field Endpoints (`POST /fields`, `GET /fields/{fieldId}`)

**Objective:** Build a standalone Node/TypeScript API Lambda with HTTP API v2 event parsing, routing, validation, DynamoDB field persistence/retrieval and reusable infrastructure for later API handlers.

**Exact files to create**
- `infra/functions/api/package.json`
- `infra/functions/api/package-lock.json` (generated during implementation)
- `infra/functions/api/tsconfig.json`
- `infra/functions/api/README.md` (P2 handoff: runtime, handler, build, env, IAM, route keys)
- `infra/functions/api/src/handler.ts` (exported Lambda handler)
- `infra/functions/api/src/router.ts`
- `infra/functions/api/src/config.ts`
- `infra/functions/api/src/http.ts` (HTTP API v2 parsing, JSON response/error helpers)
- `infra/functions/api/src/types.ts`
- `infra/functions/api/src/validation.ts`
- `infra/functions/api/src/ids.ts` / `src/time.ts` (or combined small helper)
- `infra/functions/api/src/repository/fields.ts`
- `infra/functions/api/src/handlers/fields.ts`
- `infra/functions/api/tests/fields.test.ts`
- `infra/functions/api/tests/router.test.ts`
- `infra/functions/api/tests/helpers/fake-fields-repo.ts`

**Expected input/output**
- Input: API Gateway HTTP API v2 event (`routeKey`, `pathParameters`, `body`, `isBase64Encoded`, etc.).
- `POST /fields` validates:
  - `name` non-empty string;
  - `lat`/`lon` numeric valid ranges;
  - `crop` in `mustard|potato|chickpea|wheat`;
  - `sowingDate` ISO `YYYY-MM-DD`;
  - `powerWindow.start/end` `HH:MM`;
  - `lang` in `hi|en`;
  - `email` optional valid if present.
- Stores flattened item matching `contracts/dynamodb.md`: `fieldId` (`f_` + 6 valid chars matching `^f_[A-Za-z0-9_-]{4,21}$`), `name`, `lat`, `lon`, `crop`, `sowingDate`, `powerStart`, `powerEnd`, `lang`, optional `email`, `createdAt` IST `+05:30`, `active: true`, no `telegramChatId` until webhook link.
- Returns `{fieldId, telegramLink}` where the Telegram start payload is a 24-hour, single-use opaque credential (not the fieldId); only its SHA-256 hash and expiry are stored.
- `GET /fields/{fieldId}` returns stored field record + `telegramLinked: true|false` (presence of `telegramChatId`), 404 if not found.
- Response envelope/error shape is whatever P3-1 freezes; recommended consistent JSON `{error:{code,message}}`.

**Dependencies:** P3-1 contract/types; P2 `paala-fields` item/GSI structure; P2 adds `TELEGRAM_BOT_USERNAME` env and `ApiFn` route. Can be implemented with in-memory fake repository before P2 infra exists.

**Existing schemas/fixtures to reuse:** `contracts/dynamodb.md` field attributes; field demo fixture `infra/events/field_demo.json`; model `fieldId` pattern.

**AWS services:** DynamoDB `paala-fields` (`PutItem`, `GetItem`); API Gateway HTTP API fronting Lambda (P2-managed).

**Required env vars / IAM**
- `FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE` (already globals in P2 template).
- `TELEGRAM_BOT_USERNAME` (missing from current template — P2 must add).
- IAM: `dynamodb:PutItem`, `dynamodb:GetItem` on fields table.
- Node Lambda runtime/build config in P2 template: proposed `Runtime: nodejs22.x`, `Handler: dist/handler.handler`, esbuild/TypeScript build (see Section 7/9).

**Unit and integration tests**
- Validation unit tests (valid/invalid payloads, boundary lat/lon, invalid crop/time, optional email).
- Repository tests with fake `FieldsRepository`; no AWS network.
- Handler/router tests using constructed API Gateway v2 events; verify routeKey `POST /fields`, `GET /fields/{fieldId}`; verify JSON serialization.
- `fieldId` pattern test and `telegramLink` format test.
- Test API responses contain no DynamoDB Decimal JSON-serialization errors.

**Definition of Done**
- `npm run typecheck`, `npm test` and `npm run build` succeed.
- Field creation/retrieval works against fake repository and payloads match P3-1 and DynamoDB contract.
- `infra/functions/api/README.md` lists exact P2 template requirements.

**Local verification**
- `cd infra/functions/api && npm test && npm run typecheck && npm run build` (after dependencies are installed).
- Optional local event invocation through the test harness/fake repository; no AWS credentials needed.

---

### P3-3 — API Tonight Endpoint (`GET /fields/{fieldId}/tonight`)

**Objective:** Return the latest successful live model output for a field to drive the Tonight dashboard.

**Exact files to create/modify**
- `infra/functions/api/src/repository/runs.ts` (new; shared with P3-4)
- `infra/functions/api/src/handlers/tonight.ts`
- `infra/functions/api/src/router.ts` (register route)
- `infra/functions/api/tests/tonight.test.ts`
- `infra/functions/api/tests/helpers/fake-runs-repo.ts`

**Expected input/output**
- Input: `fieldId` path parameter from API Gateway event.
- Query logic against `paala-runs`: PK `fieldId`, SK `begins_with(runKey, "live#")`, descending order; find the latest item with `status == "SUCCEEDED"` and parse its `output` JSON string. If no successful live run exists (including if only RUNNING/FAILED items exist), return `404` with `{status:"pending"}`.
- Output on success: the parsed model output object at top level (so consumers can use `.summary`, `.hourly`, `.action`, `.facts`, etc.). Do not wrap under another key unless P3-1 explicitly changes this.
- Handle malformed `output` JSON as a server error; do not invent output.
- Decide/document whether a stale output is still returned with `stale: true` (the model output already contains the stale flag; the plan expects the UI to show stale notice).

**Dependencies:** P3-2 repository/http scaffolding; P2 Persist item shape (`status`, `output` JSON string, `runKey`, `mode`); P2 needs no new resource beyond runs table.
**Existing schemas/fixtures to reuse:** `fixtures/model_output_sample.json`; `contracts/model_output.schema.json`; `contracts/dynamodb.md`.

**AWS services:** DynamoDB `paala-runs` Query with GSI/table key; `dynamodb:Query` IAM.

**Environment variables / IAM:** `RUNS_TABLE`; IAM `dynamodb:Query` on runs table. (If DynamoDB pagination is needed, tests cover it.)

**Tests**
- Empty table → 404 pending.
- RUNNING only / FAILED only → 404 pending.
- Latest SUCCEEDED selected, descending order respected; earlier successful run ignored.
- Output JSON parsed; Decimal/undefined serialization verified; malformed JSON handling.
- Route dispatch and 404 shape tests.

**Definition of Done**
- `GET /fields/{fieldId}/tonight` behavior matches P3-1 and uses the actual Persist item shape; tests green.
- No AWS calls in default unit tests.

**Local verification**
- `npm test -- tonight` and `npm run build` in `infra/functions/api/`.
- Optionally invoke handler with a fake API Gateway event and in-memory fake repo.

---

### P3-4 — API Replay and Run Status (`POST /replay`, `GET /runs/{runId}`)

**Objective:** Start replay executions via Step Functions, track the RUNNING run item, and expose run status/output/observed data to the Replay page.

**Exact files to create/modify**
- `infra/functions/api/src/handlers/replay.ts`
- `infra/functions/api/src/handlers/runs.ts`
- `infra/functions/api/src/services/sfn.ts`
- `infra/functions/api/src/repository/runs.ts` (extend for replay put/query)
- `infra/functions/api/src/router.ts` (register routes)
- `infra/functions/api/tests/replay.test.ts`
- `infra/functions/api/tests/runs.test.ts`

**Expected input/output**
- `POST /replay` request per P3-1 (existing fieldId or ad-hoc fields; exact body contract must be finalized). Validation/synthesis must produce all keys required by `WrapReplayField` in the actual ASL:
  - `mode: "replay"`
  - `runId` matching `^r_[A-Za-z0-9_-]+$` (e.g. generated unique `r_...`)
  - `night` ISO date
  - `field` with `fieldId` matching `^f_[A-Za-z0-9_-]{4,21}$`, `name`, `lat`, `lon`, `crop`, `sowingDate`, `powerStart`, `powerEnd`, `lang`
  - For existing `fieldId`, read field from `paala-fields` and derive field object; for ad-hoc, generate a valid synthetic `f_` fieldId and supply defaults for missing `name`/`lang` only after agreeing them in P3-1. Map `powerWindow.start/end` → `powerStart/powerEnd`.
- Execution order should be race-safe: write `RUNNING` item first (or otherwise agree with P2), call `StartExecution`, and on execution-start failure clean up/mark the item failed. Exact order/cleanup belongs in P3-1/P2 coordination.
- RUNNING item: PK `fieldId`, SK `replay#{night}#{runId}`, `runId`, `mode: "replay"`, `night`, `status: "RUNNING"`; no `ttl`; do not write fields that conflict with P2 Persist's later `put_item` overwrite.
- Response: `{runId, status: "RUNNING"}`.
- `GET /runs/{runId}`: Query `paala-runs` GSI `byRunId`; parse:
  - `status`: RUNNING / SUCCEEDED / FAILED
  - `output`: parsed JSON object if present (SUCCEEDED)
  - `observed`: parsed object from item `observed` JSON string or `output.observed` (must not return raw string twice; define one shape in P3-1)
  - `error` / `notifyError`: parsed/present per actual ASL failure shapes
  - 404 if not found.

**Dependencies:** P3-1 contract; P3-2 router/repo; P2 ASL start input, Persist key `replay#night#runId`, GSI `byRunId`, failed/notifyError item updates; P1 model uses `field.runId` injected by ASL. P2 must add `STATE_MACHINE_ARN` env and `states:StartExecution` IAM.

**Existing schemas/fixtures to reuse:** `contracts/sfn_io.md` start input; `infra/events/replay.json` (but its fieldId is invalid — see mismatches); `contracts/dynamodb.md`; `fixtures/model_output_sample.json` for run response shape.

**AWS services:** DynamoDB `paala-fields` GetItem, `paala-runs` Put/Query/Update/Delete; Step Functions `StartExecution`.

**Environment variables / IAM**
- `RUNS_TABLE`, `FIELDS_TABLE`, `STATE_MACHINE_ARN`.
- IAM: `dynamodb:GetItem` on fields; `dynamodb:PutItem`, `dynamodb:Query`, `dynamodb:UpdateItem`, `dynamodb:DeleteItem` on runs; `states:StartExecution` on the state machine ARN.

**Tests**
- Existing-field replay: reads field, builds exact ASL input, starts execution, writes RUNNING item with exact `replay#night#runId` key, returns runId.
- Ad-hoc replay: validates required fields, generates valid `f_...` fieldId and `r_...` runId, emits all ASL-required field keys.
- StartExecution failure: no stale RUNNING item / cleanup test.
- GET runs: RUNNING (no output), SUCCEEDED with output/observed, FAILED with error, notifyError handling, not found 404.
- Verify GSI query usage and parse of DynamoDB JSON strings.

**Definition of Done**
- Replay start payload matches the actual ASL/Step Functions contract exactly in tests.
- Run item writes use the exact key format shared with P2 Persist.
- README handoff lists required env/IAM/routes; tests/build green.

**Local verification**
- `cd infra/functions/api && npm test && npm run typecheck && npm run build` with fake SFN/Dynamo repositories.
- No AWS calls; integration with real SFN is a P2 deployment check later.

---

### P3-5 — API Health Endpoint (`GET /health`)

**Objective:** Provide a lightweight health response for deployment checks and the website.

**Exact files to create/modify**
- `infra/functions/api/src/handlers/health.ts`
- `infra/functions/api/src/router.ts`
- `infra/functions/api/tests/health.test.ts`

**Expected input/output**
- `GET /health` → `{ok: true, lastLiveRun: ...}` with exact `lastLiveRun` shape finalized in P3-1 (recommendation: latest live successful run summary or `null`). Implementation must not assume a non-existent mode GSI: `paala-runs` PK is `fieldId`, so a small `Scan` with filter on `mode`/`runKey`/`status` (or an agreed cheap strategy) is required; document cost/table-size assumption.
- If no runs exist, return ok with `lastLiveRun: null`.

**Dependencies:** P3-1; P3-2 router; P2 runs table/GSI; coordinate exact response shape.
**Existing schemas/fixtures to reuse:** `contracts/dynamodb.md`; `fixtures/model_output_sample.json` for last run example.

**AWS services:** DynamoDB Scan/Query on `paala-runs`; IAM `dynamodb:Scan`/`Query`.

**Environment variables / IAM:** `RUNS_TABLE`; IAM read/scan access on runs table (P2 API policy must include Scan if this implementation stands).

**Tests**
- Empty table returns ok + null; populated table selects latest live run; ignores failed/replay runs; malformed handling; route dispatch.

**Definition of Done:** Deployed-path contract matches P3-1; unit tests green; P2 is told about any Scan IAM requirement.

**Local verification:** `npm test -- health` + `npm run build`.

---

### P3-6 — Web Scaffold, Mock API Layer, i18n and Design Foundation

**Objective:** Establish the Next.js/TypeScript app foundation so all pages can be developed independently against fixtures before the real API is deployed.

**Exact files to create**
- `web/package.json`, `web/package-lock.json` (generated during implementation)
- `web/next.config.mjs` (or `.ts`)
- `web/tsconfig.json`
- `web/eslint.config.*`
- `web/tailwind.config.*`, `web/postcss.config.*`
- `web/app/layout.tsx`, `web/app/globals.css`
- `web/lib/types.ts` (model output, field, replay/run, API response types)
- `web/lib/api.ts` (real/mock switch)
- `web/lib/i18n.tsx` (or `web/lib/i18n/index.ts`) + `web/lib/i18n/en.json`, `web/lib/i18n/hi.json`
- `web/mocks/model-output-live.json` (derived from `fixtures/model_output_sample.json`; note source/keep in sync)
- `web/mocks/model-output-replay.json` (to be added when P1 replay fixture/output is available; UI can start with live mock)
- `web/tests/setup.ts`
- `web/tests/api-mock.test.ts`
- `web/tests/i18n.test.ts`

**Expected input/output**
- `lib/api.ts` exports typed functions for: `createField`, `getField`, `getTonight`, `createReplay`, `getRun`, `getHealth` (names finalized here).
- `NEXT_PUBLIC_USE_MOCKS=1` returns fixture data and simulates replay RUNNING→SUCCEEDED transitions for polling tests; real mode calls `NEXT_PUBLIC_API_URL`.
- i18n provider/toggle supports Hindi and English; every visible string on implemented pages uses dictionary keys.
- Base design tokens: level badge colors, mobile-first 375px layout, Noto Sans Devanagari font setup.

**Dependencies:** P3-1 types/contract (types may be hand-mapped until generation tooling); no backend runtime required. Independent of P2 infra.
**Existing schemas/fixtures to reuse:** `fixtures/model_output_sample.json`; `contracts/model_output.schema.json`; field attributes from `contracts/dynamodb.md`.

**AWS services:** None (browser only). Deployment is P2/Amplify later.

**Environment variables / IAM:** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_USE_MOCKS`; no AWS credentials in frontend.

**Tests**
- Mock API returns fixture-shaped objects; real/mock switch test.
- i18n keys exist in both locales (key parity test).
- TypeScript compile/lint/build smoke test.

**Definition of Done**
- App builds and runs locally with `NEXT_PUBLIC_USE_MOCKS=1`; mock switch documented; base layout and i18n provider functional; tests green.

**Local verification**
- `cd web && npm test && npm run lint && npm run build`
- `NEXT_PUBLIC_USE_MOCKS=1 npm run dev` and open `http://localhost:3000` (after dependencies installed during implementation).

---

### P3-7 — Landing Page (`/`)

**Objective:** Present the pitch and entry points, including `"What Paala is not"`.

**Exact files to create**
- `web/app/page.tsx`
- `web/components/landing/*` (small sections/components as needed)
- `web/tests/landing.test.tsx`

**Expected input/output**
- Renders one-sentence pitch; buttons "Set up my field" (`/setup`) and "See a real frost night" (`/replay`); "What Paala is not" (not an IMD warning, not an insurance claim); language switch; links.
- No API call required.

**Dependencies:** P3-6 scaffold/i18n.
**Reuse:** plan content; `web/lib/i18n` dictionaries.
**AWS services:** None. **Env/IAM:** None.

**Tests:** Component renders all links and notices in both languages; snapshot/key coverage.

**DoD:** Page renders mobile-first, accessible contrast/focus, all strings localized; build/test green.

**Local verification:** `npm test -- landing`, open `/` in dev server.

---

### P3-8 — Setup / Onboarding Flow (`/setup`)

**Objective:** Let a user register a field with map pin, crop, sowing date, power window, language, optional email, and obtain the Telegram link + QR code.

**Exact files to create**
- `web/app/setup/page.tsx`
- `web/components/setup/FieldForm.tsx`
- `web/components/setup/MapPin.tsx` (client-only dynamic Leaflet component)
- `web/components/setup/PowerWindowFields.tsx`
- `web/components/setup/TelegramLinkCard.tsx` + QR code component
- `web/tests/setup.test.tsx`

**Expected input/output**
- Form fields per P3-1 `POST /fields`: name, lat/lon (default Fatehpur `27.99, 74.95`), crop, sowingDate, powerWindow start/end, lang, optional email.
- Submit calls `createField`; on success shows returned `telegramLink` and QR code; loading/error states.
- Map pin sets lat/lon; react-leaflet must be dynamically imported with SSR disabled; map tiles from OpenStreetMap with attribution.
- Language selector continuing into field/alert language.

**Dependencies:** P3-6 scaffold/api; P3-2 API contract for response; P4 webhook/link flow for real linking (link itself only needs bot username).
**Reuse:** field validation rules from P3-1; mock API response.
**AWS services:** None directly (browser → API Gateway). **Env/IAM:** `NEXT_PUBLIC_API_URL` (real mode only).

**Tests:** Form validation/submission mock; success renders link/QR; API error rendering; language switching; map component safely handles browser-only rendering (mock/dynamic); 375px layout check/manual.

**DoD:** Works end-to-end on mocks; request body matches P3-1 exactly; all strings localized; mobile usable.

**Local verification:** `npm test -- setup`, `NEXT_PUBLIC_USE_MOCKS=1 npm run dev`, test form submit in browser at 375px.

---

### P3-9 — Tonight Dashboard (`/field/[id]`)

**Objective:** Show the farmer-facing Tonight decision: risk level, canopy/air curves, action advice, stale/pending handling and alert audio when available.

**Exact files to create**
- `web/app/field/[id]/page.tsx`
- `web/components/tonight/LevelBadge.tsx`
- `web/components/tonight/TonightCard.tsx`
- `web/components/tonight/CanopyChart.tsx`
- `web/components/tonight/StageChip.tsx`
- `web/components/tonight/StaleNotice.tsx`
- `web/components/tonight/AudioPlayer.tsx`
- `web/tests/tonight.test.tsx`

**Expected input/output**
- Loads `GET /fields/{id}` and `GET /fields/{id}/tonight` via `lib/api.ts`.
- States: loading, pending (404 `{status:"pending"}`), error, success, stale (`output.stale === true`: show "Data is old: no advice right now.").
- Renders:
  - level badge for `NONE|LOW|MEDIUM|HIGH` with distinct accessible colors;
  - coldest hour/min canopy from summary/facts (handle null);
  - action advice: `IRRIGATE_LIGHT` deadline, `IRRIGATE_LIGHT_POWER_CONFLICT` conflict message, `WATCH`, `NONE`;
  - stage chip (handle `stage.gdd === null` — real P1 runtime may use DAS fallback);
  - last-updated time from `issuedAt`;
  - Recharts chart 18:00→09:00 with `t2m`, `tCanopy`, 0 °C reference line and frost probability band; handle hourly nulls;
  - Audio player only if a valid audio URL/source is available (see mismatch/risk about presigned URL; mock mode may use a placeholder/demo source only after decision).
- Bilingual labels; mobile 375px width.

**Dependencies:** P3-6 scaffold/i18n/api; P3-3 tonight endpoint contract; P1 model output schema/fixture. Audio player depends on P2/API audio URL decision.
**Reuse:** `fixtures/model_output_sample.json`; `contracts/model_output.schema.json`.

**AWS services:** None directly; API calls through P3 API. **Env/IAM:** `NEXT_PUBLIC_API_URL`/mocks only.

**Tests**
- Renders live sample fixture in both languages; level badge variants; stale state; pending/error/loading; null hourly values; power conflict action; stage gdd null; audio component rendered only when URL present.
- Component render at 375px (manual/visual or viewport test).

**DoD:** Sample fixture renders correctly at 375px; both languages switch all visible strings; chart has 0°C line and frost band; no crashes on nullable schema fields.

**Local verification:** `npm test -- tonight`, run dev server with mock mode and visit `/field/f_7Kx2ab`.

---

### P3-10 — Replay Page (`/replay`)

**Objective:** Let users replay historical frost nights using the API, poll execution status, and compare forecast curves with observed ERA5 minimum and uncertainty band.

**Exact files to create**
- `web/app/replay/page.tsx`
- `web/components/replay/ReplayControls.tsx`
- `web/components/replay/ReplayChart.tsx`
- `web/components/replay/RunStatus.tsx`
- `web/tests/replay.test.tsx`

**Expected input/output**
- Presets: confirmed supported nights from P1 fixtures: `2026-01-11` (11→12 Jan), `2026-01-24` (24→25 Jan, P1 branch fixture), `2026-01-25` (25→26 Jan); final labels/selection to be agreed with P1/P3 contract. Plan historically mentioned 12 Jan and 25–26 Jan; see mismatch.
- Submit `POST /replay`; receive `runId`; poll `GET /runs/{runId}` every 2 s with 60 s timeout; show RUNNING/SUCCEEDED/FAILED/poll-timeout states.
- Render chart: forecast T2m and canopy curves, 0°C reference, frost probability band; observed marker from `output.observed.minT2m` / top-level `observed`; ±σ band using `output.params.sigma` (semantics to be confirmed with P1/P3 — see mismatch); caption "Short-range forecast as issued. Observed minimum: ERA5 reanalysis / press-reported station value." with honest ERA5 caveat.
- Request body matches P3-1 replay request; ad-hoc defaults agreed there.

**Dependencies:** P3-6 scaffold/api; P3-4 replay/runs API contract; P1 replay model fixture/output (currently on P1 branch for 24→25; main has 11→12 and 25→26 Open-Meteo fixtures). Mock-first implementation can use a mock run status flow before real P1 integration.

**Existing schemas/fixtures to reuse:** Open-Meteo historical/ERA5 fixtures; P1 replay ingest/model output once available; model output schema.

**AWS services:** None directly; calls P3 API/Step Functions through backend. **Env/IAM:** frontend env only.

**Tests**
- Mock replay lifecycle RUNNING→SUCCEEDED; polling interval/timeout; failed/error state; presets submit correct request; chart renders observed marker and ±σ band; caption wording; i18n; empty/validation errors.

**DoD:** Replay flow works fully on mocks; polling stops on terminal states/timeout; chart and caption communicate ERA5 uncertainty honestly; tests/build green.

**Local verification:** `npm test -- replay`, dev server `/replay` in mock mode; later verify against P2-deployed API.

---

### P3-11 — Web Polish, Accessibility, Design Doc and Deployment Handoff

**Objective:** Finish production quality, documentation and prepare Amplify/static hosting input for P2.

**Exact files to create/modify**
- `web/components/*` accessibility/responsive polish
- `web/tests/` accessibility/key checks as needed
- `docs/design.md`
- `web/README.md`
- `web/amplify.yml` or equivalent only if required by P2 deployment ownership

**Expected input/output**
- Contrast/accessibility (target Lighthouse accessibility ≥ 90), Devanagari font fallback, focus states, reduced motion considerations, 375px and larger layouts.
- Loading/error/stale states audited across pages.
- `docs/design.md`: persona, Hindi-first/mobile-first choices, page flow, API/mock layer, accessibility, limitations, audio/error-band notes.
- Deployment handoff: build command, output directory, env vars `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_USE_MOCKS`, Amplify root `web/`.

**Dependencies:** P3-6 through P3-10 complete; P2 provides API URL and Amplify deployment; P4 docs/README coordinate.
**Existing schemas/fixtures:** All frontend fixtures; model schema.
**AWS services:** Amplify hosting (P2 deploy per assignment; proposed env config). **Env/IAM:** no AWS creds in frontend; Amplify env vars.

**Tests**
- `npm run lint`, `npm test`, `npm run build`; manual keyboard/contrast/375px checks; Lighthouse accessibility check when deployed/previewed.
- Verify all visible strings localized.

**DoD:** Build/test/lint green; responsive/accessibility checks documented; design doc complete; P2 has deployment configuration/handoff.

**Local verification:** `cd web && npm run lint && npm test && npm run build`; run dev server with mocks and manually audit; verify production build output.

---

## 4. P4 Module-wise Implementation Roadmap

P4 owns:
- `contracts/alert_payload.schema.json` (P4 lead; currently missing, must be agreed with P2/P3)
- `fixtures/alert_payload_sample.json`
- `alerts/functions/notify/`
- `alerts/functions/telegram_webhook/`
- `alerts/tests/`
- `alerts/scripts/`
- `docs/alerts.md`

No P4 module should edit P1/P2 files, `infra/template.yaml`, P2 contracts or AWS resources. P4 implementation matches the P2 stub Lambda path hint: `../alerts/functions/notify/`, handler `handler.lambda_handler`; webhook Lambda path `../alerts/functions/telegram_webhook/` (P2 wiring pending).

### P4-1 — Alert Payload Contract, Sample Fixture and Test Scaffold

**Objective:** Define and validate the alert payload output contract consumed by the Notify Lambda and stored in `paala-alerts`.

**Exact files to create**
- `contracts/alert_payload.schema.json`
- `fixtures/alert_payload_sample.json`
- `alerts/requirements-dev.txt`
- `alerts/tests/conftest.py`
- `alerts/tests/test_alert_schema.py`

Schema shape baseline from plan and `infra/stubs/notify/app.py`:
`alertId`, `fieldId`, `night`, `level`, `lang`, `textTemplate`, `textFinal`, `guard{passed,numbersFound,rejectedReason}`, `audioS3Key`, `channels{telegram,email}`, `sentAt`.

Open decisions to record in the contract PR:
- exact `channels` status enum (stub uses `"stub"`; real behavior needs values such as `sent|failed|skipped` or agreed set);
- whether schema validates the payload output only or also the DynamoDB item (item has extra PK/SK `fieldId`/`alertKey`);
- whether `audioS3Key` is nullable;
- `notifyError`/other run metadata is not part of alert payload.

**Expected input/output**
- Input: sample payload/fixtures; output: JSON Schema and sample fixture validating against it.

**Dependencies:** P4-8 outputs must conform; P2 alert table/plan expectations; no code dependency to start.
**Existing schemas/fixtures to reuse:** `fixtures/model_output_sample.json` (night, fieldId, facts, level), `contracts/dynamodb.md` alert table, `infra/stubs/notify/app.py` field naming.

**AWS services:** None. **Env/IAM:** None.

**Tests**
- `jsonschema` validation of sample fixture against new schema.
- Invalid cases rejected (missing guard fields, bad level/lang, malformed sentAt/time/status).
- Future handler tests import this schema to validate returned payloads.

**DoD:** Schema and sample fixture validate; P2/P4 agree on shape/enums; no existing contract modified; test suite scaffold can run with Python dev dependencies.

**Local verification:** `py -m pytest alerts/tests/test_alert_schema.py -q` (after dev dependency setup).

---

### P4-2 — Hindi/English Alert Templates (`templates.py`)

**Objective:** Produce fixed, safe templates whose only numbers come from `model.facts`, for HIGH/MEDIUM and power-conflict actions.

**Exact files to create/modify**
- `alerts/functions/notify/templates.py`
- `alerts/tests/test_templates.py`

**Expected input/output**
- Inputs: `model` (or level/action/facts), `field` (name, lang), selected action type; language `hi`/`en` with safe fallback.
- Output: template text using only `facts` values; placeholders for `minCanopy`, `coldestHour`, `latestStart`, `pFrostPct`, `frostHours` where used; no invented numbers/chemical advice.
- Variants:
  - HIGH (Hindi/English per plan example)
  - MEDIUM ("watch tonight" variant — exact wording to be approved by team; plan only shows HIGH full text)
  - `IRRIGATE_LIGHT_POWER_CONFLICT` variant ("power too late; contact KVK" per plan; wording to be finalized)
- Include disclaimer that this is an estimate, not official IMD warning; check KVK.

**Dependencies:** P4-3 guard (numbers checked later); P4-8 handler; P4-1 schema for language/level enums. Independent of AWS.
**Existing schemas/fixtures to reuse:** `fixtures/model_output_sample.json` facts; `contracts/model_output.schema.json` level/action/facts constraints; plan template text.

**AWS services:** None. **Env/IAM:** None.

**Tests**
- Render all levels/languages/action variants; assert every placeholder replaced; assert all numeric substrings belong to facts/allowed template values; assert Hindi/English disclaimer included; test missing/unknown lang behavior; test POWER_CONFLICT advice doesn't invent chemicals or new times.
- Compare against actual sample facts (`-0.9`, `05:00`, `22:00`, `77`, `3`).

**DoD:** Templates render for MEDIUM/HIGH/POWER_CONFLICT in both languages; numeric content is fact-only; wording reviewed/approved by team; tests green.

**Local verification:** `py -m pytest alerts/tests/test_templates.py -q`.

---

### P4-3 — Number-Preservation Guard (`guard.py`)

**Objective:** Ensure a Bedrock rewrite cannot invent, drop or alter any required number/time; fall back to the template when it does.

**Exact files to create**
- `alerts/functions/notify/guard.py`
- `alerts/tests/test_guard.py`

**Expected input/output**
- Pure functions (names finalized in implementation):
  - `extract(text) -> set[str]` — translate Devanagari digits `०-९`, normalize Unicode minus, extract times/numbers;
  - normalization: `"5:00" -> "05:00"`, `"-0.30" -> "-0.3"`; agree/test handling of `"5 बजे"` vs `"05:00"` from plan test list;
  - `check(rewrite, template, facts) -> GuardResult{passed, numbersFound, rejectedReason}`:
    - `allowed = extract(template)`;
    - `found = extract(rewrite)`;
    - required facts baseline from plan `{minCanopy, coldestHour, latestStart}` (decide whether `pFrostPct`/`frostHours` also required — document in module/test);
    - reject extra invented numbers, missing required numbers, rewrite length ≥ 2× template.
- Designed as pure Python (no AWS) so its tests are fast and deterministic.

**Dependencies:** P4-2 template strings used as test inputs; P4-8 handler consumes guard; P4-1 alert schema uses guard output shape.
**Existing schemas/fixtures to reuse:** `fixtures/model_output_sample.json` facts; plan guard code sketch/test cases.

**AWS services:** None. **Env/IAM:** None.

**Tests**
- All plan cases: Devanagari digits pass; `"5 बजे"`/time normalization; invented `"10%"` rejected; dropped deadline rejected; extra advice with number `"2 लीटर"` rejected; Unicode minus; `-0.30` vs `-0.3`; overlong rewrite rejected; empty rewrite rejected; valid rewrite with reordered facts accepted.
- Boundary/normalization tests for `5:00` vs `05:00`, decimals, negative temperatures (`-0.9`, `-0.0`), percent.

**DoD:** Guard rejects all bad test samples, accepts normalized good rewrites, output shape matches schema; no external dependencies.

**Local verification:** `py -m pytest alerts/tests/test_guard.py -q`.

---

### P4-4 — Bedrock Rewrite Adapter (`bedrock.py`)

**Objective:** Call Bedrock Converse to rewrite the alert in warm, simple farmer Hindi/English while preserving all numbers, with safe fallback on any failure.

**Exact files to create/modify**
- `alerts/functions/notify/bedrock.py`
- `alerts/tests/test_bedrock.py`

**Expected input/output**
- Input: template text, language/system prompt context; output: rewritten text or a safe failure signal (`None`/result object) so handler can use `textTemplate`.
- Prompt per plan: rewrite in simple, warm spoken Hindi (or English according to `lang`); keep every number/time exactly; no new number/time/chemical/advice; output only rewritten message. Temperature 0.3, max 300 tokens.
- `BEDROCK_MODEL_ID` env (e.g. `apac.amazon.nova-lite-v1:0` — verify availability).
- Forced bad rewrite demo flag (env e.g. `FORCE_BAD_REWRITE`; exact name agreed in implementation) injects a hallucinated number to demonstrate guard rejection; must be explicitly demo-only and not hardcoded on.

**Dependencies:** P4-1 schema for final payload indirectly; handler orchestrates. AWS client should be injectable/mockable for tests.
**Existing schemas/fixtures to reuse:** `fixtures/model_output_sample.json`; template/guard modules.

**AWS services:** Amazon Bedrock Runtime Converse API.
**Required env vars / IAM:** `BEDROCK_MODEL_ID`; optionally `AWS_REGION` from Lambda; IAM permission for Bedrock Converse (verify exact action: `bedrock:InvokeModel` for Converse); P2 must add policy to NotifyFn (currently absent).

**Tests**
- Mock boto3 bedrock-runtime client; verify model ID, prompt, inference config (temperature/maxTokens), response text extraction.
- Any exception/timeout/empty response returns fallback signal, never raises to kill alert.
- Forced-bad-rewrite mode produces a rewrite that guard will reject (unit test interaction with guard).

**DoD:** Mocked Converse call works; safe fallback verified; no secret/hardcoded model; P2 handoff documents IAM/env/region verification.

**Local verification:** `py -m pytest alerts/tests/test_bedrock.py -q`; real Bedrock check later via team AWS environment (not local default tests).

---

### P4-5 — Polly Audio Generation (`polly.py`)

**Objective:** Synthesize final alert text to MP3 and upload to S3, with voice/engine fallback and graceful degradation.

**Exact files to create/modify**
- `alerts/functions/notify/polly.py`
- `alerts/tests/test_polly.py`

**Expected input/output**
- Inputs: `textFinal` (or template fallback), `night`, `fieldId`, `level`, `lang`.
- Calls `polly.synthesize_speech`: default `VoiceId="Kajal"`, `Engine="neural"`, `LanguageCode="hi-IN"` for hi; English language/voice mapping to verify (e.g. `en-IN` with an available voice — document decision); `OutputFormat="mp3"`.
- Fallback: `Aditi` with `standard` engine if Kajal neural unavailable/validation error.
- Uploads bytes to S3 key `audio/{night}/{fieldId}_{level}_{lang}.mp3` using `AUDIO_BUCKET`; returns `audioS3Key` (and possibly bytes for direct Telegram sendAudio, avoiding duplicate S3 read; define interface with P4-6/P4-8).
- Text length guard (~1500 chars); if synthesis fails, return `None`/failure so handler can still send text alert (audioS3Key null) and log error.

**Dependencies:** P4-8 handler supplies text/key inputs; P4-6 may consume bytes or key. AWS clients injectable.
**Existing schemas/fixtures to reuse:** alert sample template text; model sample.

**AWS services:** Amazon Polly, S3 AudioBucket.
**Required env vars / IAM:** `POLLY_VOICE_ID` (optional default Kajal), `AUDIO_BUCKET`; IAM `polly:SynthesizeSpeech`, `s3:PutObject` on bucket/key prefix. If handler reads back audio from S3, also `s3:GetObject` (recommend avoiding extra read by passing bytes to Telegram).

**Tests**
- Mock Polly/S3: verify voice/engine/language/output format/key/content type; fallback path on first failure; both-fail graceful return; long text handling; no AWS network.

**DoD:** Mock tests verify MP3 upload key and fallback; failures don't block text alert; P2 handoff documents env/IAM and real verification requirement (Kajal neural in `ap-south-1`).

**Local verification:** `py -m pytest alerts/tests/test_polly.py -q`; real voice check later with AWS credentials.

---

### P4-6 — Telegram Sender Adapter (`telegram.py`)

**Objective:** Send text messages and MP3 audio to a linked Telegram chat using the bot token from SSM, without leaking secrets.

**Exact files to create/modify**
- `alerts/functions/notify/telegram.py`
- `alerts/tests/test_telegram.py`

**Expected input/output**
- Inputs: `chatId`, text; optional audio bytes/filename or S3 key/bytes (define clear interface; recommendation: handler passes `audio_bytes` from Polly to avoid S3 read IAM). Token resolved from SSM parameter `/paala/telegram/token` (SecureString, `WithDecryption=True`).
- `send_message(chat_id, text)` uses Telegram Bot API `sendMessage`; `send_audio(chat_id, audio_bytes, filename)` uses multipart `sendAudio` with `audio/mpeg`; plain-text message first then audio per plan.
- Use Python stdlib HTTP (`urllib.request`) to avoid Lambda packaging dependency; handle HTTP/API errors explicitly; never log token; return structured success/error status.
- If chatId absent, return skipped.

**Dependencies:** P4-8 handler; P4-9 webhook also needs Telegram sendMessage (keep webhook self-contained or coordinate packaging; avoid importing outside Lambda CodeUri unless P2 packages a shared layer).
**Existing schemas/fixtures:** Alert sample text/audio key conventions.

**AWS services:** SSM Parameter Store (token read); outbound HTTPS to `api.telegram.org`.
**Required env vars / IAM:** SSM parameter path `/paala/telegram/token` (define env/config for dependency testing); IAM `ssm:GetParameter` on `/paala/telegram/*`; no VPC needed for outbound HTTPS.

**Tests**
- Mock SSM client and HTTP calls: verify URL/chat_id/text, multipart audio boundary/fields, token lookup `WithDecryption`, error status handling, skipped when no chat, secret not present in logs/exceptions.

**DoD:** Mocked sendMessage/sendAudio tests pass; no token leakage; errors return structured statuses to handler; P2 handoff lists SSM path/IAM.

**Local verification:** `py -m pytest alerts/tests/test_telegram.py -q`; real team-chat send later via `alerts/scripts/send_sample_alert.py` (P4-10).

---

### P4-7 — SNS Email Adapter (`sns.py`)

**Objective:** Publish the alert text to the configured SNS topic for email delivery when a field has an email address.

**Exact files to create/modify**
- `alerts/functions/notify/sns.py`
- `alerts/tests/test_sns.py`

**Expected input/output**
- Inputs: field email (optional), alert text/subject; output: sent/skipped/failed status.
- If no email or no `ALERT_EMAIL_TOPIC_ARN`, skip cleanly; else `sns.publish(TopicArn, Subject, Message)` with ASCII-safe short subject (or localized body).
- Email subscription confirmation is an operational step for P2/team (Vikas), not code.

**Dependencies:** P4-8 handler; P2 `AlertTopic` exists.
**AWS services:** SNS `AlertTopic`; IAM `sns:Publish`.
**Required env vars / IAM:** `ALERT_EMAIL_TOPIC_ARN` (already set on NotifyFn stub in P2 template); IAM `sns:Publish` on topic (missing in current template).

**Tests**
- Mock SNS client: publish called when email+ARN present; skipped when either missing; error returned not uncaught.
- **DoD:** Adapter tests green; no email sent during default tests.

**Local verification:** `py -m pytest alerts/tests/test_sns.py -q`.

---

### P4-8 — Notify Handler, Deduplication and Metrics

**Objective:** Orchestrate template → Bedrock rewrite → guard fallback → audio → Telegram/SNS → dedupe → stored alert payload for the actual P2 Step Functions Notify input.

**Exact files to create/modify**
- `alerts/functions/notify/handler.py`
- `alerts/functions/notify/dedupe.py` (optional if separating DynamoDB dedupe logic; `config.py` if useful)
- `alerts/tests/test_notify_handler.py`
- `alerts/tests/test_dedupe.py`
- `alerts/tests/helpers/` fakes for AWS clients as needed

**Expected input/output**
- Input (confirmed from actual ASL `Notify` state):
  ```json
  { "model": <model output schema>, "field": <field record incl. name, lang, email?, telegramChatId?, power...> }
  ```
  `ShouldAlert` guarantees live, level MEDIUM/HIGH, stale false, but handler should validate defensively and skip/handle invalid input explicitly.
- Pipeline:
  1. Build `textTemplate` (P4-2).
  2. Try Bedrock rewrite (P4-4); run guard (P4-3); if failed/error use `textTemplate`; record `guard.passed`, `numbersFound`, `rejectedReason`; increment `Paala/GuardRejections` on rejection.
  3. Dedupe using `paala-alerts` PK `fieldId`, SK `alertKey = night#{night}#{level}` with conditional put `attribute_not_exists(alertKey)`; second HIGH same field/night skipped; MEDIUM then HIGH sends twice. Decide/confirm claim-first vs post-send behavior and duplicate return value in P4-1/open question.
  4. Synthesize/upload audio if applicable (P4-5); `audioS3Key` null on failure.
  5. Send Telegram text + audio if `telegramChatId` present (P4-6); SNS email if email present (P4-7); record channel statuses.
  6. Return alert payload matching P4-1 schema: `alertId = a_{YYYYMMDD}_{fieldId}_{level}`, `sentAt` IST `+05:30`; emit `Paala/AlertsSent` metric.
- Alert payload is returned to Step Functions (discarded with `ResultPath: null`), and alert item is stored in `paala-alerts` (item includes keys + payload; align schema/storage handling with P4-1).

**Dependencies:** P4-1 schema, P4-2 through P4-7; P2 actual ASL Notify input and alert table; P2 env/IAM additions; P3 does not consume handler directly.
**Existing schemas/fixtures to reuse:** `fixtures/model_output_sample.json` + sample field; `contracts/model_output.schema.json`; `contracts/dynamodb.md`; `infra/statemachine/paala.asl.json` Notify payload.

**AWS services:** DynamoDB `paala-alerts` conditional PutItem/GetItem/UpdateItem; CloudWatch Metrics PutMetricData for `Paala/AlertsSent` and `Paala/GuardRejections` (if used); delegates Bedrock/Polly/S3/SNS/SSM via adapters.
**Required env vars / IAM:** `FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE` (global), `AUDIO_BUCKET`, `ALERT_EMAIL_TOPIC_ARN`, `BEDROCK_MODEL_ID`, `POLLY_VOICE_ID`, Telegram SSM param; IAM: aggregate of P4-4/5/6/7 + `dynamodb:PutItem/GetItem/UpdateItem` on alerts table + `cloudwatch:PutMetricData` (if metric emission implemented). P2 must add these to NotifyFn; current stub template lacks them.

**Tests**
- Successful HIGH flow using sample model + field: returns schema-valid payload; template/rewrite/guard path correct; audio/Telegram/SNS calls made as expected.
- Duplicate HIGH invocation: second call skips delivery/audio/Bedrock appropriately; MEDIUM then HIGH both send.
- Guard fallback: forced bad rewrite uses `textTemplate`, guard result false, rejection metric.
- Bedrock error fallback; Polly error → text-only alert; missing Telegram/email skipped; channel failure statuses; invalid model level/stale defensive handling; `sentAt` format/IST; schema validation.

**DoD:** Handler obeys actual ASL input, schema-valid output, dedupe and fallback semantics verified; all tests green with mocked AWS; P2 handoff lists env/IAM/runtime; no P2 files edited.

**Local verification:** `py -m pytest alerts/tests/test_notify_handler.py alerts/tests/test_dedupe.py -q`; run sample `fixtures/model_output_sample.json` + fake field through handler with mocked AWS.

---

### P4-9 — Telegram Webhook Handler (`telegram_webhook/handler.py`)

**Objective:** Implement Telegram's `/start <one-time credential>` linking flow: verify the webhook secret and credential hash/expiry, atomically consume the credential, store chat ID on the field, and reply in the field's language.

**Exact files to create/modify**
- `alerts/functions/telegram_webhook/handler.py` (self-contained Lambda; avoid imports from `notify` unless packaging agreed)
- `alerts/functions/telegram_webhook/config.py` (optional)
- `alerts/tests/test_telegram_webhook.py`

**Expected input/output**
- Input: API Gateway HTTP API v2 event whose `body` is a Telegram Update; header `X-Telegram-Bot-Api-Secret-Token` (header keys may be lowercase in API Gateway v2 — compare case-insensitively).
- Verify secret against agreed SSM parameter (current plan/repo does not define the secret parameter path — see mismatch); invalid/missing secret → `401`.
- Parse `message.text`: `/start` or `/start <opaque one-time credential>`; validate the token and consume it once:
  - validate fieldId pattern;
  - `GetItem` `paala-fields` PK fieldId;
  - if missing, reply gracefully (language likely default/hindi/English) and return 200;
  - if found, `UpdateItem` set `telegramChatId` as **Number** (matches `byChat` GSI definition in template);
  - send reply via Telegram `sendMessage` using SSM token: Hindi "आपका खेत जुड़ गया ✅" / English equivalent.
- Non-start updates: acknowledge 200 without side effects; unknown slash commands: safe response.
- Never log bot token or secret.

**Dependencies:** P2 adds `WebhookFn` + `POST /telegram/webhook` route (currently missing); P3-1 documents endpoint; P4 scripts set webhook; P4-6 Telegram HTTP logic may be mirrored/self-contained.
**Existing schemas/fixtures to reuse:** `contracts/dynamodb.md` fields/`byChat`; `infra/events/field_demo.json` field shape.

**AWS services:** DynamoDB `paala-fields` GetItem/UpdateItem; SSM GetParameter; outbound HTTPS to Telegram.
**Required env vars / IAM:** `FIELDS_TABLE`; SSM paths for bot token (`/paala/telegram/token`) and webhook secret (undefined — agree); IAM `dynamodb:GetItem`, `dynamodb:UpdateItem` fields; `ssm:GetParameter` on parameter path(s). P2 template must add function/route.

**Tests**
- Mock boto3 and HTTP: missing/invalid secret → 401; valid unexpired one-time credential performs GetItem + conditional UpdateItem with numeric chat ID and localized reply; expired/replayed credentials cannot link; unknown field reply; `/start` no arg; non-start update returns 200; lowercase header handling; no secret/token logs.

**DoD:** Handler unit tests green; functional requirements match plan; exact SSM secret path/route/IAM documented for P2; P4 script can register webhook after deployment.

**Local verification:** `py -m pytest alerts/tests/test_telegram_webhook.py -q`; optionally invoke handler with a sample API Gateway event via test harness.

---

### P4-10 — P4 Local Verification Scripts and Alerts Documentation

**Objective:** Provide safe local/demo helpers and finish P4 documentation without changing AWS infrastructure from code.

**Exact files to create**
- `alerts/scripts/send_sample_alert.py` (mocked/dry-run plus real send mode using env/SSM; local demo script to team chat)
- `alerts/scripts/set_telegram_webhook.py` (calls Telegram setWebhook with API URL + secret; never logs secret/token)
- `docs/alerts.md` (architecture, templates, guard, Bedrock prompt/fallback, Polly/Telegram/SNS, dedupe, setup, limitations, error-band wording)
- `README`/video-script sections assigned to P4 (coordinate with team; do not overwrite P1/P2/P3 sections)

**Expected input/output**
- Scripts take explicit args/env (`API_URL`, SSM bot token/secret, bot username as needed); default dry-run/mock mode that prints the alert payload without sending; no credentials committed.
- Documentation captures actual implemented behavior and known limitations.

**Dependencies:** P4-1 through P4-9; P2 deployment/SSM/token/webhook route; P3 openapi webhook endpoint.
**AWS services:** Uses SSM/Telegram/Bedrock/Polly/S3/SNS only when invoked in real mode by authorized team; no infra mutations.
**Env/IAM:** Credentials supplied by runtime environment; scripts never hardcode secrets.

**Tests**
- Unit-test pure payload/argument/URL-building pieces; dry-run tests no network.
- Manual verification checklist for real phone/team chat after P2 deploy.

**DoD:** Dry-run scripts work locally; real-mode steps documented and verified with P2; docs complete; no secrets in repo.

**Local verification:** `py alerts/scripts/send_sample_alert.py --dry-run` (after implementation), `py -m pytest alerts/tests -q`.

---

## 5. Recommended Implementation Sequence

The actual repository supports a **mock-first parallel path** for P3 and P4, with integration checkpoints when P2 adds infrastructure and P1 merges.

### Phase 0 — Contract alignment (no runtime dependency)
1. Finalize P3-1 OpenAPI shapes (including Node API handoff/runtime needs).
2. Finalize P4-1 alert payload schema/fixture.
3. Confirm unresolved items with P1/P2/P4 (Section 7): P2 runtime for API, routes/CORS, webhook secret/SSM, alert table item/schema, audio URL flow, replay request fields/fieldId convention, e2e response fields.

### Phase 1 — Pure demo-critical P4 core (no AWS, no P2 blocker)
4. **P4-3 Guard** — start first.
5. **P4-2 Templates** — immediately next/parallel; both are pure Python and protect the highest-visibility demo feature.
6. **P4-1 Alert contract/fixture** — finalize as soon as P2 acknowledges shape.

### Phase 2 — P3 API and web foundation in parallel with P4 adapters
7. **P3-6 Web scaffold/mock/i18n** — gives visual pages early and unblocks all frontend work.
8. **P4-4 Bedrock, P4-5 Polly, P4-6 Telegram, P4-7 SNS** — mocked adapter modules.
9. **P3-2 API scaffold + fields endpoints** — Node/TS Lambda and P2 handoff README.
10. **P4-8 Notify handler + dedupe** — integrates P4 modules against fake AWS/actual ASL payload.
11. **P4-9 Telegram webhook** — independent once secret/SSM/route shapes are agreed.

### Phase 3 — Remaining P3 API + web pages (mock-first)
12. **P3-3 Tonight endpoint**, **P3-4 Replay/runs**, **P3-5 Health**.
13. **P3-7 Landing**, **P3-8 Setup/onboarding**, **P3-9 Tonight dashboard**, **P3-10 Replay page** — mock mode first, then wire to real API when P2 deploys.
14. **P3-11 Web polish/docs/deploy handoff**, **P4-10 Scripts/docs**.

### Phase 4 — Integration with P1/P2 (after P1 merge + P2 deployment wiring)
15. P1 branch merged, P2 swaps Ingest/Model/Notify Lambdas, adds API Gateway + ApiFn + WebhookFn + IAM/env/SSM; P2 runs C2 fixture E2E.
16. P3 web points at real API (`NEXT_PUBLIC_USE_MOCKS=0`); P4 local script verifies Telegram text + Hindi audio on a phone; verify Bedrock guard forced-bad rewrite, dedupe, email.
17. C3 live/replay checks, real Polly/Bedrock/Telegram verification, Amplify deploy, accessibility/demo polish/docs.

### Parallelism and coordination notes
- **Independent now:** P4-2/P4-3, P3-6/7, most mock-first UI work, adapter modules with mocked clients.
- **Needs P2 coordination before deployment/integration:** P3-1 API routing shapes, P3-2/4/5 AWS permissions/env, P4-8/9 real Lambda env/IAM, webhook route/SSM, Amplify, real audio flow.
- **Needs P1 merge/output:** real model/ingest E2E, replay output fixtures for UI/demo, actual observed/error-band semantics.
- **Suggested branch/PR split:** `p4/alerts-core` (P4-1..3), `p4/alerts-adapters` (P4-4..7), `p4/alerts-notify` (P4-8), `p4/telegram-webhook` (P4-9), `p4/scripts-docs` (P4-10); `p3/openapi` (P3-1), `p3/api-core` (P3-2/3/5), `p3/api-replay` (P3-4), `p3/web-foundation` (P3-6/7), `p3/web-setup` (P3-8), `p3/web-tonight` (P3-9), `p3/web-replay` (P3-10), `p3/web-polish-docs` (P3-11). Never commit directly to `main`; contract PRs need review/approval per existing rules.

---

## 6. Dependencies and Ownership Boundaries

### Ownership matrix

| Area | Owner | Files / resources |
|---|---|---|
| P1 model/ingest | P1 | `model/`, `infra/functions/ingest/`, P1 branch fixtures/contracts; P2 swaps Lambdas after merge |
| P2 orchestration/IaC | P2 | `infra/template.yaml`, `infra/statemachine/`, `infra/functions/list_fields/`, `infra/functions/persist/`, deployment, AWS resources/SSM/Amplify |
| P3 backend/API | P3 (us) | `contracts/openapi.yaml`, `infra/functions/api/` |
| P3 frontend | P3 (us) | `web/`, `docs/design.md` |
| P4 alerts/AI | P4 (us) | `contracts/alert_payload.schema.json`, `fixtures/alert_payload_sample.json`, `alerts/`, `docs/alerts.md` |
| Existing contracts | P1/P2 | Do not modify; flag mismatches instead |

### Dependencies

- **P3 API depends on P2:** DynamoDB tables/GSI/items from `list_fields`/`persist`/ASL; API Gateway routeKey event format; `STATE_MACHINE_ARN`; Telegram bot username env; IAM; deployment. P3 API can be tested with fakes now, but real deployment waits for P2 template changes.
- **P3 web depends on P3 API/P4:** Tonight/Replay UI consume P3 API responses; Setup shows Telegram deep link from `POST /fields`; actual link confirmation depends on P4 webhook. Mock-first removes runtime blockers.
- **P4 Notify depends on P2:** exact ASL input `{model, field}`; alerts table + retry/catch behavior; env/IAM; Lambda swap. P4 can be unit-tested fully mocked.
- **P4 webhook depends on P2/P3:** `POST /telegram/webhook` route to webhook Lambda, SSM token/secret, API URL for setWebhook; P3 OpenAPI documents it.
- **P1 dependency:** P3/P4 consume model output contract/fixture already on main; E2E/replay fixtures/model runtime require P1 branch merged and P2 Lambda swaps.
- **P2 deployment dependency:** P2 owns AWS infrastructure/deployment per current assignment. We supply code, README handoff requirements and exact env/IAM/route/build lists; we do not edit P2 template.

---

## 7. Known Mismatches and Integration Risks

Documented, not blockers for planning or mock-first development. Resolve at integration time with P1/P2/team.

1. **P1 implementation not on `main`.** `model/` and real `infra/functions/ingest` exist only on `origin/p1/model-core`; P2 template still points `IngestFn`/`ModelFn` at stubs. Real E2E waits for merge and Lambda swap.
2. **P2 API/webhook infrastructure absent.** `infra/template.yaml` has no HTTP API, no `ApiFn`, no `WebhookFn`, no API URL output, no CORS, no notify real IAM/envs, no Amplify. P2 must add these; exact route/event shape and deployment ownership need confirmation.
3. **Node/TypeScript API vs P2 Python globals.** `infra/template.yaml` Globals sets `Runtime: python3.12`; P3 asked for Node.js/TypeScript API. P2 must add a per-function `Runtime: nodejs22.x` (or equivalent) and a build/packaging strategy (esbuild/tsc output, CodeUri/Handler) for `ApiFn`. If P2 cannot support Node bundling, that is an architectural constraint to document and decide before P3-2 deployment; no silent switch to Python.
4. **Missing P3/P4-owned contracts.** `contracts/openapi.yaml` and `contracts/alert_payload.schema.json` are absent; `infra/stubs/notify/app.py` references the missing alert schema and returns non-real `channels: "stub"`. We will create ours only with team review to avoid inventing incompatible contracts.
5. **`contracts/sfn_io.md` lags actual ASL/P2 functions:**
   - `ListFields` actually returns `{mode, night, runKey, fields}` with per-field `runId`, not just `{fields}`.
   - Map iteration has `runKey`, `runId`.
   - `Persist` input is `{model, field, mode, night, runId, runKey}` and its output is an ack (`ResultPath: null`), not pass-through.
   - Notify failure writes `notifyError` to `paala-runs` via `RecordNotifyFailure`; `dynamodb.md` does not list `notifyError`.
   - `RecordFailure` writes `level:"NONE"`, no `output`/`risk`; `GET /runs`/Tonight must handle this.
6. **Invalid replay fieldId in P2 event fixture.** `infra/events/replay.json` uses `fieldId: "replay_r_test01"`, but model/ingest schemas require `^f_[A-Za-z0-9_-]{4,21}$`. P1 README already flags this. P3 ad-hoc replay must generate a valid `f_...` fieldId; P2's event fixture should be corrected when integration happens.
7. **Replay request fields vs ASL required field keys.** `WrapReplayField` dereferences `$.field.fieldId/name/lat/lon/crop/sowingDate/powerStart/powerEnd/lang`; the plan's ad-hoc replay body lacks `name`/`lang` (and uses `powerWindow` nested). P3 must define defaults/mapping in OpenAPI or require optional fields; P2/P1 should acknowledge. Existing-field replay must read field record from `paala-fields` or define what body fields override.
8. **Replay lifecycle/race and duplicate strings.** API creates `runId` and RUNNING item; ASL constructs `runKey = replay#<night>#<runId>`; P2 Persist writes same key. Writing RUNNING before vs after `StartExecution` can race with Persist overwrite. Need race-safe ordering/cleanup agreed with P2; verify P1 model receives `field.runId` via ASL WrapReplayField and Persist writes `event.runId` consistently.
9. **Tonight response vs audio URL.** `GET /fields/{id}/tonight` is expected to return model output directly (e2e script uses `.summary`; model schema `additionalProperties:false`). There is no endpoint/presigned URL for alert MP3; P2 ApiFn IAM lacks Alerts read + S3 GetObject; `AudioBucket` blocks public access. Need P2/P3 decision: add approved audio endpoint/IAM or defer real website audio and demo via Telegram.
10. **Health endpoint scan semantics/IAM.** `paala-runs` PK is `fieldId` with no mode/last-run GSI; `lastLiveRun` requires Scan or another agreed approach; P2 API IAM must include any required Scan permission. Exact `lastLiveRun` JSON shape is undefined in plan.
11. **P1 model `stage.gdd` fixture vs runtime mismatch.** `fixtures/model_output_sample.json` has `gdd: 612.4`, but current P1 branch `run.py` calls `crop_stage` without daily Tmax/Tmin, so runtime uses DAS fallback and emits `gdd: null` (`stage.py` comment confirms). P3 UI must handle both; P4 templates must not assume gdd. Also `facts` keys are omitted when null; for MEDIUM/HIGH schema requires 5 specific keys — P4 templates/guard must respect that.
12. **Replay observed/error-band semantics and fixtures.** P1 branch replay ingest fixture for night 2026-01-24 has ERA5 `observed.minT2m = 4.9`, while plan/press text references −2.7/−1.4 °C station values; ERA5 is coarse and warmer. P3 UI must label ERA5 honestly and avoid conflating observed screen T2m with canopy temperature; exact comparison (observed min vs forecast T2m or canopy) and ±σ band meaning must be confirmed with P1. Presets also differ: plan mentions 12 Jan and 25–26 Jan; P1 branch fixtures support nights 2026-01-11, 2026-01-24, 2026-01-25.
13. **Alert wording incomplete in plan.** Full Hindi/English HIGH templates are specified; MEDIUM and `IRRIGATE_LIGHT_POWER_CONFLICT` wording is not. P4 must draft and get team review. Guard required-number set (`minCanopy`, `coldestHour`, `latestStart`) vs template's additional pFrostPct/frostHours needs explicit agreement; handling `"5 बजे"` vs `05:00` from test notes needs concrete normalization rules.
14. **Alert payload/storage/dedupe details.** `alert_payload.schema.json` missing while P2 stub returns `channels: "stub"`; exact channel statuses, duplicate-call return payload, claim-first vs post-send conditional put, and storing payload attrs alongside DynamoDB PK/SK (`fieldId`, `alertKey`) need agreement. `alertId` formula in P2 stub is `a_{YYYYMMDD}_{fieldId}_{level}`; P4 should match.
15. **P4 env/SSM/IAM gaps in P2 template.** Current `NotifyFn` has only `AUDIO_BUCKET`, `ALERT_EMAIL_TOPIC_ARN`, and no real policies/envs for `BEDROCK_MODEL_ID`, `POLLY_VOICE_ID`, Telegram token/secret parameters, Bedrock/Polly/S3/SNS/DynamoDB Alerts/SSM/CloudWatch. `TELEGRAM_BOT_USERNAME` is missing for API link generation. Webhook secret SSM parameter path is not defined anywhere; webhook route/Lambda is absent. SNS email subscription is commented out in `AlertTopic`.
16. **Telegram real verification unknowns.** Bedrock Nova Lite/cross-region model ID, Polly Kajal neural in `ap-south-1` (fallback Aditi standard), Telegram bot token/webhook set, and SNS confirmation must be verified in the team AWS environment; no `aws`/`sam` CLI or credentials currently available locally.
17. **Potential e2e response expectations.** The implementation plan's future `scripts/e2e.sh` expects `POST /fields` `.fieldId`, `GET /tonight` `.summary`, `POST /replay` `.runId`, `GET /runs` `.status/.output.summary.minCanopy/.observed`. P3-1 should preserve these top-level fields; P2/P3 should coordinate when that script is added.
18. **Fixtures on `main` vs P1 branch.** Main's `fixtures/ingest_output_sample.json` has 70 ensemble members (synthetic sample), while P1 branch tests expect 71 members from live Open-Meteo; P1 branch adds replay 24→25 fixtures not on main. P3/P4 should regenerate/copy fixtures from merged P1 branch before final UI/demo tests rather than assume main sample is runtime-identical.
19. **Repo hygiene.** `README.md` is empty; `docs/`/`docs/implementation/` created only by this plan; `AGENTS.md` and plan markdown are untracked. Do not accidentally commit them as part of feature PRs unless team asks.

---

## 8. Testing and Local Verification Strategy

### General rules
- Default unit/test commands **must not require AWS credentials, network access, or deployed resources**.
- Inject/mocking seams: P3 repos/SFN clients behind interfaces; P4 AWS adapters accept/use injectable clients or monkeypatched modules; do not call real AWS in default tests.
- Use existing fixtures (`fixtures/model_output_sample.json`, P1 replay fixtures when merged) rather than inventing incompatible payloads.
- Contract tests validate examples against schemas (`contracts/model_output.schema.json`, new `alert_payload.schema.json`); schema changes require team review.
- Real AWS integration is gated behind explicit env/scripts (P4 scripts dry-run by default; P2 e2e after deployment).

### P4 Python test workflow
- Proposed dev tooling in `alerts/requirements-dev.txt`: `pytest`, `jsonschema`, plus any mock/boto3 dev dependency needed (do not install during planning task).
- Commands after implementation:
  - `py -m pytest alerts/tests/test_templates.py alerts/tests/test_guard.py -q`
  - `py -m pytest alerts/tests -q` (full mocked suite)
- Unit coverage targets:
  - templates: all levels/languages/action variants, fact-only numbers
  - guard: Devanagari digits, minus, times, decimals, invented/dropped/extra numbers, length, required facts
  - adapters: Bedrock request/fallback, Polly voice/fallback/S3 key, Telegram URL/multipart/SSM token, SNS publish/skip
  - handler: actual `{model, field}` input, schema output, dedupe, guard rejection metric, fallback paths
  - webhook: secret verification, expiring one-time link token, conditional chat-ID update, localized reply, replay/expiry rejection, 200/401
- Integration/document tests later: local `send_sample_alert.py --dry-run`; real phone/team-chat verification only with team credentials.

### P3 API test workflow
- Proposed dev tooling in `infra/functions/api/package.json`: `typescript`, `esbuild`, test runner (`vitest` or agreed), type definitions; no installation during planning.
- Commands after implementation:
  - `cd infra/functions/api && npm test`
  - `cd infra/functions/api && npm run typecheck && npm run build`
- Tests:
  - API Gateway v2 event fixtures for each routeKey (constructed in tests; no existing event fixtures to reuse)
  - Fake in-memory fields/runs repositories and fake Step Functions client
  - Validation, fieldId/runId patterns, Telegram link, response JSON serialization
  - Tonight query logic incl. failed/running/succeeded; replay start payload exact ASL match; RUNNING item/key; failure cleanup
  - Runs parsing for RUNNING/SUCCEEDED/FAILED/notifyError/404; health scan behavior
  - Contract/type alignment with `openapi.yaml`; optional schema validation of response payloads
- Local deployment-like verification only if SAM/AWS tooling is later installed/used by P2; `sam`/`aws` currently unavailable locally.

### P3 web test workflow
- Proposed dev tooling in `web/package.json`: Next.js/React/TS/Tailwind/Recharts/react-leaflet/QR library; Vitest + React Testing Library + jsdom (or agreed runner); lint/format config; no installation during planning.
- Commands after implementation:
  - `cd web && npm test`
  - `cd web && npm run lint && npm run build`
  - `cd web && NEXT_PUBLIC_USE_MOCKS=1 npm run dev` → manual browser test at 375px
- Tests:
  - mock API switch/fixture mapping; i18n key parity and language switch on every visible string
  - Landing links/notices
  - Setup form validation/submit/Telegram link/QR/error/loading, Leaflet safe rendering
  - Tonight render with sample fixture: levels, summary, action variants, stale/pending/error/loading, null hourly values, gdd null, chart with 0°C/frost band, audio presence rule
  - Replay: presets, RUNNING→SUCCEEDED polling, timeout/error, observed marker/±σ band, caption
  - Accessibility/responsive manual checks (Lighthouse later when deployed/previewed)
- Use mock JSON derived from fixtures; keep a note of source and refresh after P1 merge.

### Integration verification later
- P2-deployed API: `POST /fields` → field persisted; `GET field/tonight`; `POST /replay` → Step Functions execution; `GET runs/{runId}` terminal output/observed.
- P4 deployed Notify: fixture-mode live execution → DynamoDB → Notify → Telegram text + Hindi MP3 on phone; forced bad rewrite guard rejection; duplicate HIGH skip; SNS email if subscription confirmed.
- Webhook: set Telegram webhook via script; `/start <one-time credential>` from phone consumes the token, updates `telegramChatId`, and replies in the field language; replaying the same link is rejected.
- Document exact commands and observed results at integration checkpoints; never fabricate test results.

---

## 9. AWS Deployment Considerations

P2 owns AWS infrastructure and deployment per current assignment. P3/P4 provide code and handoff requirements; we do not edit `infra/template.yaml` or make AWS changes in this planning task.

### P2 template changes needed (handoff requests)

1. **API Lambda (`ApiFn`):**
   - CodeUri `functions/api/`; Node.js runtime (e.g. `nodejs22.x`) override; built JS handler path agreed (e.g. `dist/handler.handler`); TypeScript/esbuild build configuration or build step.
   - Env: `FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE`, `STATE_MACHINE_ARN`, `TELEGRAM_BOT_USERNAME`.
   - IAM: DynamoDB fields `GetItem/PutItem`; runs `Query/GetItem/PutItem/UpdateItem/DeleteItem/Scan`; `states:StartExecution` on state machine; exact policies depend on implemented handlers. Optional Alerts/S3 read only if audio URL flow approved.
   - API Gateway HTTP API routes for P3 endpoints + CORS for Amplify domain/localhost. Preserve top-level response expectations (`.fieldId`, `.summary`, `.runId`, `.status/.output/.observed`).
   - Output `ApiUrl` (needed by web + Telegram setWebhook).

2. **Webhook Lambda (`WebhookFn`):**
   - CodeUri `../alerts/functions/telegram_webhook/`, handler `handler.lambda_handler` (Python 3.12 matches globals), timeout/memory default suitable.
   - Route `POST /telegram/webhook` to `WebhookFn` on same HttpApi (no generic AWS auth; verify Telegram secret header in handler).
   - Env: `FIELDS_TABLE`, SSM parameter names (token `/paala/telegram/token` + webhook secret path to agree).
   - IAM: `dynamodb:GetItem/UpdateItem` on fields; `ssm:GetParameter` on `/paala/telegram/*` (WithDecryption at SDK call).

3. **Real `NotifyFn`:**
   - Replace stub CodeUri with `../alerts/functions/notify/`, Handler `handler.lambda_handler`, Memory 512 MB, Timeout 60 s.
   - Env additions: `BEDROCK_MODEL_ID`, `POLLY_VOICE_ID`, `TELEGRAM_BOT_USERNAME` if needed by shared config, SSM parameter env/config; keep `AUDIO_BUCKET`, `ALERT_EMAIL_TOPIC_ARN`; globals tables.
   - IAM additions: Bedrock Converse permission on `BEDROCK_MODEL_ID` (verify action/resource), `polly:SynthesizeSpeech`, S3 `PutObject` on `AUDIO_BUCKET` prefix (and `GetObject` only if design needs it), `sns:Publish` on `AlertTopic`, DynamoDB alerts `PutItem/GetItem/UpdateItem`, SSM `GetParameter` `/paala/telegram/*`, `cloudwatch:PutMetricData` for custom metrics if used.
   - Ensure Step Functions ASL Notify input remains `{model, field}`; state machine already has Notify invoke policy and retries/catch.

4. **P1 `IngestFn`/`ModelFn` real swaps** after P1 branch merge:
   - `IngestFn` CodeUri `functions/ingest/` (P1 branch) + fixture-mode env/S3 read for C2 if desired.
   - `ModelFn` CodeUri `../model/`, handler `handler.lambda_handler`, 512 MB/60 s; numpy packaging with `sam build --use-container` (Linux arm64 wheel) per P1 README.

5. **SSM / bot / SNS operations:**
   - Create SecureString `/paala/telegram/token`; agree/create webhook secret parameter path (not defined in repo/plan).
   - Telegram bot via BotFather/admin (P4 owns bot setup per plan; P2 infrastructure/deployment supplies SSM/API URL).
   - Set webhook via P4 script to `${ApiUrl}/telegram/webhook` with secret token.
   - SNS email subscription for Vikas + confirmation (currently commented out in template).
   - Real verification: Bedrock model enabled in region/ap-south-1/cross-region profile; Polly Kajal neural `hi-IN` fallback Aditi standard; Telegram sendMessage/sendAudio real phone test.

6. **Amplify / frontend hosting:**
   - P2 deploys from GitHub `main` root `web/` with env `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_USE_MOCKS=0` (or approved alternative). Fallback S3+CloudFront if Amplify unavailable; dynamic `/field/[id]` route consideration should be tested if static export fallback chosen.
   - P3 provides build config/README; P2 performs deployment per ownership.

7. **Audio URL/presigned flow:**
   - If real website audio player is required, agree endpoint/response and add API IAM for alerts table read + S3 presign; otherwise defer real audio on website and use Telegram audio as primary demo. Do not make `AudioBucket` public; keep block-public-access and 30-day lifecycle.

### Security/cost/operational notes
- No API keys/tokens/chat secrets in code or git; use SSM SecureString with decryption; no logging of secrets.
- CORS allow-list Amplify URL + localhost; no wildcard credentials.
- Keep S3 private; presigned URLs short-lived if added.
- Pay-per-request tables; health Scan acceptable only at small demo scale — note growth cost.
- Disable/remove `FORCE_BAD_REWRITE` after demo; schedules remain P2-managed/disabled until C3 per template.
- Local environment lacks `aws`/`sam`; deployment/real verification must be coordinated with P2 or run in an equipped environment.

---

## 10. Module-wise Definition of Done Summary

| Module | Definition of Done (summary) |
|---|---|
| P3-1 OpenAPI | Contract linted, examples validate, P2/P4 acknowledge routes/webhook, no existing contracts edited |
| P3-2 API fields | TS build/tests green; validation/ids/storage/response match contract; fake-repo tests pass; P2 handoff README complete |
| P3-3 Tonight API | Latest successful live output returned top-level; pending/failed/malformed cases tested; contract match |
| P3-4 Replay/runs API | Exact ASL start payload tested; RUNNING item key lifecycle tested; run statuses/output/observed/error parsed; P2 env/IAM listed |
| P3-5 Health API | Agreed response shape; scan/query tested incl. empty; IAM/Scan requirement handed to P2 |
| P3-6 Web scaffold | App builds/runs mock mode; mock API/i18n/type foundation tests green; fixture reuse documented |
| P3-7 Landing | Renders pitch/links/"What Paala is not" in both languages; responsive/accessible; tests pass |
| P3-8 Setup | Form/map/power window/language/email submits matching API; Telegram link/QR/errors/loading tested; mobile |
| P3-9 Tonight UI | Renders sample output at 375px; level/action/stale/pending/error/null handling; chart 0°C/frost band; bilingual; audio rule respected |
| P3-10 Replay UI | Presets submit contract request; polling RUNNING→terminal/timeout; chart observed/±σ/caption honest; bilingual; tests pass |
| P3-11 Web polish/docs | Lint/tests/build; a11y/responsive audit; `docs/design.md`; P2 deployment handoff |
| P4-1 Alert contract | Schema/fixture validate; shape/enums agreed with P2/P4; no existing contract edited |
| P4-2 Templates | All variants/languages fact-only numbers; wording reviewed; tests pass; no AWS dependency |
| P4-3 Guard | All normalization/rejection/required-number/length tests pass; GuardResult contract fixed; pure Python |
| P4-4 Bedrock | Mocked Converse request/response/fallback/forced-bad-rewrite tests pass; env/IAM/region verification noted |
| P4-5 Polly | Mocked voice/engine/fallback/S3 key tests pass; graceful failure; env/IAM verified with P2 later |
| P4-6 Telegram sender | Mocked sendMessage/sendAudio/SSM/error/skip tests pass; no secret logging; IAM documented |
| P4-7 SNS email | Mocked publish/skip/error tests pass; subscription requirement documented |
| P4-8 Notify handler | Actual `{model, field}` input; schema-valid payload; template/rewrite/guard fallback; dedupe; metrics; mocked tests all green; P2 handoff complete |
| P4-9 Webhook | Secret validation, `/start` linking numeric chat id, replies, error cases tested; route/SSM/IAM requirements handed to P2 |
| P4-10 Scripts/docs | Dry-run scripts work; real-mode checklist verified with P2 later; `docs/alerts.md` complete; no secrets committed |

---

## 11. First Module to Implement

**Recommended first module: `P4-3 — Number-Preservation Guard (alerts/functions/notify/guard.py)`.**

Why this is the best first implementation module in the current repository state:

- Pure Python with no AWS, no P2 infrastructure, and no external credentials required.
- High demo value: the guard is the feature shown on camera rejecting an invented number.
- Its test requirements are already concrete in the plan and can use `fixtures/model_output_sample.json` facts without waiting for P1 branch merge or P2 deploy.
- It is independent of `contracts/openapi.yaml` and `contracts/alert_payload.schema.json` approval, so code work can start immediately while those contracts are being aligned.

Immediately after (or alongside) the guard: **P4-2 Templates** (draft wording, team review) and **P4-1 Alert contract/fixture**. Then proceed with P3-6 web scaffold/P3-1 OpenAPI and P4 adapters while P2 wires API/webhook infrastructure.

---

## Appendix — Quick reference: current inputs/outputs

- **Notify event (actual ASL):** `{ "model": <model_output.schema.json>, "field": {field record, with name/lang/email/telegramChatId as present} }`.
- **Model output (`fixtures/model_output_sample.json`):** live HIGH, `night: 2026-12-17`, `fieldId: f_7Kx2ab`, `runId: r_20261217T1630_f_7Kx2ab`, facts `{minCanopy:"-0.9", coldestHour:"05:00", latestStart:"22:00", pFrostPct:"77", frostHours:"3"}`, 16 hourly rows, `observed: null`.
- **Replay start input (P2 ASL):** `{mode:"replay", runId:"r_...", night:"YYYY-MM-DD", field:{fieldId,name,lat,lon,crop,sowingDate,powerStart,powerEnd,lang}}`; `WrapReplayField` builds `runKey = replay#<night>#<runId>` and adds `field.runId = runId`.
- **Run keys:** live `live#YYYY-MM-DDTHH:MM`; replay `replay#YYYY-MM-DD#r_...`; alert key `night#YYYY-MM-DD#LEVEL`.
- **Tables:** `paala-fields` (PK `fieldId`, GSI `byChat` on `telegramChatId`), `paala-runs` (PK `fieldId`, SK `runKey`, GSI `byRunId` on `runId`, TTL `ttl`), `paala-alerts` (PK `fieldId`, SK `alertKey`).
