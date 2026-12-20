import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { apiEvent, makeDeps } from "./helpers.ts";

const adHocBody = {
  lat: 27.99,
  lon: 74.95,
  crop: "mustard",
  sowingDate: "2025-11-05",
  night: "2026-01-25",
  powerWindow: { start: "18:00", end: "23:00" },
};

test("POST /replay ad-hoc builds exact ASL start input and RUNNING item", async () => {
  const deps = makeDeps();
  const response = await routeEvent(apiEvent("POST /replay", { body: adHocBody }), deps);
  assert.equal(response.statusCode, 202);
  const body = JSON.parse(response.body);
  assert.match(body.runId, /^r_[A-Za-z0-9_-]+$/);
  assert.equal(body.status, "RUNNING");

  assert.equal(deps.sfn.calls.length, 1);
  const input = deps.sfn.calls[0];
  assert.equal(input.mode, "replay");
  assert.equal(input.night, "2026-01-25");
  assert.equal(input.runId, body.runId);
  assert.deepEqual(Object.keys(input.field).sort(), [
    "crop", "fieldId", "lang", "lat", "lon", "name", "powerEnd", "powerStart", "sowingDate",
  ]);
  assert.match(input.field.fieldId, /^f_[A-Za-z0-9_-]{4,21}$/);
  assert.equal(input.field.powerStart, "18:00");
  assert.equal(input.field.powerEnd, "23:00");
  assert.equal(input.field.lang, "hi");
  assert.equal(input.field.name, "Replay field");

  assert.equal(deps.runs.items.length, 1);
  const item = deps.runs.items[0];
  assert.equal(item.fieldId, input.field.fieldId);
  assert.equal(item.runKey, `replay#2026-01-25#${body.runId}`);
  assert.equal(item.status, "RUNNING");
  assert.equal(item.mode, "replay");
  assert.equal(item.ttl, undefined);
});

test("POST /replay existing field uses stored field and optional powerWindow override", async () => {
  const deps = makeDeps();
  await deps.fields.putField({
    fieldId: "f_7Kx2ab", ownerId: "owner-a",
    name: "Rameshwar's field",
    lat: 27.99,
    lon: 74.95,
    crop: "mustard",
    sowingDate: "2025-11-05",
    powerStart: "18:00",
    powerEnd: "23:00",
    lang: "hi",
    createdAt: "2026-12-18T15:30:00+05:30",
    active: true,
  });
  const response = await routeEvent(
    apiEvent("POST /replay", {
      body: { fieldId: "f_7Kx2ab", night: "2026-01-11", powerWindow: { start: "19:00", end: "22:00" } },
    }),
    deps,
  );
  assert.equal(response.statusCode, 202);
  const input = deps.sfn.calls[0];
  assert.equal(input.field.fieldId, "f_7Kx2ab");
  assert.equal(input.field.name, "Rameshwar's field");
  assert.equal(input.field.powerStart, "19:00");
  assert.equal(input.field.powerEnd, "22:00");
});

test("POST /replay existing field missing returns 404", async () => {
  const deps = makeDeps();
  const response = await routeEvent(
    apiEvent("POST /replay", { body: { fieldId: "f_missing", night: "2026-01-25" } }),
    deps,
  );
  assert.equal(response.statusCode, 404);
  assert.equal(deps.sfn.calls.length, 0);
});

test("POST /replay marks RUNNING item FAILED if StartExecution fails", async () => {
  const deps = makeDeps();
  deps.sfn.error = new Error("sfn down");
  const response = await routeEvent(apiEvent("POST /replay", { body: adHocBody }), deps);
  assert.equal(response.statusCode, 502);
  assert.equal(JSON.parse(response.body).error.code, "replay_start_failed");
  assert.equal(deps.runs.items.length, 1);
  assert.equal(deps.runs.items[0].status, "FAILED");
  assert.match(deps.runs.items[0].error || "", /start_execution_failed/);
});

test("POST /replay rejects invalid inputs", async () => {
  const deps = makeDeps();
  const badBodies: unknown[] = [
    {},
    { ...adHocBody, crop: "rice" },
    { ...adHocBody, night: "2026-13-40" },
    { ...adHocBody, powerWindow: undefined },
    { fieldId: "bad", night: "2026-01-25" },
    { ...adHocBody, lang: "fr" },
  ];
  for (const body of badBodies) {
    const response = await routeEvent(apiEvent("POST /replay", { body }), deps);
    assert.equal(response.statusCode, 400, JSON.stringify(body));
  }
  assert.equal(deps.runs.items.length, 0);
});
