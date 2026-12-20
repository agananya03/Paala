"use client";

// Past nights: what Paala said each evening next to what the farmer reported the next
// morning (Telegram check-in). Misses and false alarms are shown as plainly as hits.

import type { MessageKey } from "../lib/i18n";
import { useLanguage } from "../lib/i18n";
import { formatCelsius } from "../lib/introTimeline";
import { hhmm } from "../lib/nightTime";
import type { HistoryNight, HistoryOutcome } from "../lib/types";
import LevelBadge from "./LevelBadge";

const outcomeStyle: Record<HistoryOutcome, { icon: string; cls: string }> = {
  caught: { icon: "✓", cls: "text-emerald-200" },
  quiet_ok: { icon: "✓", cls: "text-emerald-200" },
  acted: { icon: "◐", cls: "text-sky-200" },
  false_alarm: { icon: "!", cls: "text-amber-200" },
  missed: { icon: "✗", cls: "text-red-200" },
  no_reply: { icon: "·", cls: "text-white/60" },
};

function replyText(n: HistoryNight, t: (k: MessageKey, v?: Record<string, string | number>) => string): string | null {
  const c = n.checkin;
  if (!c?.frost) return null;
  const parts = [t(`frost_${c.frost}` as MessageKey)];
  if (c.action) parts.push(t(`action_${c.action}` as MessageKey));
  if (c.damage) parts.push(t(`damage_${c.damage}` as MessageKey));
  if (c.photos) parts.push(t("photosCount", { n: c.photos }));
  return parts.join(" · ");
}

export function historyCounts(nights: HistoryNight[]) {
  const count = (o: HistoryOutcome) => nights.filter((n) => n.outcome === o).length;
  return { caught: count("caught"), falseAlarm: count("false_alarm"), missed: count("missed") };
}

export default function HistoryList({ nights }: { nights: HistoryNight[] }) {
  const { t } = useLanguage();
  if (!nights.length) {
    return <div className="glass-info p-6 text-sky-100">{t("historyEmpty")}</div>;
  }
  const counts = historyCounts(nights);
  const anyReply = nights.some((n) => n.checkin?.frost);
  return (
    <div className="space-y-3">
      <section className="glass p-5">
        <p className="text-sm text-white/80">{t("historyIntro")}</p>
        {anyReply && <p className="mt-2 font-semibold text-white">{t("historySummary", counts)}</p>}
        <p className="mt-2 text-xs text-white/60">{t("historyHowToReply")}</p>
      </section>
      <ul className="space-y-2">
        {nights.map((n) => {
          const style = outcomeStyle[n.outcome];
          const reply = replyText(n, t);
          return (
            <li key={n.night} className="glass p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-sm text-white/80">{n.night}</p>
                <p className={`text-sm font-semibold ${style.cls}`}>
                  <span aria-hidden="true">{style.icon} </span>
                  {t(`outcome_${n.outcome}` as MessageKey)}
                </p>
              </div>
              <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                <div className="flex flex-wrap items-center gap-2 text-white/85">
                  <span className="hud-label">{t("historySaid")}</span>
                  <LevelBadge level={n.level} />
                  <span>{t("frostChanceShort", { pct: Math.round(n.pFrostNight * 100) })}</span>
                  {n.minCanopy !== null && <span className="font-mono">{formatCelsius(n.minCanopy)}</span>}
                  {n.latestStart && <span>{t("tlIrrigateBy")} <span className="font-mono">{hhmm(n.latestStart)}</span></span>}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-white/85">
                  <span className="hud-label">{t("historySaw")}</span>
                  <span>{reply ?? t("outcome_no_reply")}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
