import { DEFAULT_LOCALE, LOCALES } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { catalogOf } from "./catalog";

describe("catalogOf", () => {
  it("words the alerts in English", () => {
    expect(catalogOf("en", "alerts").rankFirst).toBe(
      "{app} ranks for {keyword} for the first time, at {rank}",
    );
  });

  it("derives the pseudo locale from English and keeps its arguments", () => {
    expect(catalogOf("en-XA", "alerts").rankFirst).toBe(
      "[{app} ráñkš fór {keyword} fór ţhé fíršţ ţímé, áţ {rank}]",
    );
  });

  it.each(LOCALES)("holds every English key in %s", (locale) => {
    expect(Object.keys(catalogOf(locale, "alerts"))).toEqual(
      Object.keys(catalogOf(DEFAULT_LOCALE, "alerts")),
    );
  });
});
