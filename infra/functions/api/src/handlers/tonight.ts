import type { ApiDependencies } from "../deps.ts";
import { ownedField } from "../access.ts";
import { jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { validateFieldId } from "../validation.ts";
import { istIsoNow } from "../time.ts";
import type { ModelOutput } from "../types.ts";

const HOUR_MS = 60 * 60 * 1000;

/** Tonight's live output if it is for the current night and at most 6 h old; otherwise null.
 *  Shared with Ask Paala, so the chat never answers from yesterday's forecast. */
export async function freshTonight(fieldId: string, deps: ApiDependencies): Promise<ModelOutput | null> {
  const output = await deps.runs.getLatestLiveOutput(fieldId);
  const now = (deps.clock?.() ?? new Date()).getTime();
  // Ingest assigns the hours before noon IST to the previous evening.
  const night = istIsoNow(new Date(now - 12 * HOUR_MS)).slice(0, 10);
  const age = output ? now - Date.parse(output.issuedAt) : NaN;
  return output && output.fieldId === fieldId && output.stale === false && output.mode === "live" &&
    output.night === night && age >= 0 && age <= 6 * HOUR_MS
    ? output : null;
}

export async function getTonight(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  await ownedField(request, deps, fieldId);
  const output = await freshTonight(fieldId, deps);
  const response = output ? jsonResponse(200, output) : jsonResponse(404, { status: "pending" });
  response.headers["Cache-Control"] = "no-store";
  return response;
}
