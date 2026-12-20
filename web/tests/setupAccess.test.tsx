import { render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { LanguageProvider } from "../lib/i18n";
import AccountGate from "../components/AccountGate";

let path = "/setup";
const signIn = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("../lib/session", () => ({
  configured: true,
  demoNoAuth: false,
  accessToken: async () => null,
  onExpired: () => () => {},
  signIn: (...args: unknown[]) => signIn(...args),
  signOut: vi.fn(),
}));

test("setup and field pages require sign-in when the account service is configured", async () => {
  path = "/setup";
  render(
    <LanguageProvider initialLang="en">
      <AccountGate><div>field setup form</div></AccountGate>
    </LanguageProvider>,
  );
  expect(screen.queryByText("field setup form")).toBeNull();
  const button = await screen.findByRole("button", { name: /Sign in \/ Create account/ });
  button.click();
  await waitFor(() => expect(signIn).toHaveBeenCalled());
});
