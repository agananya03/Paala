"use client";

import Link from "next/link";
import { useLanguage } from "../lib/i18n";
import LanguageToggle from "./LanguageToggle";

export default function SiteHeader() {
  const { t } = useLanguage();
  return (
    <header className="relative z-10 border-b border-white/10 bg-[#050914]/60 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-white">
          <span aria-hidden="true" className="text-[#a8e1ff]">❄</span>
          {t("brand")}
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/setup" className="font-medium text-white/80 hover:text-white">
            {t("setUpField")}
          </Link>
          <Link href="/replay" className="hidden font-medium text-white/80 hover:text-white sm:inline">
            {t("seeRealFrostNight")}
          </Link>
          <LanguageToggle />
        </nav>
      </div>
    </header>
  );
}
