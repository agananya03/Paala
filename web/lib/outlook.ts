// Display helpers for the soil-preparation outlook (model outlook, contract v1.2).
import type { Lang, ModelOutput } from "./types";

/** "Fri 19 Dec" / "शुक्र, 19 दिस॰" for an ISO date, read as a calendar day (no timezone shift). */
export function dayLabel(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** The soil-preparation advice to show, or null (none, or stale data: Paala never advises on old data). */
export function prepareOf(output: ModelOutput) {
  const p = output.outlook?.prepare;
  if (output.stale || !p || p.type !== "PREPARE_SOIL" || !p.forNight || !p.byDate) return null;
  const night = output.outlook?.nights.find((n) => n.night === p.forNight) ?? null;
  return { forNight: p.forNight, byDate: p.byDate, level: p.level, pct: Math.round((night?.pFrostNight ?? 0) * 100) };
}

/** "today" / "tomorrow" relative to the run's night, else the day label. */
export function byLabel(byDate: string, night: string, lang: Lang, today: string, tomorrow: string): string {
  if (byDate === night) return today;
  const [y, m, d] = night.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return byDate === next ? tomorrow : dayLabel(byDate, lang);
}
