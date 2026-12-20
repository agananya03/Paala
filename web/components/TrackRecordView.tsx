"use client";

import { useMemo, useState } from "react";
import { CONTENT } from "../lib/content";
import { useLanguage } from "../lib/i18n";
import { CENTRAL_CL, TRACK_RECORD as R, type Outcome } from "../lib/trackRecord";
import PageIntro from "./PageIntro";

const PAGE = 25;
const OUTCOME_STYLE: Record<Outcome, string> = {
  caught: "bg-emerald-500/20 text-emerald-100 ring-emerald-300/40",
  false_alarm: "bg-amber-500/20 text-amber-100 ring-amber-300/40",
  missed: "bg-red-500/20 text-red-100 ring-red-300/40",
  quiet_ok: "bg-white/10 text-white/80 ring-white/20",
};
const OUTCOME_ICON: Record<Outcome, string> = { caught: "✓", false_alarm: "!", missed: "✗", quiet_ok: "·" };

function pct(v: number) {
  return `${Math.round(v * 100)}%`;
}

/** One labelled horizontal bar: how many of the frost nights were warned on. */
function CatchBar({ label, caught, total, tone }: { label: string; caught: number; total: number; tone: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-white/85">{label}</span>
        <span className="font-mono tabular-nums text-white">
          {caught}/{total}
        </span>
      </div>
      <div className="mt-1.5 h-3 rounded-full bg-white/10" role="img" aria-label={`${label}: ${caught}/${total}`}>
        <div className={`h-3 rounded-full ${tone}`} style={{ width: `${Math.max((caught / total) * 100, 1.5)}%` }} />
      </div>
    </div>
  );
}

export default function TrackRecordView() {
  const { lang } = useLanguage();
  const c = CONTENT[lang].record;
  const [filter, setFilter] = useState<Outcome | "all">("all");
  const [station, setStation] = useState("");
  const [shown, setShown] = useState(PAGE);

  const label: Record<Outcome, string> = {
    caught: c.caughtLabel,
    false_alarm: c.falseLabel,
    missed: c.missedLabel,
    quiet_ok: "",
  };
  const rows = useMemo(
    () =>
      R.nights.filter(
        (n) => n.paala !== "quiet_ok" && (filter === "all" || n.paala === filter) && (!station || n.station === station),
      ),
    [filter, station],
  );
  const frostStations = R.perStation.filter((s) => s.frostNights > 0).sort((a, b) => b.frostNights - a.frostNights);
  const quietStations = R.perStation.filter((s) => s.frostNights === 0).map((s) => s.station);
  const value = R.value[CENTRAL_CL];
  const perSeason = (n: number) => (n / R.stationWinters).toFixed(1);

  return (
    <div className="reading-page space-y-6">
      <PageIntro title={lang === "hi" ? "पिछली सर्दियों में अनुमान कितने सही थे?" : "How often did Paala catch cold nights?"}
        intro={lang === "hi" ? `हमने ${R.stations} मौसम केंद्रों पर ${R.paala.nights} रातों के अनुमान और माप की तुलना की।` :
          `We compared forecasts with readings from ${R.stations} stations across ${R.paala.nights.toLocaleString("en-IN")} station-nights.`} />
      <p className="glass-info px-5 py-4 text-sm leading-6 text-white/90">ⓘ {c.caveat}</p>

      <section className="glass space-y-5 p-6">
        <h2 className="text-xl font-semibold leading-snug text-white">
          {c.headline(R.paala.caught, R.paala.frostNights, R.app.caught)}
        </h2>
        <CatchBar label={c.paalaLabel} caught={R.paala.caught} total={R.paala.frostNights} tone="bg-[#a8e1ff]" />
        <CatchBar label={c.appLabel} caught={R.app.caught} total={R.app.frostNights} tone="bg-slate-500" />
        <dl className="grid grid-cols-3 gap-3 pt-2">
          {([
            ["caught", R.paala.caught],
            ["false_alarm", R.paala.falseAlarms],
            ["missed", R.paala.missed],
          ] as [Outcome, number][]).map(([o, n]) => (
            <div key={o} className={`rounded-xl px-3 py-3 ring-1 ${OUTCOME_STYLE[o]}`}>
              <dt className="text-xs">
                {OUTCOME_ICON[o]} {label[o]}
              </dt>
              <dd className="mt-1 font-mono text-2xl tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-white/75">{c.perWinterNote(perSeason(R.paala.falseAlarms), perSeason(R.paala.missed))}</p>
      </section>

      <details className="learn-row">
        <summary>{c.valueTitle}</summary>
        <p className="mt-2 leading-7 text-white/90">{c.valueBody(pct(value.paala), pct(value.app))}</p>
      </details>

      <details className="learn-row">
        <summary>{c.stationsTitle}</summary>
        <p className="mt-1 text-sm text-white/70">{c.stationsNote}</p>
        <ul className="mt-4 space-y-3">
          {frostStations.map((s) => (
            <li key={s.station} className="grid grid-cols-[7rem_1fr_3.5rem] items-center gap-3 text-sm">
              <span className="truncate text-white">{s.station}</span>
              <div className="flex h-3 gap-0.5" role="img" aria-label={`${s.station}: ${s.caught}/${s.frostNights}`}>
                {Array.from({ length: s.frostNights }, (_, i) => (
                  <span key={i} className={`h-3 flex-1 rounded-sm ${i < s.caught ? "bg-[#a8e1ff]" : "bg-white/15"}`} />
                ))}
              </div>
              <span className="text-right font-mono tabular-nums text-white/85">
                {s.caught}/{s.frostNights}
              </span>
            </li>
          ))}
        </ul>
        {quietStations.length > 0 && (
          <p className="mt-4 text-xs leading-5 text-white/60">0 · {quietStations.join(", ")}</p>
        )}
      </details>

      <section className="glass p-6">
        <h2 className="text-lg font-semibold text-white">{c.nightsTitle}</h2>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(["all", "caught", "false_alarm", "missed"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                setShown(PAGE);
              }}
              className={`rounded-full px-3 py-1 text-sm ring-1 ${
                filter === f ? "bg-white text-emerald-900 ring-white" : "text-white/85 ring-white/25 hover:bg-white/10"
              }`}
            >
              {f === "all" ? c.filterAll : `${OUTCOME_ICON[f]} ${label[f]}`}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-2 text-sm text-white/80">
            {c.filterStation}
            <select
              value={station}
              onChange={(e) => {
                setStation(e.target.value);
                setShown(PAGE);
              }}
              className="glass-input px-2 py-1"
            >
              <option value="">{c.filterAll}</option>
              {R.perStation.map((s) => (
                <option key={s.station} value={s.station}>
                  {s.station}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="record-table w-full min-w-[34rem] text-left text-sm">
            <thead className="text-white/60">
              <tr>
                <th className="py-2 pr-3 font-medium">{c.colNight}</th>
                <th className="py-2 pr-3 font-medium">{c.colStation}</th>
                <th className="py-2 pr-3 text-right font-medium">{c.colApp}</th>
                <th className="py-2 pr-3 text-right font-medium">{c.colRisk}</th>
                <th className="py-2 pr-3 text-right font-medium">{c.colObserved}</th>
                <th className="py-2 font-medium">{c.colResult}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 text-white/90">
              {rows.slice(0, shown).map((n) => (
                <tr key={`${n.station}-${n.night}`}>
                  <td data-label={c.colNight} className="py-2 pr-3 font-mono tabular-nums">{n.night}</td>
                  <td data-label={c.colStation} className="py-2 pr-3">{n.station}</td>
                  <td data-label={c.colApp} className="py-2 pr-3 text-right font-mono tabular-nums">{n.appForecastC.toFixed(1)} °C</td>
                  <td data-label={c.colRisk} className="py-2 pr-3 text-right font-mono tabular-nums">{pct(n.risk)}</td>
                  <td data-label={c.colObserved} className="py-2 pr-3 text-right font-mono tabular-nums">{n.observedC.toFixed(1)} °C</td>
                  <td data-label={c.colResult} className="py-2">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs ring-1 ${OUTCOME_STYLE[n.paala]}`}>
                      {OUTCOME_ICON[n.paala]} {label[n.paala]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-4 text-sm text-white/70">{c.noRows}</p>}
        </div>
        {rows.length > shown && (
          <button
            type="button"
            onClick={() => setShown((s) => s + PAGE)}
            className="mt-4 rounded-xl px-4 py-2 text-sm font-medium text-white ring-1 ring-white/25 hover:bg-white/10"
          >
            {c.showMore} ({rows.length - shown})
          </button>
        )}
      </section>

      <details className="learn-row">
        <summary>{c.howTitle}</summary>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-white/80 marker:text-[#a8e1ff]">
          {c.how.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
        <p className="mt-3 font-mono text-xs text-white/50">
          {R.winters.join(", ")} · {R.paala.nights} station-nights · {R.stations} stations · sha {R.pairsSha256}
        </p>
      </details>
    </div>
  );
}
