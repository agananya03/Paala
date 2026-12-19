"use client";

import type { Level } from "../lib/types";
import { useLanguage } from "../lib/i18n";

const styles: Record<Level, string> = {
  NONE: "bg-white/10 text-white/80 ring-white/25",
  LOW: "bg-sky-400/15 text-sky-100 ring-sky-300/50",
  MEDIUM: "bg-amber-400/15 text-amber-100 ring-amber-300/50",
  HIGH: "bg-red-500/20 text-red-100 ring-red-300/60 shadow-[0_0_18px_rgba(248,113,113,0.35)]",
};

const keyMap = { NONE: "none", LOW: "low", MEDIUM: "medium", HIGH: "high" } as const;

export default function LevelBadge({ level }: { level: Level }) {
  const { t } = useLanguage();
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-bold ring-1 backdrop-blur ${styles[level]}`}
      aria-label={`${t("level")}: ${t(keyMap[level])}`}
    >
      {t(keyMap[level])}
    </span>
  );
}
