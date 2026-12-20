// Shared Recharts colours for charts on themed cards (matches the intro HUD palette).
export const chartTheme = {
  grid: "rgba(var(--chart-ink),0.08)",
  axis: { stroke: "rgba(var(--chart-ink),0.2)", tick: { fontSize: 11, fill: "rgba(var(--chart-ink),0.6)" } },
  air: "var(--chart-air, #52635e)",
  canopy: "var(--chart-crop, #a36107)",
  frost: "var(--chart-ice, #147496)",
  freezing: "var(--chart-ice, #147496)",
  observed: "var(--chart-observed, #b83850)",
  band: "var(--chart-ice, #147496)",
  tooltip: {
    contentStyle: {
      background: "var(--farm-panel, #fffef6)",
      border: "1px solid rgba(var(--chart-ink),0.15)",
      borderRadius: 12,
      color: "var(--farm-ink, #173e32)",
    },
    labelStyle: { color: "rgba(var(--chart-ink),0.7)", fontFamily: "ui-monospace, monospace" },
    cursor: { stroke: "rgba(20,116,150,0.4)" },
  },
  legend: { color: "rgba(var(--chart-ink),0.8)", fontSize: 13 },
  refLabel: { fill: "rgba(var(--chart-ink),0.75)", fontSize: 11 },
} as const;
