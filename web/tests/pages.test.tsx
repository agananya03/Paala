import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("../lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/api")>(),
  accountFields: async () => [],
}));
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/track-record",
  useRouter: () => ({ push }),
}));

import { LanguageProvider, useLanguage } from "../lib/i18n";
import { CONTENT } from "../lib/content";
import { TRACK_RECORD as R } from "../lib/trackRecord";
import { isActive } from "../lib/nav";
import SiteHeader from "../components/SiteHeader";
import TrackRecordView from "../components/TrackRecordView";
import FieldsBoard from "../components/FieldsBoard";
import HelpView from "../components/HelpView";

const en = (ui: React.ReactNode) => render(<LanguageProvider initialLang="en">{ui}</LanguageProvider>);

function FieldMessages() {
  const { t } = useLanguage();
  return <div data-testid="messages">{[t("boardIntro"), t("boardEmpty"), t("forgetField"),
    t("boardOpenHint"), t("myFieldsHint"), t("successIntro")].join(" ")}</div>;
}

describe("page copy", () => {
  test("field messages contain readable Hindi", () => {
    render(<LanguageProvider initialLang="hi"><FieldMessages /></LanguageProvider>);
    expect(screen.getByTestId("messages")).not.toHaveTextContent(/\?{2}|�/);
  });

  test("Hindi and English have the same number of steps, sections and questions", () => {
    const { en: e, hi: h } = CONTENT;
    expect(h.how.steps.length).toBe(e.how.steps.length);
    expect(h.how.checked.length).toBe(e.how.checked.length);
    expect(h.how.notYet.length).toBe(e.how.notYet.length);
    expect(h.guide.sections.map((s) => s.points.length)).toEqual(e.guide.sections.map((s) => s.points.length));
    expect(h.help.faqs.length).toBe(e.help.faqs.length);
    expect(h.help.privacy.length).toBe(e.help.privacy.length);
  });
});

describe("track record data", () => {
  test("counts add up and every listed night is accounted for", () => {
    expect(R.paala.caught + R.paala.missed).toBe(R.paala.frostNights);
    expect(R.app.caught + R.app.missed).toBe(R.app.frostNights);
    const listed = (o: string) => R.nights.filter((n) => n.paala === o).length;
    expect(listed("caught")).toBe(R.paala.caught);
    expect(listed("false_alarm")).toBe(R.paala.falseAlarms);
    expect(listed("missed")).toBe(R.paala.missed);
    expect(R.perStation.reduce((s, x) => s + x.frostNights, 0)).toBe(R.paala.frostNights);
  });

  test("page shows the headline and filters the night list", () => {
    en(<TrackRecordView />);
    expect(screen.getByText(new RegExp(`Paala warned on ${R.paala.caught}\\.`))).toBeInTheDocument();
    expect(screen.getByText(/not crop temperature/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Frost, no warning/ }));
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.length).toBe(Math.min(R.paala.missed, 25));
    rows.forEach((r) => expect(r).toHaveTextContent("Frost, no warning"));
  });
});

describe("navigation", () => {
  test("active link includes a field page under My fields", () => {
    expect(isActive("/field/f_7Kx2ab", "/fields")).toBe(true);
    expect(isActive("/replay", "/fields")).toBe(false);
    expect(isActive("/guide", "/guide")).toBe(true);
  });

  test("the header saves the theme and restores it across navigation", () => {
    window.localStorage.removeItem("paala.theme");
    delete document.documentElement.dataset.theme;
    try {
      const first = en(<SiteHeader />);
      fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
      expect(document.documentElement.dataset.theme).toBe("dark");
      expect(window.localStorage.getItem("paala.theme")).toBe("dark");
      first.unmount();
      en(<SiteHeader />);
      fireEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
      expect(document.documentElement.dataset.theme).toBe("light");
      expect(window.localStorage.getItem("paala.theme")).toBe("light");
    } finally {
      delete document.documentElement.dataset.theme;
      window.localStorage.removeItem("paala.theme");
    }
  });

  test("menu opens with every page and marks the current one", () => {
    en(<SiteHeader />);
    fireEvent.click(screen.getByRole("button", { name: /Menu/ }));
    for (const name of ["Track record", "How it works", "Frost guide", "Help", "Settings", "For judges"]) {
      expect(screen.getAllByRole("link", { name }).length).toBeGreaterThan(0);
    }
    const current = screen.getAllByRole("link", { name: "Track record" });
    expect(current.every((l) => l.getAttribute("aria-current") === "page")).toBe(true);
  });
});

describe("My fields", () => {
  beforeEach(() => {
    window.localStorage.clear();
    push.mockReset();
  });

  test("empty account offers setup, and a bad ID is caught before navigating", async () => {
    en(<FieldsBoard />);
    expect(await screen.findByText(/No fields in this account yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Open a field by its ID/, { selector: "summary" }));
    fireEvent.change(screen.getByLabelText(/Open a field by its ID/), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByText(/starts with f_/)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Open a field by its ID/), { target: { value: " f_7Kx2ab " } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(push).toHaveBeenCalledWith("/field/f_7Kx2ab");
  });
});

describe("Help", () => {
  test("search narrows help answers and lets a farmer recover from no matches", () => {
    en(<HelpView />);
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "telegram" } });
    expect(screen.getByText(CONTENT.en.help.faqs[0].q)).toBeInTheDocument();
    expect(screen.queryByText(CONTENT.en.help.faqs[5].q)).toBeNull();
    fireEvent.change(search, { target: { value: "zzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Show all questions" }));
    expect(screen.getByText(CONTENT.en.help.faqs[5].q)).toBeInTheDocument();
  });

  test("every question is listed", () => {
    en(<HelpView />);
    for (const f of CONTENT.en.help.faqs) expect(screen.getByText(f.q)).toBeInTheDocument();
  });
});

describe("soil preparation (first stage)", () => {
  test("a quiet night with a risky night ahead shows the prepare card and the next nights", async () => {
    const { default: TonightView } = await import("../components/TonightView");
    const prepare = (await import("../mocks/model-output-prepare.json")).default as unknown as import("../lib/types").ModelOutput;
    en(<TonightView field={null} output={prepare} />);
    expect(screen.getByRole("heading", { name: /Get the soil ready/ })).toBeInTheDocument();
    expect(screen.getByText(/by today, so the water drains/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Next nights" })).toBeInTheDocument();
    expect(screen.getByText(/44% chance of frost/)).toBeInTheDocument();
  });

  test("stale data shows neither", async () => {
    const { default: TonightView } = await import("../components/TonightView");
    const prepare = (await import("../mocks/model-output-prepare.json")).default as unknown as import("../lib/types").ModelOutput;
    en(<TonightView field={null} output={{ ...prepare, stale: true }} />);
    expect(screen.queryByText(/Get the soil ready/)).toBeNull();
    expect(screen.queryByText("Next nights")).toBeNull();
  });
});
