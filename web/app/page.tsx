"use client";

import Link from "next/link";
import { useLanguage } from "../lib/i18n";
import FrostIntro from "../components/intro/FrostIntro";
import { useIntroGate } from "../components/intro/useIntroGate";
import LevelBadge from "../components/LevelBadge";
import MyFields from "../components/MyFields";
import { canopyTempAt, clockLabel, formatCelsius } from "../lib/introTimeline";
import { CONTENT } from "../lib/content";
import { TRACK_RECORD } from "../lib/trackRecord";

/** Example "Tonight" readout, same numbers as the mock dashboard (coldest 05:00, −0.9 °C). */
function HeroExample() {
  const { t } = useLanguage();
  const coldest = canopyTempAt(12);
  return (
    <div className="glass p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="hud-label">
          {t("homeExample")} · {t("tonightTitle")}
        </p>
        <LevelBadge level="HIGH" />
      </div>
      <p className="mt-4 hud-label">{t("coldestAt")}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-4 font-mono text-4xl tabular-nums">
        <span>{clockLabel(12)}</span>
        <span className="text-[#a8e1ff]">{formatCelsius(coldest)}</span>
      </p>
      <p className="mt-1 text-sm text-white/70">
        {t("canopyTemp")} · {t("nearCrop")}
      </p>
      <div className="relative mt-5 h-1.5 rounded-full bg-white/10" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 w-[91%] rounded-full" style={{ background: "linear-gradient(90deg, #f2c230, #a8e1ff)" }} />
        <div className="absolute -top-1 h-3.5 w-px bg-white/80" style={{ left: "83%" }} />
      </div>
      <div className="glass-advice mt-5 rounded-xl px-4 py-3 shadow-none">
        <p className="hud-label text-emerald-200/80">{t("advice")}</p>
        <p className="mt-1 font-semibold">
          {t("irrigateLight")} 22:00
        </p>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const { t, lang } = useLanguage();
  const c = CONTENT[lang];
  const intro = useIntroGate();
  return (
    <>
    {!intro.hidden && <FrostIntro onSeen={intro.markSeen} />}
    <div id="home" className="scroll-mt-4 space-y-10 py-4">
      <section className="grid items-center gap-8 py-6 text-white md:grid-cols-[1.35fr_1fr] md:py-12">
        <div className="night-text">
        <p className="hud-label mb-4 text-[#a8e1ff]">❄ {t("tagline")}</p>
        <h1 id="home-heading" tabIndex={-1} className="max-w-2xl text-3xl font-bold leading-tight outline-none sm:text-5xl">{t("heroPitch")}</h1>
        <div className="mt-8 flex flex-col gap-3 [text-shadow:none] sm:flex-row">
          <Link
            href="/setup"
            className="rounded-xl bg-white px-5 py-3 text-center font-semibold text-emerald-900 shadow hover:bg-lime-50"
          >
            {t("setUpField")}
          </Link>
          <Link
            href="/replay"
            className="rounded-xl border border-white/40 bg-[#050914]/40 px-5 py-3 text-center font-semibold text-white backdrop-blur hover:bg-white/10"
          >
            {t("seeRealFrostNight")}
          </Link>
        </div>
        </div>
        <HeroExample />
      </section>

      <MyFields />

      <section aria-labelledby="explore-heading" className="space-y-4">
        <h2 id="explore-heading" className="night-text text-xl font-semibold text-white">{t("homeExploreTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Link href="/track-record" className="glass-advice block p-5 transition hover:brightness-110">
            <p className="hud-label text-emerald-200/80">{t("navRecord")}</p>
            <p className="mt-2 text-lg font-semibold leading-snug text-white">
              {c.record.headline(TRACK_RECORD.paala.caught, TRACK_RECORD.paala.frostNights, TRACK_RECORD.app.caught)}
            </p>
            <p className="mt-3 text-sm font-medium text-[#a8e1ff]">→</p>
          </Link>
          <Link href="/fields" className="glass block p-5 transition hover:brightness-110">
            <p className="hud-label">{t("navMyFields")}</p>
            <p className="mt-2 text-sm leading-6 text-white/80">{t("boardIntro")}</p>
            <p className="mt-3 text-sm font-medium text-[#a8e1ff]">→</p>
          </Link>
          <Link href="/how-it-works" className="glass block p-5 transition hover:brightness-110">
            <p className="hud-label">{t("navHow")}</p>
            <p className="mt-2 text-sm leading-6 text-white/80">{c.how.intro}</p>
            <p className="mt-3 text-sm font-medium text-[#a8e1ff]">→</p>
          </Link>
          <Link href="/guide" className="glass block p-5 transition hover:brightness-110">
            <p className="hud-label">{t("navGuide")}</p>
            <p className="mt-2 text-sm leading-6 text-white/80">{c.guide.intro}</p>
            <p className="mt-3 text-sm font-medium text-[#a8e1ff]">→</p>
          </Link>
        </div>
      </section>

      <section className="glass-warn p-6">
        <h2 className="text-lg font-semibold text-amber-100">{t("whatNotTitle")}</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-50/90 marker:text-amber-300">
          <li>{t("whatNot1")}</li>
          <li>{t("whatNot2")}</li>
          <li>{t("whatNot3")}</li>
        </ul>
      </section>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="night-text text-xs leading-5 text-white/70">{t("poweredBy")}</p>
        {intro.hidden && (
          <button
            type="button"
            onClick={intro.replay}
            className="self-start text-xs font-medium text-[#a8e1ff] underline underline-offset-4 hover:text-white"
          >
            ↺ {t("introReplay")}
          </button>
        )}
      </div>
    </div>
    </>
  );
}
