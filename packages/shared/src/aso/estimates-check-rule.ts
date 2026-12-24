export const ESTIMATES_CHECK_RULE = {
  firstMonth: '2026-08',
  minCheckedDaysShare: 0.9,
  GOOGLE_PLAY: {
    minPairs: 50,
    minApps: 5,
    minInsideShare: 0.7,
    minMedianRatio: 0.5,
    maxMedianRatio: 2,
    minRankCorrelation: 0.5,
    minTrackedInstallShare: 0.9,
    wellRankedPosition: 10,
  },
  APP_STORE: { minApps: 3, minAppMonths: 6 },
} as const;
