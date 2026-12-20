# Paala architecture and operating costs

## How an alert reaches a farmer

```mermaid
flowchart TD
    U[Farmer or judge] --> W[Next.js website]
    W -->|Sign in| C[Amazon Cognito]
    W -->|HTTPS| G[API Gateway]
    C -.->|Verify private route tokens| G
    G --> A[API Lambda]
    A -->|Check field ownership| D[(DynamoDB)]
    A -->|Question and allowed facts| H[Chat Lambda]
    H -->|Explain facts| B[Amazon Bedrock]
    A -->|Historical replay| S[Step Functions Standard]
    E[EventBridge Scheduler] -->|Live forecast| S
    S --> I[Ingest Lambda]
    I -->|Weather inputs| O[Open-Meteo]
    I --> M[Python model Lambda]
    M --> P[Persist Lambda]
    P --> D
    P -->|Eligible live warnings only| N[Notify Lambda]
    N --> B
    N --> V[Amazon Polly]
    N --> T[Telegram or Twilio]
    T --> U
```

The [workflow](../infra/statemachine/paala.asl.json) coordinates ingest, prediction, persistence and delivery. The [model](../model/paala_model/run.py) assigns risk and chooses the action. The [chat function](../alerts/functions/notify/chat.py) checks generated numbers against supplied facts and falls back to templates. Number matching cannot verify every claim or guarantee an accurate explanation.

Public chat uses a fixed historical example. Private chat checks [field ownership](../infra/functions/api/src/access.ts) and [forecast freshness](../infra/functions/api/src/handlers/tonight.ts). Local development with no API URL uses a Python template response. The [SAM template](../infra/template.yaml) ships with all three schedules disabled. Building it launches no live jobs.

## Monthly planning estimate for Mumbai

USD before credits, based on the public ap-south-1 pricing catalogs checked on 20 December 2026. These are illustrative subtotals. They do not measure production traffic. Totals use unrounded values.

| Farmers | Workflow | Lambda | HTTP | DynamoDB | Nova Lite | Polly | Monthly subtotal |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | $4.64 | $0.40 | $0.01 | $0.16 | $0.23 | $1.92 | $7.36 |
| 1,000 | $46.19 | $4.01 | $0.07 | $1.63 | $2.29 | $19.20 | $73.40 |
| 10,000 | $461.72 | $40.12 | $0.73 | $16.30 | $22.86 | $192.00 | $733.75 |

Run `python infra/scripts/estimate_cost.py` to reproduce the table. Change the arguments to `estimate` to explore different usage.

* One field per farmer for 30 days. Eight refreshes plus the 16:30 job give nine runs daily. Each standard workflow uses three shared states plus six per field, with no retries. [Step Functions](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonStates/current/ap-south-1/index.json) costs $0.0000285 per transition.
* Each farmer makes 60 ordinary API requests and 10 chat requests per month. Four alerts per farmer use voice synthesis. [API Gateway](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonApiGateway/current/ap-south-1/index.json) costs $1.05 per million HTTP requests.
* [Lambda](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/ap-south-1/index.json) ARM costs $0.20 per million invocations and $0.0000133334 per GB-second. Assume 0.25 GB-seconds for each listing, 1 combined across three forecast calls, 0.1 per HTTP handler and 0.75 per chat or alert function.
* [DynamoDB](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonDynamoDB/current/ap-south-1/index.json) uses an assumed eight writes and two reads in request units per field run plus two reads per HTTP handler. Per million units, writes cost $0.71 and reads $0.1425. Measure real item sizes before budgeting.
* [Nova Lite](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrock/current/ap-south-1/index.json) uses 1,500 input and 200 output tokens per chat or alert at $0.000071 and $0.000284 per thousand respectively. [Polly](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonPolly/current/ap-south-1/index.json) uses 300 neural characters per alert at $16 per million.

**Outside the subtotal** are hosting, Cognito, phone calls, weather API subscriptions, storage, logs, bandwidth, retries, check-ins, public demo traffic, taxes and free-tier discounts. At 10,000 fields the schedule implies 90,000 field runs daily. Confirm weather API capacity, workflow concurrency, quotas and actual billed durations before scaling. The table does not establish throughput.

## Offline and security checks

A signed-in tab retains only the latest field ID, account scope, night, issue time, estimated low and frost probability. Disconnecting or a network failure can show a labeled summary without actions. It expires at noon IST or after six hours, whichever comes first. Reconnection retries the API. Sign-in, sign-out and field edits invalidate the copy. Downloaded text files remain under the user’s control. Loading the full site from scratch still needs connectivity.

Browser storage is readable by scripts on the origin. Treat it as untrusted and never use it to authorize an API request. See [OWASP browser storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html#storage-apis).

From the repo root, run `python infra/scripts/local_pipeline_check.py --mode replay`, then run `npm test` and `npm audit --omit=dev` inside both `web` and `infra/functions/api`. Before launch, verify two accounts cannot see each other’s fields, check logout on a shared device, and confirm alert delivery and provider spend limits in the target account. See [readiness](readiness.md).
