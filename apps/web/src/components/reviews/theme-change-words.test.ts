import { describe, expect, it } from "vitest";
import {
  REVIEW_THEMES_BASELINE,
  type ReviewTheme,
  type ReviewThemeChange,
  type ReviewThemesComparison,
} from "@asobeast/shared";
import { changeWords, comparisonNote, shareWords } from "./theme-change-words";

const COMPARISON: ReviewThemesComparison = {
  period: { from: "2026-11-19", to: "2026-12-19", reviews: 80 },
  previous: { from: "2026-10-19", to: "2026-11-18", reviews: 70 },
  faded: [],
};

const theme = (
  change: ReviewThemeChange,
  periodMentions: number,
  previousMentions: number,
): ReviewTheme => ({
  phrase: "sync fails",
  kind: "complaint",
  mentions: 12,
  negative: 12,
  change,
  periodMentions,
  previousMentions,
});

describe("changeWords", () => {
  it.each([
    ["rising", 12, 3, "rising · 15% of reviews, was 4.3%"],
    ["new", 8, 0, "new · 10% of reviews"],
    ["fading", 1, 9, "fading · 1.3% of reviews, was 12.9%"],
  ] as const)("words a %s theme", (change, now, before, words) => {
    expect(changeWords(theme(change, now, before), COMPARISON)).toBe(words);
  });

  it("says nothing about a steady theme or a change it does not know", () => {
    expect(changeWords(theme("steady", 9, 8), COMPARISON)).toBeNull();
    expect(
      changeWords(theme("spiking" as ReviewThemeChange, 9, 8), COMPARISON),
    ).toBeNull();
  });

  it("says nothing without a comparison", () => {
    expect(changeWords(theme("rising", 12, 3), null)).toBeNull();
    expect(changeWords(theme("rising", 12, 3), undefined)).toBeNull();
  });
});

describe("shareWords", () => {
  it("keeps a small share visible", () => {
    const period = { ...COMPARISON.period, reviews: 500 };

    expect(
      shareWords(
        { periodMentions: 1, previousMentions: 0 },
        { ...COMPARISON, period },
      ),
    ).toBe("0.2% of reviews");
  });
});

describe("comparisonNote", () => {
  it("names both periods", () => {
    expect(comparisonNote(COMPARISON)).toBe(
      "Nov 19, 2026 to Dec 19, 2026 (80 reviews) against Oct 19, 2026 to Nov 18, 2026 (70 reviews), days in UTC",
    );
  });

  it("names a full set as the newest 500", () => {
    const previous = {
      ...COMPARISON.previous,
      reviews: REVIEW_THEMES_BASELINE,
    };

    expect(comparisonNote({ ...COMPARISON, previous })).toContain(
      "Oct 19, 2026 to Nov 18, 2026 (newest 500 reviews)",
    );
  });

  it("says when there are too few reviews", () => {
    expect(comparisonNote(null)).toBe(
      "Too few reviews to compare with the period before",
    );
  });

  it("has no note when nothing was compared", () => {
    expect(comparisonNote(undefined)).toBeNull();
  });
});
