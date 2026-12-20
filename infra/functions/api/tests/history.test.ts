import { test } from "node:test";
import assert from "node:assert/strict";
import { routeEvent } from "../src/router.ts";
import { outcomeFor } from "../src/handlers/history.ts";
import { apiEvent, makeDeps, modelSample, validFieldBody } from "./helpers.ts";

function liveRun(fieldId: string, night: string, level: string, issued = "16:30", status = "SUCCEEDED") {
  const output = modelSample();
  output.fieldId = fieldId;
  output.night = night;
  output.summary.level = level as never;
  return {
    fieldId,
    runKey: `live#${night}T${issued}`,
    runId: `r_${night}${issued.replace(":", "")}`,
    mode: "live",
    night,
    status,
    output: JSON.stringify(output),
  };
}

test("only the owner can report yesterday once after 8 AM IST", async () => {
  const deps = makeDeps();
  const fieldId = JSON.parse((await routeEvent(apiEvent("POST /fields", { body: validFieldBody }), deps)).body).fieldId;
  const night = "2026-12-17";
  const submit = (frost = "no", owner = "owner-a") => routeEvent(apiEvent("POST /fields/{fieldId}/history", {
    pathParameters: { fieldId }, owner, body: { night, frost, action: "irrigated" },
  }), deps);
  assert.equal((await submit()).statusCode, 404);
  deps.runs.items.push(liveRun(fieldId, night, "HIGH"));
  assert.equal((await submit("no", "owner-b")).statusCode, 404);
  assert.equal((await submit("invalid")).statusCode, 400);
  deps.clock = () => new Date("2026-12-18T02:29:59Z");
  assert.equal((await submit()).statusCode, 400);
  deps.clock = () => new Date("2026-12-18T02:30:00Z");
  assert.equal((await submit()).statusCode, 200);
  assert.equal((await submit("yes")).statusCode, 409);
  assert.equal(deps.checkins.items[0].answers?.frost, "no");
});

test("outcome compares the warning with the farmer's morning reply", () => {
  assert.equal(outcomeFor("HIGH", { frost: "yes", photos: 0 }), "caught");
  assert.equal(outcomeFor("MEDIUM", { frost: "no", action: "nothing", photos: 0 }), "false_alarm");
  assert.equal(outcomeFor("MEDIUM", { frost: "no", action: "irrigated", photos: 0 }), "acted");
  assert.equal(outcomeFor("LOW", { frost: "yes", photos: 0 }), "missed");
  assert.equal(outcomeFor("NONE", { frost: "no", photos: 0 }), "quiet_ok");
  assert.equal(outcomeFor("HIGH", { frost: "unsure", photos: 0 }), "no_reply");
  assert.equal(outcomeFor("HIGH", null), "no_reply");
});

test("GET /fields/{id}/history joins live runs with check-ins, newest first, one per night", async () => {
  const deps = makeDeps();
  const fieldId = JSON.parse((await routeEvent(apiEvent("POST /fields", { body: validFieldBody }), deps)).body).fieldId;
  deps.runs.items.push(
    liveRun(fieldId, "2026-12-15", "LOW"),
    liveRun(fieldId, "2026-12-16", "HIGH", "16:30"),
    liveRun(fieldId, "2026-12-16", "MEDIUM", "17:45"),
    liveRun(fieldId, "2026-12-17", "NONE", "16:30", "FAILED"),
    liveRun("f_other01", "2026-12-16", "HIGH"),
  );
  deps.checkins.items.push(
    { fieldId, alertKey: "checkin#2026-12-16", night: "2026-12-16", answers: { frost: "yes", action: "irrigated", damage: "mild" }, photoFileIds: ["a", "b"] },
    { fieldId, alertKey: "checkin#2026-12-15", night: "2026-12-15", answers: { frost: "no" } },
  );
  const response = await routeEvent(apiEvent("GET /fields/{fieldId}/history", { pathParameters: { fieldId } }), deps);
  assert.equal(response.statusCode, 200);
  const { nights } = JSON.parse(response.body);
  assert.deepEqual(nights.map((n: { night: string }) => n.night), ["2026-12-16", "2026-12-15"]);
  assert.equal(nights[0].level, "MEDIUM", "the later re-run of a night wins");
  assert.deepEqual(nights[0].checkin, { frost: "yes", action: "irrigated", damage: "mild", photos: 2 });
  assert.equal(nights[0].outcome, "caught");
  assert.equal(nights[1].outcome, "quiet_ok");
});

test("GET /fields/{id}/history is empty for a new field and 404 for an unknown one", async () => {
  const deps = makeDeps();
  const fieldId = JSON.parse((await routeEvent(apiEvent("POST /fields", { body: validFieldBody }), deps)).body).fieldId;
  const empty = await routeEvent(apiEvent("GET /fields/{fieldId}/history", { pathParameters: { fieldId } }), deps);
  assert.deepEqual(JSON.parse(empty.body).nights, []);
  const missing = await routeEvent(apiEvent("GET /fields/{fieldId}/history", { pathParameters: { fieldId: "f_nothere1" } }), deps);
  assert.equal(missing.statusCode, 404);
});
