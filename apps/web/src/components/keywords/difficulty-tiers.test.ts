import { describe, expect, it } from "vitest";
import type { KeywordDifficulty } from "@asobeast/shared";
import { difficultyTierLines, difficultyTierRows } from "./difficulty-tiers";

const difficulty = (
  overrides: Partial<KeywordDifficulty> = {},
): KeywordDifficulty => ({
  keywordId: "kw-1",
  text: "quiz",
  tiers: [],
  signals: [],
  scoredOn: "2026-07-01",
  ...overrides,
});

const tier = {
  top: 5,
  difficulty100: 62,
  apps: 5,
  medianRatingCount: 900,
  weakestApp: {
    storeAppId: "1",
    title: "Tiny Quiz",
    ratingCount: 1240,
    position: 4,
  },
} as const;

describe("difficultyTierRows", () => {
  it("names the weakest app of a tier", () => {
    expect(difficultyTierRows(difficulty({ tiers: [tier] }))).toEqual([
      {
        label: "Top 5",
        value: 62,
        weakest: { title: "Tiny Quiz", ratings: "1,240 ratings" },
      },
    ]);
  });

  it("says one rating and leaves out an unknown weakest app", () => {
    const single = { ...tier.weakestApp, ratingCount: 1 };
    const rows = difficultyTierRows(
      difficulty({
        tiers: [
          { ...tier, weakestApp: single },
          { ...tier, top: 10, apps: 10, weakestApp: null },
        ],
      }),
    );
    expect(rows.map((row) => row.weakest)).toEqual([
      { title: "Tiny Quiz", ratings: "1 rating" },
      null,
    ]);
  });

  it("counts the apps of a tier the page does not fill", () => {
    const rows = difficultyTierRows(
      difficulty({
        tiers: [
          { ...tier, apps: 1 },
          { ...tier, top: 10, apps: 4 },
          { ...tier, top: 20, apps: 20 },
        ],
      }),
    );
    expect(rows.map((row) => row.label)).toEqual([
      "Top 5 (1 app)",
      "Top 10 (4 apps)",
      "Top 20",
    ]);
  });
});

describe("difficultyTierLines", () => {
  it("says nothing when nothing stands out", () => {
    expect(difficultyTierLines(difficulty())).toEqual([]);
  });

  it("says the tiers use the current formula only beside an outdated score", () => {
    expect(difficultyTierLines(difficulty({ scoreOutdated: true }))).toEqual([
      "Tiers use the current formula.",
    ]);
    expect(difficultyTierLines(difficulty({ scoreOutdated: false }))).toEqual(
      [],
    );
  });

  it("words the brand page and every signal", () => {
    expect(
      difficultyTierLines(
        difficulty({
          entryDifficulty100: 0,
          signals: ["activeMarket", "titleGap", "weakCompetitors"],
        }),
      ),
    ).toEqual([
      "Without the leading brand, difficulty is 0.",
      "Fewer than 3 of the top 10 titles use this phrase.",
      "At least 3 of the top 10 have fewer than 1,000 ratings.",
      "At least 2 of the top 10 were released in the 12 months before this score.",
    ]);
  });

  it("skips a signal it does not know", () => {
    const signals = ["later"] as unknown as KeywordDifficulty["signals"];
    expect(difficultyTierLines(difficulty({ signals }))).toEqual([]);
  });
});
