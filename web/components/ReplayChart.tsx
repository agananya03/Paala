"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLanguage } from "../lib/i18n";
import type { HourlyPoint, ModelOutput } from "../lib/types";

interface ReplayChartProps {
  output: ModelOutput;
  observed: { minT2m: number; source: "ERA5" } | null;
}

function toRows(hourly: HourlyPoint[]) {
  return hourly.map((h) => ({
    time: h.time.slice(11, 16),
    t2m: h.t2m,
    tCanopy: h.tCanopy,
    frostPct: h.pFrost === null ? null : Math.round(h.pFrost * 100),
  }));
}

export default function ReplayChart({ output, observed }: ReplayChartProps) {
  const { t } = useLanguage();
  const rows = toRows(output.hourly);
  const temps = output.hourly.map((h) => h.t2m).filter((v): v is number => typeof v === "number");
  const forecastMin = temps.length ? Math.min(...temps) : null;
  const sigma = typeof output.params?.sigma === "number" ? output.params.sigma : null;
  const hasBand = forecastMin !== null && sigma !== null;

  return (
    <div className="h-72 w-full" role="img" aria-label={t("replayResult")}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
          <XAxis dataKey="time" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
          <YAxis yAxisId="temp" tick={{ fontSize: 11 }} unit="°C" domain={["auto", "auto"]} />
          <YAxis yAxisId="prob" orientation="right" tick={{ fontSize: 11 }} unit="%" domain={[0, 100]} />
          <Tooltip />
          <Legend />
          {hasBand && (
            <ReferenceArea
              yAxisId="temp"
              y1={forecastMin! - sigma!}
              y2={forecastMin! + sigma!}
              fill="#93c5fd"
              fillOpacity={0.25}
              label={t("forecastErrorBand")}
            />
          )}
          <ReferenceLine yAxisId="temp" y={0} stroke="#1d4ed8" strokeDasharray="4 4" label={t("freezingLine")} />
          {observed && (
            <ReferenceLine
              yAxisId="temp"
              y={observed.minT2m}
              stroke="#b91c1c"
              strokeDasharray="6 4"
              label={`${t("observedMin")}: ${observed.minT2m}°C`}
            />
          )}
          <Area
            yAxisId="prob"
            type="monotone"
            dataKey="frostPct"
            name={t("frostProb")}
            stroke="#d97706"
            fill="#fde68a"
            fillOpacity={0.35}
            connectNulls={false}
          />
          <Line yAxisId="temp" type="monotone" dataKey="t2m" name={t("airTemp")} stroke="#475569" strokeWidth={2} dot={false} connectNulls={false} />
          <Line yAxisId="temp" type="monotone" dataKey="tCanopy" name={t("canopyTemp")} stroke="#047857" strokeWidth={2.5} dot={false} connectNulls={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
