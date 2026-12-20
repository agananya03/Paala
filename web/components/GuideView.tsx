"use client";

import Link from "next/link";
import { CONTENT } from "../lib/content";
import { useLanguage } from "../lib/i18n";
import ListenButton from "./ListenButton";
import { configured } from "../lib/session";
import PageIntro from "./PageIntro";



export default function GuideView() {
  const { lang, t } = useLanguage();
  const c = CONTENT[lang].guide;
  return (
    <div className="reading-page space-y-6">
      <PageIntro title={c.title} intro={c.intro} />
      <div>
        {c.sections.map((s, i) => (
          <details className="learn-row" key={s.title} name="mustard" open={i === 2}>
            <summary>
              <span aria-hidden="true" className="step-number">{String(i + 1).padStart(2, "0")}</span><span>{s.title}</span>
            </summary>
            <ul className="list-disc space-y-3 pl-5">{s.points.map(point => <li key={point}>{point}</li>)}</ul>
            <ListenButton text={[s.title, ...s.points].join(" ")} />
          </details>
        ))}
      </div>
      <section className="glass-advice p-5">
        <h2 className="font-semibold text-white">{c.contactTitle}</h2>
        <ul className="mt-3 space-y-2 text-sm leading-6 text-white/90">
          {c.contact.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <Link href={configured ? "/setup" : "/area"} className="mt-4 inline-block rounded-xl bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-lime-50">
          {configured ? t("setUpField") : t("areaMap")}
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
