import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { apiEvent, makeDeps, validFieldBody } from "./helpers.ts";

test("POST /fields validates and stores a field with flattened power window", async () => {
  const deps = makeDeps();
  const response = await routeEvent(apiEvent("POST /fields", { body: validFieldBody }), deps);
  assert.equal(response.statusCode, 201);
  const body = JSON.parse(response.body);
  assert.match(body.fieldId, /^f_[A-Za-z0-9_-]{4,21}$/);
  assert.ok(body.telegramLink.startsWith("https://t.me/PaalaAlertBot?start=" + body.fieldId + "_"));

  const stored = await deps.fields.getField(body.fieldId);
  assert.ok(stored);
  assert.equal(stored.powerStart, "18:00");
  assert.equal(stored.powerEnd, "23:00");
  assert.equal(stored.active, true);
  assert.equal(stored.createdAt, "2026-12-18T15:30:00+05:30");
  assert.equal(stored.lang, "hi");
  assert.equal(stored.email, "farmer@example.com");
  assert.equal((stored as unknown as Record<string, unknown>).powerWindow, undefined);
});

test("POST /fields applies default language and omits optional email", async () => {
  const deps = makeDeps();
  const payload = { ...validFieldBody };
  delete (payload as Partial<typeof payload>).lang;
  delete (payload as Partial<typeof payload>).email;
  const response = await routeEvent(apiEvent("POST /fields", { body: payload }), deps);
  assert.equal(response.statusCode, 201);
  const body = JSON.parse(response.body);
  const stored = await deps.fields.getField(body.fieldId);
  assert.equal(stored?.lang, "hi");
  assert.equal(stored?.email, undefined);
});

test("POST /fields rejects invalid payloads with 400 validation errors", async () => {
  const deps = makeDeps();
  const invalidBodies: unknown[] = [
    { ...validFieldBody, crop: "rice" },
    { ...validFieldBody, lat: 100 },
    { ...validFieldBody, lon: -181 },
    { ...validFieldBody, powerWindow: { start: "25:00", end: "23:00" } },
    { ...validFieldBody, sowingDate: "2026-02-30" },
    { ...validFieldBody, lang: "fr" },
    { ...validFieldBody, email: "not-an-email" },
    { ...validFieldBody, name: "   " },
  ];
  for (const body of invalidBodies) {
    const response = await routeEvent(apiEvent("POST /fields", { body }), deps);
    assert.equal(response.statusCode, 400, JSON.stringify(body));
    const parsed = JSON.parse(response.body);
    assert.equal(parsed.error.code, "validation_error");
  }
});

test("GET /fields/{fieldId} returns field record with telegramLinked state", async () => {
  const deps = makeDeps();
  const created = await routeEvent(apiEvent("POST /fields", { body: validFieldBody }), deps);
  const { fieldId } = JSON.parse(created.body);
  const response = await routeEvent(
    apiEvent("GET /fields/{fieldId}", { pathParameters: { fieldId } }),
    deps,
  );
  assert.equal(response.statusCode, 200);
  const field = JSON.parse(response.body);
  assert.equal(field.fieldId, fieldId);
  assert.equal(field.telegramLinked, false);
  assert.equal(field.telegramChatId, undefined);
  assert.equal(field.name, "Rameshwar's field");

  const stored = deps.fields.fields.get(fieldId)!;
  stored.telegramChatId = 12345;
  const linked = await routeEvent(
    apiEvent("GET /fields/{fieldId}", { pathParameters: { fieldId } }),
    deps,
  );
  assert.equal(JSON.parse(linked.body).telegramLinked, true);
});

test("GET /fields/{fieldId} returns 404/400 for missing/invalid IDs", async () => {
  const deps = makeDeps();
  const missing = await routeEvent(
    apiEvent("GET /fields/{fieldId}", { pathParameters: { fieldId: "f_missing" } }),
    deps,
  );
  assert.equal(missing.statusCode, 404);
  assert.equal(JSON.parse(missing.body).error.code, "field_not_found");
  const invalid = await routeEvent(
    apiEvent("GET /fields/{fieldId}", { pathParameters: { fieldId: "bad" } }),
    deps,
  );
  assert.equal(invalid.statusCode, 400);
});
