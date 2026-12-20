import type { ApiDependencies } from "./deps.ts";
import { HttpError, errorResponse, jsonResponse, parseApiEvent, type ApiResponse } from "./http.ts";
import { createField, getField, listFields, updateField } from "./handlers/fields.ts";
import { getHistory, reportFrost } from "./handlers/history.ts";
import { getHealth } from "./handlers/health.ts";
import { startReplay } from "./handlers/replay.ts";
import { startTestCall } from "./handlers/testcall.ts";
import { getRun } from "./handlers/runs.ts";
import { getPublicRun, startPublicReplay } from "./handlers/publicReplay.ts";
import { getTonight } from "./handlers/tonight.ts";
import { fieldChat, publicChat } from "./handlers/chat.ts";

export async function routeEvent(event: unknown, deps: ApiDependencies): Promise<ApiResponse> {
  try {
    const request = parseApiEvent(event as any);
    switch (request.routeKey) {
      case "GET /fields":
        return await listFields(request, deps);
      case "POST /fields":
        return await createField(request, deps);
      case "GET /fields/{fieldId}":
        return await getField(request, deps);
      case "PATCH /fields/{fieldId}":
        return await updateField(request, deps);
      case "POST /fields/{fieldId}/history":
        return await reportFrost(request, deps);
      case "GET /fields/{fieldId}/history":
        return await getHistory(request, deps);
      case "POST /fields/{fieldId}/test-call":
        return await startTestCall(request, deps);
      case "POST /fields/{fieldId}/chat":
        return await fieldChat(request, deps);
      case "POST /public/chat":
        return await publicChat(request, deps);
      case "GET /fields/{fieldId}/tonight":
        return await getTonight(request, deps);
      case "POST /public/replay":
        return await startPublicReplay(request, deps);
      case "GET /public/runs/{runId}":
        return await getPublicRun(request, deps);
      case "POST /replay":
        return await startReplay(request, deps);
      case "GET /runs/{runId}":
        return await getRun(request, deps);
      case "GET /health":
        return await getHealth(request, deps);
      default:
        throw new HttpError(404, "route_not_found", "Route not found");
    }
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error("[api] request failed", error instanceof Error ? error.name : "UnknownError");
    return jsonResponse(500, { error: { code: "internal_error", message: "Internal server error" } });
  }
}
