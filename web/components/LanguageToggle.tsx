"use client";

import { useLanguage } from "../lib/i18n";

export default function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  return (
    <div className="language-choice flex items-center gap-2" aria-label={t("language")}>
      <span className="sr-only">{t("language")}</span>
      <button
        type="button"
        onClick={() => setLang("hi")}
        aria-pressed={lang === "hi"}
        className={`rounded-full px-3 py-1 text-sm font-medium ${
          lang === "hi" ? "bg-emerald-700 text-white" : "bg-white/10 text-white/85 ring-1 ring-white/25 hover:bg-white/15"
        }`}
      >
        {t("hindi")}
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
        className={`rounded-full px-3 py-1 text-sm font-medium ${
          lang === "en" ? "bg-emerald-700 text-white" : "bg-white/10 text-white/85 ring-1 ring-white/25 hover:bg-white/15"
        }`}
      >
        {t("english")}
      </button>
    </div>
  );
}
