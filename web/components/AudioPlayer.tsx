"use client";

import { useLanguage } from "../lib/i18n";

export default function AudioPlayer({ audioUrl }: { audioUrl: string }) {
  const { t } = useLanguage();
  return (
    <div className="rounded-xl bg-stone-50 p-3">
      <p className="mb-2 text-sm font-semibold text-stone-800">{t("audioTitle")}</p>
      <audio controls src={audioUrl} className="w-full" aria-label={t("playAudio")}>
        {t("playAudio")}
      </audio>
    </div>
  );
}
