import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next/dynamic", () => ({
  default: () => ({ onPick }: { onPick: (lat: number, lon: number) => void }) =>
    <button type="button" data-testid="map-mock" onClick={() => onPick(27.99, 74.95)}>Pick</button>,
}));

const createFieldMock = vi.fn();
vi.mock("../lib/api", () => ({
  createField: (...args: unknown[]) => createFieldMock(...args),
}));

import SetupForm from "../components/SetupForm";
import { LanguageProvider } from "../lib/i18n";

function next() {
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
}

function toAlerts() {
  fireEvent.click(screen.getByTestId("map-mock"));
  next();
  expect(screen.getByText("Step 2 of 5")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Mustard" }));
  next();
  fireEvent.change(screen.getByLabelText("Sowing date"), { target: { value: "2025-11-05" } });
  next();
  next();
}

describe("SetupForm", () => {
  beforeEach(() => {
    createFieldMock.mockReset();
  });

  afterEach(() => vi.unstubAllGlobals());

  test("device helpers require a tap and keep registration manual", () => {
    const locate = vi.fn(success => success({ coords: { latitude: 27.99, longitude: 74.95 } }));
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: locate } });
    vi.stubGlobal("SpeechRecognition", class {
      onresult!: (e: unknown) => void;
      onend!: () => void;
      start() {
        this.onresult({ results: [[{ transcript: "East plot" }]] });
        this.onend();
      }
      abort() {}
    });
    render(<LanguageProvider initialLang="en"><SetupForm /></LanguageProvider>);
    expect(locate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByLabelText("Latitude")).toHaveValue(27.99);
    fireEvent.click(screen.getByRole("button", { name: "Say field name" }));
    expect(screen.getByLabelText("Field name")).toHaveValue("East plot");
    expect(createFieldMock).not.toHaveBeenCalled();
  });

  test("submits field details and shows Telegram link and QR", async () => {
    createFieldMock.mockResolvedValue({
      fieldId: "f_test01",
      telegramLink: "https://t.me/PaalaAlertBot?start=f_test01",
    });
    render(
      <LanguageProvider initialLang="en">
        <SetupForm />
      </LanguageProvider>,
    );
    expect(screen.getByTestId("map-mock")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Field name"), { target: { value: "My field" } });
    next();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    toAlerts();
    fireEvent.change(screen.getByLabelText("Email (optional)"), { target: { value: "a@b.com" } });
    fireEvent.change(screen.getByLabelText("Phone number for calls"), { target: { value: "98765 43210" } });
    fireEvent.click(screen.getByLabelText(/Call me when frost risk/));
    fireEvent.click(screen.getByRole("button", { name: "Register field" }));
    await waitFor(() => expect(createFieldMock).toHaveBeenCalledTimes(1));
    expect(createFieldMock.mock.calls[0][0]).toMatchObject({
      name: "My field",
      lat: 27.99,
      lon: 74.95,
      crop: "mustard",
      lang: "en",
      email: "a@b.com",
      phone: "+919876543210",
      callOptIn: true,
    });
    expect(await screen.findByText("https://t.me/PaalaAlertBot?start=f_test01")).toBeInTheDocument();
    expect(screen.getByText(/Open tonight's dashboard/)).toBeInTheDocument();
    expect(screen.getByText(/Your field is ready/)).toBeInTheDocument();
    expect(window.localStorage.getItem("paala.myFields")).toBeNull();
  });

  test("Back keeps what was typed, and a bad phone number blocks registration", async () => {
    render(
      <LanguageProvider initialLang="en">
        <SetupForm />
      </LanguageProvider>,
    );
    fireEvent.change(screen.getByLabelText("Field name"), { target: { value: "North plot" } });
    fireEvent.click(screen.getByTestId("map-mock"));
    next();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Field name")).toHaveValue("North plot");
    toAlerts();
    fireEvent.change(screen.getByLabelText("Phone number for calls"), { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Register field" }));
    expect(await screen.findByText(/Enter the number as \+91/)).toBeInTheDocument();
    expect(createFieldMock).not.toHaveBeenCalled();
  });

  test("shows an error when field registration fails", async () => {
    createFieldMock.mockRejectedValue(new Error("fail"));
    render(
      <LanguageProvider initialLang="en">
        <SetupForm />
      </LanguageProvider>,
    );
    fireEvent.change(screen.getByLabelText("Field name"), { target: { value: "South" } });
    toAlerts();
    fireEvent.click(screen.getByRole("button", { name: "Register field" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not register the field");
  });
});
