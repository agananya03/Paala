"use client";

import type { Level } from "../lib/types";
import { useLanguage } from "../lib/i18n";

const keyMap = { NONE: "none", LOW: "low", MEDIUM: "medium", HIGH: "high" } as const;

export default function LevelBadge({ level }: { level: Level }) {
  const { t } = useLanguage();
  return (
    <span
      className={`level-badge level-${level} inline-flex items-center rounded-full px-3 py-1 text-sm font-bold ring-1`}
      aria-label={`${t("level")}: ${t(keyMap[level])}`}
    >
      {t(keyMap[level])}
    </span>
  );
}
