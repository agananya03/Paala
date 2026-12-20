import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FieldPage from "../app/field/[id]/page";
import { LanguageProvider } from "../lib/i18n";
import { forgetForecast } from "../lib/savedForecast";
import sample from "../mocks/model-output-live.json";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "f_demo" }) }));
vi.mock("../lib/session", () => ({
  apiBase: "https://example.test", accessToken: async () => "test-token",
  forecastOwner: async () => "alice",
}));
vi.mock("../components/TonightView", () => ({ default: () => <p>Live advice</p> }));

afterEach(() => {
  forgetForecast();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("disconnect hides instructions and reconnect rechecks access before showing advice", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "0");
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-19T20:05:00+05:30"));
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ fieldId: "f_demo", name: "Demo" }))
    .mockResolvedValueOnce(Response.json({ ...sample, fieldId: "f_demo", night: "2026-12-19",
      issuedAt: "2026-12-19T20:00:00+05:30", stale: false }))
    .mockResolvedValueOnce(Response.json({ error: { code: "unauthorized" } }, { status: 401 }));
  vi.stubGlobal("fetch", fetch);
  render(<LanguageProvider initialLang="en"><FieldPage /></LanguageProvider>);
  expect(await screen.findByText("Live advice")).toBeInTheDocument();
  online.mockReturnValue(false);
  fireEvent(window, new Event("offline"));
  expect(await screen.findByText(/Saved forecast/)).toBeInTheDocument();
  expect(screen.queryByText("Live advice")).toBeNull();
  online.mockReturnValue(true);
  fireEvent(window, new Event("online"));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByText(/Saved forecast/)).toBeNull();
  expect(screen.queryByText("Live advice")).toBeNull();
});
