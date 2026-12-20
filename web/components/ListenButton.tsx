"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../lib/i18n";

/** On-demand device speech. Never send account, contact or location data. */
export default function ListenButton({ text, voiceLang }: { text: string; voiceLang?: "hi" | "en" }) {
  const { lang: pageLang, t } = useLanguage();
  const lang = voiceLang ?? pageLang;
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  function stop() {
    if (!active.current) return;
    active.current = null;
    window.speechSynthesis.cancel();
  }

  useEffect(() => {
    setPlaying(false);
    setFailed(false);
    return stop;
  }, [text, lang]);

  function toggle() {
    if (active.current) {
      stop();
      setPlaying(false);
      return;
    }
    try {
      const voice = new SpeechSynthesisUtterance(text);
      voice.lang = lang === "hi" ? "hi-IN" : "en-IN";
      voice.rate = 0.9;
      voice.onend = voice.onerror = (event: SpeechSynthesisEvent) => {
        if (active.current !== voice) return;
        active.current = null;
        setPlaying(false);
        setFailed(event.type === "error");
      };
      window.speechSynthesis.cancel();
      active.current = voice;
      setFailed(false);
      setPlaying(true);
      window.speechSynthesis.speak(voice);
    } catch {
      active.current = null;
      setPlaying(false);
      setFailed(true);
    }
  }

  return <div>
    <button type="button" onClick={toggle} className="inline-flex min-h-12 items-center justify-center gap-3 rounded-2xl bg-sky-100 px-6 py-3 text-lg font-bold text-sky-950 hover:bg-white">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {playing ? <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" /> :
          <path d="M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14" />}
      </svg>
      {t(playing ? "stopListening" : "listen")}
    </button>
    {failed && <p role="status" className="mt-2 text-base text-amber-100">{t("speechUnavailable")}</p>}
  </div>;
}
