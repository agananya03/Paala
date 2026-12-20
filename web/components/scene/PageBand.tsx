"use client";

// Glass header band for inner pages. The 3D night field behind it is the site-wide SiteBackdrop.

import type { ReactNode } from "react";
import { useLanguage } from "../../lib/i18n";

export default function PageBand({ title, intro, children }: { title: string; intro?: string; children?: ReactNode }) {
  const { t, lang } = useLanguage();
  const track = lang === "hi" ? "tracking-[0.02em]" : "tracking-[0.18em]";
  return (
    <section className="rounded-3xl bg-gradient-to-br from-amber-50 to-emerald-50 px-6 py-8 text-white shadow-lg ring-1 ring-white/10 backdrop-blur-[2px] sm:px-10 sm:py-12">
      <p className={`font-mono text-[11px] uppercase ${track} text-white/70`}>
        {t("introKicker")} · <span className="text-[#a8e1ff]">27.99°N 74.95°E</span>
      </p>
      <h1 className="mt-3 max-w-2xl text-3xl font-bold leading-tight sm:text-4xl">{title}</h1>
      {intro && <p className="mt-2 max-w-xl text-sm leading-6 text-white/80 sm:text-base">{intro}</p>}
      {children}
    </section>
  );
}
