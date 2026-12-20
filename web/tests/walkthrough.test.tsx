import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import JudgesPage from "../app/judges/page";
import ListenButton from "../components/ListenButton";
import { LanguageProvider } from "../lib/i18n";
import { TRACK_RECORD } from "../lib/trackRecord";

afterEach(() => vi.unstubAllGlobals());

test("the public walkthrough includes misses and false alarms alongside hits", () => {
  render(<LanguageProvider initialLang="en"><JudgesPage /></LanguageProvider>);
  const article = screen.getByRole("article");
  expect(article).toHaveAttribute("lang", "en");
  expect(article).toHaveTextContent(`${TRACK_RECORD.paala.missed} missed`);
  expect(article).toHaveTextContent(`${TRACK_RECORD.paala.falseAlarms} were false alarms`);
  expect(screen.getAllByText(/^Observed /)).toHaveLength(3);
  expect(screen.getByRole("link", { name: /full track record/ })).toHaveAttribute("href", "/track-record");
});

test("a threshold change applies only to the selected example", () => {
  render(<LanguageProvider initialLang="en"><JudgesPage /></LanguageProvider>);
  fireEvent.click(screen.getByRole("button", { name: "missed" }));
  expect(screen.getByText("No warning.")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("slider"), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "caught" }));
  expect(screen.getByRole("slider")).toHaveValue(String(TRACK_RECORD.threshold * 100));
  expect(screen.getByText("Send a warning.")).toBeInTheDocument();
});

test("Hindi playback starts on demand and can be stopped", () => {
  const speak = vi.fn();
  const cancel = vi.fn();
  vi.stubGlobal("speechSynthesis", { speak, cancel });
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    constructor(public text: string) {}
  });
  render(<LanguageProvider initialLang="hi"><ListenButton text="अपना खेत चुनें" /></LanguageProvider>);
  expect(speak).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "सुनें" }));
  expect(speak).toHaveBeenCalledWith(expect.objectContaining({ lang: "hi-IN", text: "अपना खेत चुनें" }));
  cancel.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "रोकें" }));
  expect(cancel).toHaveBeenCalledOnce();
});

test("a device without speech support displays a message", () => {
  vi.stubGlobal("SpeechSynthesisUtterance", undefined);
  render(<LanguageProvider initialLang="en"><ListenButton text="Choose your field" /></LanguageProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Listen" }));
  expect(screen.getByRole("status")).toHaveTextContent("could not read");
});
