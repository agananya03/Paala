"use client";

import { useState } from "react";
import { TRACK_RECORD as record } from "../lib/trackRecord";

const examples = ["caught", "missed", "false_alarm"].flatMap(outcome =>
  record.nights.filter(n => n.paala === outcome).slice(0, 1));

export default function DecisionLab() {
  const [index, setIndex] = useState(0);
  const [threshold, setThreshold] = useState(record.threshold * 100);
  const night = examples[index];
  if (!night) return null;
  const warns = night.risk >= threshold / 100;
  const cold = night.observedC <= record.eventC;
  return (
    <section className="glass space-y-5 p-6">
      <h2 className="text-2xl font-bold">Would you send the warning?</h2>
      <p>Choose an archived station-night. Each label describes the original decision at {record.threshold * 100}%.</p>
      <div className="flex flex-wrap gap-2">
        {examples.map((entry, i) => (
          <button className="glass-button capitalize aria-pressed:bg-emerald-700" key={entry.paala}
            aria-pressed={i === index} onClick={() => { setIndex(i); setThreshold(record.threshold * 100); }}>
            {entry.paala.replace("_", " ")}
          </button>
        ))}
      </div>
      <h3 className="text-xl font-semibold">{night.station} · {night.night}</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ["Raw forecast", night.appForecastC + " °C"],
          ["Paala risk score", (night.risk * 100).toFixed(1) + "%"],
          ["Station reading", night.observedC + " °C"],
        ].map(([label, value]) => (
          <div className="rounded-2xl bg-black/25 p-4" key={label}>
            {label}<strong className="block text-3xl text-lime-100">{value}</strong>
          </div>
        ))}
      </div>
      <label className="block font-semibold">Try a warning threshold of {threshold}%
        <input type="range" min="1" max="100" value={threshold} onChange={e => setThreshold(Number(e.target.value))}
          className="block h-12 w-full accent-lime-300" />
      </label>
      <p aria-live="polite" className="rounded-xl bg-white/10 p-4">
        <strong>{warns ? "Send a warning." : "No warning."}</strong>{" "}
        {cold ? (warns ? "This catches the cold night." : "This misses the cold night.") :
          (warns ? "This is a false alarm." : "The reading stayed above the cutoff.")}
      </p>
      <p className="text-sm text-white/80">This changes one example only. The backtest below keeps its original threshold.</p>
    </section>
  );
}
