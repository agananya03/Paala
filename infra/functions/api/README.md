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

Requires Node 22.18+ / Node 26 (native TypeScript type stripping), no npm install needed for tests:

```bash
cd infra/functions/api
node --test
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
  - Environment: `FIELDS_TABLE`, `RUNS_TABLE`, `ALERTS_TABLE` (global), `STATE_MACHINE_ARN`, `TELEGRAM_BOT_USERNAME`
  - IAM: DynamoDB `GetItem`/`PutItem` on fields; `PutItem`/`GetItem`/`Query`/`Scan`/`UpdateItem` on runs; `states:StartExecution` on state machine.
- HTTP API routes (CORS for Amplify + localhost):
  - `POST /fields` → ApiFn
  - `GET /fields/{fieldId}` → ApiFn
  - `GET /fields/{fieldId}/tonight` → ApiFn
  - `POST /replay` → ApiFn
  - `GET /runs/{runId}` → ApiFn
  - `GET /health` → ApiFn
  - `POST /telegram/webhook` → P4 webhook Lambda (not ApiFn)
- Output `ApiUrl` for frontend env and Telegram webhook registration.

## Storage shapes

- Fields item matches `contracts/dynamodb.md` plus link-token metadata: `fieldId`, `name`, `lat`, `lon`, `crop`, `sowingDate`, `powerStart`, `powerEnd`, `lang`, optional `email`, `telegramLinkTokenHash` (SHA-256), `telegramLinkExpiresAt` (epoch seconds), `createdAt` (+05:30), `active: true`. DynamoDB permits these additional item attributes; the link token itself is never stored.
- Replay start input matches `contracts/sfn_io.md` and `infra/statemachine/paala.asl.json`:
  `{ mode:"replay", runId, night, field:{fieldId,name,lat,lon,crop,sowingDate,powerStart,powerEnd,lang} }`.
- Replay RUNNING item key: `fieldId` PK, `runKey = replay#<night>#<runId>`, `status: RUNNING`.
- `POST /fields` returns a Telegram deep link with a 24-hour single-use token; the token hash and expiry are stored on the field item, never the raw token.
- `GET /fields/{fieldId}` intentionally omits email; it is only delivery configuration and is not needed by the UI.
- `GET /fields/{fieldId}/tonight` returns the latest live `SUCCEEDED` model output at top level, or `404 {"status":"pending"}`.
