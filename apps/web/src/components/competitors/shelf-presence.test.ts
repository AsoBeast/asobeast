import { describe, expect, it } from "vitest";
import type { ShelfPresencePage } from "@asobeast/shared";
import {
  SHELF_EMPTY_PAGES,
  SHELF_FOOTER,
  SHELF_UNREAD_PAGES,
  shelfEmptyState,
  shelfHeadline,
  shelfPageLine,
  shelfSubline,
} from "./shelf-presence";

const page = (overrides: Partial<ShelfPresencePage>): ShelfPresencePage => ({
  appId: "comp-1",
  storeAppId: "111111111",
  name: "Rival Focus",
  iconUrl: null,
  capturedOn: null,
  shelfSize: null,
  position: null,
  firstSeenOn: null,
  lastSeenOn: null,
  ...overrides,
});

describe("shelfHeadline", () => {
  it("counts the pages that list the app", () => {
    expect(shelfHeadline(2, 5)).toBe("On 2 of your competitors' pages");
    expect(shelfHeadline(1, 3)).toBe("On 1 of your competitors' pages");
  });

  it("says none when pages were read and none lists the app", () => {
    expect(shelfHeadline(0, 3)).toBe("On none of your competitors' pages");
  });

  it("says nothing before a page has been read", () => {
    expect(shelfHeadline(0, 0)).toBeNull();
  });
});

describe("shelfSubline", () => {
  it("keeps the count of pages and the latest read day apart", () => {
    expect(shelfSubline(2, 5, "2026-12-01")).toBe(
      "2 of 5 pages read. Latest read: Dec 1, 2026.",
    );
  });

  it("keeps page singular for one page read", () => {
    expect(shelfSubline(1, 1, "2026-12-01")).toBe(
      "1 of 1 page read. Latest read: Dec 1, 2026.",
    );
  });

  it("says nothing before a page has been read", () => {
    expect(shelfSubline(0, 0, null)).toBeNull();
  });
});

describe("shelfPageLine", () => {
  it("names the place and the first day for a page that lists the app", () => {
    expect(
      shelfPageLine(
        page({
          capturedOn: "2026-12-01",
          shelfSize: 10,
          position: 2,
          firstSeenOn: "2026-11-24",
        }),
      ),
    ).toEqual({ main: "Place 2 of 10", note: "First seen Nov 24, 2026" });
  });

  it("leaves the note out when the first day is unknown", () => {
    expect(
      shelfPageLine(
        page({ capturedOn: "2026-12-01", shelfSize: 10, position: 1 }),
      ),
    ).toEqual({ main: "Place 1 of 10", note: null });
  });

  it("says not listed for a read page without the app", () => {
    expect(
      shelfPageLine(page({ capturedOn: "2026-12-01", shelfSize: 12 })),
    ).toEqual({ main: "Not listed", note: null });
  });

  it("names the last day for a page that dropped the app", () => {
    expect(
      shelfPageLine(
        page({
          capturedOn: "2026-12-01",
          shelfSize: 12,
          lastSeenOn: "2026-11-30",
        }),
      ),
    ).toEqual({ main: "Not listed", note: "Last seen Nov 30, 2026" });
  });

  it("says the page was not read when the capture is missing", () => {
    expect(shelfPageLine(page({}))).toEqual({
      main: "Not read on its latest capture",
      note: null,
    });
  });
});

describe("shelfEmptyState", () => {
  it("asks for a competitor when there are no pages", () => {
    expect(shelfEmptyState(0, 0)).toEqual(SHELF_EMPTY_PAGES);
    expect(SHELF_EMPTY_PAGES.title).toBe("Nothing to read yet");
  });

  it("waits for the next capture when pages were never read", () => {
    expect(shelfEmptyState(2, 0)).toEqual(SHELF_UNREAD_PAGES);
    expect(SHELF_UNREAD_PAGES.title).toBe("No page has been read yet");
  });

  it("answers nothing once a page has been read", () => {
    expect(shelfEmptyState(2, 1)).toBeNull();
  });
});

describe("SHELF_FOOTER", () => {
  it("says the read is daily, partial and unranked", () => {
    expect(SHELF_FOOTER).toContain("Read once a day");
    expect(SHELF_FOOTER).toContain("a place is a guide, not a ranking");
  });
});
