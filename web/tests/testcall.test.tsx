import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LanguageProvider } from "../lib/i18n";
import FieldSettings from "../components/FieldSettings";
import * as api from "../lib/api";
import type { FieldRecord } from "../lib/types";

const field: FieldRecord = {
  fieldId: "f_7Kx2ab", name: "Rameshwar's field", lat: 27.99, lon: 74.95, crop: "mustard",
  sowingDate: "2026-10-26", powerStart: "18:00", powerEnd: "23:00", lang: "en", active: true,
  telegramLinked: true, phone: "+919876543210", callOptIn: true,
} as FieldRecord;

function renderSettings(f: FieldRecord = field) {
  return render(
    <LanguageProvider initialLang="en">
      <FieldSettings field={f} onSaved={() => undefined} />
    </LanguageProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("Call me now", () => {
  test("rings the saved number and says so", async () => {
    const spy = vi.spyOn(api, "testCall").mockResolvedValue({ status: "calling" });
    renderSettings();
    fireEvent.click(screen.getByRole("button", { name: /call me now/i }));
    expect(await screen.findByText(/Paala is calling you now/)).toBeTruthy();
    expect(spy).toHaveBeenCalledWith("f_7Kx2ab");
  });

  test("explains a trial-account number that is not verified", async () => {
    vi.spyOn(api, "testCall").mockRejectedValue(new api.ApiError(409, "number_not_verified", "x"));
    renderSettings();
    fireEvent.click(screen.getByRole("button", { name: /call me now/i }));
    expect(await screen.findByText(/not yet allowed/)).toBeTruthy();
  });

  test("asks to save a number first instead of calling", async () => {
    const spy = vi.spyOn(api, "testCall");
    renderSettings({ ...field, phone: undefined, callOptIn: false });
    fireEvent.click(screen.getByRole("button", { name: /call me now/i }));
    expect(await screen.findByText(/Save your phone number first/)).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
  });
});
