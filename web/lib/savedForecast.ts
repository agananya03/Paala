import type { ModelOutput } from "./types";

const KEY = "paala.lastForecast";
const HOUR = 3600000;
type Timing = Pick<ModelOutput, "night" | "issuedAt">;
export type SavedForecast = Timing & { fieldId: string; low: number; chance: number };

export function expiresAt(value: Timing) {
  return Math.min(Date.parse(value.night + "T12:00:00+05:30") + 24 * HOUR,
    Date.parse(value.issuedAt) + 6 * HOUR + 1);
}

function valid(value: SavedForecast, fieldId: string) {
  const now = Date.now();
  return value.fieldId === fieldId && typeof value.night === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.night) && typeof value.issuedAt === "string" &&
    Date.parse(value.issuedAt) <= now && now >= Date.parse(value.night + "T12:00:00+05:30") &&
    now < expiresAt(value) && Number.isFinite(value.low) &&
    Number.isFinite(value.chance) && value.chance >= 0 && value.chance <= 1;
}

export function forgetForecast() {
  try { sessionStorage.removeItem(KEY); } catch { /* Storage may be disabled. */ }
}

// Retain only one read-only summary. No name, coordinates, tokens, audio URL or action.
export function saveForecast(owner: string, fieldId: string, output: ModelOutput | null) {
  forgetForecast();
  if (!owner || output?.mode !== "live" || output.stale !== false || output.summary?.minCanopy == null) return;
  const value = { fieldId: output.fieldId, night: output.night, issuedAt: output.issuedAt,
    low: output.summary.minCanopy, chance: output.summary.pFrostNight };
  if (!valid(value, fieldId)) return;
  try { sessionStorage.setItem(KEY, JSON.stringify({ owner, value })); } catch { /* Online view still works. */ }
}

export function savedForecast(owner: string, fieldId: string): SavedForecast | null {
  try {
    const record = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (owner && record?.owner === owner && valid(record.value, fieldId)) return record.value;
  } catch { /* Ignore malformed entries or unavailable storage. */ }
  return null;
}
