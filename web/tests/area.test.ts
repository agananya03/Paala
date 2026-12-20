import { expect, test } from "vitest";
import { areaGrid, nightMinimum } from "../lib/area";

test("map samples rounded locations around the chosen centre", () => {
  const points = areaGrid({ lat: 27.61234, lon: 75.14999 });
  expect(points).toHaveLength(9);
  expect(points[4]).toEqual({ lat: 27.6, lon: 75.1 });
  expect(points[0]).toEqual({ lat: 27.5, lon: 75 });
});

test("regional minimum needs a complete IST night in Celsius", () => {
  const time = Array.from({ length: 48 }, (_, index) =>
    new Date(Date.UTC(2026, 11, 31, index)).toISOString().slice(0, 16));
  const temperature_2m = Array<number | null>(48).fill(7);
  temperature_2m[17] = -9;
  temperature_2m[29] = 0;
  temperature_2m[34] = -2;
  const data = { hourly: { time, temperature_2m }, hourly_units: { temperature_2m: "°C" }, utc_offset_seconds: 19800 };
  expect(nightMinimum(data, "2026-12-31")).toBe(0);
  expect(nightMinimum({ ...data, utc_offset_seconds: 0 }, "2026-12-31")).toBeNull();
  temperature_2m[30] = null;
  expect(nightMinimum(data, "2026-12-31")).toBeNull();
});
