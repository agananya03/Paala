import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { LanguageProvider } from "../lib/i18n";

let path = "/guide";
let token: string | null = null;
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("../lib/session", () => ({
  configured: true,
  apiBase: "https://api.example.test",
  accessToken: async () => token,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  path = "/guide";
  token = null;
});

const reply = { answer: "Frost is likely (77%).", source: "bedrock", grounding: { tonight: true, demo: true, night: "2026-01-24" },
  guard: { passed: true, numbersFound: ["77"], rejectedReason: null } };

function stubFetch(result = reply) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(result), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

test("off a field page, Ask Paala uses the public route with no sign-in token", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "");
  const fetchMock = stubFetch();
  const { askPaala } = await import("../lib/api");
  await askPaala("Tonight?", "en", [{ role: "user", text: "a" }]);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://api.example.test/public/chat");
  expect(init.headers).not.toHaveProperty("Authorization");
  expect(JSON.parse(String(init.body))).toEqual({ question: "Tonight?", lang: "en", history: [{ role: "user", text: "a" }] });
});

test("on the farmer's own field, Ask Paala uses the signed-in field route", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "");
  token = "jwt";
  const fetchMock = stubFetch({ ...reply, grounding: { ...reply.grounding, demo: false } });
  const { askPaala } = await import("../lib/api");
  await askPaala("Tonight?", "hi", [], "f_7Kx2ab");
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://api.example.test/fields/f_7Kx2ab/chat");
  expect((init.headers as Record<string, string>).Authorization).toBe("Bearer jwt");
});

test("the chat answers a suggested question and marks checked numbers", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "");
  stubFetch();
  const { default: ChatWidget } = await import("../components/ChatWidget");
  render(<LanguageProvider initialLang="en"><ChatWidget /></LanguageProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Ask Paala" }));
  expect(screen.getByText(/24–25 Jan 2026/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Will frost come tonight?" }));
  expect(await screen.findByText("Frost is likely (77%).")).toBeInTheDocument();
  expect(screen.getByText(/Numbers checked against the forecast/)).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a failed request shows a plain error, not a crash", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
  const { default: ChatWidget } = await import("../components/ChatWidget");
  render(<LanguageProvider initialLang="en"><ChatWidget /></LanguageProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Ask Paala" }));
  fireEvent.change(screen.getByLabelText("Type your question…"), { target: { value: "frost?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText(/Could not answer right now/)).toBeInTheDocument();
});

test("an expired session never forwards a field question to the public demo", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "");
  const fetchMock = stubFetch();
  const { askPaala } = await import("../lib/api");
  await expect(askPaala("Tonight?", "en", [], "f_7Kx2ab")).rejects.toMatchObject({ status: 401 });
  expect(fetchMock).not.toHaveBeenCalled();
});

test("long answers fit the history contract and mismatched grounding is rejected", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "");
  const fetchMock = stubFetch({ ...reply, grounding: { ...reply.grounding, demo: false } });
  const { askPaala } = await import("../lib/api");
  await expect(askPaala("Tonight?", "en", [{ role: "assistant", text: "a".repeat(650) }]))
    .rejects.toMatchObject({ code: "invalid_chat" });
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(String(init.body)).history[0].text).toHaveLength(500);
});

test("a promise-returning browser scroll does not break the conversation", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "");
  stubFetch();
  const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  const scroll = vi.fn(async () => {});
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scroll });
  try {
    const { default: ChatWidget } = await import("../components/ChatWidget");
    render(<LanguageProvider initialLang="en"><ChatWidget /></LanguageProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Ask Paala" }));
    fireEvent.click(screen.getByRole("button", { name: "Will frost come tonight?" }));
    expect(await screen.findByText(reply.answer)).toBeInTheDocument();
    expect(scroll).toHaveBeenCalled();
  } finally {
    if (saved) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", saved);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});
