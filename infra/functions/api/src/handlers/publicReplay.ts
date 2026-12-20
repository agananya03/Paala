// Replay without an account: the website's three demo nights on one fixed demo field.
// Anyone can call these routes, so they accept nothing but a night from the list, store no
// personal data, and reuse a recent finished run instead of starting a new execution.
import type { ApiDependencies } from "../deps.ts";
import { HttpError, jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { generateRunId } from "../ids.ts";
import type { ReplayStartInput, RunItem } from "../types.ts";
import { isRecord, validateRunId } from "../validation.ts";
import { runBody } from "./runs.ts";

/** Nights the replay page offers (web/app/replay/page.tsx PRESETS). */
export const PUBLIC_NIGHTS = ["2026-01-11", "2026-01-24", "2026-01-25"] as const;

/** Mustard near Fatehpur, sown 5 Nov 2025, pump power 18:00–23:00: the replay page's demo field. */
export const PUBLIC_FIELD: ReplayStartInput["field"] = {
  fieldId: "f_publicDemo",
  name: "Fatehpur demo field",
  lat: 27.99,
  lon: 74.95,
  crop: "mustard",
  sowingDate: "2025-11-05",
  powerStart: "18:00",
  powerEnd: "23:00",
  lang: "hi",
};

const MINUTE_MS = 60_000;
const REUSE_SUCCEEDED_MS = 6 * 60 * MINUTE_MS; // a redeployed model shows up within six hours
const REUSE_RUNNING_MS = 2 * MINUTE_MS;          // a replay normally finishes well inside this

function age(item: RunItem, now: number): number {
  const started = typeof item.startedAt === "string" ? Date.parse(item.startedAt) : NaN;
  return Number.isFinite(started) ? now - started : Infinity;
}

export async function startPublicReplay(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const body = request.body;
  if (!isRecord(body) || Object.keys(body).some((k) => k !== "night")) {
    throw new HttpError(400, "invalid_request", "send only a night");
  }
  const night = body.night;
  if (typeof night !== "string" || !(PUBLIC_NIGHTS as readonly string[]).includes(night)) {
    throw new HttpError(400, "invalid_request", `night must be one of ${PUBLIC_NIGHTS.join(", ")}`);
  }

  const now = (deps.clock?.() ?? new Date()).getTime();
  const runs = (await deps.runs.listReplayRuns(PUBLIC_FIELD.fieldId, night))
    .filter((r) => r.public === true)
    .sort((a, b) => age(a, now) - age(b, now));
  const reuse = runs.find((r) => r.status === "SUCCEEDED" && age(r, now) <= REUSE_SUCCEEDED_MS)
    ?? runs.find((r) => r.status === "RUNNING" && age(r, now) <= REUSE_RUNNING_MS);
  if (reuse) {
    return jsonResponse(reuse.status === "SUCCEEDED" ? 200 : 202, { runId: reuse.runId, status: reuse.status });
  }

  const runId = generateRunId();
  const runKey = `replay#${night}#${runId}`;
  await deps.runs.putRunItem({
    fieldId: PUBLIC_FIELD.fieldId,
    runKey,
    runId,
    mode: "replay",
    night,
    status: "RUNNING",
    public: true,
    startedAt: new Date(now).toISOString(),
  });
  try {
    await deps.sfn.startReplay({ mode: "replay", runId, night, field: PUBLIC_FIELD });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await deps.runs.updateRunStatus(PUBLIC_FIELD.fieldId, runKey, "FAILED", `start_execution_failed: ${message}`);
    throw new HttpError(502, "replay_start_failed", "Could not start replay execution");
  }
  return jsonResponse(202, { runId, status: "RUNNING" });
}

export async function getPublicRun(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const runId = validateRunId(request.pathParams.runId);
  const item = await deps.runs.getRunByRunId(runId);
  // Only public demo replays: a farmer's own runs stay behind sign-in.
  if (!item || item.mode !== "replay" || item.public !== true) {
    throw new HttpError(404, "run_not_found", "Run not found");
  }
  return jsonResponse(200, runBody(item));
}
