import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { apiEvent, makeDeps, validFieldBody } from "./helpers.ts";

async function created(deps: ReturnType<typeof makeDeps>, extra: Record<string, unknown> = {}) {
  const response = await routeEvent(apiEvent("POST /fields", { body: { ...validFieldBody, ...extra } }), deps);
  return JSON.parse(response.body).fieldId as string;
}

function patch(fieldId: string, body: unknown) {
  return apiEvent("PATCH /fields/{fieldId}", { pathParameters: { fieldId }, body });
}

test("POST /fields stores an optional phone and call opt-in", async () => {
  const deps = makeDeps();
  const fieldId = await created(deps, { phone: "+919876543210", callOptIn: true });
  const stored = await deps.fields.getField(fieldId);
  assert.equal(stored?.phone, "+919876543210");
  assert.equal(stored?.callOptIn, true);
  const read = JSON.parse((await routeEvent(apiEvent("GET /fields/{fieldId}", { pathParameters: { fieldId } }), deps)).body);
  assert.equal(read.phone, "+919876543210");
  assert.equal(read.callOptIn, true);
});

test("POST /fields refuses calls without a phone, and a bad phone", async () => {
  const deps = makeDeps();
  for (const extra of [{ callOptIn: true }, { phone: "9876543210" }, { phone: "+91 98765" }]) {
    const response = await routeEvent(apiEvent("POST /fields", { body: { ...validFieldBody, ...extra } }), deps);
    assert.equal(response.statusCode, 400, JSON.stringify(extra));
  }
});

test("PATCH /fields updates sowing date, power window and language", async () => {
  const deps = makeDeps();
  const fieldId = await created(deps);
  const response = await routeEvent(
    patch(fieldId, { sowingDate: "2025-11-12", powerWindow: { start: "02:00", end: "06:00" }, lang: "en" }),
    deps,
  );
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.sowingDate, "2025-11-12");
  assert.equal(body.powerStart, "02:00");
  assert.equal(body.powerEnd, "06:00");
  assert.equal(body.lang, "en");
  const stored = await deps.fields.getField(fieldId);
  assert.equal(stored?.powerStart, "02:00");
  assert.equal(stored?.name, validFieldBody.name, "untouched keys stay");
});

test("PATCH /fields clears email and phone with null; clearing phone stops calls", async () => {
  const deps = makeDeps();
  const fieldId = await created(deps, { phone: "+919876543210", callOptIn: true });
  const body = JSON.parse((await routeEvent(patch(fieldId, { email: null, phone: null }), deps)).body);
  assert.equal(body.email, undefined);
  assert.equal(body.phone, undefined);
  assert.equal(body.callOptIn, false);
});

test("PATCH /fields rejects unknown keys, empty bodies, calls without phone and missing fields", async () => {
  const deps = makeDeps();
  const fieldId = await created(deps);
  for (const bad of [{ crop: "wheat" }, { lat: 1 }, {}, { callOptIn: true }, { callOptIn: "yes" }, { powerWindow: { start: "6pm" } }]) {
    const response = await routeEvent(patch(fieldId, bad), deps);
    assert.equal(response.statusCode, 400, JSON.stringify(bad));
  }
  const missing = await routeEvent(patch("f_nothere1", { lang: "en" }), deps);
  assert.equal(missing.statusCode, 404);
});
