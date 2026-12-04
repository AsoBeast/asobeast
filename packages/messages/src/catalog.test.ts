import { LOCALES } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { catalogOf, type MessageNamespace } from "./catalog";
import { catalogDefects, sourceDefects } from "./check";
import * as english from "./en";

const NAMESPACES = Object.keys(english) as MessageNamespace[];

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
      english[namespace],
      catalogOf(locale, namespace),
      locale,
    );

    expect(defects).toEqual([]);
  });
});

describe("the English catalog", () => {
  it("lets every select hold a whole sentence", () => {
    expect(sourceDefects(english)).toEqual([]);
  });
});
