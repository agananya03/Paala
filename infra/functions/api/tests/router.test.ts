import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { apiEvent, makeDeps } from "./helpers.ts";

test("unknown route returns 404 route_not_found", async () => {
  const response = await routeEvent(apiEvent("DELETE /fields/{fieldId}"), makeDeps());
  assert.equal(response.statusCode, 404);
  assert.equal(JSON.parse(response.body).error.code, "route_not_found");
});

test("invalid JSON body returns 400 invalid_json", async () => {
  const response = await routeEvent(
    apiEvent("POST /fields", { rawBody: "{not-json" }),
    makeDeps(),
  );
  assert.equal(response.statusCode, 400);
  assert.equal(JSON.parse(response.body).error.code, "invalid_json");
});

test("routeKey fallback from requestContext method/path", async () => {
  const deps = makeDeps();
  const response = await routeEvent(
    {
      requestContext: { http: { method: "GET", path: "/health" } },
      headers: {},
    },
    deps,
  );
  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).ok, true);
});

test("unexpected repository errors become generic 500", async () => {
  const deps = makeDeps();
  const original = deps.runs.scanRuns;
  deps.runs.scanRuns = async () => {
    throw new Error("dynamo down");
  };
  const response = await routeEvent(apiEvent("GET /health"), deps);
  assert.equal(response.statusCode, 500);
  assert.deepEqual(JSON.parse(response.body), {
    error: { code: "internal_error", message: "Internal server error" },
  });
  deps.runs.scanRuns = original;
});
