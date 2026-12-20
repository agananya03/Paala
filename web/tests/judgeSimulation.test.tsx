import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import FarmSimulation from "../app/judges/FarmSimulation";
import { LanguageProvider } from "../lib/i18n";

test("the guest can change pump hours, crop stage and weather without a session", () => {
  render(<LanguageProvider initialLang="en"><FarmSimulation /></LanguageProvider>);
  const choose = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  expect(screen.getByText(/Start light irrigation before 22:00/)).toBeInTheDocument();
  choose("Late pump");
  expect(screen.getByText(/Power starts too late/)).toBeInTheDocument();
  choose("Later sowing");
  expect(screen.queryByText(/Preview the Hindi warning/)).toBeNull();
  choose("Colder air");
  expect(screen.getByText("72%")).toBeInTheDocument();
  expect(screen.getByText(/Preview the Hindi warning/)).toBeInTheDocument();
  fireEvent.click(screen.getByText(/What could one night cost/));
  fireEvent.change(screen.getByLabelText("Loss if damaged (%)"), { target: { value: "20" } });
  expect(screen.getByText("₹12,000")).toBeInTheDocument();
});
