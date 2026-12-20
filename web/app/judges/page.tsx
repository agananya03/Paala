import FarmSimulation from "./FarmSimulation";
import DecisionLab from "../../components/DecisionLab";
import Link from "next/link";
import { TRACK_RECORD as record } from "../../lib/trackRecord";

export const metadata = { title: "Paala · Technical walkthrough" };

const { paala, app } = record;
const percent = (fraction: number) => (fraction * 100).toFixed(1) + "%";

export default function JudgesPage() {
  return (
    <article lang="en" className="technical-brief mx-auto max-w-4xl space-y-6 py-6 leading-relaxed text-white">
      <header className="night-text space-y-3">
        <div className="report-photo plate-mist" aria-hidden="true" />
        <p className="hud-label text-sky-200">Paala / Technical walkthrough</p>
        <h1 className="text-3xl font-bold sm:text-5xl">From a weather forecast to a farmer’s decision</h1>
        <p className="max-w-2xl text-lg">Will frost threaten this crop tonight? If watering could help, can the farmer start while the pump has power?</p>
        <nav aria-label="Walkthrough sections" className="flex flex-wrap gap-2">
          <a className="glass-button" href="#simulate">Try the farm demo</a>
          <a className="glass-button" href="#example">Test past decisions</a>
          <a className="glass-button" href="#results">Check results</a>
          <a className="glass-button" href="#architecture">Explore the architecture</a>
        </nav>
      </header>
      <FarmSimulation />
      <section className="glass space-y-4 p-6">
        <h2 className="text-2xl font-bold">How the warning works</h2>
        <div className="pipeline" aria-label="Weather to alert workflow">
          {["Weather inputs", "Lambda model", "Decision rules", "Farmer alert"].map(step => <span key={step}>{step}</span>)}
        </div>
        <ol className="list-decimal space-y-3 pl-5 marker:text-sky-200">
          <li><strong>Estimate crop temperature.</strong> The Python model uses Open-Meteo weather inputs, including ECMWF forecasts and available GEFS and ICON-EPS ensemble members. It corrects local temperature bias and uses wind, cloud, humidity and soil conditions to estimate cooling near the crop. Ensemble weather forecasts help quantify uncertainty.</li>
          <li><strong>Account for crop stage.</strong> Paala multiplies frost probability by the crop’s vulnerability at its current growth stage. The action threshold is {record.threshold * 100}% on this weighted score.</li>
          <li><strong>Check the clock.</strong> The latest start is four hours before predicted onset or 10 PM, whichever comes first. Paala checks pump power hours and withholds advice on stale forecasts.</li>
        </ol>
        {process.env.NODE_ENV === "development" && <Link href="/demo" className="inline-block rounded-xl bg-sky-100 px-4 py-3 font-bold text-sky-950">Open local field demo →</Link>}
      </section>
      <div id="example"><DecisionLab /></div>
      <section id="results" className="glass space-y-4 p-6">
        <h2 className="text-2xl font-bold">What the backtest found</h2>
        <p>Across {paala.nights.toLocaleString("en-IN")} held-out station-nights at {record.stations} stations over {record.winters.join(" and ")}, {paala.frostNights} nights reached {record.eventC} °C or colder at two metres. This is a proxy for frost. The study did not measure frost on leaves, crop damage or yield saved.</p>
        <div className="flex h-3 overflow-hidden rounded-full bg-amber-300" aria-hidden="true">
          <div className="bg-emerald-300" style={{ width: percent(paala.caught / paala.frostNights) }} />
        </div>
        <p><strong className="text-emerald-200">{paala.caught} caught</strong> · <strong className="text-amber-200">{paala.missed} missed</strong> · {percent(paala.caught / paala.frostNights)} recall. The uncorrected forecast caught {app.caught} at the same temperature cutoff.</p>
        <p>Of {paala.warnings} warnings, {paala.falseAlarms} were false alarms. Precision was {percent(paala.caught / paala.warnings)}. Unnecessary watering is a real cost of catching more cold nights.</p>
        <h3 className="text-lg font-semibold">Cold nights detected</h3>
        {[["Paala", paala.caught], ["Raw forecast", app.caught]].map(([label, count]) => (
          <div key={label}>
            <p>{label} · {count} of {paala.frostNights}</p>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-black/30">
              <div className="h-full rounded-full bg-sky-200" style={{ width: percent(Number(count) / paala.frostNights) }} />
            </div>
          </div>
        ))}
        <h3 className="text-lg font-semibold">Inspect three historical outcomes</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {(["caught", "missed", "false_alarm"] as const).map((outcome) => {
            const night = record.nights.find((entry) => entry.paala === outcome);
            return night && (
              <div key={outcome} className="rounded-xl bg-black/30 p-4">
                <p className="hud-label text-sky-200">{outcome.replace("_", " ")}</p>
                <p className="my-2 font-semibold">{night.station} · {night.night}</p>
                <p>Risk score {percent(night.risk)}</p>
                <p>Raw forecast {night.appForecastC} °C</p>
                <p>Observed {night.observedC} °C</p>
              </div>
            );
          })}
        </div>
        <Link href="/track-record" className="inline-block py-2 font-semibold text-sky-200 underline">Explore the full track record →</Link>
      </section>
      <section id="architecture" className="glass space-y-3 p-6">
        <h2 className="text-2xl font-bold">Where AI fits</h2>
        <p>In the AWS design, Step Functions coordinates Lambda jobs and DynamoDB stores fields and forecasts. Cognito protects field access. The model and decision rules determine the action. Bedrock turns those facts into a message and Polly can read it aloud.</p>
        <p>The public evidence above comes from archived runs. Account access and alert delivery depend on configured services.</p>
        <Link href="/how-it-works" className="inline-block py-2 font-semibold text-sky-200 underline">Explore the model →</Link>
      </section>
    </article>
  );
}
