"use client";

import { useEffect, useState } from "react";
import { createReplay, getRun } from "../../lib/api";
import { isRetryableReplayLookup, replayPollDelay } from "../../lib/replay-polling";
import { useLanguage, type MessageKey } from "../../lib/i18n";
import type { ReplayRequest, RunResponse } from "../../lib/types";
import ReplayChart from "../../components/ReplayChart";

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
  const { t } = useLanguage();
  const [runId, setRunId] = useState<string | null>(null);
  const [run, setRun] = useState<RunResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + 60_000;
    let attempts = 0;

    const scheduleNext = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        setTimedOut(true);
        setRunning(false);
        return;
      }
      // Bounded exponential backoff with jitter avoids hammering the API and
      // prevents many clients from polling in lockstep.
      timer = setTimeout(check, Math.min(replayPollDelay(attempts), remaining));
    };

    const check = async () => {
      if (cancelled) return;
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
        if (!isRetryableReplayLookup(err)) {
          setError(err instanceof Error ? err.message : t("runFailed"));
          setRunning(false);
          return;
        }
      }
      if (Date.now() >= deadline) {
        setTimedOut(true);
        setRunning(false);
        return;
      }
      attempts += 1;
      scheduleNext();
    };

    timer = setTimeout(check, 750);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [runId, t]);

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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">{t("replayTitle")}</h1>
        <p className="mt-1 text-sm text-stone-600">{t("replayIntro")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={running}
            onClick={() => void startReplay(preset.request)}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:border-emerald-600 hover:text-emerald-800 disabled:opacity-60"
          >
            {t(preset.labelKey)}
          </button>
        ))}
      </div>

      {running && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">{t("running")}</div>
      )}
      {timedOut && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{t("pollingTimeout")}</div>
      )}
      {error && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      )}

      {run && (
        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-stone-900">{t("replayResult")}</h2>
              <p className="text-sm text-stone-600">
                {t("night")}: {run.night} · {run.status}
              </p>
            </div>
            {output && (
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-800 ring-1 ring-emerald-200">
                {output.summary.level}
              </span>
            )}
          </div>

          {output ? (
            <>
              <ReplayChart output={output} observed={observed} />
              <div className="grid gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-xl bg-stone-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("observedMin")}</p>
                  <p className="mt-1 text-lg font-bold text-stone-900">
                    {observed ? `${observed.minT2m}°C` : "--"}
                  </p>
                </div>
                <div className="rounded-xl bg-stone-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("forecastErrorBand")}</p>
                  <p className="mt-1 text-lg font-bold text-stone-900">
                    ±{output.params.sigma}°C
                  </p>
                </div>
                <div className="rounded-xl bg-stone-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("coldestAt")}</p>
                  <p className="mt-1 text-lg font-bold text-stone-900">
                    {output.summary.coldestHour?.slice(11, 16) || "--:--"}
                  </p>
                </div>
              </div>
              <p className="text-xs leading-5 text-stone-500">{t("replayCaption")}</p>
            </>
          ) : (
            <p className="text-sm text-stone-600">{run.status === "RUNNING" ? t("replayNeedsOutput") : t("noOutput")}</p>
          )}
        </section>
      )}
    </div>
  );
}
