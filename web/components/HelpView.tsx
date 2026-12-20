"use client";

import { useState } from "react";
import ListenButton from "./ListenButton";
import Link from "next/link";
import { CONTENT } from "../lib/content";
import { useLanguage } from "../lib/i18n";
import PageIntro from "./PageIntro";

export default function HelpView() {
  const { lang, t } = useLanguage();
  const c = CONTENT[lang].help;
  const [query, setQuery] = useState("");
  const matches = c.faqs.filter(f => (f.q + " " + f.a).toLowerCase().includes(query.trim().toLowerCase()));
  const hi = lang === "hi";
  return (
    <div className="reading-page space-y-6">
      <PageIntro title={hi ? "आपको किस बारे में मदद चाहिए?" : "What do you need help with?"} intro={c.intro} />
      <input type="search" className="help-search w-full" value={query} onChange={e => setQuery(e.target.value)}
        aria-label={hi ? "सवाल खोजें" : "Search questions"} placeholder={hi ? "खोजें, जैसे फ़ोन या Telegram" : "Search for calls, alerts or Telegram"} />
      <div>
        {!matches.length && <p role="status">{hi ? "कोई जवाब नहीं मिला।" : "No answers found."}{" "}
          <button className="underline" onClick={() => setQuery("")}>{hi ? "सभी सवाल" : "Show all questions"}</button>
        </p>}
        {matches.map(f => (
          <details key={f.q} className="learn-row" name="answers">
            <summary>{f.q}</summary>
            <p>{f.a}</p>
            <ListenButton text={f.q + " " + f.a} />
          </details>
        ))}
      </div>
      <details className="learn-row">
        <summary>{c.privacyTitle}</summary>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-white/90 marker:text-[#a8e1ff]">
          {c.privacy.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </details>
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
