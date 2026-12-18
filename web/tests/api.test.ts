import { afterEach, describe, expect, test } from "vitest";
import { createField, createReplay, getField, getHealth, getRun, getTonight } from "../lib/api";

describe("mock API layer", () => {
  const original = process.env.NEXT_PUBLIC_USE_MOCKS;

  afterEach(() => {
    process.env.NEXT_PUBLIC_USE_MOCKS = original;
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
    const startPayload = new URL(result.telegramLink).searchParams.get("start") || "";
    expect(startPayload).toMatch(/^[A-Za-z0-9_-]+_[A-Za-z0-9_-]{32}$/);
    expect(startPayload).not.toBe(result.fieldId);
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
