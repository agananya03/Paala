import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { LanguageProvider } from "../lib/i18n";
import AccountGate from "../components/AccountGate";

vi.mock("next/navigation", () => ({ usePathname: () => "/fields" }));
vi.mock("../lib/session", () => ({ configured: false, demoNoAuth: false }));

test("no account configuration never exposes private children or sample data", () => {
  render(<LanguageProvider initialLang="en">
    <AccountGate><div>private field</div></AccountGate>
  </LanguageProvider>);
  expect(screen.getByText(/account service is not configured/i)).toBeInTheDocument();
  expect(screen.queryByText("private field")).toBeNull();
});
