import { catalogDefects, fragmentDefects } from "@asobeast/messages/check";
import {
  DEVELOPMENT_LOCALES,
  pseudoMessages,
  SOURCE_LOCALE,
  type MessageCatalog,
} from "@asobeast/shared";
import { describe, expect, it } from "vitest";

const FILES = import.meta.glob<MessageCatalog>("../../messages/*/*.json", {
  eager: true,
  import: "default",
});

const CATALOG_PATH = /\/messages\/([^/]+)\/([^/]+)\.json$/;

function catalogsByLocale(): Map<string, MessageCatalog> {
  const catalogs = new Map<string, Record<string, MessageCatalog>>();
  for (const [path, messages] of Object.entries(FILES)) {
    const [, locale, namespace] = CATALOG_PATH.exec(path) ?? [];
    catalogs.set(locale, { ...catalogs.get(locale), [namespace]: messages });
  }
  return catalogs;
}

const CATALOGS = catalogsByLocale();
const ENGLISH = CATALOGS.get(SOURCE_LOCALE) ?? {};
const DERIVED = DEVELOPMENT_LOCALES.map(
  (locale) => [locale, pseudoMessages(ENGLISH)] as const,
);

describe.each([...CATALOGS, ...DERIVED])(
  "the %s web catalog",
  (locale, catalog) => {
    it("holds no defect and no key English lacks", () => {
      const { defects, untranslated } = catalogDefects(
        ENGLISH,
        catalog,
        locale,
      );

      if (untranslated.length > 0) {
        console.warn(`${locale} leaves in English: ${untranslated.join(", ")}`);
      }
      expect(defects).toEqual([]);
    });
  },
);

describe.each([...CATALOGS])(
  "the written %s web catalog",
  (_locale, catalog) => {
    it("lets every select hold a whole sentence", () => {
      expect(fragmentDefects(catalog)).toEqual([]);
    });
  },
);

describe("the English web catalog", () => {
  it("words the account menu", () => {
    expect(ENGLISH).toMatchObject({ common: { signOut: "Sign out" } });
  });
});
