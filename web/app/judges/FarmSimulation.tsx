"use client";

import { useState } from "react";
import ListenButton from "../../components/ListenButton";
import { TRACK_RECORD } from "../../lib/trackRecord";
import cases from "../../lib/judgeScenarios.json";
import styles from "./simulation.module.css";

const farms = [...new Set(cases.map(row => row.farm))];
const skies = [...new Set(cases.map(row => row.weather))];
const descriptions: Record<string, string> = {
  "Recorded forecast": "Original hourly weather from the January archive.",
  "Colder air": "Air temperature and dew point fall by 2 °C. Soil temperature stays fixed.",
  Overcast: "Cloud cover and low cloud are set to 100%. Clouds slow overnight heat loss.",
  Breezy: "Wind is set to 6 m/s. Mixing can reduce cooling near the crop.",
};
const percent = (v: number) => Math.round(v * 100) + "%";
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function Choices({ label, options, value, select }: {
  label: string; options: string[]; value: string; select: (v: string) => void;
}) {
  return <fieldset className={styles.options}>
    <legend>{label}</legend>
    {options.map(v => <button key={v} type="button" aria-pressed={v === value} onClick={() => select(v)}>{v}</button>)}
  </fieldset>;
}

function Comparison({ air, crop }: { air: number[]; crop: number[] }) {
  const points = (values: number[]) => values.map((v, i) => [i * 600 / (values.length - 1), 140 - v * 11].join(",")).join(" ");
  return <figure className={styles.plot}>
    <figcaption>
      <span>Air at 2 m · dashed <b>{Math.min(...air)} °C</b></span>
      <span>Crop · solid <b>{Math.min(...crop)} °C</b></span>
    </figcaption>
    <svg viewBox="0 0 600 174" preserveAspectRatio="none" role="img" aria-label="Hourly air and estimated crop temperature. The dotted line marks zero degrees Celsius.">
      <line x2="600" y1="140" y2="140" stroke="#ffffff80" strokeDasharray="4 6" />
      <polyline points={points(air)} stroke="#a3dbff" strokeDasharray="9 6" />
      <polyline points={points(crop)} stroke="#d4ff75" />
    </svg>
    <div><span>6 PM</span><span>11 PM</span><span>4 AM</span><span>9 AM</span></div>
    <small>Overnight lows · Dotted line marks 0 °C · IST</small>
  </figure>;
}

function Impact() {
  const [values, setValues] = useState(["60000", "10", "500"]);
  const [value, loss, cost] = values.map(Number);
  const valid = values.every((v, i) => v !== "" && Number.isFinite(+v) && +v >= 0 && +v <= (i === 1 ? 100 : 100000000));
  return <details className={styles.impact}>
    <summary>What could one night cost the farmer?</summary>
    <p>Enter assumptions for this whole field. These example amounts are independent of the weather model.</p>
    <div>
      {["Crop value (₹)", "Loss if damaged (%)", "Protection cost (₹)"].map((label, i) =>
        <label key={label}>{label}
          <input type="number" min="0" step="any" max={i === 1 ? 100 : 100000000} value={values[i]}
            onChange={e => setValues(values.map((v, j) => i === j ? e.target.value : v))} />
        </label>)}
    </div>
    <p aria-live="polite">{valid
      ? <>Potential loss <strong>{currency.format(value * loss / 100)}</strong>. Protection would need to prevent <strong>{currency.format(cost)}</strong> in damage to break even.</>
      : "Use amounts from ₹0 to ₹10 crore and a loss from 0 to 100%."}</p>
    <small>Frost probability does not predict the percentage of crop lost or the effectiveness of irrigation.</small>
  </details>;
}

export default function FarmSimulation() {
  const [farm, setFarm] = useState(farms[0]);
  const [weather, setWeather] = useState(skies[0]);
  const row = cases.find(item => item.farm === farm && item.weather === weather)!;
  const decision = row.action === "IRRIGATE_LIGHT_POWER_CONFLICT"
    ? `Power starts too late for the ${row.deadline} deadline.`
    : row.action === "IRRIGATE_LIGHT" ? `Start light irrigation before ${row.deadline} IST.`
    : row.action === "WATCH" ? "Watch for updates. No irrigation alert." : "No frost alert for this scenario.";
  return <section id="simulate" className={styles.demo} aria-labelledby="simulate-title">
    <p className={styles.kicker}>Guest simulation · Fatehpur · 24–25 January 2026</p>
    <h2 id="simulate-title">Would this field need a warning?</h2>
    <p>Try a mustard field, then change the night. See precomputed results from Paala’s Python model. No sign-in required. This demo sends no alerts.</p>
    <Choices label="1 · Choose a farm setup" options={farms} value={farm} select={setFarm} />
    <p>Mustard · {row.stage} · Sown {row.sowing} · Pump power {row.power} IST</p>
    <Choices label="2 · Change the weather" options={skies} value={weather} select={setWeather} />
    <p>{descriptions[weather]}</p>
    <div className={styles.result}>
      <Comparison air={row.air} crop={row.crop} />
      <div aria-live="polite">
        <strong className={styles.chance}>{percent(row.probability)}</strong> chance of frost
        <h3>{decision}</h3>
        <p>Crop stage weight {row.weight} × frost probability gives a {percent(row.risk)} risk score. Paala warns at {percent(TRACK_RECORD.threshold)}.</p>
      </div>
    </div>
    {row.message && <div className={styles.preview}>
      <h3>3 · Preview the Hindi warning</h3>
      <p>Device speech · Historical simulation only</p>
      <ListenButton text={"यह सिर्फ़ एक उदाहरण है। " + row.message} voiceLang="hi" />
      <details><summary>Read the Hindi message</summary><p lang="hi">{row.message}</p></details>
    </div>}
    <Impact />
  </section>;
}
