import { afterEach, describe, expect, test, vi } from "vitest";
import { createField, createReplay, getField, getHealth, getRun, getTonight, scheduleExpiry } from "../lib/api";

describe("mock API layer", () => {
  const original = process.env.NEXT_PUBLIC_USE_MOCKS;

  afterEach(() => {
    vi.useRealTimers();
    process.env.NEXT_PUBLIC_USE_MOCKS = original;
  });

  test("open pages retire live advice at noon IST even when issued less than six hours ago", async () => {
    process.env.NEXT_PUBLIC_USE_MOCKS = "1";
    const sample = await getTonight("f_demo");
    process.env.NEXT_PUBLIC_USE_MOCKS = "0";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T11:59:59+05:30"));
    const expire = vi.fn();
    scheduleExpiry({ ...sample!, night: "2026-12-17", issuedAt: "2026-12-18T10:00:00+05:30" }, expire);
    vi.advanceTimersByTime(999);
    expect(expire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expire).toHaveBeenCalledOnce();
  });

  test("mock mode creates a field and returns Telegram link", async () => {
    process.env.NEXT_PUBLIC_USE_MOCKS = "1";
    const result = await createField({
      name: "Field",
      lat: 27.99,
      lon: 74.95,
      crop: "mustard",
      sowingDate: "2025-11-05",
      powerWindow: { start: "18:00", end: "23:00" },
      lang: "hi",
    });
    expect(result.fieldId).toMatch(/^f_/);
    expect(result.telegramLink).toContain(`start=${result.fieldId}`);
  });

  test("mock mode returns field and live tonight fixture", async () => {
    process.env.NEXT_PUBLIC_USE_MOCKS = "1";
    const field = await getField("f_7Kx2ab");
    expect(field.telegramLinked).toBe(true);
    const tonight = await getTonight("f_7Kx2ab");
    expect(tonight?.summary.level).toBe("HIGH");
    expect(await getTonight("f_pending")).toBeNull();
  });

  test("mock replay transitions RUNNING to SUCCEEDED with observed data", async () => {
    process.env.NEXT_PUBLIC_USE_MOCKS = "1";
    const accepted = await createReplay({ night: "2026-01-25", lat: 27.99, lon: 74.95, crop: "mustard", sowingDate: "2025-11-05", powerWindow: { start: "18:00", end: "23:00" } });
    const first = await getRun(accepted.runId);
    expect(first.status).toBe("RUNNING");
    const second = await getRun(accepted.runId);
    expect(second.status).toBe("SUCCEEDED");
    expect(second.output?.night).toBe("2026-01-25");
    expect(second.observed).toEqual({ minT2m: 4.9, source: "ERA5" });
  });

  test("mock health returns ok", async () => {
    process.env.NEXT_PUBLIC_USE_MOCKS = "1";
    const health = await getHealth();
    expect(health.ok).toBe(true);
  });
});
