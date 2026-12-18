# Contract: Step Functions input/output shapes

Owner: P2. Frozen Thu 10 PM; changes need a PR approved by 2 people.

State machine name: `paala-pipeline`. Type: **STANDARD** (so the execution graph and history can be filmed).

## 1. Start input

Scheduler (live):

```json
{ "mode": "live", "trigger": "rate3h" }
```

`trigger` is `rate3h`, `daily1630` or `e2e`.

Replay API (from `POST /replay`):

```json
{
  "mode": "replay",
  "runId": "r_ab12",
  "field": {
    "fieldId": "f_xxxxxx", "name": "...", "lat": 27.99, "lon": 74.95,
    "crop": "mustard", "sowingDate": "2025-11-05",
    "powerStart": "18:00", "powerEnd": "23:00", "lang": "hi"
  },
  "night": "2026-01-25"
}
```

## 2. ListFields

Lambda `list_fields`. Returns:

```json
{ "fields": [ { "fieldId": "...", "name": "...", "lat": 0, "lon": 0, "crop": "...",
                "sowingDate": "...", "powerStart": "...", "powerEnd": "...",
                "lang": "hi", "telegramChatId": 123, "email": "..." } ] }
```

- Live: scans `paala-fields` for `active = true`.
- Replay: a **Pass** state wraps the inline `field` into the same shape: `{"fields":[<field>]}`.

## 3. Map over fields

`MaxConcurrency: 5`. Each iteration receives `{field, mode, night, runId?}` and runs these steps in order:

1. **Ingest** (Lambda, owned by P1): field + mode + night -> ingest output (`ingest_output.schema.json`).
   Retry 3x with backoff 2 s / 4 s / 8 s.
2. **Model** (Lambda, owned by P1): ingest output + field -> model output (`model_output.schema.json`).
3. **Persist** (Lambda, P2): writes `paala-runs`, passes the model output through unchanged.
4. **ShouldAlert** (Choice): go to Notify only if
   `mode == "live"` AND `level` in (`MEDIUM`, `HIGH`) AND `stale == false`.
   Otherwise go to the iteration End.
5. **Notify** (Lambda, owned by P4): model output + field -> alert payload (`alert_payload.schema.json`).
   Retry 2x.

## 4. Failure handling

- **Catch** on every task -> `RecordFailure`.
- `RecordFailure` writes a run item with `status = FAILED` and the error message to `paala-runs`.
- It then ends the iteration successfully, so one bad field never kills the whole Map.

## 5. Other rules

- Type: STANDARD.
- Retries live in Step Functions, not in Lambda code, so the graph shows them.
- Replay runs are never alerted (the Choice checks `mode == "live"`).

## Lambda I/O summary

| State | Input | Output |
| --- | --- | --- |
| ListFields | start input | `{fields: [...]}` |
| Ingest | `{field, mode, night}` | ingest output |
| Model | `{ingest, field}` | model output |
| Persist | model output (+ field, runId) | model output (unchanged) |
| Notify | `{model, field}` | alert payload |
| RecordFailure | error + field | failed run item written |
