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
import { chartTheme as c } from "../lib/chartTheme";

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
          <CartesianGrid strokeDasharray="3 3" stroke={c.grid} />
          <XAxis dataKey="time" tick={c.axis.tick} stroke={c.axis.stroke} interval="preserveStartEnd" />
          <YAxis yAxisId="temp" tick={c.axis.tick} stroke={c.axis.stroke} unit="°C" domain={["auto", "auto"]} />
          <YAxis yAxisId="prob" orientation="right" tick={c.axis.tick} stroke={c.axis.stroke} unit="%" domain={[0, 100]} />
          <Tooltip
            contentStyle={c.tooltip.contentStyle}
            labelStyle={c.tooltip.labelStyle}
            cursor={c.tooltip.cursor}
            formatter={(value: unknown, name: unknown) => {
              const label = String(name);
              if (label === t("frostProb")) return [`${value}%`, label];
              return [`${value}°C`, label];
            }}
          />
          <Legend wrapperStyle={c.legend} />
          <ReferenceLine yAxisId="temp" y={0} stroke={c.freezing} strokeDasharray="4 4" label={{ value: t("freezingLine"), ...c.refLabel, position: "insideTopLeft" }} />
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
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="t2m"
            name={t("airTemp")}
            stroke={c.air}
            strokeWidth={2}
            dot={false}
            connectNulls={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="tCanopy"
            name={t("canopyTemp")}
            stroke={c.canopy}
            strokeWidth={2.5}
            dot={false}
            connectNulls={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
