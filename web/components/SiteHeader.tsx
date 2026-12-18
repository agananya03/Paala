"use client";

import Link from "next/link";
import { useLanguage } from "../lib/i18n";
import LanguageToggle from "./LanguageToggle";

export default function SiteHeader() {
  const { t } = useLanguage();
  return (
    <header className="border-b border-stone-200 bg-white/80 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-emerald-900">
          <span aria-hidden="true">❄</span>
          {t("brand")}
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/setup" className="font-medium text-stone-700 hover:text-emerald-800">
            {t("setUpField")}
          </Link>
          <Link href="/replay" className="hidden font-medium text-stone-700 hover:text-emerald-800 sm:inline">
            {t("seeRealFrostNight")}
          </Link>
          <LanguageToggle />
        </nav>
      </div>
    </header>
  );
}
