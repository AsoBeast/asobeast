import type { KeywordDifficulty } from "@asobeast/shared";

export const DIFFICULTY_FAILING_COOKIE = "e2e-fail-difficulty";

const UNSCORED: Omit<KeywordDifficulty, "keywordId"> = {
  text: "",
  tiers: [],
  signals: [],
  scoredOn: null,
};

const DIFFICULTIES: Record<string, Omit<KeywordDifficulty, "keywordId">> = {
  "kw-1": {
    text: "focus timer",
    tiers: [
      {
        top: 5,
        difficulty100: 58,
        apps: 5,
        medianRatingCount: 82_000,
        weakestApp: {
          storeAppId: "901",
          title: "Deep Focus",
          ratingCount: 12_400,
          position: 4,
        },
      },
      {
        top: 10,
        difficulty100: 40,
        apps: 10,
        medianRatingCount: 45_000,
        weakestApp: {
          storeAppId: "902",
          title: "Tiny Timer",
          ratingCount: 240,
          position: 8,
        },
      },
      {
        top: 20,
        difficulty100: 33,
        apps: 20,
        medianRatingCount: 2_100,
        weakestApp: null,
      },
    ],
    signals: ["titleGap", "weakCompetitors"],
    scoredOn: "2026-07-01",
  },
  "kw-2": {
    text: "pomodoro",
    tiers: [
      {
        top: 5,
        difficulty100: 78,
        apps: 5,
        medianRatingCount: 64_000,
        weakestApp: null,
      },
    ],
    signals: [],
    entryDifficulty100: 44,
    scoredOn: "2026-07-01",
  },
  "kw-3": {
    text: "study timer",
    tiers: [
      {
        top: 5,
        difficulty100: 21,
        apps: 4,
        medianRatingCount: 310,
        weakestApp: null,
      },
      {
        top: 10,
        difficulty100: 21,
        apps: 4,
        medianRatingCount: 310,
        weakestApp: null,
      },
    ],
    signals: [],
    scoredOn: "2026-07-01",
    scoreOutdated: true,
  },
};

export const difficultyOf = (keywordId: string): KeywordDifficulty => ({
  keywordId,
  ...(DIFFICULTIES[keywordId] ?? UNSCORED),
});
