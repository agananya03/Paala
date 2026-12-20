// Times in model output are IST wall-clock strings without an offset ("2026-12-17T22:00").
// Treat them as plain minutes so nothing shifts with the viewer's own time zone.

export const NIGHT_START_HOUR = 18; // 18:00 on the night's date
export const NIGHT_HOURS = 15; // ... to 09:00 next morning

function minutesOf(localIso: string): number {
  const [d, t = "00:00"] = localIso.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  return Date.UTC(y, m - 1, day, hh, mm) / 60000;
}

/** 0 at 18:00 on `night`, 1 at 09:00 the next morning; clamped to [0, 1]. */
export function nightPosition(night: string, localIso: string | null | undefined): number | null {
  if (!localIso) return null;
  const start = minutesOf(`${night}T${String(NIGHT_START_HOUR).padStart(2, "0")}:00`);
  const p = (minutesOf(localIso) - start) / (NIGHT_HOURS * 60);
  return Math.min(1, Math.max(0, p));
}

export function hhmm(localIso: string | null | undefined): string {
  return localIso ? localIso.slice(11, 16) : "--:--";
}

/** Model times already use the field's IST wall clock. */
export function spokenTime(iso: string, lang: "hi" | "en"): string {
  const [h, m] = hhmm(iso).split(":").map(Number);
  const clock = String(h % 12 || 12) + (m ? ":" + String(m).padStart(2, "0") : "");
  if (lang === "en") return clock + (h < 12 ? " AM" : " PM");
  const part = h < 4 || h >= 20 ? "रात" : h < 12 ? "सुबह" : h < 17 ? "दोपहर" : "शाम";
  return part + " " + clock + " बजे";
}

/** Whole days from `fromDate` (YYYY-MM-DD) to `toDate`. */
export function daysBetween(fromDate: string, toDate: string): number {
  return Math.round((minutesOf(`${toDate}T00:00`) - minutesOf(`${fromDate}T00:00`)) / 1440);
}
