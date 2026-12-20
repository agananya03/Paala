"use client";

// The next two nights, each scored like tonight but with the wider error of an older forecast.
import { useLanguage } from "../lib/i18n";
import { dayLabel } from "../lib/outlook";
import type { ModelOutput } from "../lib/types";
import LevelBadge from "./LevelBadge";

export default function OutlookStrip({ output }: { output: ModelOutput }) {
  const { t, lang } = useLanguage();
  const nights = output.stale ? [] : output.outlook?.nights ?? [];
  if (nights.length === 0) return null;
  return (
    <section aria-labelledby="outlook-title" className="glass p-5">
      <h2 id="outlook-title" className="text-base font-semibold text-white">
        {t("outlookTitle")}
      </h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {nights.map((n) => (
          <li key={n.night} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
            <div>
              <p className="font-medium text-white">{dayLabel(n.night, lang)}</p>
              <p className="text-sm text-white/75">{t("outlookChance", { pct: Math.round(n.pFrostNight * 100) })}</p>
            </div>
            <LevelBadge level={n.level} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-white/60">{t("outlookNote")}</p>
    </section>
  );
}
