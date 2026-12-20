"use client";

import { useEffect, useState } from "react";
import TonightView from "../../components/TonightView";
import { useLanguage } from "../../lib/i18n";
import { scheduleExpiry } from "../../lib/api";
import type { ModelOutput } from "../../lib/types";

export default function Demo() {
  const { lang, t } = useLanguage();
  const [output, setOutput] = useState<ModelOutput | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    setOutput(null);
    const controller = new AbortController();
    fetch("/api/demo", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) setOutput(data);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    if (output) return scheduleExpiry(output, () => setFailed(true));
  }, [output]);
  const hi = lang === "hi";
  const name = hi ? "फतेहपुर" : "Fatehpur";
  return <div className="space-y-4">
    {failed ? <section className="glass-warn space-y-4 p-6" role="alert">
      <p>{hi ? "फतेहपुर के खेत का ताज़ा अनुमान नहीं मिल पाया।" : "We couldn’t get a fresh forecast for Fatehpur."}</p>
      <button className="glass-button" onClick={() => setAttempt(n => n + 1)}>{hi ? "फिर कोशिश करें" : "Try again"}</button>
    </section> : output ? <TonightView field={null} output={output} exampleName={name} /> :
      <div className="glass mx-auto max-w-xl p-6" role="status">
        <h1 className="mb-3 text-2xl font-bold">{name} · {t("mustard")}</h1>
        <p>{hi ? "उदाहरण खेत के लिए मौसम देख रहे हैं…" : "Checking the weather for the example field…"}</p>
      </div>}
  </div>;
}
