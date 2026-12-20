import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next/dynamic", () => ({
  default: () => () => <div data-testid="map-mock" />,
}));

const createFieldMock = vi.fn();
vi.mock("../lib/api", () => ({
  createField: (...args: unknown[]) => createFieldMock(...args),
}));

import SetupForm from "../components/SetupForm";
import { LanguageProvider } from "../lib/i18n";

describe("SetupForm", () => {
  beforeEach(() => {
    createFieldMock.mockReset();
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
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    expect(screen.getByText(/Sown \d+ days ago/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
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
    expect(JSON.parse(window.localStorage.getItem("paala.myFields") || "[]")[0]).toMatchObject({ fieldId: "f_test01", name: "My field" });
  });

  test("Back keeps what was typed, and a bad phone number blocks registration", async () => {
    render(
      <LanguageProvider initialLang="en">
        <SetupForm />
      </LanguageProvider>,
    );
    fireEvent.change(screen.getByLabelText("Field name"), { target: { value: "North plot" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Field name")).toHaveValue("North plot");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Register field" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not register the field");
  });
});
