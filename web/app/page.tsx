"use client";

import Link from "next/link";
import { useLanguage } from "../lib/i18n";
import FrostIntro from "../components/intro/FrostIntro";
import { useIntroGate } from "../components/intro/useIntroGate";

export default function LandingPage() {
  const { t } = useLanguage();
  const intro = useIntroGate();
  return (
    <>
    {!intro.hidden && <FrostIntro onSeen={intro.markSeen} />}
    <div id="home" className="scroll-mt-4 space-y-10 py-4">
      <section className="rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-lime-800 px-6 py-10 text-white shadow-lg sm:px-10 sm:py-14">
        <p className="mb-3 inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide">
          {t("tagline")}
        </p>
        <h1 id="home-heading" tabIndex={-1} className="max-w-2xl text-3xl font-bold leading-tight outline-none sm:text-5xl">{t("heroPitch")}</h1>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            href="/setup"
            className="rounded-xl bg-white px-5 py-3 text-center font-semibold text-emerald-900 shadow hover:bg-lime-50"
          >
            {t("setUpField")}
          </Link>
          <Link
            href="/replay"
            className="rounded-xl border border-white/50 px-5 py-3 text-center font-semibold text-white hover:bg-white/10"
          >
            {t("seeRealFrostNight")}
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-stone-900">{t("tonightTitle")}</h2>
          <p className="mt-2 text-sm leading-6 text-stone-600">{t("chartTitle")}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-stone-900">{t("linkTelegram")}</h2>
          <p className="mt-2 text-sm leading-6 text-stone-600">{t("telegramHint")}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-stone-900">{t("replayTitle")}</h2>
          <p className="mt-2 text-sm leading-6 text-stone-600">{t("replayIntro")}</p>
        </div>
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h2 className="text-lg font-semibold text-amber-950">{t("whatNotTitle")}</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-900">
          <li>{t("whatNot1")}</li>
          <li>{t("whatNot2")}</li>
          <li>{t("whatNot3")}</li>
        </ul>
      </section>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-stone-500">{t("poweredBy")}</p>
        {intro.hidden && (
          <button
            type="button"
            onClick={intro.replay}
            className="self-start text-xs font-medium text-emerald-800 underline underline-offset-4 hover:text-emerald-950"
          >
            ↺ {t("introReplay")}
          </button>
        )}
      </div>
    </div>
    </>
  );
}
