"use client";

// Tonight's key numbers in the same "night HUD" style as the intro on `/`:
// coldest hour + canopy minimum in monospace, a thermometer bar with the 0 °C mark,
// and frost chance / hours. Plain DOM + CSS, no 3D.

import { useLanguage } from "../lib/i18n";
import { formatCelsius, frostAmount } from "../lib/introTimeline";
import { useSceneFrost } from "../lib/sceneState";
import type { HourlyPoint } from "../lib/types";

export interface NightReadoutProps {
  coldestAt: string;
  minCanopy: number | null;
  frostChancePct: number;
  frostHours: number;
  lastUpdated: string;
  hourly: HourlyPoint[];
}

/** Bar scale: at least +8 … −2 °C, widened to fit tonight's warmest and coldest canopy values. */
export function thermometerScale(hourly: HourlyPoint[], minCanopy: number | null) {
  const temps = hourly.map((h) => h.tCanopy).filter((v): v is number => v !== null);
  const hi = Math.max(8, Math.ceil(Math.max(...temps, -Infinity)));
  const lo = Math.min(-2, Math.floor((minCanopy ?? 0) - 1));
  const pos = (t: number) => (hi - t) / (hi - lo); // 0 = warm end (left), 1 = cold end (right)
  return { hi, lo, zero: pos(0), fill: minCanopy === null ? 0 : pos(minCanopy) };
}

export default function NightReadout({
  coldestAt,
  minCanopy,
  frostChancePct,
  frostHours,
  lastUpdated,
  hourly,
}: NightReadoutProps) {
  const { t, lang } = useLanguage();
  const scale = thermometerScale(hourly, minCanopy);
  const freezing = minCanopy !== null && minCanopy <= 0;
  // The site-wide 3D field frosts over as much as tonight's forecast says it will.
  useSceneFrost(minCanopy === null ? null : frostAmount(minCanopy));
  const track = lang === "hi" ? "tracking-[0.02em]" : "tracking-[0.18em]";
  const label = `font-mono text-[10px] uppercase ${track} text-white/60 sm:text-[11px]`;

  return (
    <section
      aria-label={t("coldestAt")}
      className="relative overflow-hidden rounded-2xl bg-[#050914]/55 p-5 text-white shadow-lg ring-1 ring-white/10 backdrop-blur-md sm:p-6"
    >
      <div className="relative z-10 grid gap-6 sm:grid-cols-[1.4fr_1fr] sm:items-end">
        <div>
          <p className={label}>{t("coldestAt")}</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-5 gap-y-1 font-mono tabular-nums">
            <span className="text-4xl sm:text-5xl">{coldestAt}</span>
            <span className={`text-4xl sm:text-5xl ${freezing ? "text-[#a8e1ff]" : "text-[#f2c230]"}`}>
              {minCanopy === null ? "--" : formatCelsius(minCanopy)}
            </span>
          </div>
          <p className="mt-1 text-sm text-white/75">
            {t("canopyTemp")} · {t("nearCrop")}
          </p>

          {/* Thermometer: warm on the left, cold on the right, tick at 0 °C */}
          <div className="relative mt-6 h-2 rounded-full bg-white/10" aria-hidden="true">
            <div
              className="absolute inset-y-0 left-0 rounded-full"
              style={{ width: `${scale.fill * 100}%`, background: "linear-gradient(90deg, #f2c230, #a8e1ff)" }}
            />
            <div className="absolute -top-1.5 h-5 w-px bg-white/80" style={{ left: `${scale.zero * 100}%` }} />
            <span
              className="absolute -top-6 -translate-x-1/2 font-mono text-[10px] text-white/75"
              style={{ left: `${scale.zero * 100}%` }}
            >
              0°
            </span>
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[10px] text-white/50" aria-hidden="true">
            <span>{formatCelsius(scale.hi)}</span>
            <span>{formatCelsius(scale.lo)}</span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#050914]/60 p-3 ring-1 ring-white/10 backdrop-blur-sm">
            <dt className={label}>{t("frostChance")}</dt>
            <dd className="mt-1 font-mono text-2xl tabular-nums">{frostChancePct}%</dd>
          </div>
          <div className="rounded-xl bg-[#050914]/60 p-3 ring-1 ring-white/10 backdrop-blur-sm">
            <dt className={label}>{t("frostHours")}</dt>
            <dd className="mt-1 font-mono text-2xl tabular-nums">{frostHours}</dd>
          </div>
          <div className="col-span-2 flex items-center justify-between gap-3 text-xs text-white/60">
            <dt>{t("lastUpdated")}</dt>
            <dd className="font-mono tabular-nums">{lastUpdated}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
