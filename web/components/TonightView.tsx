"use client";

import type { MessageKey } from "../lib/i18n";
import { useLanguage } from "../lib/i18n";
import type { FieldRecord, ModelOutput } from "../lib/types";
import AudioPlayer from "./AudioPlayer";
import CanopyChart from "./CanopyChart";
import LevelBadge from "./LevelBadge";

function hhmm(localIso: string | null | undefined): string {
  return localIso ? localIso.slice(11, 16) : "--:--";
}

const stageKeys: Record<string, MessageKey> = {
  vegetative: "stageVegetative",
  flowering: "stageFlowering",
  pod: "stagePod",
  maturity: "stageMaturity",
};

export default function TonightView({ field, output }: { field: FieldRecord | null; output: ModelOutput }) {
  const { t } = useLanguage();
  const summary = output.summary;
  const stageKey = stageKeys[output.stage.name] || "stageUnknown";
  const levelLabel = summary.level;

  let advice: string;
  if (summary.level === "NONE") {
    advice = t("noAction");
  } else if (summary.level === "LOW") {
    advice = t("watch");
  } else if (output.action.type === "IRRIGATE_LIGHT_POWER_CONFLICT") {
    advice = t("powerConflict", { time: hhmm(output.action.latestStart) });
  } else if (output.action.type === "IRRIGATE_LIGHT") {
    advice = `${t("irrigateLight")} ${hhmm(output.action.latestStart)}`;
  } else {
    advice = t("watch");
  }

  const minCanopy = summary.minCanopy === null ? "--" : summary.minCanopy.toFixed(1);
  const pFrost = Math.round(summary.pFrostNight * 100);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            {t("tonightTitle")} · {output.night}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-stone-900">{field?.name || t("brand")}</h1>
          {field && (
            <p className="mt-1 text-xs text-stone-500">
              {t("fieldIdLabel")}: {field.fieldId}
            </p>
          )}
        </div>
        <LevelBadge level={levelLabel} />
      </div>

      {output.stale && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">
          {t("dataOld")}
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("coldestAt")}</p>
          <p className="mt-1 text-2xl font-bold text-stone-900">{hhmm(summary.coldestHour)}</p>
          <p className="mt-1 text-sm text-stone-600">
            {minCanopy}°C {t("nearCrop")}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("frostChance")}</p>
          <p className="mt-1 text-2xl font-bold text-stone-900">{pFrost}%</p>
          <p className="mt-1 text-sm text-stone-600">
            {t("frostHours")}: {summary.frostHours}
          </p>
          <p className="mt-1 text-xs text-stone-500">{t("lastUpdated")}: {hhmm(output.issuedAt)}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("stage")}</p>
          <p className="mt-1 text-lg font-semibold text-stone-900">{t(stageKey)}</p>
          <p className="mt-1 text-sm text-stone-600">
            {output.stage.gdd !== null ? `GDD ${output.stage.gdd}` : `${output.stage.das} ${t("daysAfterSowing")}`}
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">{t("advice")}</p>
        <p className="mt-1 text-lg font-semibold leading-7 text-emerald-950">{advice}</p>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="mb-2 text-base font-semibold text-stone-900">{t("chartTitle")}</h2>
        <CanopyChart output={output} />
      </section>

      {output.audioUrl && <AudioPlayer audioUrl={output.audioUrl} />}

      <p className="text-xs leading-5 text-stone-500">{t("footerDisclaimer")}</p>
    </div>
  );
}
