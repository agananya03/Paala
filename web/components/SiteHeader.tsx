"use client";

import { configured } from "../lib/session";
import ThemeToggle from "./ThemeToggle";
import LookToggle from "./LookToggle";
import Icon from "./Icon";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { LEARN_NAV, PRIMARY_NAV, isActive } from "../lib/nav";
import LanguageToggle from "./LanguageToggle";

export default function SiteHeader() {
  const { t, lang } = useLanguage();
  const pathname = usePathname();
  const [pastTour, setPastTour] = useState(false);
  const [open, setOpen] = useState(false);

  // Leave the full-screen tour unobstructed, then restore access to navigation.
  useEffect(() => {
    if (pathname !== "/") return;
    const sync = () => {
      const home = document.getElementById("home");
      setPastTour(!!home && home.getBoundingClientRect().top <= 81);
    };
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, [pathname]);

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

  const hi = lang === "hi";
  const main = [
    ["/", "home", t("backHome")],
    configured ? ["/fields", "fields", t("navMyFields")] as const :
      ["/guide", "guide", hi ? "बचाव" : "Frost guide"] as const,
    ["/area", "map", hi ? "नक्शा" : "Map"],
    ["/profile", "profile", hi ? "सेटिंग" : "Settings"],
  ] as const;
  return (
    <header className={pastTour ? "farm-header past-tour" : "farm-header"}>
      <div className="farm-bar">
        <Link href="/" className="brand-mark"><svg viewBox="0 0 44 44" aria-hidden="true">
            <circle cx="22" cy="14" r="9" fill="var(--pollen)" />
            <path d="M2 18Q23 17 37 35M2 26Q18 26 28 40M6 34Q13 34 18 41M24 21Q32 17 42 18M32 26Q36 24 42 25M38 31L41 31"
              stroke="currentColor" fill="none" strokeWidth="3.5" strokeLinecap="round" />
          </svg>{t("brand")}</Link>
        <nav aria-label={t("navMenu")} className="farm-nav">
          {main.map(([href, icon, label]) => (
            <Link key={href} href={href} aria-current={isActive(pathname, href) ? "page" : undefined}>
              <Icon name={icon} />{label}
            </Link>
          ))}
        </nav>
        <div className="mast-language"><LanguageToggle /></div>
        <LookToggle />
        <ThemeToggle />
        <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}
          aria-label={open ? t("navClose") : t("navMenu")} aria-controls="site-menu" className="farm-menu">
          <Icon name="menu" /><span>{open ? t("navClose") : t("navMenu")}</span>
        </button>
      </div>
      {open && (
        <div id="site-menu" className="mx-auto w-full max-w-5xl px-4 pb-4 sm:px-6">
          <div className="glass grid gap-4 p-4 sm:grid-cols-2">
            <div><h2 className="menu-heading">{hi ? "खेत और पुराने नतीजे" : "Fields and past forecasts"}</h2>
            <ul className="space-y-1">
              {!configured && process.env.NODE_ENV === "development" && <li><Link className="block font-semibold" href="/demo">
                {hi ? "फतेहपुर का उदाहरण खेत" : "Example field in Fatehpur"}</Link></li>}
              {PRIMARY_NAV.filter(item => configured || item.href === "/track-record").map((item) => (
                <li key={item.href}>
                  <Link href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined} className={`block ${linkClass(item.href)}`}>
                    {t(item.label)}
                  </Link>
                </li>
              ))}
            </ul></div>
            <div><h2 className="menu-heading">{hi ? "जानकारी और मदद" : "Learn and get help"}</h2>
            <ul className="space-y-1">
              {LEARN_NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined} className={`block ${linkClass(item.href)}`}>
                    {t(item.label)}
                  </Link>
                </li>
              ))}
            </ul></div>
          </div>
        </div>
      )}
    </header>
  );
}
