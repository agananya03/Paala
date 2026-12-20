"use client";

import Link from "next/link";
import { CONTENT } from "../lib/content";
import { useLanguage } from "../lib/i18n";
import PageIntro from "./PageIntro";

export default function HelpView() {
  const { lang, t } = useLanguage();
  const c = CONTENT[lang].help;
  return (
    <div className="space-y-6">
      <PageIntro title={c.title} intro={c.intro} />
      <div className="space-y-3">
        {c.faqs.map((f) => (
          <details key={f.q} className="glass group p-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-white">
              {f.q}
              <span aria-hidden="true" className="text-[#a8e1ff] transition group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-3 text-sm leading-6 text-white/85">{f.a}</p>
          </details>
        ))}
      </div>
      <section className="glass-info p-5">
        <h2 className="font-semibold text-white">{c.privacyTitle}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-white/90 marker:text-[#a8e1ff]">
          {c.privacy.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap gap-3">
        <Link href="/guide" className="rounded-xl px-4 py-2 text-sm font-medium text-white ring-1 ring-white/25 hover:bg-white/10">
          {t("navGuide")} →
        </Link>
        <Link href="/how-it-works" className="rounded-xl px-4 py-2 text-sm font-medium text-white ring-1 ring-white/25 hover:bg-white/10">
          {t("navHow")} →
        </Link>
      </div>
    </div>
  );
}
