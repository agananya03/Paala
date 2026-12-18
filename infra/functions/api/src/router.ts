import type { ApiDependencies } from "./deps.ts";
import { HttpError, errorResponse, jsonResponse, parseApiEvent, type ApiResponse } from "./http.ts";
import { createField, getField } from "./handlers/fields.ts";
import { getHealth } from "./handlers/health.ts";
import { startReplay } from "./handlers/replay.ts";
import { getRun } from "./handlers/runs.ts";
import { getTonight } from "./handlers/tonight.ts";

export async function routeEvent(event: unknown, deps: ApiDependencies): Promise<ApiResponse> {
  try {
    const request = parseApiEvent(event as any);
    switch (request.routeKey) {
      case "POST /fields":
        return await createField(request, deps);
      case "GET /fields/{fieldId}":
        return await getField(request, deps);
      case "GET /fields/{fieldId}/tonight":
        return await getTonight(request, deps);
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
    console.error("[api] request failed", error);
    return jsonResponse(500, { error: { code: "internal_error", message: "Internal server error" } });
  }
}
