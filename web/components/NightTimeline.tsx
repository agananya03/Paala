"use client";

// One bar for the night, 18:00 to 09:00: the farmer's power hours, the hours the crop
// is below 0 °C, and the three moments that matter (irrigate by, frost from, coldest).
// A power conflict shows as the "irrigate by" mark falling outside the power band.

import { useLanguage } from "../lib/i18n";
import { NIGHT_HOURS, hhmm, nightPosition } from "../lib/nightTime";
import type { ModelOutput } from "../lib/types";

const TICKS = ["18:00", "21:00", "00:00", "03:00", "06:00", "09:00"];

function pct(p: number) {
  return `${(p * 100).toFixed(2)}%`;
}

export default function NightTimeline({ output }: { output: ModelOutput }) {
  const { t } = useLanguage();
  const night = output.night;
  const { powerWindow, latestStart } = output.action;
  const pStart = nightPosition(night, powerWindow.start);
  const pEnd = nightPosition(night, powerWindow.end);
  const step = 1 / NIGHT_HOURS;

  const frostHours = output.hourly
    .filter((h) => h.tCanopy !== null && h.tCanopy <= 0)
    .map((h) => nightPosition(night, h.time))
    .filter((p): p is number => p !== null && p < 1);

  const marks = [
    { key: "irrigate", label: t("tlIrrigateBy"), time: latestStart, color: "bg-emerald-300", text: "text-emerald-200" },
    { key: "frost", label: t("tlFrostFrom"), time: output.summary.frostOnset, color: "bg-red-300", text: "text-red-200" },
    { key: "coldest", label: t("tlColdest"), time: output.summary.coldestHour, color: "bg-[#a8e1ff]", text: "text-[#a8e1ff]" },
  ].filter((m) => m.time);

  const summary = [
    `${t("tlPower")} ${hhmm(powerWindow.start)}–${hhmm(powerWindow.end)}`,
    ...marks.map((m) => `${m.label} ${hhmm(m.time)}`),
  ].join(", ");

  return (
    <section className="glass p-4 sm:p-5">
      <h2 className="mb-3 text-base font-semibold text-white">{t("timelineTitle")}</h2>
      <div role="img" aria-label={summary} className="relative h-10 rounded-lg bg-white/5 ring-1 ring-white/10">
        {pStart !== null && pEnd !== null && pEnd > pStart && (
          <div
            className="absolute inset-y-0 rounded-lg bg-[#f7da55]/20 ring-1 ring-[#f7da55]/40"
            style={{ left: pct(pStart), width: pct(pEnd - pStart) }}
          />
        )}
        {frostHours.map((p) => (
          <div key={p} className="absolute bottom-0 h-2 bg-red-400/60" style={{ left: pct(p), width: pct(step) }} />
        ))}
        {marks.map((m) => {
          const p = nightPosition(night, m.time)!;
          return <div key={m.key} className={`absolute -top-1 -bottom-1 w-1 rounded-full ${m.color}`} style={{ left: `calc(${pct(p)} - 2px)` }} />;
        })}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-white/50" aria-hidden="true">
        {TICKS.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <li className="flex items-center gap-2 text-white/80">
          <span className="inline-block h-3 w-5 rounded bg-[#f7da55]/30 ring-1 ring-[#f7da55]/50" />
          {t("tlPower")} <span className="font-mono">{hhmm(powerWindow.start)}–{hhmm(powerWindow.end)}</span>
        </li>
        {frostHours.length > 0 && (
          <li className="flex items-center gap-2 text-white/80">
            <span className="inline-block h-2 w-5 rounded bg-red-400/60" />
            {t("tlFrostZone")}
          </li>
        )}
        {marks.map((m) => (
          <li key={m.key} className={`flex items-center gap-2 ${m.text}`}>
            <span className={`inline-block h-3 w-1 rounded-full ${m.color}`} />
            {m.label} <span className="font-mono font-semibold">{hhmm(m.time)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
