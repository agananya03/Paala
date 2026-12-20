"use client";

import Link from "next/link";
import { CONTENT } from "../lib/content";
import { useLanguage } from "../lib/i18n";
import PageIntro from "./PageIntro";

export default function HowItWorksView() {
  const { lang, t } = useLanguage();
  const c = CONTENT[lang].how;
  return (
    <div className="space-y-6">
      <PageIntro title={c.title} intro={c.intro} />
      <ol className="space-y-3">
        {c.steps.map((s, i) => (
          <li key={s.title} className="glass flex gap-4 p-5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#a8e1ff]/15 font-mono font-semibold text-[#a8e1ff] ring-1 ring-[#a8e1ff]/40"
            >
              {i + 1}
            </span>
            <div>
              <h2 className="font-semibold text-white">{s.title}</h2>
              <p className="mt-1 text-sm leading-6 text-white/80">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="glass-advice p-5">
          <h2 className="font-semibold text-white">✓ {c.checkedTitle}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-white/90 marker:text-emerald-300">
            {c.checked.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <Link href="/track-record" className="mt-4 inline-block text-sm font-medium text-[#a8e1ff] underline underline-offset-4">
            {t("navRecord")} →
          </Link>
        </section>
        <section className="glass-warn p-5">
          <h2 className="font-semibold text-amber-100">! {c.notYetTitle}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-amber-50/90 marker:text-amber-300">
            {c.notYet.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
      </div>
      <section className="glass p-5">
        <h2 className="font-semibold text-white">{c.dataTitle}</h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {c.data.map((d) => (
            <div key={d.title} className="rounded-xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
              <dt className="font-medium text-white">{d.title}</dt>
              <dd className="mt-1 text-sm text-white/75">{d.body}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
