import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { apiEvent, makeDeps, validFieldBody } from "./helpers.ts";

async function newField(deps: ReturnType<typeof makeDeps>, extra: Record<string, unknown> = {}) {
  const res = await routeEvent(apiEvent("POST /fields", { body: { ...validFieldBody, ...extra } }), deps);
  return JSON.parse(res.body).fieldId as string;
}

function testCall(fieldId: string) {
  return apiEvent("POST /fields/{fieldId}/test-call", { pathParameters: { fieldId } });
}

test("POST /fields/{id}/test-call asks the Voice Lambda to call", async () => {
  const deps = makeDeps();
  const fieldId = await newField(deps, { phone: "+919876543210" });
  const res = await routeEvent(testCall(fieldId), deps);
  assert.equal(res.statusCode, 202);
  assert.deepEqual(JSON.parse(res.body), { status: "calling" });
  assert.deepEqual(deps.voice.calls, [fieldId]);
});

test("test call needs a phone and an existing field", async () => {
  const deps = makeDeps();
  const noPhone = await newField(deps);
  assert.equal((await routeEvent(testCall(noPhone), deps)).statusCode, 409);
  assert.equal((await routeEvent(testCall("f_missing1"), deps)).statusCode, 404);
  assert.equal((await routeEvent(testCall("bad id"), deps)).statusCode, 400);
  assert.deepEqual(deps.voice.calls, []);
});

test("voice failures become clear errors", async () => {
  const deps = makeDeps();
  const fieldId = await newField(deps, { phone: "+919876543210" });
  const cases: Array<[{ status: string; reason?: string }, number, string]> = [
    [{ status: "rate_limited" }, 429, "too_many_test_calls"],
    [{ status: "failed", reason: "21219" }, 409, "number_not_verified"],
    [{ status: "failed", reason: "no_credentials" }, 502, "call_failed"],
  ];
  for (const [result, status, code] of cases) {
    deps.voice.result = result;
    const res = await routeEvent(testCall(fieldId), deps);
    assert.equal(res.statusCode, status);
    assert.equal(JSON.parse(res.body).error.code, code);
  }
});
