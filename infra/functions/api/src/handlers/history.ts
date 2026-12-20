import type { ApiDependencies } from "../deps.ts";
import { ownedField } from "../access.ts";
import { istIsoNow } from "../time.ts";
import { HttpError, jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import type { CheckinItem, HistoryNight, HistoryOutcome, ModelOutput } from "../types.ts";
import { validateFieldId } from "../validation.ts";

/** Live runs are kept 14 days (TTL), so history never goes further back. */
export const HISTORY_NIGHTS = 14;
const WARNED = new Set(["MEDIUM", "HIGH"]);
const PROTECTED = new Set(["irrigated", "sprayed", "smoke"]);

/** What Paala said on a night versus what the farmer saw next morning. */
export function outcomeFor(level: string, checkin: HistoryNight["checkin"]): HistoryOutcome {
  const frost = checkin?.frost;
  if (frost !== "yes" && frost !== "no") return "no_reply";
  const warned = WARNED.has(level);
  if (warned && frost === "yes") return "caught";
  if (warned && PROTECTED.has(checkin?.action || "")) return "acted";
  if (warned) return "false_alarm";
  return frost === "yes" ? "missed" : "quiet_ok";
}

function summarise(output: ModelOutput, checkin: CheckinItem | undefined): HistoryNight {
  const answers = checkin?.answers || {};
  const reply = checkin
    ? { ...answers, photos: Array.isArray(checkin.photoFileIds) ? checkin.photoFileIds.length : 0 }
    : null;
  return {
    night: output.night,
    level: output.summary.level,
    pFrostNight: output.summary.pFrostNight,
    minCanopy: output.summary.minCanopy,
    coldestHour: output.summary.coldestHour,
    actionType: output.action.type,
    latestStart: output.action.latestStart,
    checkin: reply,
    outcome: outcomeFor(output.summary.level, reply),
  };
}

export async function reportFrost(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  const field = await ownedField(request, deps, fieldId);
  const now = deps.clock?.() ?? new Date();
  const yesterday = istIsoNow(new Date(now.getTime() - 86400000)).slice(0, 10);
  const { night, frost, action } = (request.body ?? {}) as Record<string, unknown>;
  if (night !== yesterday || istIsoNow(now).slice(11, 13) < "08" ||
      typeof frost !== "string" || !["yes", "no", "unsure"].includes(frost) ||
      typeof action !== "string" || !["irrigated", "sprayed", "smoke", "nothing"].includes(action)) {
    throw new HttpError(400, "invalid_observation", "Report last night after 8 AM IST with a valid answer and action.");
  }
  const runs = await deps.runs.listLiveRuns(fieldId, HISTORY_NIGHTS * 2);
  const run = runs.find(r => r.night === night && r.status === "SUCCEEDED");
  if (!run) {
    throw new HttpError(404, "missing_forecast", "No live forecast for this night.");
  }
  const saved = await deps.checkins.recordObservation({
    fieldId, night, alertKey: `checkin#${night}`, answers: { frost, action },
    kind: "checkin", lang: field.lang, alertLevel: run.level ?? null, step: "done",
    photoFileIds: [], answeredAt: istIsoNow(now),
  });
  if (!saved) throw new HttpError(409, "already_reported", "This night already has a reply.");
  return jsonResponse(200, { night, saved });
}

export async function getHistory(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  await ownedField(request, deps, fieldId);

  const [runs, checkins] = await Promise.all([
    deps.runs.listLiveRuns(fieldId, HISTORY_NIGHTS * 2),
    deps.checkins.listCheckins(fieldId),
  ]);
  const byNight = new Map(checkins.map((c) => [c.night, c]));
  const seen = new Set<string>();
  const nights: HistoryNight[] = [];
  for (const run of runs) {
    // Newest run per night wins (a night can be re-run after a failure).
    if (seen.has(run.night)) continue;
    let output: ModelOutput;
    try {
      output = JSON.parse(String(run.output)) as ModelOutput;
    } catch {
      continue;
    }
    seen.add(run.night);
    nights.push(summarise(output, byNight.get(run.night)));
    if (nights.length >= HISTORY_NIGHTS) break;
  }
  return jsonResponse(200, { fieldId, nights });
}
