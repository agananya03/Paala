"use client";

// First stage of the advice: get the soil ready a day before a risky night (FAO: wet dry soil "a day or
// two early" so it drains). Shown only when the model's outlook asks for it and the data is fresh.
import { useLanguage } from "../lib/i18n";
import { byLabel, dayLabel, prepareOf } from "../lib/outlook";
import type { ModelOutput } from "../lib/types";

export default function PrepareCard({ output }: { output: ModelOutput }) {
  const { t, lang } = useLanguage();
  const p = prepareOf(output);
  if (!p) return null;
  const by = byLabel(p.byDate, output.night, lang, t("prepareToday"), t("prepareTomorrow"));
  return (
    <section aria-labelledby="prepare-title" className="glass-advice p-5">
      <h2 id="prepare-title" className="flex items-center gap-2 text-xl font-bold text-white">
        <span aria-hidden="true">🌱</span>
        {t("prepareTitle")}
      </h2>
      <p className="mt-2 text-lg font-semibold leading-7 text-white">
        {t("prepareBody", { date: dayLabel(p.forNight, lang), pct: p.pct, by })}
      </p>
      <p className="mt-2 text-sm leading-6 text-white/75">{t("prepareWhy")}</p>
    </section>
  );
}
