import {
  KEYWORD_FIELD_IMPORT_MAX_APPS,
  type StoreConnectionApp,
} from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  bulkImportSelectAllLabel,
  bulkImportSubmitLabel,
  bulkImportSummary,
  keywordFieldImportChoices,
  keywordFieldImportSelectAll,
} from "./keyword-field-bulk-import";

const app = (
  appId: string,
  followsKeywordFields?: boolean,
): StoreConnectionApp => ({
  appId,
  name: appId,
  state: null,
  firstDate: null,
  lastDate: null,
  followsKeywordFields,
});

describe("keywordFieldImportChoices", () => {
  it("splits the apps into importable and following and leaves out unknown ones", () => {
    const choices = keywordFieldImportChoices([
      app("a", false),
      app("b", true),
      app("c"),
      app("d", false),
    ]);

    expect(choices.importable.map(({ appId }) => appId)).toEqual(["a", "d"]);
    expect(choices.following.map(({ appId }) => appId)).toEqual(["b"]);
  });
});

describe("keywordFieldImportSelectAll", () => {
  it("chooses every importable app up to the request cap", () => {
    const few = [app("a", false), app("b", false)];
    expect(keywordFieldImportSelectAll(few)).toEqual(["a", "b"]);

    const many = Array.from(
      { length: KEYWORD_FIELD_IMPORT_MAX_APPS + 5 },
      (_, index) => app(`app-${index}`, false),
    );
    const chosen = keywordFieldImportSelectAll(many);
    expect(chosen).toHaveLength(KEYWORD_FIELD_IMPORT_MAX_APPS);
    expect(chosen[0]).toBe("app-0");
    expect(chosen.at(-1)).toBe(`app-${KEYWORD_FIELD_IMPORT_MAX_APPS - 1}`);
  });
});

describe("bulkImportSelectAllLabel", () => {
  it("says when select all stops at the cap", () => {
    expect(bulkImportSelectAllLabel(2)).toBe("Select all (2)");
    expect(bulkImportSelectAllLabel(KEYWORD_FIELD_IMPORT_MAX_APPS)).toBe(
      `Select all (${KEYWORD_FIELD_IMPORT_MAX_APPS})`,
    );
    expect(bulkImportSelectAllLabel(KEYWORD_FIELD_IMPORT_MAX_APPS + 5)).toBe(
      `Select the first ${KEYWORD_FIELD_IMPORT_MAX_APPS} (of ${KEYWORD_FIELD_IMPORT_MAX_APPS + 5})`,
    );
  });
});

describe("bulkImportSubmitLabel", () => {
  it("counts the chosen apps", () => {
    expect(bulkImportSubmitLabel(0)).toBe("Import");
    expect(bulkImportSubmitLabel(1)).toBe("Import 1 app");
    expect(bulkImportSubmitLabel(3)).toBe("Import 3 apps");
  });
});

describe("bulkImportSummary", () => {
  it("names what started and why the rest was skipped", () => {
    expect(
      bulkImportSummary({
        started: ["a", "b"],
        skipped: [
          { appId: "c", reason: "following" },
          { appId: "d", reason: "notEligible" },
        ],
      }),
    ).toBe(
      "Importing the keyword fields of 2 apps, 1 app already importing, 1 app no longer eligible",
    );
  });

  it("says nothing started when every app was skipped", () => {
    expect(
      bulkImportSummary({
        started: [],
        skipped: [{ appId: "c", reason: "following" }],
      }),
    ).toBe("No new import started, 1 app already importing");
  });

  it("names a single started app", () => {
    expect(bulkImportSummary({ started: ["a"], skipped: [] })).toBe(
      "Importing the keyword fields of 1 app",
    );
  });

  it("names apps that are no longer eligible when nothing started", () => {
    expect(
      bulkImportSummary({
        started: [],
        skipped: [
          { appId: "c", reason: "notEligible" },
          { appId: "d", reason: "notEligible" },
        ],
      }),
    ).toBe("No new import started, 2 apps no longer eligible");
  });
});
