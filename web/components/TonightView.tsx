"use client";

import type { MessageKey } from "../lib/i18n";
import { useLanguage } from "../lib/i18n";
import type { FieldRecord, ModelOutput } from "../lib/types";
import AudioPlayer from "./AudioPlayer";
import CanopyChart from "./CanopyChart";
import LevelBadge from "./LevelBadge";
import NightReadout from "./NightReadout";
import NightTimeline from "./NightTimeline";
import ReasonChips from "./ReasonChips";
import OutlookStrip from "./OutlookStrip";
import PrepareCard from "./PrepareCard";
import { hhmm } from "../lib/nightTime";
import { adviceText, verdictStyle, verdictText } from "../lib/advice";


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

  const advice = adviceText(output, t);
  const pFrost = Math.round(summary.pFrostNight * 100);
  const verdict = verdictText(output, t);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="night-text">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/60">
            {t("tonightTitle")} · {output.night}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">{field?.name || t("brand")}</h1>
          {field && (
            <p className="mt-1 text-xs text-white/75">
              {t("fieldIdLabel")}: {field.fieldId}
            </p>
          )}
        </div>
        <LevelBadge level={levelLabel} />
      </div>

      {output.stale && (
        <div role="alert" className="glass-warn px-4 py-3 text-sm font-medium text-amber-100">
          {t("dataOld")}
        </div>
      )}

      {/* A stale forecast gives no advice: the alert above says so, and the verdict is hidden. */}
      {!output.stale && (
        <section className={`${verdictStyle[summary.level] || "glass text-white"} p-5`}>
          <p className="text-2xl font-bold leading-tight sm:text-3xl">{verdict}</p>
          <p className="mt-2 text-lg font-semibold leading-7">{advice}</p>
        </section>
      )}
      <PrepareCard output={output} />
      {!output.stale && output.audioUrl && <AudioPlayer audioUrl={output.audioUrl} />}

      {!output.stale && <NightTimeline output={output} />}

      <OutlookStrip output={output} />

      <NightReadout
        coldestAt={hhmm(summary.coldestHour)}
        minCanopy={summary.minCanopy}
        frostChancePct={pFrost}
        frostHours={summary.frostHours}
        lastUpdated={hhmm(output.issuedAt)}
        hourly={output.hourly}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <ReasonChips codes={output.action.reasonCodes} />
        </div>
        <section className="glass p-5">
          <p className="hud-label">{t("stage")}</p>
          <p className="mt-2 text-xl font-semibold text-[#f7da55]">{t(stageKey)}</p>
          <p className="mt-1 text-sm text-white/70">{t("stageSown", { days: output.stage.das })}</p>
          {output.stage.gdd !== null && <p className="mt-1 font-mono text-xs text-white/50">GDD {output.stage.gdd}</p>}
        </section>
      </div>

      <section className="glass p-4 sm:p-5">
        <h2 className="mb-3 text-base font-semibold text-white">{t("chartTitle")}</h2>
        <CanopyChart output={output} />
      </section>


      <p className="night-text text-xs leading-5 text-white/70">{t("footerDisclaimer")}</p>
    </div>
  );
}
