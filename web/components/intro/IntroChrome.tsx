"use client";

// Pieces shared by the 3D intro and the static poster so both read as one product.

import { useLanguage } from "../../lib/i18n";

export function IntroTopBar({ onSkip }: { onSkip: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="flex items-start justify-between gap-4">
      <p className="font-mono text-[11px] uppercase leading-5 tracking-[0.18em] hud-track text-white/70">
        <span className="block">{t("introKicker")}</span>
        <span className="block text-[#a8e1ff]">27.99°N 74.95°E</span>
      </p>
      <button
        type="button"
        onClick={onSkip}
        className="shrink-0 rounded-full border border-white/40 bg-black/20 px-4 py-2 text-sm font-semibold text-white backdrop-blur hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8e1ff]"
      >
        {t("introSkip")} →
      </button>
    </div>
  );
}

export function IntroTitle() {
  const { t, lang } = useLanguage();
  const other = lang === "hi" ? "PAALA" : "पाला";
  return (
    <div>
      <p className="text-xs text-[#f2c230]">
        <span className={lang === "hi" ? "font-mono uppercase tracking-[0.3em]" : "text-sm font-semibold"}>{other}</span> · ❄
      </p>
      <h2 className="mt-2 text-6xl font-bold leading-none tracking-tight sm:text-8xl">{t("brand")}</h2>
      <p className="mt-4 max-w-xl text-lg leading-7 text-white/85 sm:text-2xl sm:leading-9">{t("introTitleSub")}</p>
    </div>
  );
}
