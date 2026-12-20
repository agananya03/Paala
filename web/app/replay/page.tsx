"use client";

import { useEffect, useState } from "react";
// Demo nights replay without an account: the public routes only take a night from PRESETS and use
// the same field as BASE_REPLAY (infra/functions/api/src/handlers/publicReplay.ts).
import { createDemoReplay as createReplay, getDemoRun as getRun } from "../../lib/api";
import { useLanguage, type MessageKey } from "../../lib/i18n";
import type { ReplayRequest, RunResponse } from "../../lib/types";
import ReplayChart from "../../components/ReplayChart";
import LevelBadge from "../../components/LevelBadge";
import NightTimeline from "../../components/NightTimeline";
import { adviceText, verdictStyle, verdictText } from "../../lib/advice";
import PageIntro from "../../components/PageIntro";
import { frostAmount } from "../../lib/introTimeline";
import { useSceneFrost } from "../../lib/sceneState";

interface Preset {
  id: string;
  labelKey: MessageKey;
  request: Omit<ReplayRequest, "fieldId">;
}

const BASE_REPLAY = {
  lat: 27.99,
  lon: 74.95,
  crop: "mustard" as const,
  sowingDate: "2025-11-05",
  powerWindow: { start: "18:00", end: "23:00" },
};

const PRESETS: Preset[] = [
  { id: "11", labelKey: "replayPreset11", request: { ...BASE_REPLAY, night: "2026-01-11" } },
  { id: "24", labelKey: "replayPreset24", request: { ...BASE_REPLAY, night: "2026-01-24" } },
  { id: "25", labelKey: "replayPreset25", request: { ...BASE_REPLAY, night: "2026-01-25" } },
];

export default function ReplayPage() {
  const { t, lang } = useLanguage();
  const [runId, setRunId] = useState<string | null>(null);
  const [run, setRun] = useState<RunResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();

    const check = async () => {
      try {
        const result = await getRun(runId);
        if (cancelled) return;
        setRun(result);
        if (result.status === "SUCCEEDED" || result.status === "FAILED") {
          setRunning(false);
          if (result.status === "FAILED") setError(t("runFailed"));
          return;
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("runFailed"));
        setRunning(false);
        return;
      }
      if (Date.now() - startedAt >= 60_000) {
        setTimedOut(true);
        setRunning(false);
        return;
      }
      timer = setTimeout(check, 2000);
    };

    timer = setTimeout(check, 1000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [runId]);

  async function startReplay(request: Omit<ReplayRequest, "fieldId">) {
    setError(null);
    setTimedOut(false);
    setRun(null);
    setRunId(null);
    setRunning(true);
    try {
      const accepted = await createReplay(request);
      setRunId(accepted.runId);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("runFailed"));
      setRunning(false);
    }
  }

  const output = run?.output;
  const observed = run?.observed || output?.observed || null;
  // The site-wide 3D field frosts over as much as the replayed night did.
  useSceneFrost(output?.summary.minCanopy != null ? frostAmount(output.summary.minCanopy) : null);

  return (
    <div className="reading-page replay-page space-y-5">
      <PageIntro title={t("replayTitle")} intro={t("replayIntro")} />

      <section className="glass p-5">
        <h2 className="text-xl font-semibold text-white">{t("replayStoryTitle")}</h2>
        <ol className="mt-3 grid gap-3 text-sm text-white/85 sm:grid-cols-3">
          {(["replayStory1", "replayStory2", "replayStory3"] as const).map((key, i) => (
            <li key={key} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 font-mono text-sm font-bold text-white">{i + 1}</span>
              <span>{t(key)}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={running}
            onClick={() => void startReplay(preset.request)}
            className="glass-button min-h-12 font-semibold"
          >
            {t(preset.labelKey)}
          </button>
        ))}
      </div>

      {running && (
        <div className="glass-info p-4 text-sm text-sky-100">{t("running")}</div>
      )}
      {timedOut && (
        <div className="glass-warn p-4 text-sm text-amber-100">{t("pollingTimeout")}</div>
      )}
      {error && (
        <div role="alert" className="glass-error p-4 text-sm text-red-100">
          {error}
        </div>
      )}

      {run && (
        <section className="glass space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-white">{t("replayResult")}</h2>
              <p className="font-mono text-sm text-white/60">
                {t("night")}: {run.night} · {run.status}
              </p>
            </div>
            {output && (
              <LevelBadge level={output.summary.level} />
            )}
          </div>

          {output ? (
            <>
              <p className="text-sm text-white/80">{t("replaySaidAt", { date: run.night })}</p>
              <div className={`${verdictStyle[output.summary.level] || "glass text-white"} p-5`}>
                <p className="text-2xl font-bold leading-tight">{verdictText(output, t)}</p>
                <p className="mt-2 text-lg font-semibold leading-7">{adviceText(output, t, lang)}</p>
              </div>
              <NightTimeline output={output} />
              {observed && (
                <p className="glass-info px-4 py-3 text-sm text-sky-50">
                  {t("replayMorning", { temp: `${observed.minT2m} °C` })}
                </p>
              )}
              <ReplayChart output={output} observed={observed} />
              <div className="grid gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
                  <p className="hud-label">{t("observedMin")}</p>
                  <p className="mt-1 font-mono text-lg font-bold text-white">
                    {observed ? `${observed.minT2m}°C` : "--"}
                  </p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
                  <p className="hud-label">{t("forecastErrorBand")}</p>
                  <p className="mt-1 font-mono text-lg font-bold text-white">
                    ±{output.params.sigma}°C
                  </p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
                  <p className="hud-label">{t("coldestAt")}</p>
                  <p className="mt-1 font-mono text-lg font-bold text-white">
                    {output.summary.coldestHour?.slice(11, 16) || "--:--"}
                  </p>
                </div>
              </div>
              <p className="text-xs leading-5 text-white/60">{t("replayCaption")}</p>
            </>
          ) : (
            <p className="text-sm text-white/70">{run.status === "RUNNING" ? t("replayNeedsOutput") : t("noOutput")}</p>
          )}
        </section>
      )}
    </div>
  );
}
