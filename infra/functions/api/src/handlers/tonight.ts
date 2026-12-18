import type { ApiDependencies } from "../deps.ts";
import { jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { validateFieldId } from "../validation.ts";

export async function getTonight(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  const output = await deps.runs.getLatestLiveOutput(fieldId);
  if (!output) {
    return jsonResponse(404, { status: "pending" });
  }
  return jsonResponse(200, output);
}
