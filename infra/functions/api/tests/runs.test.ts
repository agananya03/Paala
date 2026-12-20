import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { apiEvent, makeDeps, modelSample } from "./helpers.ts";

test("GET /runs/{runId} returns RUNNING with no output", async () => {
  const deps = makeDeps();
  deps.runs.items.push({
    fieldId: "f_7Kx2ab",
    runKey: "replay#2026-01-25#r_abc",
    runId: "r_abc",
    mode: "replay", ownerId: "owner-a",
    night: "2026-01-25",
    status: "RUNNING",
  });
  const response = await routeEvent(apiEvent("GET /runs/{runId}", { pathParameters: { runId: "r_abc" } }), deps);
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.status, "RUNNING");
  assert.equal(body.output, undefined);
  assert.equal(body.observed, undefined);
});

test("GET /runs/{runId} parses output and observed JSON strings for SUCCEEDED run", async () => {
  const deps = makeDeps();
  const sample = { ...modelSample(), mode: "replay", observed: { minT2m: 4.9, source: "ERA5" } };
  deps.runs.items.push({
    fieldId: "f_7Kx2ab",
    runKey: "replay#2026-01-24#r_ok",
    runId: "r_ok",
    mode: "replay", ownerId: "owner-a",
    night: "2026-01-24",
    status: "SUCCEEDED",
    level: "HIGH",
    risk: 0.77,
    output: JSON.stringify(sample),
    observed: JSON.stringify(sample.observed),
  });
  const response = await routeEvent(apiEvent("GET /runs/{runId}", { pathParameters: { runId: "r_ok" } }), deps);
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.status, "SUCCEEDED");
  assert.equal(body.level, "HIGH");
  assert.equal(body.output.summary.level, "HIGH");
  assert.deepEqual(body.observed, { minT2m: 4.9, source: "ERA5" });
});

test("GET /runs/{runId} falls back to output.observed when item observed absent", async () => {
  const deps = makeDeps();
  const sample = { ...modelSample(), mode: "replay", observed: { minT2m: 4.9, source: "ERA5" } };
  deps.runs.items.push({
    fieldId: "f_7Kx2ab",
    runKey: "replay#2026-01-24#r_ok2",
    runId: "r_ok2",
    mode: "replay", ownerId: "owner-a",
    night: "2026-01-24",
    status: "SUCCEEDED",
    output: JSON.stringify(sample),
  });
  const response = await routeEvent(apiEvent("GET /runs/{runId}", { pathParameters: { runId: "r_ok2" } }), deps);
  assert.deepEqual(JSON.parse(response.body).observed, { minT2m: 4.9, source: "ERA5" });
});

test("GET /runs/{runId} handles FAILED and notifyError fields", async () => {
  const deps = makeDeps();
  deps.runs.items.push({
    fieldId: "f_7Kx2ab",
    runKey: "live#2026-12-17T16:30",
    runId: "r_fail",
    mode: "live",
    night: "2026-12-17",
    status: "FAILED",
    level: "NONE",
    error: JSON.stringify({ Error: "States.TaskFailed", Cause: "boom" }),
    notifyError: JSON.stringify("telegram failed"),
  });
  const response = await routeEvent(apiEvent("GET /runs/{runId}", { pathParameters: { runId: "r_fail" } }), deps);
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.status, "FAILED");
  assert.deepEqual(body.error, { Error: "States.TaskFailed", Cause: "boom" });
  assert.equal(body.notifyError, "telegram failed");
  assert.equal(body.output, undefined);
});

test("GET /runs/{runId} returns 404 for unknown run and 400 for invalid runId", async () => {
  const deps = makeDeps();
  const missing = await routeEvent(apiEvent("GET /runs/{runId}", { pathParameters: { runId: "r_unknown" } }), deps);
  assert.equal(missing.statusCode, 404);
  const invalid = await routeEvent(apiEvent("GET /runs/{runId}", { pathParameters: { runId: "bad" } }), deps);
  assert.equal(invalid.statusCode, 400);
});
