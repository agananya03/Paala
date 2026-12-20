export interface Point { lat: number; lon: number }

export function areaGrid({ lat, lon }: Point) {
  return Array.from({ length: 9 }, (_, i) => ({
    lat: (Math.round(lat * 10) + Math.floor(i / 3) - 1) / 10,
    lon: (Math.round(lon * 10) + i % 3 - 1) / 10,
  }));
}

export function nightReadings(data: unknown, night: string) {
  const { hourly, hourly_units, utc_offset_seconds } = (data ?? {}) as {
    hourly?: { time?: unknown[]; temperature_2m?: unknown[] };
    hourly_units?: { temperature_2m?: string };
    utc_offset_seconds?: number;
  };
  if (utc_offset_seconds !== 19800 || hourly_units?.temperature_2m !== "°C" ||
      !Array.isArray(hourly?.time) || !Array.isArray(hourly.temperature_2m)) return null;
  const values: number[] = [];
  for (let hour = 0; hour <= 15; hour++) {
    const time = new Date(Date.parse(night + "T18:00Z") + hour * 3600000).toISOString().slice(0, 16);
    const index = hourly.time.indexOf(time);
    const value = hourly.temperature_2m[index];
    if (typeof value !== "number" || !Number.isFinite(value) || value < -90 || value > 65) return null;
    values.push(value);
  }
  return values;
}

export function nightMinimum(data: unknown, night: string) {
  const values = nightReadings(data, night);
  return values ? Math.min(...values) : null;
}

export async function areaForecast(center: Point, night: string, signal: AbortSignal) {
  const points = areaGrid(center);
  const query = new URLSearchParams({
    latitude: points.map(p => p.lat).join(","),
    longitude: points.map(p => p.lon).join(","),
    hourly: "temperature_2m", timezone: "Asia/Kolkata", forecast_days: "2",
  });
  const result = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, {
    signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
  });
  if (!result.ok) throw new Error("Forecast unavailable");
  const rows: unknown = await result.json();
  if (!Array.isArray(rows) || rows.length !== points.length) throw new Error("Incomplete area");
  const grid = points.map((p, i) => {
    const readings = nightReadings(rows[i], night);
    return { ...p, low: readings ? Math.min(...readings) : null, readings };
  });
  if (grid.every(p => p.low === null)) throw new Error("Missing temperatures");
  return grid;
}
