import { afterEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LanguageProvider } from "../lib/i18n";
import { LocalWeather, useLocalWeather } from "../components/LocalWeather";

function Desk({ featured = false }: { featured?: boolean }) {
  const weather = useLocalWeather();
  return <LanguageProvider initialLang="en"><LocalWeather weather={weather} featured={featured} /></LanguageProvider>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem("paala.nearbyCity");
});

test("a city change updates the forecast and remembers only the chosen city", async () => {
  const response = (low: number) => {
    const date = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const time = Array.from({ length: 48 }, (_, i) =>
      new Date(Date.parse(date + "T00:00Z") + i * 3600000).toISOString().slice(0, 16));
    const temps = time.map((_, i) => i === 28 ? low : 12);
    const point = { hourly: { time, temperature_2m: temps }, hourly_units: { temperature_2m: "°C" }, utc_offset_seconds: 19800 };
    return { ok: true, json: async () => Array(9).fill(point) };
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(response(2)).mockResolvedValueOnce(response(5)));
  render(<Desk featured />);
  expect(await screen.findByText("2.0°")).toBeInTheDocument();
  expect(screen.getByRole("list", { name: "Overnight temperatures" }).children).toHaveLength(6);
  expect(screen.getByText("9 AM")).toBeInTheDocument();
  expect(screen.getByText(/4 AM ·/)).toBeInTheDocument();
  const option = screen.getByRole("option", { name: "Jaipur" }) as HTMLOptionElement;
  fireEvent.change(screen.getByRole("combobox"), { target: { value: option.value } });
  expect(await screen.findByText("5.0°")).toBeInTheDocument();
  expect(screen.queryByText("2.0°")).toBeNull();
  expect(localStorage.getItem("paala.nearbyCity")).toBe("Jaipur");
});

test("unavailable weather offers a retry without a made-up low", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
  render(<Desk />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Weather unavailable");
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(screen.queryByText(/°/)).toBeNull();
});

test("a rejected network request displays the unavailable state", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network error")));

  render(<Desk />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Weather unavailable"
  );

  expect(
    screen.getByRole("button", { name: "Try again" })
  ).toBeInTheDocument();
});

test("retry successfully loads weather after a failed request", async () => {
  const date = new Date(Date.now() + 330 * 60000)
    .toISOString()
    .slice(0, 10);

  const time = Array.from({ length: 48 }, (_, i) =>
    new Date(Date.parse(date + "T00:00Z") + i * 3600000)
      .toISOString()
      .slice(0, 16)
  );

  const point = {
    hourly: {
      time,
      temperature_2m: time.map((_, i) => i === 28 ? 3 : 12),
    },
    hourly_units: { temperature_2m: "°C" },
    utc_offset_seconds: 19800,
  };

  vi.stubGlobal(
    "fetch",
    vi.fn()
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => Array(9).fill(point),
      })
  );

  render(<Desk />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Weather unavailable"
  );

  fireEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByText("3.0°")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("restores the previously selected city from localStorage", async () => {
  localStorage.setItem("paala.nearbyCity", "Jaipur");

  const date = new Date(Date.now() + 330 * 60000)
    .toISOString()
    .slice(0, 10);

  const time = Array.from({ length: 48 }, (_, i) =>
    new Date(Date.parse(date + "T00:00Z") + i * 3600000)
      .toISOString()
      .slice(0, 16)
  );

  const point = {
    hourly: {
      time,
      temperature_2m: time.map((_, i) => i === 28 ? 4 : 12),
    },
    hourly_units: { temperature_2m: "°C" },
    utc_offset_seconds: 19800,
  };

  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: true,
    json: async () => Array(9).fill(point),
  }));

  render(<Desk featured />);

  const citySelect = await screen.findByRole("combobox");
  const jaipur = screen.getByRole("option", { name: "Jaipur" });

  expect(citySelect).toHaveValue(jaipur.getAttribute("value"));
  expect(await screen.findByText("4.0°")).toBeInTheDocument();
});

