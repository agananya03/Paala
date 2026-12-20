"use client";

import Link from "next/link";
import LanguageToggle from "../../components/LanguageToggle";
import ThemeToggle from "../../components/ThemeToggle";
import { configured } from "../../lib/session";
import PageIntro from "../../components/PageIntro";
import MyFields from "../../components/MyFields";
import { useLanguage } from "../../lib/i18n";

export default function Profile() {
  const { lang, t } = useLanguage();
  const hi = lang === "hi";
  return (
    <div className="reading-page settings-page">
      <PageIntro title={hi ? "सेटिंग और मदद" : "Settings and help"}
        intro={hi ? "अपनी पसंद की भाषा और स्क्रीन के रंग चुनें।" : "Choose your language and display."} />
      <section className="glass flex flex-wrap items-center justify-between gap-4 p-6">
        <h2 className="text-xl font-semibold">{t("language")}</h2>
        <LanguageToggle />
      </section>
      <section className="glass flex items-center justify-between gap-4 p-6">
        <h2 className="text-xl font-semibold">{hi ? "दिन या रात के रंग" : "Light or dark display"}</h2>
        <ThemeToggle />
      </section>
      {configured && <section className="glass space-y-3 p-6">
        <h2 className="text-xl font-semibold">{hi ? "खेत और सूचनाएँ" : "Fields and alerts"}</h2>
        <p>{hi ? "फ़ोन, बिजली का समय या अलर्ट बदलने के लिए खेत खोलें और सेटिंग चुनें।" :
          "Open a field and choose Settings to change your phone, electricity hours or alerts."}</p>
        <Link className="farm-primary" href="/fields">{t("navMyFields")} →</Link>
      </section>}
      {configured && <MyFields />}
      <Link href="/setup" className="farm-primary mt-4">{t("navSetup")} →</Link>
      <Link href="/guide" className="learn-row block">{t("navGuide")} →</Link>
      <Link href="/help" className="inline-block py-3 underline">{t("navHelp")} →</Link>
    </div>
  );
}
