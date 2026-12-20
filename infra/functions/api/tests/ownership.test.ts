import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEvent, makeDeps, validFieldBody } from "./helpers.ts";
import { routeEvent } from "../src/router.ts";

test("unverified identity cannot be supplied by request headers or body", async () => {
  const deps = makeDeps();
  const event = apiEvent("POST /fields", { body: { ...validFieldBody, ownerId: "owner-a" } });
  const result = await routeEvent({ ...event, requestContext: {}, headers: { authorization: "Bearer fake" } }, deps);
  assert.equal(result.statusCode, 401);
  event.requestContext.authorizer.jwt.claims.token_use = "id";
  assert.equal((await routeEvent(event, deps)).statusCode, 401);
});

test("only the signed-in owner can discover, read, change, replay or call a field", async () => {
  const deps = makeDeps();
  const response = await routeEvent(apiEvent("POST /fields", { body: validFieldBody }), deps);
  const { fieldId } = JSON.parse(response.body);
  assert.equal(deps.fields.fields.get(fieldId)?.ownerId, "owner-a");
  const other = { owner: "owner-b", pathParameters: { fieldId } };
  const list = await routeEvent(apiEvent("GET /fields", other), deps);
  assert.deepEqual(JSON.parse(list.body), {fields: []});
  const mine = JSON.parse((await routeEvent(apiEvent("GET /fields"), deps)).body).fields;
  assert.ok(mine.some((f: {fieldId: string}) => f.fieldId === fieldId));
  for (const route of ["GET /fields/{fieldId}", "GET /fields/{fieldId}/tonight",
    "GET /fields/{fieldId}/history", "POST /fields/{fieldId}/test-call", "PATCH /fields/{fieldId}"]) {
    const result = await routeEvent(apiEvent(route, { ...other, body: { name: "changed" } }), deps);
    assert.equal(result.statusCode, 404, route);
  }
  assert.equal(deps.fields.fields.get(fieldId)?.name, validFieldBody.name);
  const body = { fieldId, night: "2026-01-25" };
  assert.equal((await routeEvent(apiEvent("POST /replay", { ...other, body }), deps)).statusCode, 404);
  const replay = await routeEvent(apiEvent("POST /replay", { body }), deps);
  const pathParameters = { runId: JSON.parse(replay.body).runId };
  assert.equal((await routeEvent(apiEvent("GET /runs/{runId}", { pathParameters }), deps)).statusCode, 200);
  assert.equal((await routeEvent(apiEvent("GET /runs/{runId}", { ...other, pathParameters }), deps)).statusCode, 404);
  delete deps.fields.fields.get(fieldId)!.ownerId;
  assert.equal((await routeEvent(apiEvent("GET /fields/{fieldId}", {pathParameters: {fieldId}}), deps)).statusCode, 404);
});
