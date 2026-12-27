import { describe, expect, it, vi } from "vitest";
import type {
  AuditFactorResult,
  PositionMapPoint,
  ReviewTheme,
  TrackedKeywordItem,
} from "@asobeast/shared";
import {
  popularKeywords,
  reportRivals,
  reportThemes,
  shorten,
  shortenedLine,
  uncoveredKeywords,
  weakestFactors,
} from "./report-lists";

const factor = (
  id: string,
  score: number | null,
  weight = 10,
): AuditFactorResult => ({
  id,
  label: id,
  weight,
  score,
  checks: [],
  needsInput: false,
});

const keyword = (
  text: string,
  over: Partial<TrackedKeywordItem> = {},
): TrackedKeywordItem => ({
  keywordId: text,
  text,
  country: "us",
  source: "MANUAL",
  active: true,
  latestPosition: null,
  latestDepth: null,
  previousPosition: null,
  positionDelta1d: null,
  positionDelta7d: null,
  traffic: null,
  difficulty: null,
  volume: 50,
  relevance: null,
  opportunity: 50,
  bucket: null,
  scoredAt: null,
  scoreProvenance: null,
  serpVolatility7d: null,
  ...over,
});

const texts = (list: { shown: TrackedKeywordItem[] }) =>
  list.shown.map(({ text }) => text);

describe("shortenedLine", () => {
  it("says how much of a shortened list is shown", () => {
    const list = shorten(Array.from({ length: 214 }), 25);

    expect(list.shown).toHaveLength(25);
    expect(shortenedLine(list, "keyword")).toBe("25 of 214 keywords");
  });

  it("counts a list that is shown whole", () => {
    expect(shortenedLine(shorten([1, 2, 3], 25), "keyword")).toBe("3 keywords");
    expect(shortenedLine(shorten([1], 25), "keyword")).toBe("1 keyword");
  });
});

describe("weakestFactors", () => {
  const ids = (factors: AuditFactorResult[]) =>
    weakestFactors(factors).shown.map(({ id }) => id);

  it("counts the problems it leaves out", () => {
    const list = weakestFactors(
      ["a", "b", "c", "d"].map((id) => factor(id, 2)),
    );

    expect(shortenedLine(list, "problem")).toBe("3 of 4 problems");
  });

  it("names the three lowest scores and skips a factor with no score", () => {
    expect(
      ids([
        factor("a", 9),
        factor("b", 2),
        factor("c", null),
        factor("d", 5),
        factor("e", 4),
        factor("f", 6),
      ]),
    ).toEqual(["b", "e", "d"]);
  });

  it("puts the heavier of two equal scores first", () => {
    expect(ids([factor("light", 3, 5), factor("heavy", 3, 20)])).toEqual([
      "heavy",
      "light",
    ]);
  });

  it("names nothing when every factor passes or has no score", () => {
    expect(ids([factor("a", 10), factor("b", null)])).toEqual([]);
  });
});

describe("popularKeywords", () => {
  it("orders by popularity, then by text, with an unscored keyword last", () => {
    const list = popularKeywords([
      keyword("unscored", { volume: null }),
      keyword("zebra", { volume: 40 }),
      keyword("apple", { volume: 40 }),
      keyword("nothing", { volume: 0 }),
      keyword("top", { volume: 90 }),
    ]);

    expect(texts(list)).toEqual([
      "top",
      "apple",
      "zebra",
      "nothing",
      "unscored",
    ]);
  });

  it("counts active keywords only and shows at most 25", () => {
    const list = popularKeywords([
      ...Array.from({ length: 30 }, (_, index) => keyword(`kw ${index}`)),
      keyword("paused", { active: false, volume: 100 }),
    ]);

    expect(list.shown).toHaveLength(25);
    expect(list.total).toBe(30);
    expect(texts(list)).not.toContain("paused");
  });
});

describe("uncoveredKeywords", () => {
  it("lists uncovered active keywords by opportunity without competitor brands", () => {
    const list = uncoveredKeywords([
      keyword("covered", { uncovered: false, opportunity: 99 }),
      keyword("unknown", { opportunity: 98 }),
      keyword("rival", { uncovered: true, keywordClass: "competitorBrand" }),
      keyword("paused", { uncovered: true, active: false }),
      keyword("later", { uncovered: true, opportunity: null }),
      keyword("low", { uncovered: true, opportunity: 20 }),
      keyword("high", { uncovered: true, opportunity: 80 }),
    ]);

    expect(texts(list)).toEqual(["high", "low", "later"]);
    expect(list.total).toBe(3);
  });

  it("shows at most 10", () => {
    const list = uncoveredKeywords(
      Array.from({ length: 12 }, (_, index) =>
        keyword(`kw ${index}`, { uncovered: true }),
      ),
    );

    expect(list.shown).toHaveLength(10);
    expect(list.total).toBe(12);
  });
});

const standing = (appId: string, visibility: number): PositionMapPoint => ({
  appId,
  name: appId,
  visibility,
  ratingAvg: null,
  isYou: appId === "you",
});

const ids = (rows: PositionMapPoint[]) => rows.map(({ appId }) => appId);

describe("reportRivals", () => {
  it("keeps your row and the five most visible competitors in order", () => {
    const { rows, rivals } = reportRivals([
      standing("you", 1),
      ...Array.from({ length: 12 }, (_, index) =>
        standing(`rival ${index}`, 10 + index),
      ),
    ]);

    expect(ids(rows)).toEqual([
      "rival 11",
      "rival 10",
      "rival 9",
      "rival 8",
      "rival 7",
      "you",
    ]);
    expect(shortenedLine(rivals, "competitor")).toBe("5 of 12 competitors");
  });

  it("ranks you among a few competitors", () => {
    const { rows, rivals } = reportRivals([
      standing("low", 3),
      standing("you", 5),
      standing("high", 9),
    ]);

    expect(ids(rows)).toEqual(["high", "you", "low"]);
    expect(shortenedLine(rivals, "competitor")).toBe("2 competitors");
  });

  it("counts no competitor when you stand alone", () => {
    expect(reportRivals([standing("you", 5)]).rivals.total).toBe(0);
  });
});

describe("reportThemes", () => {
  const theme = (phrase: string, kind: ReviewTheme["kind"]): ReviewTheme => ({
    phrase,
    kind,
    mentions: 2,
    negative: 1,
  });

  it("splits complaints from praise and shows five of each in order", () => {
    const { complaint, praise } = reportThemes([
      theme("dark mode", "praise"),
      ...Array.from({ length: 7 }, (_, index) =>
        theme(`bug ${index}`, "complaint"),
      ),
    ]);

    expect(praise.shown.map(({ phrase }) => phrase)).toEqual(["dark mode"]);
    expect(complaint.shown.map(({ phrase }) => phrase)).toEqual([
      "bug 0",
      "bug 1",
      "bug 2",
      "bug 3",
      "bug 4",
    ]);
    expect(complaint.total).toBe(7);
  });
});

describe("keywords with the same score", () => {
  it("reads in one order whatever language the browser speaks", () => {
    const compare = vi.spyOn(String.prototype, "localeCompare");

    popularKeywords([keyword("öl"), keyword("zebra"), keyword("apfel")]);

    expect(compare).toHaveBeenCalled();
    expect(compare.mock.calls.every(([, locale]) => locale === "en")).toBe(
      true,
    );
    compare.mockRestore();
  });
});

describe("keywords worth adding", () => {
  it("leaves out a keyword that may be another app's name", () => {
    const list = uncoveredKeywords([
      keyword("habit tracker", { uncovered: true }),
      keyword("whatsapp alternative", { uncovered: true, possibleBrand: true }),
    ]);

    expect(texts(list)).toEqual(["habit tracker"]);
    expect(list.total).toBe(1);
  });
});
