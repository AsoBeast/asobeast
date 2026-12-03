import type { StoreConnectionApp } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  bulkImportSubmitLabel,
  bulkImportSummary,
  keywordFieldImportChoices,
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
      "Importing the keyword fields of 2 apps, 1 app already imported, 1 app no longer eligible",
    );
  });

  it("says nothing started when every app was skipped", () => {
    expect(
      bulkImportSummary({
        started: [],
        skipped: [{ appId: "c", reason: "following" }],
      }),
    ).toBe("No new import started, 1 app already imported");
  });

  it("names a single started app", () => {
    expect(bulkImportSummary({ started: ["a"], skipped: [] })).toBe(
      "Importing the keyword fields of 1 app",
    );
  });
});
