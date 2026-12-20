import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { PUBLIC_FIELD } from "../src/handlers/publicReplay.ts";
import { apiEvent, makeDeps } from "./helpers.ts";

/** A request with no sign-in, as API Gateway passes it on a route without an authorizer. */
function anonymous(routeKey: string, options: { body?: unknown; pathParameters?: Record<string, string> } = {}) {
  const event = apiEvent(routeKey, options) as any;
  delete event.requestContext.authorizer;
  return event;
}

test("a demo night replays without signing in, on the fixed demo field", async () => {
  const deps = makeDeps();
  const response = await routeEvent(anonymous("POST /public/replay", { body: { night: "2026-01-25" } }), deps);
  assert.equal(response.statusCode, 202);
  const { runId } = JSON.parse(response.body);
  assert.deepEqual(deps.sfn.calls[0].field, PUBLIC_FIELD);
  const item = deps.runs.items[0];
  assert.equal(item.public, true);
  assert.equal(item.ownerId, undefined);
  assert.equal(item.runKey, `replay#2026-01-25#${runId}`);
});

test("only the listed nights, and nothing but the night, are accepted", async () => {
  const deps = makeDeps();
  for (const body of [{ night: "2026-01-12" }, { night: "2026-01-25", lat: 10 }, { night: "2026-01-25", fieldId: "f_7Kx2ab" }, []]) {
    const response = await routeEvent(anonymous("POST /public/replay", { body }), deps);
    assert.equal(response.statusCode, 400, JSON.stringify(body));
  }
  assert.equal(deps.sfn.calls.length, 0);
});

test("a recent finished run is reused instead of starting another execution", async () => {
  const deps = makeDeps();
  const first = JSON.parse((await routeEvent(anonymous("POST /public/replay", { body: { night: "2026-01-24" } }), deps)).body);
  // Still running: a second click joins it.
  const second = await routeEvent(anonymous("POST /public/replay", { body: { night: "2026-01-24" } }), deps);
  assert.equal(second.statusCode, 202);
  assert.equal(JSON.parse(second.body).runId, first.runId);
  // Finished: returned straight away.
  deps.runs.items[0].status = "SUCCEEDED";
  const third = await routeEvent(anonymous("POST /public/replay", { body: { night: "2026-01-24" } }), deps);
  assert.equal(third.statusCode, 200);
  assert.deepEqual(JSON.parse(third.body), { runId: first.runId, status: "SUCCEEDED" });
  assert.equal(deps.sfn.calls.length, 1);
});

test("an old run is not reused, so a redeployed model shows up", async () => {
  const deps = makeDeps();
  await routeEvent(anonymous("POST /public/replay", { body: { night: "2026-01-11" } }), deps);
  deps.runs.items[0].status = "SUCCEEDED";
  const later = makeDeps({ runs: deps.runs, sfn: deps.sfn, clock: () => new Date("2026-12-18T16:30:00Z") });
  const response = await routeEvent(anonymous("POST /public/replay", { body: { night: "2026-01-11" } }), later);
  assert.equal(response.statusCode, 202);
  assert.equal(deps.sfn.calls.length, 2);
});

test("public runs read without sign-in; a farmer's own runs stay private", async () => {
  const deps = makeDeps();
  const { runId } = JSON.parse((await routeEvent(anonymous("POST /public/replay", { body: { night: "2026-01-25" } }), deps)).body);
  const ok = await routeEvent(anonymous("GET /public/runs/{runId}", { pathParameters: { runId } }), deps);
  assert.equal(ok.statusCode, 200);
  assert.equal(JSON.parse(ok.body).fieldId, "f_publicDemo");

  await deps.runs.putRunItem({ fieldId: "f_7Kx2ab", runKey: "replay#2026-01-25#r_private", runId: "r_private",
    mode: "replay", night: "2026-01-25", status: "SUCCEEDED", ownerId: "owner-a" });
  await deps.runs.putRunItem({ fieldId: "f_7Kx2ab", runKey: "live#2026-12-17#r_live", runId: "r_live",
    mode: "live", night: "2026-12-17", status: "SUCCEEDED" });
  for (const id of ["r_private", "r_live"]) {
    const hidden = await routeEvent(anonymous("GET /public/runs/{runId}", { pathParameters: { runId: id } }), deps);
    assert.equal(hidden.statusCode, 404, id);
  }
});

test("private routes still need sign-in", async () => {
  const deps = makeDeps();
  const response = await routeEvent(anonymous("POST /replay", { body: { night: "2026-01-25", fieldId: "f_7Kx2ab" } }), deps);
  assert.equal(response.statusCode, 401);
});
