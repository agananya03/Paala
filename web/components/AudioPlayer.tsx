"use client";

import { useLanguage } from "../lib/i18n";

export default function AudioPlayer({ audioUrl }: { audioUrl: string }) {
  const { t } = useLanguage();
  return (
    <div className="glass p-4">
      <p className="hud-label mb-2">{t("audioTitle")}</p>
      <audio controls src={audioUrl} className="w-full [color-scheme:dark]" aria-label={t("playAudio")}>
        {t("playAudio")}
      </audio>
    </div>
  );
}
