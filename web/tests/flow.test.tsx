import { beforeEach, describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "../lib/i18n";
import HistoryList from "../components/HistoryList";
import { normalisePhone } from "../components/FieldSettings";
import { forgetField, loadMyFields, rememberField } from "../lib/myFields";
import { daysBetween, nightPosition } from "../lib/nightTime";
import type { HistoryNight } from "../lib/types";

const night = (o: Partial<HistoryNight>): HistoryNight => ({
  night: "2026-12-15", level: "HIGH", pFrostNight: 0.64, minCanopy: -0.6, coldestHour: "2026-12-16T05:00",
  actionType: "IRRIGATE_LIGHT", latestStart: "2026-12-15T22:00", checkin: null, outcome: "no_reply", ...o,
});

describe("night timeline maths", () => {
  test("18:00 is 0, 09:00 next morning is 1, past midnight lands in between", () => {
    expect(nightPosition("2026-12-17", "2026-12-17T18:00")).toBe(0);
    expect(nightPosition("2026-12-17", "2026-12-18T09:00")).toBe(1);
    expect(nightPosition("2026-12-17", "2026-12-18T00:00")).toBeCloseTo(6 / 15);
    expect(nightPosition("2026-12-17", "2026-12-17T12:00")).toBe(0); // clamped
    expect(nightPosition("2026-12-17", null)).toBeNull();
    expect(daysBetween("2025-11-05", "2025-12-27")).toBe(52);
  });
});

describe("phone numbers", () => {
  test("common ways of writing an Indian mobile number become +91XXXXXXXXXX", () => {
    for (const raw of ["98765 43210", "+91 98765-43210", "09876543210", "919876543210", "+919876543210"]) {
      expect(normalisePhone(raw), raw).toBe("+919876543210");
    }
    for (const bad of ["12345", "+1 202 555 0100", "5876543210", ""]) expect(normalisePhone(bad), bad).toBeNull();
  });
});

describe("fields remembered on this phone", () => {
  beforeEach(() => window.localStorage.clear());
  test("newest first, no duplicates, forget removes", () => {
    rememberField("f_aaaa11", "North");
    rememberField("f_bbbb22", "South");
    rememberField("f_aaaa11", "North plot");
    expect(loadMyFields().map((f) => [f.fieldId, f.name])).toEqual([["f_aaaa11", "North plot"], ["f_bbbb22", "South"]]);
    expect(forgetField("f_aaaa11").map((f) => f.fieldId)).toEqual(["f_bbbb22"]);
  });
  test("broken storage gives an empty list instead of crashing", () => {
    window.localStorage.setItem("paala.myFields", "{not json");
    expect(loadMyFields()).toEqual([]);
  });
});

describe("HistoryList", () => {
  test("shows hits, misses and false alarms plainly, with the morning reply", () => {
    render(
      <LanguageProvider initialLang="en">
        <HistoryList
          nights={[
            night({ night: "2026-12-16", outcome: "caught", checkin: { frost: "yes", action: "nothing", damage: "mild", photos: 1 } }),
            night({ night: "2026-12-15", level: "LOW", outcome: "missed", checkin: { frost: "yes", photos: 0 } }),
            night({ night: "2026-12-14", level: "MEDIUM", outcome: "false_alarm", checkin: { frost: "no", action: "nothing", photos: 0 } }),
            night({ night: "2026-12-13" }),
          ]}
        />
      </LanguageProvider>,
    );
    expect(screen.getByText("1 warnings came true · 1 false alarms · 1 missed")).toBeInTheDocument();
    expect(screen.getByText("Warned, frost came")).toBeInTheDocument();
    expect(screen.getByText("Not warned, frost came")).toBeInTheDocument();
    expect(screen.getByText("Warned, no frost came")).toBeInTheDocument();
    expect(screen.getByText("Frost seen · did nothing · some damage · 1 photo(s)")).toBeInTheDocument();
  });

  test("explains when there are no nights yet", () => {
    render(
      <LanguageProvider initialLang="hi">
        <HistoryList nights={[]} />
      </LanguageProvider>,
    );
    expect(screen.getByText(/पाला हर शाम 4:30 बजे/)).toBeInTheDocument();
  });
});
