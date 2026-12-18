"use client";

import type { Level } from "../lib/types";
import { useLanguage } from "../lib/i18n";

const styles: Record<Level, string> = {
  NONE: "bg-stone-100 text-stone-700 ring-stone-300",
  LOW: "bg-sky-50 text-sky-800 ring-sky-300",
  MEDIUM: "bg-amber-50 text-amber-900 ring-amber-300",
  HIGH: "bg-red-50 text-red-800 ring-red-300",
};

const keyMap = { NONE: "none", LOW: "low", MEDIUM: "medium", HIGH: "high" } as const;

export default function LevelBadge({ level }: { level: Level }) {
  const { t } = useLanguage();
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-bold ring-1 ${styles[level]}`}
      aria-label={`${t("level")}: ${t(keyMap[level])}`}
    >
      {t(keyMap[level])}
    </span>
  );
}
