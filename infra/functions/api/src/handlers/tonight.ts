import type { ApiDependencies } from "../deps.ts";
import { jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { validateFieldId } from "../validation.ts";
import { istIsoNow } from "../time.ts";

const HOUR_MS = 60 * 60 * 1000;

export async function getTonight(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  const output = await deps.runs.getLatestLiveOutput(fieldId);
  const now = (deps.clock?.() ?? new Date()).getTime();
  // Ingest assigns the hours before noon IST to the previous evening.
  const night = istIsoNow(new Date(now - 12 * HOUR_MS)).slice(0, 10);
  const age = output ? now - Date.parse(output.issuedAt) : NaN;
  const response = output && output.mode === "live" && output.night === night &&
    age >= 0 && age <= 6 * HOUR_MS
    ? jsonResponse(200, output)
    : jsonResponse(404, { status: "pending" });
  response.headers["Cache-Control"] = "no-store";
  return response;
}
