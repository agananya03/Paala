"use client";

import Link from "next/link";
import { useLanguage } from "../lib/i18n";
import { configured } from "../lib/session";

export default function SiteFooter() {
  const { t } = useLanguage();
  return (
    <footer className="border-t px-4 py-8 text-sm sm:px-6">
      <div className="site-end">
        <strong>{t("brand")}</strong>
        <nav>
          {configured && <Link href="/fields">{t("navMyFields")}</Link>}
          <Link href="/help">{t("navHelp")}</Link>
          <Link href="/how-it-works">{t("navHow")}</Link>
          <Link href="/track-record">{t("navRecord")}</Link>
          <Link href="/judges">{t("judgePage")}</Link>
        </nav>
        <p>{t("footerData")}</p>
      </div>
    </footer>
  );
}
