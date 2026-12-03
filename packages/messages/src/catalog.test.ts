import { LOCALES } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { catalogOf, ENGLISH, type MessageNamespace } from "./catalog";
import { catalogDefects } from "./check";

const NAMESPACES = Object.keys(ENGLISH) as MessageNamespace[];

describe("catalogOf", () => {
  it("words the alerts in English", () => {
    expect(catalogOf("en", "alerts").unnamedApp).toBe("An app");
  });

  it("derives the pseudo locale from English and keeps its arguments", () => {
    expect(catalogOf("en-XA", "alerts").rankFirst).toBe(
      '[{app} ráñkš fór "{keyword}" fór ţhé fíršţ ţímé, áţ #{position} one two]',
    );
  });
});

describe.each(LOCALES)("the %s catalog", (locale) => {
  it.each(NAMESPACES)("words %s without a defect", (namespace) => {
    const { defects } = catalogDefects(
      ENGLISH[namespace],
      catalogOf(locale, namespace),
      locale,
    );

    expect(defects).toEqual([]);
  });
});
