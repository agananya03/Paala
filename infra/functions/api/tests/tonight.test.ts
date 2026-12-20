import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { apiEvent, makeDeps, modelSample } from "./helpers.ts";

test("GET tonight returns model output at top level when available", async () => {
  const sample = modelSample();
  const deps = makeDeps({ clock: () => new Date(sample.issuedAt) });
  deps.runs.latestLive.set(sample.fieldId, sample);
  const response = await routeEvent(
    apiEvent("GET /fields/{fieldId}/tonight", { pathParameters: { fieldId: sample.fieldId } }),
    deps,
  );
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.summary.level, "HIGH");
  assert.equal(body.fieldId, sample.fieldId);
  assert.equal(body.facts.minCanopy, "-0.9");
});

for (const [issuedAt, now, status] of [
  ["2026-12-17T21:00:00+05:30", "2026-12-18T03:00:00+05:30", 200],
  ["2026-12-17T21:00:00+05:30", "2026-12-18T03:00:01+05:30", 404],
  ["2026-12-18T10:00:00+05:30", "2026-12-18T11:59:59+05:30", 200],
  ["2026-12-18T10:00:00+05:30", "2026-12-18T12:00:00+05:30", 404],
  ["invalid", "2026-12-17T20:00:00+05:30", 404],
  ["2026-12-17T21:00:00+05:30", "2026-12-17T20:00:00+05:30", 404],
] as const) {
  test(`tonight issued ${issuedAt} at ${now} returns ${status}`, async () => {
    const deps = makeDeps({ clock: () => new Date(now) });
    const sample = { ...modelSample(), issuedAt };
    deps.runs.latestLive.set(sample.fieldId, sample);
    const response = await routeEvent(
      apiEvent("GET /fields/{fieldId}/tonight", { pathParameters: { fieldId: sample.fieldId } }),
      deps,
    );
    assert.equal(response.statusCode, status);
    assert.equal(response.headers["Cache-Control"], "no-store");
    if (status === 404) assert.deepEqual(JSON.parse(response.body), { status: "pending" });
  });
}

test("GET tonight returns 404 pending when no successful live output exists", async () => {
  const deps = makeDeps();
  deps.runs.latestLive.set("f_7Kx2ab", null);
  const response = await routeEvent(
    apiEvent("GET /fields/{fieldId}/tonight", { pathParameters: { fieldId: "f_7Kx2ab" } }),
    deps,
  );
  assert.equal(response.statusCode, 404);
  assert.deepEqual(JSON.parse(response.body), { status: "pending" });
});

test("GET tonight rejects malformed fieldId", async () => {
  const deps = makeDeps();
  const response = await routeEvent(
    apiEvent("GET /fields/{fieldId}/tonight", { pathParameters: { fieldId: "nope" } }),
    deps,
  );
  assert.equal(response.statusCode, 400);
});
