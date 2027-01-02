export const KEYWORD_DIFFICULTY_SIGNALS = [
  'titleGap',
  'weakCompetitors',
  'activeMarket',
] as const;
export type KeywordDifficultySignal =
  (typeof KEYWORD_DIFFICULTY_SIGNALS)[number];

export interface KeywordDifficultyWeakestApp {
  storeAppId: string | null;
  title: string;
  ratingCount: number;
  position: number;
}

export interface KeywordDifficultyTier {
  top: 5 | 10 | 20;
  difficulty100: number;
  apps: number;
  medianRatingCount: number | null;
  weakestApp: KeywordDifficultyWeakestApp | null;
}

export interface KeywordDifficulty {
  keywordId: string;
  text: string;
  tiers: KeywordDifficultyTier[];
  signals: KeywordDifficultySignal[];
  entryDifficulty100?: number;
  scoredOn: string | null;
  scoreOutdated?: boolean;
}
