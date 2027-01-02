import { describe, expect, it } from "vitest";
import type { ChangeEventItem } from "@asobeast/shared";
import {
  changeTextCloseTarget,
  changeTextRowSubject,
  changeTextSheetTitle,
  compareTextButtonLabel,
  compareTextTwins,
  findEventInCachedChanges,
  hasComparableText,
  missingBeforeSentence,
} from "./change-text-labels";

function makeEvent(overrides: Partial<ChangeEventItem> = {}): ChangeEventItem {
  return {
    id: "chg-1",
    appId: "app-1",
    appName: "Focus Timer",
    isCompetitor: false,
    field: "description",
    before: "1840",
    after: "2210",
    capturedAt: "2026-11-11T08:00:00.000Z",
    storedText: "both",
    ...overrides,
  };
}

describe("hasComparableText", () => {
  it("accepts summary and description events that carry a storedText marker", () => {
    expect(hasComparableText(makeEvent({ field: "description" }))).toBe(true);
    expect(
      hasComparableText(
        makeEvent({ field: "summary", storedText: "after", before: null }),
      ),
    ).toBe(true);
  });

  it("rejects events without storedText or with non-text fields", () => {
    expect(
      hasComparableText(
        makeEvent({ field: "description", storedText: undefined }),
      ),
    ).toBe(false);
    expect(hasComparableText(makeEvent({ field: "title" }))).toBe(false);
    expect(hasComparableText(makeEvent({ field: "whatsNew" }))).toBe(false);
  });
});

describe("compareTextButtonLabel", () => {
  it("starts with Compare text and names the field, app, and day", () => {
    expect(compareTextButtonLabel(makeEvent())).toBe(
      "Compare text of Description of Focus Timer on Nov 11",
    );
  });

  it("names the localization and market when present", () => {
    expect(
      compareTextButtonLabel(
        makeEvent({
          field: "summary",
          country: "pl",
          localization: "pl",
          appName: "Word Garden",
          capturedAt: "2026-11-08T08:00:00.000Z",
        }),
      ),
    ).toBe(
      "Compare text of Short description · Polish in Poland of Word Garden on Nov 8",
    );
  });

  it("falls back to Unknown app when appName is null", () => {
    expect(changeTextRowSubject(makeEvent({ appName: null }))).toBe(
      "Description of Unknown app on Nov 11",
    );
  });
});

describe("compareTextTwins", () => {
  it("numbers only rows whose accessible subject would collide", () => {
    const first = makeEvent({ id: "chg-1" });
    const second = makeEvent({ id: "chg-2" });
    const otherDay = makeEvent({
      id: "chg-3",
      capturedAt: "2026-11-10T08:00:00.000Z",
    });
    const noText = makeEvent({ id: "chg-4", storedText: undefined });

    const twins = compareTextTwins([first, second, otherDay, noText]);

    expect(compareTextButtonLabel(first, twins.get("chg-1"))).toBe(
      "Compare text of Description of Focus Timer on Nov 11 (1 of 2)",
    );
    expect(compareTextButtonLabel(second, twins.get("chg-2"))).toBe(
      "Compare text of Description of Focus Timer on Nov 11 (2 of 2)",
    );
    expect(twins.get("chg-3")).toBeUndefined();
    expect(twins.get("chg-4")).toBeUndefined();
  });
});

describe("changeTextSheetTitle", () => {
  it("names the field or stays generic when unknown", () => {
    expect(changeTextSheetTitle(null, null)).toBe("Text before and after");
    expect(changeTextSheetTitle("description", makeEvent())).toBe(
      "Text before and after: Description",
    );
    expect(
      changeTextSheetTitle("summary", makeEvent({ localization: "de" })),
    ).toBe("Text before and after: Short description · German");
  });
});

describe("missingBeforeSentence", () => {
  it("says when the store showed no short description or description before", () => {
    expect(
      missingBeforeSentence(
        "summary",
        makeEvent({ field: "summary", before: null }),
      ),
    ).toBe("The store showed no short description before this change.");
    expect(
      missingBeforeSentence(
        "description",
        makeEvent({ field: "description", before: null }),
      ),
    ).toBe("The store showed no description before this change.");
  });

  it("says the earlier text was not stored when before existed or event is unknown", () => {
    expect(
      missingBeforeSentence(
        "summary",
        makeEvent({ field: "summary", before: "24" }),
      ),
    ).toBe("The text before this change was not stored.");
    expect(missingBeforeSentence("description", null)).toBe(
      "The text before this change was not stored.",
    );
  });
});

describe("changeTextCloseTarget", () => {
  it("prefers a connected matching opener, else matching button, else timeline fallback", () => {
    const fallback = { id: "fallback" } as unknown as HTMLElement;
    const button = {
      dataset: { changeText: "chg-2" },
    } as unknown as HTMLElement;
    const root = {
      querySelector: (selector: string) => {
        if (selector === '[data-change-text="chg-2"]') return button;
        if (selector === "[data-changes-timeline]") return fallback;
        return null;
      },
    } as unknown as ParentNode;

    expect(changeTextCloseTarget(root, "chg-2", button)).toBe(button);
    expect(
      changeTextCloseTarget(root, "chg-2", {
        isConnected: true,
        dataset: { changeText: "chg-1" },
      } as unknown as HTMLElement),
    ).toBe(button);
    expect(changeTextCloseTarget(root, "chg-missing", null)).toBe(fallback);
  });
});

describe("findEventInCachedChanges", () => {
  it("skips sibling change queries without event arrays and finds the matching event", () => {
    const target = makeEvent({ id: "chg-2" });
    const entries = [
      ["key-1", { appId: "app-1", items: [] }],
      ["key-2", undefined],
      [
        "key-3",
        { eventId: "chg-3", field: "description", before: null, after: "x" },
      ],
      ["key-4", { events: [makeEvent({ id: "chg-1" }), target] }],
    ] as const;

    expect(findEventInCachedChanges(entries, "chg-2")).toBe(target);
    expect(findEventInCachedChanges(entries, "chg-missing")).toBeNull();
    expect(findEventInCachedChanges(entries, "")).toBeNull();
  });
});
