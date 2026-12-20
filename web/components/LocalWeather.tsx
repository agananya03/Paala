"use client";

import { useEffect, useState } from "react";
import { areaForecast, areaGrid, type Point } from "../lib/area";
import { useLanguage } from "../lib/i18n";
import { TRACK_RECORD } from "../lib/trackRecord";
import { spokenTime } from "../lib/nightTime";
import Icon from "./Icon";
import ListenButton from "./ListenButton";

const sites = TRACK_RECORD.perStation;
const names: Record<string, string> = {
  Agra: "आगरा", Ajmer: "अजमेर", Aligarh: "अलीगढ़", Alwar: "अलवर", Bhilwara: "भीलवाड़ा",
  Bikaner: "बीकानेर", Churu: "चूरू", Datia: "दतिया", Ganganagar: "गंगानगर", Gwalior: "ग्वालियर",
  Hisar: "हिसार", Jaipur: "जयपुर", Jodhpur: "जोधपुर", Karnal: "करनाल", Kota: "कोटा",
  Ludhiana: "लुधियाना", Patiala: "पटियाला", Phalodi: "फलोदी", Pilani: "पिलानी", Rohtak: "रोहतक", Sikar: "सीकर",
};
const defaultCity = sites.find(s => s.station === "Sikar") ?? sites[0];
const key = "paala.nearbyCity";

export function useLocalWeather() {
  const [center, setCenter] = useState<Point | null>(null);
  const [result, setResult] = useState<{ center: Point; grid: Awaited<ReturnType<typeof areaForecast>>; night: string }>();
  const [error, setError] = useState(false);
  const [outside, setOutside] = useState(false);
  useEffect(() => {
    let city: string | null = null;
    try { city = localStorage.getItem(key); } catch { /* optional */ }
    setCenter(sites.find(s => s.station === city) ?? defaultCity);
  }, []);

  function choose(index: number) {
    const site = sites[index];
    if (!site) return;
    setOutside(false);
    setCenter(site);
    try { localStorage.setItem(key, site.station); } catch { /* optional */ }
  }

  function pick(point: Point) {
    const rounded = areaGrid(point)[4];
    const invalid = rounded.lat < 7 || rounded.lat > 37 || rounded.lon < 68 || rounded.lon > 98;
    setOutside(invalid);
    if (!invalid) setCenter(rounded);
  }

  useEffect(() => {
    if (!center) return;
    const controller = new AbortController();
    const date = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    setError(false);
    const timeout = setTimeout(() => { controller.abort(); setError(true); }, 20000);
    areaForecast(center, date, controller.signal).then(grid => {
      if (!controller.signal.aborted) setResult({ center, grid, night: date });
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    }).finally(() => clearTimeout(timeout));
    const refresh = setTimeout(() => setCenter({ ...center }), 30 * 60000);
    return () => { clearTimeout(refresh); clearTimeout(timeout); controller.abort(); };
  }, [center]);

  const current = center && result?.center === center ? result : undefined;
  return { center: center ?? defaultCity, grid: current?.grid ?? [], night: current?.night ?? "",
    choose, pick, outside, error, retry: () => setCenter({ ...(center ?? defaultCity) }) };
}

function TemperatureTrace({ readings, time, hi }: {
  readings: number[];
  time: (hour: number) => string;
  hi: boolean;
}) {
  const low = Math.min(...readings);
  const range = Math.max(3, Math.max(...readings) - low);
  const y = (i: number) => 69 - (readings[i] - low) * 52 / range;
  const x = (i: number) => 50 + i * 40;
  const line = readings.map((_, i) => `${x(i)},${y(i)}`).join(" ");
  return (
    <div className="temperature-trace">
      <p className="trace-title">{hi ? "शाम से सुबह तक" : "From dusk to dawn"}</p>
      <svg viewBox="0 0 700 82" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="night-fill" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".25" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon fill="url(#night-fill)" points={`50,82 ${line} 650,82`} />
        <polyline fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" points={line} />
      </svg>
      <ol aria-label={hi ? "रात का तापमान" : "Overnight temperatures"}>
        {[0, 3, 6, 9, 12, 15].map(i => (
          <li key={i}>
            <i aria-hidden="true" style={{ left: x(i) / 7 + "%", top: y(i) / 82 * 100 + "%" }} />
            <div style={{ left: x(i) / 7 + "%" }}>
              <b>{readings[i].toFixed(1)}°</b>
              <span>{hi ? time(i).replace(/ बजे$/, "") : time(i)}</span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function LocalWeather({ weather, featured = false }: {
  weather: ReturnType<typeof useLocalWeather>;
  featured?: boolean;
}) {
  const { lang } = useLanguage();
  const hi = lang === "hi";
  const { center, grid, night, choose, error, retry } = weather;
  const index = sites.findIndex(s => s.lat === center.lat && s.lon === center.lon);
  const place = (station: string) => hi ? names[station] ?? station : station;
  const city = index < 0 ? (hi ? "चुनी हुई जगह" : "Selected spot") : place(sites[index].station);
  const { low, readings } = grid[4] ?? {};
  const time = (i: number) => spokenTime(night + "T" + String((18 + i) % 24).padStart(2, "0") + ":00", lang);
  const day = (offset: number) => new Date(Date.parse(night + "T12:00Z") + offset * 86400000)
    .toLocaleDateString(hi ? "hi-IN" : "en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const note = hi ? "यह हवा का तापमान है। फसल के पास और ठंड हो सकती है।" :
    "This is the air temperature. It can be colder near your crop.";
  return (
    <div className="local-weather">
      <label className="place-selector">
        <span className={featured ? "sr-only" : undefined}>{hi ? "पास का शहर चुनें" : "Choose a nearby city"}</span>
        <span className="place-name">{featured && <><Icon name="pin" /><b aria-hidden="true">{city}</b></>}
        <select value={index} onChange={e => choose(Number(e.target.value))}>
          {index < 0 && <option disabled value="-1">{city}</option>}
          {sites.map((s, i) => <option key={s.station} value={i}>{place(s.station)}</option>)}
        </select>
        {featured && <Icon name="down" />}
        </span>
      </label>
      {error || (grid.length > 0 && low == null) ? (
        <div role="alert"><p>{hi ? "मौसम की जानकारी नहीं मिली।" : "Weather unavailable."}</p>
          <button className="glass-button mt-3" onClick={retry}>{hi ? "फिर कोशिश करें" : "Try again"}</button>
        </div>
      ) : low == null || !readings ? (
        <p role="status">{hi ? "मौसम देख रहे हैं…" : "Checking the forecast…"}</p>
      ) : (
        <>
          <div className="local-low" aria-live="polite">
            <strong>{low.toFixed(1)}°</strong>
            <div><b>{hi ? "आज रात सबसे कम" : "Tonight’s low"}</b>
              <p>{time(readings.indexOf(low))} · {day(readings.indexOf(low) < 6 ? 0 : 1)}</p>
            </div>
          </div>
          {featured ? <TemperatureTrace readings={readings} time={time} hi={hi} /> :
          <ol className="local-hours" aria-label={hi ? "हवा का तापमान" : "Air temperature"}>
            {[0, 3, 6, 9, 12].map(i => <li key={i}>
              <span>{time(i)}</span><b>{readings[i].toFixed(1)}°</b>
            </li>)}
          </ol>}
          <p className="air-note">{note}</p>
          <ListenButton text={hi ? `${city} में आज रात ${time(readings.indexOf(low))} सबसे कम तापमान ${low} डिग्री सेल्सियस रह सकता है। ${note}` :
            `${city}. Tonight’s low is ${low} degrees Celsius at ${time(readings.indexOf(low))}. ${note}`} />
        </>
      )}
    </div>
  );
}
