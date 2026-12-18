"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { HourlyPoint, ModelOutput } from "../lib/types";
import { useLanguage } from "../lib/i18n";

interface ChartRow {
  time: string;
  t2m: number | null;
  tCanopy: number | null;
  frostPct: number | null;
}

function chartRows(hourly: HourlyPoint[]): ChartRow[] {
  return hourly.map((h) => ({
    time: h.time.slice(11, 16),
    t2m: h.t2m,
    tCanopy: h.tCanopy,
    frostPct: h.pFrost === null ? null : Math.round(h.pFrost * 100),
  }));
}

export default function CanopyChart({ output }: { output: ModelOutput }) {
  const { t } = useLanguage();
  const data = chartRows(output.hourly);
  return (
    <div className="h-72 w-full" role="img" aria-label={t("chartTitle")}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
          <XAxis dataKey="time" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
          <YAxis yAxisId="temp" tick={{ fontSize: 11 }} unit="°C" domain={["auto", "auto"]} />
          <YAxis yAxisId="prob" orientation="right" tick={{ fontSize: 11 }} unit="%" domain={[0, 100]} />
          <Tooltip
            formatter={(value: unknown, name: unknown) => {
              const label = String(name);
              if (label === t("frostProb")) return [`${value}%`, label];
              return [`${value}°C`, label];
            }}
          />
          <Legend />
          <ReferenceLine yAxisId="temp" y={0} stroke="#1d4ed8" strokeDasharray="4 4" label={t("freezingLine")} />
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
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="t2m"
            name={t("airTemp")}
            stroke="#475569"
            strokeWidth={2}
            dot={false}
            connectNulls={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="tCanopy"
            name={t("canopyTemp")}
            stroke="#047857"
            strokeWidth={2.5}
            dot={false}
            connectNulls={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
