import { describe, expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { chooseIntroMode, introModeOverride, type IntroEnv } from "../lib/introCapability";
import {
  canopyTempAt,
  clockLabel,
  formatCelsius,
  frostAmount,
  introStateAt,
  nightHoursAt,
  INTRO_BEATS,
} from "../lib/introTimeline";
import { LanguageProvider } from "../lib/i18n";
import LandingPage from "../app/page";

const desktop: IntroEnv = { webgl: true, reducedMotion: false, saveData: false, cores: 8, memoryGb: 8, narrow: false };

describe("intro timeline", () => {
  test("clock runs 17:00 → 05:00 across the scroll window", () => {
    expect(clockLabel(nightHoursAt(0))).toBe("17:00");
    expect(clockLabel(nightHoursAt(1))).toBe("05:00");
    expect(clockLabel(5)).toBe("22:00");
  });

  test("canopy follows the mock fixture and is below 0 °C at 4 AM", () => {
    expect(canopyTempAt(1)).toBeCloseTo(6.9);
    expect(canopyTempAt(11)).toBeCloseTo(-0.3);
    expect(canopyTempAt(0.5)).toBeCloseTo(7.45);
    expect(canopyTempAt(99)).toBeCloseTo(-0.9);
  });

  test("formats with a true minus sign", () => {
    expect(formatCelsius(-0.3)).toBe("−0.3 °C");
    expect(formatCelsius(3.62)).toBe("+3.6 °C");
    expect(formatCelsius(0.01)).toBe("0.0 °C");
  });

  test("frost grows as canopy cools and wipe only at the end", () => {
    expect(frostAmount(5)).toBe(0);
    expect(frostAmount(-0.9)).toBe(1);
    expect(introStateAt(0.5).wipe).toBe(0);
    expect(introStateAt(1).wipe).toBe(1);
  });

  test("beats are ordered and do not overlap", () => {
    for (let i = 1; i < INTRO_BEATS.length; i++) {
      expect(INTRO_BEATS[i].from).toBeGreaterThanOrEqual(INTRO_BEATS[i - 1].to);
    }
  });
});

describe("intro device check", () => {
  test("desktop with WebGL gets full 3D", () => {
    expect(chooseIntroMode(desktop)).toBe("3d");
  });
  test("reduced motion, no WebGL or Data Saver get the static poster", () => {
    expect(chooseIntroMode({ ...desktop, reducedMotion: true })).toBe("static");
    expect(chooseIntroMode({ ...desktop, webgl: false })).toBe("static");
    expect(chooseIntroMode({ ...desktop, saveData: true })).toBe("static");
  });
  test("cheap Android phone gets the static poster", () => {
    expect(chooseIntroMode({ ...desktop, narrow: true, cores: 4, memoryGb: 2 })).toBe("static");
  });
  test("capable phone gets lite 3D", () => {
    expect(chooseIntroMode({ ...desktop, narrow: true, cores: 8, memoryGb: 6 })).toBe("lite3d");
  });
  test("URL override", () => {
    expect(introModeOverride("?intro=static")).toBe("static");
    expect(introModeOverride("?intro=nope")).toBeNull();
  });
});

describe("landing page with intro", () => {
  test("a returning visitor can replay the intro", async () => {
    window.sessionStorage.setItem("paala.introSeen", "1");
    try {
      render(<LanguageProvider initialLang="en"><LandingPage /></LanguageProvider>);
      expect(screen.queryByRole("button", { name: /Skip intro/ })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /Watch the field tour/ }));
      expect(await screen.findByRole("button", { name: /Skip intro/ })).toBeInTheDocument();
    } finally {
      window.sessionStorage.removeItem("paala.introSeen");
    }
  });

  test("jsdom (no WebGL) renders the static intro with Skip, then the home content", async () => {
    render(
      <LanguageProvider initialLang="en">
        <LandingPage />
      </LanguageProvider>,
    );

    expect((await screen.findAllByRole("button", { name: /Skip intro/ })).length).toBeGreaterThan(0);
    expect(screen.getByText("Start light irrigation before 10 PM.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("What Paala is not"));
    expect(screen.getByText("Not an official IMD warning.")).toBeInTheDocument();
  });
});
