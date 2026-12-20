"use client";

import Link from "next/link";
import { useLanguage } from "../lib/i18n";
import { LEARN_NAV, PRIMARY_NAV } from "../lib/nav";

export default function SiteFooter() {
  const { t } = useLanguage();
  return (
    <footer className="border-t border-white/10 bg-[#050914]/60 px-4 py-8 text-sm text-white/70 backdrop-blur sm:px-6">
      <div className="mx-auto grid w-full max-w-5xl gap-6 sm:grid-cols-3">
        <div>
          <p className="font-semibold text-white">❄ {t("footerAbout")}</p>
          <p className="mt-2 text-xs leading-5">{t("tagline")}</p>
        </div>
        <ul className="space-y-1">
          {PRIMARY_NAV.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="hover:text-white">{t(item.label)}</Link>
            </li>
          ))}
        </ul>
        <div>
          <p className="hud-label">{t("footerLearn")}</p>
          <ul className="mt-2 space-y-1">
            {LEARN_NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="hover:text-white">{t(item.label)}</Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mx-auto mt-6 w-full max-w-5xl text-xs text-white/55">{t("footerData")}</p>
    </footer>
  );
}
