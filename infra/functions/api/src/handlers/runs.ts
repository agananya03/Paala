import type { ApiDependencies } from "../deps.ts";
import { ownedField } from "../access.ts";
import { HttpError, demoNoAuth, jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import type { RunItem } from "../types.ts";
import { validateRunId } from "../validation.ts";

function parseJsonField(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export async function getRun(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const runId = validateRunId(request.pathParams.runId);
  const item = await deps.runs.getRunByRunId(runId);
  const demo = demoNoAuth();
  if (!item || (!demo && item.mode === "replay" && item.ownerId !== request.ownerId)) {
    throw new HttpError(404, "run_not_found", "Run not found");
  }

  if (item.mode !== "replay" && !demo) await ownedField(request, deps, item.fieldId);
  return jsonResponse(200, runBody(item));
}

/** The run as the API returns it (also used by the public replay route). */
export function runBody(item: RunItem): Record<string, unknown> {
  const response: Record<string, unknown> = {
    runId: item.runId,
    fieldId: item.fieldId,
    mode: item.mode,
    night: item.night,
    status: item.status,
  };
  if (item.level !== undefined) response.level = item.level;
  if (item.risk !== undefined) response.risk = item.risk;

  const output = parseJsonField(item.output);
  if (output !== undefined && output !== null) response.output = output;

  let observed = parseJsonField(item.observed);
  if (
    observed === undefined &&
    output &&
    typeof output === "object" &&
    "observed" in output &&
    (output as Record<string, unknown>).observed !== null
  ) {
    observed = (output as Record<string, unknown>).observed;
  }
  if (observed !== undefined && observed !== null) response.observed = observed;
  if (item.error !== undefined) response.error = parseJsonField(item.error);
  if (item.notifyError !== undefined) response.notifyError = parseJsonField(item.notifyError);
  return response;
}
