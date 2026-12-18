import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { apiEvent, makeDeps, modelSample } from "./helpers.ts";

test("GET /health returns ok and null lastLiveRun when no live runs exist", async () => {
  const deps = makeDeps();
  const response = await routeEvent(apiEvent("GET /health"), deps);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { ok: true, lastLiveRun: null });
});

test("GET /health picks latest successful live run and ignores replay/failed", async () => {
  const deps = makeDeps();
  const sample = modelSample();
  const older = { ...sample, runId: "r_old", issuedAt: "2026-12-16T16:30:00+05:30" };
  const newer = { ...sample, runId: "r_new", issuedAt: "2026-12-17T16:30:00+05:30" };
  deps.runs.items.push(
    {
      fieldId: sample.fieldId,
      runKey: "live#2026-12-16T16:30",
      runId: "r_old",
      mode: "live",
      night: "2026-12-16",
      status: "SUCCEEDED",
      level: "MEDIUM",
      output: JSON.stringify(older),
    },
    {
      fieldId: sample.fieldId,
      runKey: "live#2026-12-17T16:30",
      runId: "r_new",
      mode: "live",
      night: "2026-12-17",
      status: "SUCCEEDED",
      level: "HIGH",
      output: JSON.stringify(newer),
    },
    {
      fieldId: sample.fieldId,
      runKey: "replay#2026-01-25#r_replay",
      runId: "r_replay",
      mode: "replay",
      night: "2026-01-25",
      status: "SUCCEEDED",
      level: "HIGH",
      output: JSON.stringify({ ...sample, mode: "replay", issuedAt: "2026-12-18T16:30:00+05:30" }),
    },
    {
      fieldId: sample.fieldId,
      runKey: "live#2026-12-18T16:30",
      runId: "r_failed",
      mode: "live",
      night: "2026-12-18",
      status: "FAILED",
      level: "NONE",
    },
  );
  const response = await routeEvent(apiEvent("GET /health"), deps);
  const body = JSON.parse(response.body);
  assert.equal(body.ok, true);
  assert.deepEqual(body.lastLiveRun, {
    runId: "r_new",
    night: "2026-12-17",
    issuedAt: "2026-12-17T16:30:00+05:30",
    level: "HIGH",
  });
});
