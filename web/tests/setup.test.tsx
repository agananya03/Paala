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
      telegramLink: "https://t.me/PaalaAlertBot?start=Zl90ZXN0MDE_MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM",
    });
    render(
      <LanguageProvider initialLang="en">
        <SetupForm />
      </LanguageProvider>,
    );
    expect(screen.getByTestId("map-mock")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Field name"), { target: { value: "My field" } });
    fireEvent.change(screen.getByLabelText("Email (optional)"), { target: { value: "a@b.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Register field" }));
    await waitFor(() => expect(createFieldMock).toHaveBeenCalledTimes(1));
    expect(createFieldMock.mock.calls[0][0]).toMatchObject({
      name: "My field",
      lat: 27.99,
      lon: 74.95,
      crop: "mustard",
      lang: "en",
      email: "a@b.com",
    });
    expect(await screen.findByText("https://t.me/PaalaAlertBot?start=Zl90ZXN0MDE_MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM")).toBeInTheDocument();
    expect(screen.getByText(/Open tonight's dashboard/)).toBeInTheDocument();
  });

  test("shows an error when field registration fails", async () => {
    createFieldMock.mockRejectedValue(new Error("fail"));
    render(
      <LanguageProvider initialLang="en">
        <SetupForm />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Register field" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not register the field");
  });
});
