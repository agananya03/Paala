import { describe, expect, test } from "vitest";
import { en, hi } from "../lib/i18n";

describe("i18n dictionaries", () => {
  test("English and Hindi dictionaries have identical keys", () => {
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
  });

  test("no dictionary value is empty", () => {
    for (const dict of [en, hi]) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value.trim(), key).not.toBe("");
      }
    }
  });
});
