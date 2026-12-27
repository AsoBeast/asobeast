import { describe, expect, it, vi } from "vitest";
import type { AuditFactorResult, TrackedKeywordItem } from "@asobeast/shared";
import {
  popularKeywords,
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
    weakestFactors(factors).map(({ id }) => id);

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
