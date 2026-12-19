import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "../lib/i18n";
import TonightView from "../components/TonightView";
import liveJson from "../mocks/model-output-live.json";
import type { FieldRecord, ModelOutput } from "../lib/types";

const output = liveJson as unknown as ModelOutput;
const field: FieldRecord = {
  fieldId: output.fieldId,
  name: "Rameshwar's field",
  lat: 27.99,
  lon: 74.95,
  crop: "mustard",
  sowingDate: "2025-11-05",
  powerStart: "18:00",
  powerEnd: "23:00",
  lang: "hi",
  createdAt: "2026-12-18T15:30:00+05:30",
  active: true,
  telegramLinked: true,
};

function renderView(lang: "en" | "hi", model: ModelOutput = output) {
  return render(
    <LanguageProvider initialLang={lang}>
      <TonightView field={field} output={model} />
    </LanguageProvider>,
  );
}

describe("TonightView", () => {
  test("renders sample model output in English", () => {
    renderView("en");
    expect(screen.getByText("Rameshwar's field")).toBeInTheDocument();
    expect(screen.getByText("HIGH")).toBeInTheDocument();
    expect(screen.getByText("05:00")).toBeInTheDocument();
    expect(screen.getByText("−0.9 °C")).toBeInTheDocument();
    expect(screen.getByText(/near the crop/)).toBeInTheDocument();
    expect(screen.getByText("77%")).toBeInTheDocument();
    expect(screen.getByText(/Start light irrigation before 22:00/)).toBeInTheDocument();
    expect(screen.getByText("Flowering")).toBeInTheDocument();
  });

  test("renders Hindi labels and action", () => {
    renderView("hi");
    expect(screen.getByText("उच्च")).toBeInTheDocument();
    expect(screen.getByText(/हल्की सिंचाई शुरू करें 22:00/)).toBeInTheDocument();
    expect(screen.getByText("फूल आना")).toBeInTheDocument();
  });

  test("renders stale notice and power conflict wording", () => {
    const conflict: ModelOutput = {
      ...output,
      stale: true,
      action: { ...output.action, type: "IRRIGATE_LIGHT_POWER_CONFLICT" },
      audioUrl: "/demo-alert.mp3",
    };
    renderView("en", conflict);
    expect(screen.getByRole("alert")).toHaveTextContent("Data is old: no advice right now.");
    expect(screen.getByText(/your power window comes too late/)).toBeInTheDocument();
    expect(screen.getByLabelText("Play alert audio")).toBeInTheDocument();
  });

  test("handles null stage gdd and null summary values without crashing", () => {
    const sparse: ModelOutput = {
      ...output,
      stage: { ...output.stage, gdd: null },
      summary: { ...output.summary, minCanopy: null, coldestHour: null, level: "NONE" },
      action: { ...output.action, type: "NONE", latestStart: null },
    };
    renderView("en", sparse);
    expect(screen.getByText("NONE")).toBeInTheDocument();
    expect(screen.getByText("No irrigation action needed tonight.")).toBeInTheDocument();
    expect(screen.getByText(/52 days after sowing/)).toBeInTheDocument();
  });
});

describe("NightReadout thermometer scale", () => {
  test("covers tonight's range and puts 0 °C and the minimum inside the bar", async () => {
    const { thermometerScale } = await import("../components/NightReadout");
    const s = thermometerScale(output.hourly, -0.9);
    expect(s.hi).toBe(10); // warmest canopy in the fixture is 9.5 °C
    expect(s.lo).toBe(-2);
    expect(s.zero).toBeCloseTo(10 / 12);
    expect(s.fill).toBeGreaterThan(s.zero);
    expect(thermometerScale([], null).fill).toBe(0);
  });
});
