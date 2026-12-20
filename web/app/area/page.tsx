"use client";

import dynamic from "next/dynamic";
import { LocalWeather, useLocalWeather } from "../../components/LocalWeather";
import { TRACK_RECORD } from "../../lib/trackRecord";
import { useLanguage } from "../../lib/i18n";

const AreaMap = dynamic(() => import("../../components/AreaMap"), { ssr: false });
const cutoff = TRACK_RECORD.eventC;

export default function AreaPage() {
  const { lang, t } = useLanguage();
  const hi = lang === "hi";
  const weather = useLocalWeather();
  const { center, grid, night, pick, error, outside } = weather;
  return (
    <section className="area-page space-y-5">
      <span className="folio">{hi ? "मौसम का नक्शा" : "Weather map"}</span>
      <h1>{hi ? "अपने गाँव के पास का मौसम" : "Weather near your village"}</h1>
      <p>{hi ? "नक्शे पर गाँव के पास दबाएँ। बीच का बिंदु आपकी चुनी जगह के सबसे करीब है।" :
        "Tap near your village. The centre dot shows the closest forecast point."}</p>
      <div className="weather-desk map-desk">
        <div className="map-frame">
          <AreaMap key={`${center.lat}-${center.lon}`} center={center} pick={pick} points={grid} cutoff={cutoff} />
          <div className="map-key">
            <span><i />{cutoff} °C {hi ? "या कम" : "or colder"}</span>
            <span><i />{hi ? `${cutoff} °C से ऊपर` : `Above ${cutoff} °C`}</span>
            <span>— {hi ? "जानकारी नहीं" : "Unavailable"}</span>
          </div>
          {outside && <p role="alert">{hi ? "भारत में कोई जगह चुनें।" : "Please choose a location in India."}</p>}
        </div>
        <LocalWeather weather={weather} />
      </div>
      {grid.length > 0 && <details className="learn-row">
        <summary>{hi ? "आसपास की सभी नौ जगहें" : "Compare all nine nearby points"}</summary>
        <p>{hi ? "शाम 6 से सुबह 9 बजे तक ज़मीन से दो मीटर ऊपर हवा का सबसे कम तापमान।" : "Lowest temperature at two metres above ground, 6 PM to 9 AM IST."}</p>
        <ul className="grid gap-2 sm:grid-cols-3">
          {grid.map(p => <li className="rounded-xl bg-black/30 p-3" key={`${p.lat},${p.lon}`}>
            {p.lat}° N · {p.lon}° E · <strong>{p.low === null ? "—" : p.low + " °C"}</strong>
          </li>)}
        </ul>
      </details>}
      {grid[4]?.low != null && !error && (
        <a className="farm-primary" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent([
          `Paala · ${night} · ${grid[4].lat}° N, ${grid[4].lon}° E`,
          hi ? `रात का अनुमानित न्यूनतम तापमान ${grid[4].low} °C।` : `Forecast overnight low ${grid[4].low} °C.`,
          hi ? "यह इलाके का अनुमान है। अपने खेत की सलाह अलग से देखें।" : "Regional estimate. Check your field forecast separately.",
          "Open-Meteo",
        ].join("\n"))}`}>
          {hi ? "WhatsApp पर इलाके का मौसम साझा करें" : "Share area forecast on WhatsApp"} ↗
        </a>
      )}
      <p>{hi ? "लगभग 10 किमी की दूरी पर चुने बिंदु। मौसम का स्रोत " : "Sample points roughly 10 km apart. Weather by "}
        <a className="underline" href="https://open-meteo.com/">Open-Meteo</a>
      </p>
    </section>
  );
}
