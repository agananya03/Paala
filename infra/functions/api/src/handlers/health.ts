import type { ApiDependencies } from "../deps.ts";
import { jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import type { RunItem } from "../types.ts";

function parsedOutput(item: RunItem): Record<string, unknown> | null {
  if (typeof item.output !== "string") return null;
  try {
    const parsed = JSON.parse(item.output);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function getHealth(_request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const items = await deps.runs.scanRuns();
  const successfulLive = items.filter((item) => item.mode === "live" && item.status === "SUCCEEDED");

  let latest: RunItem | null = null;
  let latestIssuedAt = "";
  for (const item of successfulLive) {
    const output = parsedOutput(item);
    const issuedAt = output && typeof output.issuedAt === "string" ? output.issuedAt : "";
    if (!latest || issuedAt > latestIssuedAt || (issuedAt === latestIssuedAt && item.runKey > latest.runKey)) {
      latest = item;
      latestIssuedAt = issuedAt;
    }
  }

  if (!latest) {
    return jsonResponse(200, { ok: true, lastLiveRun: null });
  }
  const output = parsedOutput(latest);
  return jsonResponse(200, {
    ok: true,
    lastLiveRun: {
      runId: latest.runId,
      night: latest.night,
      issuedAt: latestIssuedAt || null,
      level: latest.level || (output && (output.summary as Record<string, unknown> | undefined)?.level) || null,
    },
  });
}
