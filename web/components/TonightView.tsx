"use client";

import type { MessageKey } from "../lib/i18n";
import { useLanguage } from "../lib/i18n";
import type { FieldRecord, ModelOutput } from "../lib/types";
import AudioPlayer from "./AudioPlayer";
import dynamic from "next/dynamic";
import { useState } from "react";
import ListenButton from "./ListenButton";
import CropArt from "./CropArt";
import LevelBadge from "./LevelBadge";
import NightReadout from "./NightReadout";
import NightTimeline from "./NightTimeline";
import ReasonChips from "./ReasonChips";
import OutlookStrip from "./OutlookStrip";
import PrepareCard from "./PrepareCard";
import { hhmm, spokenTime } from "../lib/nightTime";
import { byLabel, dayLabel, prepareOf } from "../lib/outlook";
import { adviceText, verdictStyle, verdictText } from "../lib/advice";

const CanopyChart = dynamic(() => import("./CanopyChart"), { ssr: false });

const stageKeys: Record<string, MessageKey> = {
  vegetative: "stageVegetative",
  flowering: "stageFlowering",
  pod: "stagePod",
  maturity: "stageMaturity",
};

export default function TonightView({ field, output, exampleName }: { field: FieldRecord | null; output: ModelOutput; exampleName?: string }) {
  const { t, lang } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const summary = output.summary;
  const stageKey = stageKeys[output.stage.name] || "stageUnknown";
  const levelLabel = summary.level;

  const hi = lang === "hi";
  const [dryRun, setDryRun] = useState<string | null>(null);
  const dry = dryRun === output.runId;
  const advice = dry
    ? hi ? "पानी उपलब्ध नहीं है। दूसरी सुरक्षित विधि के लिए स्थानीय कृषि केंद्र से बात करें।"
      : "Water is unavailable. Ask your local agricultural centre about other safe options."
    : adviceText(output, t, lang);
  const reasons = output.action.reasonCodes;
  const why = summary.level === "NONE" ? "" : [
    reasons.includes("CLEAR_SKY") && (hi ? "साफ आसमान में रात को खेत की गर्मी जल्दी निकलती है।" : "Clear skies let the field lose heat overnight."),
    reasons.includes("LOW_WIND") && (hi ? "हवा कम होने से ठंडी हवा फसल के पास रह सकती है।" : "Light winds can leave cold air near the crop."),
    reasons.includes("FLOWERING") && (hi ? "फूल आने पर पाले से नुकसान का खतरा बढ़ता है।" : "Flowers are especially vulnerable to frost."),
  ].filter(Boolean).join(" ");
  const timing = summary.frostOnset && summary.level !== "NONE"
    ? t("onsetSentence", {time: spokenTime(summary.frostOnset, lang)}) : "";
  const prep = dry ? null : prepareOf(output);
  const preparation = prep ? t("prepareBody", {date: dayLabel(prep.forNight, lang), pct: prep.pct,
    by: byLabel(prep.byDate, output.night, lang, t("prepareToday"), t("prepareTomorrow"))}) : "";
  const pFrost = Math.round(summary.pFrostNight * 100);
  const verdict = verdictText(output, t);
  const verdictIcon = summary.level === "HIGH" ? "❄️" : summary.level === "MEDIUM" ? "🌙" : summary.level === "LOW" ? "🌤️" : "✅";

  return (
    <div className="forecast-page friendly-forecast space-y-5">
      <header className="forecast-head">
        <CropArt crop={output.crop} />
        <div>
          <p>{t("tonightTitle")} · {new Date(output.night + "T12:00Z").toLocaleDateString(hi ? "hi-IN" : "en-IN", {
            day: "numeric", month: "long", timeZone: "Asia/Kolkata",
          })}</p>
          <h1>{field?.name || exampleName || t("brand")}</h1>
          <p>{t(output.crop)}{exampleName ? (hi ? " · उदाहरण खेत" : " · Example field") : ""}</p>
        </div>
      </header>

      {output.stale && (
        <div role="alert" className="glass-warn px-4 py-3 text-sm font-medium text-amber-100">
          {t("dataOld")}
          <ListenButton text={t("dataOld")} />
        </div>
      )}

      {/* A stale forecast gives no advice: the alert above says so, and the verdict is hidden. */}
      {!output.stale && (
        <section className={`forecast-main friendly-verdict ${verdictStyle[summary.level] || "glass text-white"}`}>
          <div className="forecast-overview">
            <h2 className="forecast-title">
              <span className="verdict-icon" aria-hidden="true">{verdictIcon}</span>
              <span>{verdict}</span>
            </h2>
            {summary.minCanopy !== null && <div className="forecast-low">
              <strong>{summary.minCanopy.toFixed(1)} °C</strong>
              <p>{hi ? "फसल के पास सबसे कम" : "Lowest near your crop"}</p>
              {summary.coldestHour && <b>{spokenTime(summary.coldestHour, lang)}</b>}
            </div>}
          </div>
          {timing && <p className="mt-3 text-xl leading-8">{timing}</p>}
          <h3 className="mt-5 border-t border-white/20 pt-4 text-base font-medium">{t("whatToDo")}</h3>
          <div className="friendly-advice">
            <span aria-hidden="true">💧</span>
            <p className="my-3 text-xl font-bold leading-8">{advice}</p>
          </div>
          {(output.action.type.startsWith("IRRIGATE") || prepareOf(output)) && (
            <label className="mb-3 flex min-h-12 items-center gap-3">
              <input type="checkbox" className="size-5" checked={dry}
                onChange={e => setDryRun(e.target.checked ? output.runId : null)} />
              {hi ? "आज पानी नहीं है (सिर्फ़ इस स्क्रीन पर)" : "No water available today (this screen only)"}
            </label>
          )}
          {why && <details className="mb-4">
            <summary className="cursor-pointer py-2 font-semibold">{hi ? "पाले का खतरा क्यों है?" : "Why is frost possible?"}</summary>
            <p className="leading-7">{why}</p>
          </details>}
          <ListenButton text={[verdict, timing, advice, preparation, why].filter(Boolean).join(". ")} />
          <p className="mt-4 text-base">{t("lastUpdated")} · {spokenTime(output.issuedAt, lang)}</p>
        </section>
      )}
      {!dry && !output.stale && <PrepareCard output={output} />}
      {!dry && !output.stale && output.audioUrl && <AudioPlayer audioUrl={output.audioUrl} />}

      <OutlookStrip output={output} />
      {!output.stale && output.mode === "live" && (
        <a className="forecast-download inline-flex items-center gap-2 py-3 font-semibold underline" download={`Paala-${output.night}.txt`}
          href={`data:text/plain;charset=utf-8,${encodeURIComponent([
            hi ? "पुरानी प्रति हो सकती है। कोई कदम उठाने से पहले ताज़ा सलाह देखें।"
              : "Saved copy. Check the latest advice online before taking action.",
            `Paala · ${t(output.crop)} · ${output.night} · IST`,
            `${t("lastUpdated")} ${output.issuedAt}`, verdict, timing, why,
          ].join("\n"))}`}>
          {hi ? "बिना इंटरनेट पढ़ने के लिए पूर्वानुमान डाउनलोड करें" : "Download forecast for offline reading"}
        </a>
      )}


      {!output.stale && <details className="glass p-4" onToggle={e => setExpanded(e.currentTarget.open)}>
        <summary className="cursor-pointer py-2 text-lg font-bold text-sky-100">{t("technicalDetails")}</summary>
        <div className="mt-4 space-y-5">
          <LevelBadge level={levelLabel} />
          {field && <p className="text-base text-white">{t("fieldIdLabel")} · {field.fieldId}</p>}
          {!dry && <NightTimeline output={output} />}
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
            {expanded && <CanopyChart output={output} />}
          </section>
        </div>
      </details>}

      <p className="night-text text-xs leading-5 text-white/70">{t("footerDisclaimer")}</p>
    </div>
  );
}
