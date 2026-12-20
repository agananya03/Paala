"use client";

import Link from "next/link";
import { useLanguage } from "../lib/i18n";
import FrostIntro from "../components/intro/FrostIntro";
import { useIntroGate } from "../components/intro/useIntroGate";
import MyFields from "../components/MyFields";
import { LocalWeather, useLocalWeather } from "../components/LocalWeather";
import { configured } from "../lib/session";
import Icon from "../components/Icon";

export default function LandingPage() {
  const { t, lang } = useLanguage();
  const hi = lang === "hi";
  const preview = process.env.NODE_ENV === "development" && !configured;
  const guideOnly = !configured && !preview;
  const intro = useIntroGate();
  const weather = useLocalWeather();
  const shortcuts = [
    ["/area", "map", hi ? "गाँव के पास देखें" : "Check my village", hi ? "नक्शे पर जगह चुनें" : "Choose a spot on the map"],
    ["/guide", "guide", hi ? "सरसों को कैसे बचाएँ?" : "Protect my mustard", hi ? "पाले से पहले और बाद में" : "Before and after frost"],
    ["/help", "fields", hi ? "सूचना कैसे मिलेगी?" : "Get frost alerts", hi ? "फ़ोन और Telegram की मदद" : "Calls and Telegram help"],
  ] as const;
  return (
    <>
      {!intro.hidden && <FrostIntro onSeen={intro.markSeen} />}
      <div id="home" className="space-y-6">
        <MyFields />
        <section className="weather-panorama" aria-labelledby="home-heading">
          <div className="panorama-inner">
            <div className="forecast-tools">
              <h1 id="home-heading" tabIndex={-1}>{hi ? "आज रात का मौसम" : "Tonight’s forecast"}</h1>
              <button type="button" onClick={intro.replay} aria-label={hi ? "3D परिचय देखें" : "Watch the field tour in 3D"}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 1.5 14 8 3 14.5Z" /></svg>
                {hi ? "3D परिचय" : "3D tour"}
              </button>
            </div>
            <LocalWeather weather={weather} featured />
            <div className="source-line">
              <span>{hi ? "हवा का तापमान · °C · भारतीय समय" : "Air temperature · °C · India time"}</span>
              <a href="https://open-meteo.com/">Open-Meteo ↗</a>
            </div>
          </div>
        </section>
        <section className="field-invite">
          <div className="field-portrait" aria-hidden="true" />
          <div className="field-story">
            <span className="folio">{hi ? "फसल की देखभाल" : "Crop care"}</span>
            <h2>{hi ? "मेरी फसल पर पाला पड़ेगा?" : "Could frost affect my crop?"}</h2>
            <p>{guideOnly ? (hi ? "सरसों की फसल को पाले से बचाने के तरीके पढ़ें।" : "Learn when mustard is most at risk and how to prepare.") : preview ? (hi ? "फतेहपुर के सरसों के खेत का उदाहरण देखें। यह आपके खेत की सलाह नहीं है।" :
              "See an example for mustard in Fatehpur. Your field may be different.") :
              (hi ? "अपना खेत और फसल जोड़ें। फिर आज रात की सलाह पढ़ें या सुनें।" :
                "Add your field and crop to read or hear tonight’s advice.")}</p>
          <Link className="farm-primary" href={guideOnly ? "/guide" : preview ? "/demo" : "/setup"}>
            {guideOnly ? t("navGuide") : preview ? (hi ? "उदाहरण देखें" : "See example") : t("setUpField")} <Icon name="arrow" />
          </Link>
          </div>
        </section>
        <nav className="farm-links" aria-label={t("homeExploreTitle")}>
          {shortcuts.map(([href, icon, title, hint]) => (
            <Link key={href} href={href}>
              <i className={`plate plate-${icon}`} aria-hidden="true" />
              <span className="flex-1"><strong className="block text-lg">{title}</strong>{hint}</span>
              <Icon name="arrow" />
            </Link>
          ))}
        </nav>
        <div className="tour-row">
          <Link href="/judges" lang="en">For judges · Technical walkthrough →</Link>
          {!preview && process.env.NODE_ENV === "development" && <Link href="/demo">{hi ? "फतेहपुर का पूर्वानुमान" : "Live Fatehpur forecast"} →</Link>}
        </div>
        <details className="home-note">
          <summary>{t("whatNotTitle")}</summary>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t("whatNot1")}</li><li>{t("whatNot2")}</li><li>{t("whatNot3")}</li>
          </ul>
        </details>
      </div>
    </>
  );
}
