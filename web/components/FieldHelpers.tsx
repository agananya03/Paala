"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../lib/i18n";
import Icon from "./Icon";

interface Recognition {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  onend: () => void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export default function FieldHelpers({ name, locate }: {
  name: (text: string) => void;
  locate: (lat: number, lon: number) => void;
}) {
  const { lang } = useLanguage();
  const hi = lang === "hi";
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [voice, setVoice] = useState(false);
  const speech = useRef<Recognition | null>(null);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    const w = window as SpeechWindow;
    setVoice(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => { active.current = false; speech.current?.abort(); };
  }, []);

  function position() {
    const fail = () => {
      setBusy("");
      setMessage(hi ? "जगह नहीं मिली। नक्शे पर अपना खेत चुनें।" : "Location unavailable. Tap your field on the map.");
    };
    if (!navigator.geolocation) return fail();
    setMessage("");
    setBusy("gps");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!active.current) return;
      locate(coords.latitude, coords.longitude);
      setBusy("");
      setMessage(hi ? "नक्शे पर जगह जाँच लें।" : "Check the pin before continuing.");
    }, fail, { enableHighAccuracy: true, timeout: 12000 });
  }

  function dictate() {
    const w = window as SpeechWindow;
    const Engine = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Engine) return;
    const fail = () => {
      setMessage(hi ? "आवाज़ नहीं मिली। नाम लिखें।" : "Couldn’t hear you. Type the name instead.");
      setBusy("");
    };
    try {
      const mic = new Engine();
      speech.current = mic;
      mic.lang = hi ? "hi-IN" : "en-IN";
      mic.onresult = event => {
        const text = event.results[0]?.[0]?.transcript?.trim();
        if (active.current && text) name(text);
      };
      mic.onerror = fail;
      mic.onend = () => setBusy("");
      setMessage("");
      setBusy("mic");
      mic.start();
    } catch { fail(); }
  }

  return (
    <div className="my-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="glass-button" onClick={position} disabled={!!busy}>
          {busy === "gps" ? "…" : hi ? "मेरी मौजूदा जगह चुनें" : "Use my location"}
        </button>
        {voice && <button type="button" disabled={!!busy} className="glass-button flex items-center gap-2" onClick={dictate}>
          <Icon name="mic" />{busy === "mic" ? (hi ? "बोलें…" : "Listening…") : (hi ? "खेत का नाम बोलें" : "Say field name")}
        </button>}
      </div>
      <p role="status" className="mt-2 text-sky-100">{message}</p>
    </div>
  );
}
