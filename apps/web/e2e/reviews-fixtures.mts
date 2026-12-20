import type {
  RatingsHistory,
  ReviewThemes,
  ReviewThemesComparison,
} from "@asobeast/shared";
import {
  GROWING_PLAY_HISTORY,
  GROWING_RATINGS_HISTORY,
  grownRatingsPoints,
  grownStarCounts,
  PLAY_NEW_STARS,
  splitStars,
  utcDaysAgo,
} from "./fixtures.mts";

export const RATINGS_HISTORY_COOKIE = "e2e_ratings";

export const HISTOGRAM_FAILING_COOKIE = "e2e_histogram_failing";

export const RIVALS_FAILING_COOKIE = "e2e_rivals_failing";

export const COMPARED_THEMES_COOKIE = "e2e_themes_compared";

const SHORT_RATINGS_HISTORY: RatingsHistory = {
  points: [
    { date: utcDaysAgo(1), ratingAvg: 4.4, ratingCount: 180 },
    { date: utcDaysAgo(0), ratingAvg: 4.4, ratingCount: 184 },
  ],
};

const DROPPING_RATINGS_HISTORY: RatingsHistory = {
  points: Array.from({ length: 30 }, (_, index) => ({
    date: utcDaysAgo(29 - index),
    ratingAvg: index < 22 ? 4.6 : 4.6 - (index - 21) * 0.05,
    ratingCount: 5000 + index * 12 + (index > 21 ? (index - 21) * 40 : 0),
  })),
};

const SINGLE_RATINGS_HISTORY: RatingsHistory = {
  points: [{ date: utcDaysAgo(0), ratingAvg: 4.4, ratingCount: 184 }],
};

const THIN_RATINGS_HISTORY: RatingsHistory = {
  points: grownRatingsPoints(
    { daysAgo: 30, count: 500, average: 4.3 },
    Array.from({ length: 30 }, (_, day) => (day % 10 === 9 ? 1 : 0)),
    4.7,
  ),
};

const RESET_RATINGS_HISTORY: RatingsHistory = {
  points: [
    ...grownRatingsPoints(
      { daysAgo: 30, count: 4400, average: 4.4 },
      Array<number>(15).fill(40),
      4.6,
    ),
    ...grownRatingsPoints(
      { daysAgo: 14, count: 1000, average: 4.5 },
      Array<number>(14).fill(40),
      4.6,
    ),
  ],
};

const PLAY_SPREAD = [2, 3, 5, 20, 70] as const;

const BARE_PLAY_RATINGS_HISTORY: RatingsHistory = {
  points: GROWING_PLAY_HISTORY.points.map(
    ({ date, ratingAvg, ratingCount }) => ({ date, ratingAvg, ratingCount }),
  ),
};

const RESET_PLAY_RATINGS_HISTORY: RatingsHistory = {
  points: [
    ...grownStarCounts(
      { daysAgo: 30, counts: splitStars(5000, PLAY_SPREAD) },
      Array.from({ length: 15 }, () => PLAY_NEW_STARS),
    ),
    ...grownStarCounts(
      { daysAgo: 14, counts: splitStars(1000, PLAY_SPREAD) },
      Array.from({ length: 14 }, () => PLAY_NEW_STARS),
    ),
  ],
};

const THIN_PLAY_RATINGS_HISTORY: RatingsHistory = {
  points: grownStarCounts(
    { daysAgo: 1, counts: splitStars(500, PLAY_SPREAD) },
    [splitStars(2, [0, 0, 0, 1, 1])],
  ),
};

export const RATINGS_HISTORY_SETS: Record<string, RatingsHistory> = {
  single: SINGLE_RATINGS_HISTORY,
  short: SHORT_RATINGS_HISTORY,
  drop: DROPPING_RATINGS_HISTORY,
  growth: GROWING_RATINGS_HISTORY,
  thin: THIN_RATINGS_HISTORY,
  reset: RESET_RATINGS_HISTORY,
  playGrowth: GROWING_PLAY_HISTORY,
  playReset: RESET_PLAY_RATINGS_HISTORY,
  playBare: BARE_PLAY_RATINGS_HISTORY,
  playThin: THIN_PLAY_RATINGS_HISTORY,
};

const THEMES_COMPARISON: ReviewThemesComparison = {
  period: { from: utcDaysAgo(30), to: utcDaysAgo(0), reviews: 80 },
  previous: { from: utcDaysAgo(61), to: utcDaysAgo(31), reviews: 500 },
  faded: [
    {
      phrase: "encountered a fatal error",
      kind: "complaint",
      periodMentions: 0,
      previousMentions: 45,
    },
    {
      phrase: "easy to use widget",
      kind: "praise",
      periodMentions: 1,
      previousMentions: 40,
    },
  ],
};

const COMPARED_THEMES: ReviewThemes = {
  themes: [
    {
      phrase: "crashes",
      kind: "complaint",
      mentions: 12,
      negative: 11,
      change: "rising",
      periodMentions: 12,
      previousMentions: 24,
    },
    {
      phrase: "cannot restore purchases",
      kind: "complaint",
      mentions: 8,
      negative: 8,
      change: "new",
      periodMentions: 8,
      previousMentions: 0,
    },
    {
      phrase: "dark mode",
      kind: "complaint",
      mentions: 9,
      negative: 6,
      change: "steady",
      periodMentions: 9,
      previousMentions: 50,
    },
    {
      phrase: "focus timer",
      kind: "praise",
      mentions: 2,
      negative: 0,
      change: "fading",
      periodMentions: 2,
      previousMentions: 60,
    },
  ],
  reviews: 80,
  negativeScoreMax: 2,
  comparison: THEMES_COMPARISON,
};

export function comparedThemesOf(
  themes: ReviewThemes,
  state: string | undefined,
): ReviewThemes {
  if (state === "few") return { ...themes, comparison: null };
  if (state === "faded") return { ...COMPARED_THEMES, themes: [] };
  return COMPARED_THEMES;
}
