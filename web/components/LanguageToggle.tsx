"use client";

import { useLanguage } from "../lib/i18n";

export default function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  return (
    <div className="flex items-center gap-2" aria-label={t("language")}>
      <span className="sr-only">{t("language")}</span>
      <button
        type="button"
        onClick={() => setLang("hi")}
        aria-pressed={lang === "hi"}
        className={`rounded-full px-3 py-1 text-sm font-medium ${
          lang === "hi" ? "bg-emerald-700 text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"
        }`}
      >
        {t("hindi")}
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
        className={`rounded-full px-3 py-1 text-sm font-medium ${
          lang === "en" ? "bg-emerald-700 text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"
        }`}
      >
        {t("english")}
      </button>
    </div>
  );
}
