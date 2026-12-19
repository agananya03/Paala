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
import { chartTheme as c } from "../lib/chartTheme";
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
          <CartesianGrid strokeDasharray="3 3" stroke={c.grid} />
          <XAxis dataKey="time" tick={c.axis.tick} stroke={c.axis.stroke} interval="preserveStartEnd" />
          <YAxis yAxisId="temp" tick={c.axis.tick} stroke={c.axis.stroke} unit="°C" domain={["auto", "auto"]} />
          <YAxis yAxisId="prob" orientation="right" tick={c.axis.tick} stroke={c.axis.stroke} unit="%" domain={[0, 100]} />
          <Tooltip contentStyle={c.tooltip.contentStyle} labelStyle={c.tooltip.labelStyle} cursor={c.tooltip.cursor} />
          <Legend wrapperStyle={c.legend} />
          {hasBand && (
            <ReferenceArea
              yAxisId="temp"
              y1={forecastMin! - sigma!}
              y2={forecastMin! + sigma!}
              fill={c.band}
              fillOpacity={0.12}
              label={{ value: t("forecastErrorBand"), ...c.refLabel }}
            />
          )}
          <ReferenceLine yAxisId="temp" y={0} stroke={c.freezing} strokeDasharray="4 4" label={{ value: t("freezingLine"), ...c.refLabel, position: "insideTopLeft" }} />
          {observed && (
            <ReferenceLine
              yAxisId="temp"
              y={observed.minT2m}
              stroke={c.observed}
              strokeDasharray="6 4"
              label={{ value: `${t("observedMin")}: ${observed.minT2m}°C`, ...c.refLabel, fill: c.observed }}
            />
          )}
          <Area
            yAxisId="prob"
            type="monotone"
            dataKey="frostPct"
            name={t("frostProb")}
            stroke={c.frost}
            fill={c.frost}
            fillOpacity={0.16}
            connectNulls={false}
          />
          <Line yAxisId="temp" type="monotone" dataKey="t2m" name={t("airTemp")} stroke={c.air} strokeWidth={2} dot={false} connectNulls={false} />
          <Line yAxisId="temp" type="monotone" dataKey="tCanopy" name={t("canopyTemp")} stroke={c.canopy} strokeWidth={2.5} dot={false} connectNulls={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
