# P3 API Lambda (`infra/functions/api`)

Node.js/TypeScript HTTP API Lambda for Paala P3.

## Source layout

- `src/handler.ts` — Lambda entry (`handler`), wires AWS repositories and routes.
- `src/router.ts` — API Gateway HTTP API v2 routeKey dispatcher.
- `src/http.ts` — event parsing, JSON responses, error mapping.
- `src/validation.ts` — request validation (`POST /fields`, `POST /replay`).
- `src/ids.ts` / `src/time.ts` — fieldId/runId generation, IST timestamps, Telegram deep link.
- `src/repository/types.ts` — repository interfaces (mockable in tests).
- `src/repository/aws.ts` — DynamoDB DocumentClient and Step Functions implementations (lazy SDK imports).
- `src/handlers/{fields,tonight,replay,runs,health}.ts` — endpoint handlers.
- `tests/` — Node built-in test runner tests with in-memory fakes (no AWS needed).

## Local tests

Use Node 22.17+ and run `npm test` to check discovery and execute the TypeScript tests. Tests require no installed dependencies.

```bash
cd infra/functions/api
npm test
```

Optional build/typecheck after `npm install`:

```bash
npm run typecheck
npm run build   # produces dist/handler.js
```

## P2 template handoff requirements

P2 owns `infra/template.yaml` and deployment; these are the required changes:

- Function `ApiFn`:
  - `Runtime: nodejs22.x` (overrides current Python globals)
  - `CodeUri: functions/api/`
  - `Handler: dist/handler.handler` after `npm install && npm run build`, or use SAM esbuild build to bundle `src/handler.ts`
  - Environment: `FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE` (global), `STATE_MACHINE_ARN`, `TELEGRAM_BOT_USERNAME`, `VOICE_FUNCTION`
  - IAM: DynamoDB `GetItem`/`PutItem`/`UpdateItem` on fields; `PutItem`/`GetItem`/`Query`/`Scan`/`UpdateItem` on runs; `Query` on alerts (check-ins); `states:StartExecution` on state machine; `lambda:InvokeFunction` on the Voice Lambda.
- HTTP API routes (CORS for Amplify + localhost):
  - `POST /fields` → ApiFn
  - `GET /fields/{fieldId}` → ApiFn
  - `PATCH /fields/{fieldId}` → ApiFn (Settings: name, sowing date, power hours, language, email, phone, call opt-in)
  - `GET /fields/{fieldId}/history` → ApiFn (last 14 live nights joined with morning check-ins)
  - `POST /fields/{fieldId}/test-call` → ApiFn → Voice Lambda (`test_call`, synchronous)
  - `GET /fields/{fieldId}/tonight` → ApiFn
  - `POST /replay` → ApiFn
  - `GET /runs/{runId}` → ApiFn
  - `GET /health` → ApiFn
  - `POST /public/replay`, `GET /public/runs/{runId}` → ApiFn, **no sign-in**. Only the replay page's three
    demo nights on one fixed demo field (`src/handlers/publicReplay.ts`). A recent finished run is reused,
    the routes are throttled in `template.yaml`, and a farmer's own runs never show here.
  - `POST /telegram/webhook` → P4 webhook Lambda (not ApiFn)
  - `POST /voice/alert`, `POST /voice/checkin` → Voice Lambda (Twilio key presses, not ApiFn)
- Output `ApiUrl` for frontend env and Telegram webhook registration.

## Storage shapes

- Fields item matches `contracts/dynamodb.md`: `fieldId`, `name`, `lat`, `lon`, `crop`, `sowingDate`, `powerStart`, `powerEnd`, `lang`, optional `email`, `createdAt` (+05:30), `active: true`.
- Replay start input matches `contracts/sfn_io.md` and `infra/statemachine/paala.asl.json`:
  `{ mode:"replay", runId, night, field:{fieldId,name,lat,lon,crop,sowingDate,powerStart,powerEnd,lang} }`.
- Replay RUNNING item key: `fieldId` PK, `runKey = replay#<night>#<runId>`, `status: RUNNING`.
- `GET /fields/{fieldId}/tonight` returns the latest live `SUCCEEDED` model output at top level, or `404 {"status":"pending"}`.
