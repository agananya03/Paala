import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { LanguageProvider } from "../lib/i18n";
import AccountGate from "../components/AccountGate";

let path = "/setup";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("../lib/session", () => ({ configured: false }));

test("setup and field pages stay usable when the account service is not configured", () => {
  path = "/setup";
  const setup = render(
    <LanguageProvider initialLang="en">
      <AccountGate><div>field setup form</div></AccountGate>
    </LanguageProvider>,
  );
  expect(screen.getByText("field setup form")).toBeInTheDocument();
  setup.unmount();

  path = "/field/f_demo01";
  render(
    <LanguageProvider initialLang="en">
      <AccountGate><div>tonight dashboard</div></AccountGate>
    </LanguageProvider>,
  );
  expect(screen.getByText("tonight dashboard")).toBeInTheDocument();
});
