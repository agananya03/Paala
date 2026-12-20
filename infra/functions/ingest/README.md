# Ingest Lambda (P1): hand-off to P2

Replaces `infra/stubs/ingest`. Event in, ingest output out (`contracts/ingest_output.schema.json`).

```
{"field": {...}, "mode": "live" | "replay", "night": "YYYY-MM-DD"}   # the ASL already sends exactly this
```

## template.yaml
```yaml
  IngestFn:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: functions/ingest/
      Handler: handler.lambda_handler      # python3.12, arm64, 256 MB / 30 s from Globals
      # Fixture mode (C2): uncomment, and give the role s3:GetObject on the bucket
      # Environment:
      #   Variables:
      #     INGEST_FIXTURE: "1"
      #     FIXTURE_BUCKET: !Ref FixtureBucket
      #     FIXTURE_KEY: fixtures/ingest_output_sample.json
      #     FIXTURE_KEY_REPLAY: fixtures/ingest_output_replay_2026-01-24.json

  ModelFn:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: ../model/
      Handler: handler.lambda_handler
      MemorySize: 512
      Timeout: 60
```
- **Ingest** is standard library only, so there's nothing to install (boto3 is used only in fixture mode, and the runtime provides it).
- **Model** needs numpy (`model/requirements.txt`). Build with `sam build --use-container`, so pip fetches the Linux arm64 wheel and not a Windows one.

## Behaviour
| mode | What it fetches | Hours |
|---|---|---|
| live | forecast + ensemble (71 members) | 36 from **17:00 of `night`**, also for runs after midnight |
| replay | historical forecast ("as issued") + ERA5 (`models=era5`) overnight minimum | 17:00 → 09:00 (17) |
| fixture (`INGEST_FIXTURE=1`) | a saved ingest output from S3 (or `FIXTURE_PATH` locally) | every fixture is stamped fetched-now, so the model doesn't mark it stale; a live fixture is also moved to tonight |

- If `night` is missing, ingest uses the same rule as list_fields: before 12:00 belongs to the previous evening.
- **Errors are raised and never retried in code.** Open-Meteo HTTP errors raise `OpenMeteoError`, so the ASL's retries and catch handle them. Replay raises if ERA5 has no data yet for that night (ERA5 lags about 5 days).
- Hours Open-Meteo doesn't return become `null`. The model counts them: more than 3 nulls in one array overnight means stale, and stale means no advice.
- If the ensemble API returns no usable member, `ensemble` is `null` and the model falls back to deterministic + σ.
- `ensemble.family` tags each member `icon` or `gfs` (from the API's column suffix) so the model corrects each system separately; left out if any member's system is unrecognised.
- `daily` (both modes): Tmax/Tmin from the field's `sowingDate` to the night, from the historical-forecast API, for the GDD crop stage. Best effort: if the fetch fails, the sowing date is missing or after the night, or more than 250 days back, `daily` is `null` and the run carries on (the model uses days after sowing).

Upload both fixture files to the bucket under `fixtures/`. The replay file is real Open-Meteo data for the
IMD-confirmed −2.7 °C night (24→25 Jan 2026). Unlike the live one it keeps its real dates.

## Known issue for P2
`infra/events/replay.json` uses `fieldId: "replay_r_test01"`. The contract pattern is `^f_[A-Za-z0-9_-]{4,21}$`, so model output for it fails validation. Please use something like `f_replay01`.

## Tests
```
cd infra/functions/ingest
python -m pytest tests -q      # 21 tests; Open-Meteo replaced by saved fixtures, ingest -> model checked
```
