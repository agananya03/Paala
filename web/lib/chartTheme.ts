// Shared Recharts colours for charts on the night-glass cards (matches the intro HUD palette).
export const chartTheme = {
  grid: "rgba(255,255,255,0.08)",
  axis: { stroke: "rgba(255,255,255,0.2)", tick: { fontSize: 11, fill: "rgba(255,255,255,0.6)" } },
  air: "#94a3b8",
  canopy: "#f2c230",
  frost: "#a8e1ff",
  freezing: "#a8e1ff",
  observed: "#fb7185",
  band: "#a8e1ff",
  tooltip: {
    contentStyle: {
      background: "rgba(8,14,30,0.92)",
      border: "1px solid rgba(255,255,255,0.15)",
      borderRadius: 12,
      color: "#fff",
    },
    labelStyle: { color: "rgba(255,255,255,0.7)", fontFamily: "ui-monospace, monospace" },
    cursor: { stroke: "rgba(168,225,255,0.4)" },
  },
  legend: { color: "rgba(255,255,255,0.8)", fontSize: 13 },
  refLabel: { fill: "rgba(255,255,255,0.75)", fontSize: 11 },
} as const;
