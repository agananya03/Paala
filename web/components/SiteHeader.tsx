"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { LEARN_NAV, PRIMARY_NAV, isActive } from "../lib/nav";
import LanguageToggle from "./LanguageToggle";

export default function SiteHeader() {
  const { t } = useLanguage();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Close the menu on navigation and on Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const linkClass = (href: string) =>
    `rounded-lg px-2 py-1 font-medium ${isActive(pathname, href) ? "bg-white/10 text-white" : "text-white/75 hover:text-white"}`;

  return (
    <header className="relative z-20 border-b border-white/10 bg-[#050914]/60 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-white">
          <span aria-hidden="true" className="text-[#a8e1ff]">❄</span>
          {t("brand")}
        </Link>
        <nav aria-label={t("navMenu")} className="flex items-center gap-1 text-sm">
          {PRIMARY_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className={`hidden md:inline ${linkClass(item.href)}`}
            >
              {t(item.label)}
            </Link>
          ))}
          <div className="ml-2 hidden sm:block">
            <LanguageToggle />
          </div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="site-menu"
            className="ml-2 rounded-lg px-3 py-1.5 font-medium text-white ring-1 ring-white/25 hover:bg-white/10"
          >
            {open ? `✕ ${t("navClose")}` : `☰ ${t("navMenu")}`}
          </button>
        </nav>
      </div>
      {open && (
        <div id="site-menu" className="mx-auto w-full max-w-5xl px-4 pb-4 sm:px-6">
          <div className="glass grid gap-4 p-4 sm:grid-cols-2">
            <ul className="space-y-1">
              {PRIMARY_NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined} className={`block ${linkClass(item.href)}`}>
                    {t(item.label)}
                  </Link>
                </li>
              ))}
            </ul>
            <ul className="space-y-1">
              {LEARN_NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined} className={`block ${linkClass(item.href)}`}>
                    {t(item.label)}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="sm:hidden">
              <LanguageToggle />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
