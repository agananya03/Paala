import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { LanguageProvider } from "../lib/i18n";
import AccountGate from "../components/AccountGate";

vi.mock("next/navigation", () => ({ usePathname: () => "/replay" }));
vi.mock("../lib/session", () => ({
  configured: false,
  demoNoAuth: false,
  apiBase: "https://api.example.test",
  accessToken: async () => null,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("the replay page opens without an account", () => {
  render(<LanguageProvider initialLang="en">
    <AccountGate><div>replay page</div></AccountGate>
  </LanguageProvider>);
  expect(screen.getByText("replay page")).toBeInTheDocument();
  expect(screen.queryByText(/account service is not configured/i)).toBeNull();
});

test("a demo replay sends only the night, with no sign-in token", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "");
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ runId: "r_abc", status: "SUCCEEDED" }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  const { createDemoReplay } = await import("../lib/api");
  const accepted = await createDemoReplay({
    night: "2026-01-25", lat: 27.99, lon: 74.95, crop: "mustard", sowingDate: "2025-11-05",
    powerWindow: { start: "18:00", end: "23:00" },
  });
  expect(accepted).toEqual({ runId: "r_abc", status: "SUCCEEDED" });
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://api.example.test/public/replay");
  expect(JSON.parse(String(init.body))).toEqual({ night: "2026-01-25" });
  expect(init.headers).not.toHaveProperty("Authorization");
});
