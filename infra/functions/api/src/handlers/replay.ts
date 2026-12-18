import type { ApiDependencies } from "../deps.ts";
import { HttpError, jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { generateFieldId, generateRunId } from "../ids.ts";
import type { ReplayStartInput, RunItem } from "../types.ts";
import { validateReplayRequest } from "../validation.ts";

export async function startReplay(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const data = validateReplayRequest(request.body);
  const runId = generateRunId();
  const runKey = `replay#${data.night}#${runId}`;

  let field: ReplayStartInput["field"];
  if (data.fieldId) {
    const existing = await deps.fields.getField(data.fieldId);
    if (!existing) {
      throw new HttpError(404, "field_not_found", "Field not found");
    }
    const power = data.powerWindow || { start: existing.powerStart, end: existing.powerEnd };
    field = {
      fieldId: existing.fieldId,
      name: existing.name,
      lat: existing.lat,
      lon: existing.lon,
      crop: existing.crop,
      sowingDate: existing.sowingDate,
      powerStart: power.start,
      powerEnd: power.end,
      lang: existing.lang,
    };
  } else {
    const power = data.powerWindow!;
    field = {
      fieldId: generateFieldId(),
      name: data.name || "Replay field",
      lat: data.lat!,
      lon: data.lon!,
      crop: data.crop!,
      sowingDate: data.sowingDate!,
      powerStart: power.start,
      powerEnd: power.end,
      lang: data.lang || "hi",
    };
  }

  const startInput: ReplayStartInput = {
    mode: "replay",
    runId,
    night: data.night,
    field,
  };

  const runningItem: RunItem = {
    fieldId: field.fieldId,
    runKey,
    runId,
    mode: "replay",
    night: data.night,
    status: "RUNNING",
  };
  await deps.runs.putRunItem(runningItem);

  try {
    await deps.sfn.startReplay(startInput);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await deps.runs.updateRunStatus(field.fieldId, runKey, "FAILED", `start_execution_failed: ${message}`);
    throw new HttpError(502, "replay_start_failed", "Could not start replay execution");
  }

  return jsonResponse(202, { runId, status: "RUNNING" });
}
