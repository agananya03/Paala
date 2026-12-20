"use client";

import Link from "next/link";
import { CONTENT } from "../lib/content";
import { useLanguage } from "../lib/i18n";
import PageIntro from "./PageIntro";

const ICONS = ["🌙", "🌼", "💧", "🌅"];

export default function GuideView() {
  const { lang, t } = useLanguage();
  const c = CONTENT[lang].guide;
  return (
    <div className="space-y-6">
      <PageIntro title={c.title} intro={c.intro} />
      <div className="grid gap-4 md:grid-cols-2">
        {c.sections.map((s, i) => (
          <section key={s.title} className="glass p-5">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
              <span aria-hidden="true">{ICONS[i] ?? "•"}</span>
              {s.title}
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-white/85 marker:text-[#a8e1ff]">
              {s.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className="glass-advice p-5">
        <h2 className="font-semibold text-white">{c.contactTitle}</h2>
        <ul className="mt-3 space-y-2 text-sm leading-6 text-white/90">
          {c.contact.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <Link href="/setup" className="mt-4 inline-block rounded-xl bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-lime-50">
          {t("setUpField")}
        </Link>
      </section>
      <section className="glass p-5 text-sm">
        <h2 className="font-semibold text-white">{c.sourcesTitle}</h2>
        <ul className="mt-2 space-y-1">
          {c.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-[#a8e1ff] underline underline-offset-4">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-white/70">{c.disclaimer}</p>
      </section>
    </div>
  );
}
