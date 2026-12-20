import { afterEach, beforeEach, expect, test, vi } from "vitest";
import sample from "../mocks/model-output-live.json";
import type { ModelOutput } from "../lib/types";
import { forgetForecast, saveForecast, savedForecast } from "../lib/savedForecast";

const forecast = { ...sample, fieldId: "f_demo", stale: false, night: "2026-12-19",
  issuedAt: "2026-12-19T20:00:00+05:30" } as unknown as ModelOutput;
const read = () => savedForecast("alice", "f_demo");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(forecast.issuedAt));
  saveForecast("alice", "f_demo", forecast);
});
afterEach(() => {
  forgetForecast();
  vi.useRealTimers();
});

test("only the same account and field can recover a minimal summary", () => {
  expect(read()).toEqual({ fieldId: "f_demo", night: forecast.night, issuedAt: forecast.issuedAt,
    chance: forecast.summary.pFrostNight, low: forecast.summary.minCanopy });
  expect(savedForecast("bob", "f_demo")).toBeNull();
  expect(savedForecast("alice", "f_other")).toBeNull();
  expect(savedForecast("", "f_demo")).toBeNull();
  forgetForecast();
  expect(read()).toBeNull();
});

test("saved data expires after six hours or noon IST, whichever comes first", () => {
  vi.advanceTimersByTime(6 * 3600000);
  expect(read()).not.toBeNull();
  vi.advanceTimersByTime(1);
  expect(read()).toBeNull();
  const issuedAt = "2026-12-20T11:00:00+05:30";
  vi.setSystemTime(new Date(issuedAt));
  saveForecast("alice", "f_demo", { ...forecast, issuedAt });
  expect(read()).not.toBeNull();
  vi.advanceTimersByTime(3600000);
  expect(read()).toBeNull();
});

test("pending, stale, invalid and replay outputs invalidate the previous copy", () => {
  for (const value of [null, { ...forecast, stale: true }, { ...forecast, mode: "replay" as const },
    { ...forecast, issuedAt: "invalid" }, { ...forecast, fieldId: "f_other" }]) {
    saveForecast("alice", "f_demo", forecast);
    saveForecast("alice", "f_demo", value);
    expect(read()).toBeNull();
  }
});
