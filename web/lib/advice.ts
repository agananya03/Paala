// One place that turns model output into the farmer's two lines: the verdict and the advice.
// Used by the Tonight tab and the replay story so both always say the same thing.

import type { MessageKey } from "./i18n";
import { hhmm, spokenTime } from "./nightTime";
import type { ModelOutput } from "./types";

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

const VERDICT: Record<string, MessageKey> = {
  HIGH: "verdictHigh",
  MEDIUM: "verdictMedium",
  LOW: "verdictLow",
  NONE: "verdictNone",
};

export function verdictText(output: ModelOutput, t: T): string {
  return t(VERDICT[output.summary.level] || "verdictNone");
}

export function adviceText(output: ModelOutput, t: T, lang?: "hi" | "en"): string {
  if (output.stale) return t("dataOld");
  const { level } = output.summary;
  if (level === "NONE") return t("noAction");
  if (level === "LOW") return t("watch");
  const deadline = output.action.latestStart;
  if (!deadline) return t("watch");
  const time = lang ? spokenTime(deadline, lang) : hhmm(deadline);
  if (output.action.type === "IRRIGATE_LIGHT_POWER_CONFLICT") {
    return t("powerConflict", { time });
  }
  if (output.action.type === "IRRIGATE_LIGHT") return t("waterBefore", { time });
  return t("watch");
}

export const verdictStyle: Record<string, string> = {
  HIGH: "glass-error text-red-50",
  MEDIUM: "glass-warn text-amber-50",
  LOW: "glass-info text-sky-50",
  NONE: "glass text-white",
};
