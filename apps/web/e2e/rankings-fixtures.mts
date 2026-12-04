import type {
  AppAnnotationItem,
  ComparedKeyword,
  RankingsComparison,
  SerpMovers,
} from "@asobeast/shared";
import { utcDaysAgo } from "./fixtures.mts";

export const RANKINGS_EDGE_COOKIE = "e2e-rankings-edge";

export const LONG_ENTRANT_TITLE =
  "Pomodoro Focus Timer and Study Planner for Deep Work Sessions";

export const RTL_ENTRANT_KEYWORD = "مؤقت التركيز";

export const windowAnnotations = (): AppAnnotationItem[] => [
  {
    id: "annotation-window-1",
    appId: "app-1",
    date: utcDaysAgo(3),
    label: "Release 5.20.0",
    market: null,
    tag: "release",
    createdAt: "2026-10-01T09:00:00.000Z",
  },
  {
    id: "annotation-window-2",
    appId: "app-1",
    date: utcDaysAgo(6),
    label:
      "Autumn campaign with a label long enough to wrap onto a second line",
    market: "de",
    tag: "campaign",
    createdAt: "2026-10-05T09:00:00.000Z",
  },
];

export const edgeSerpMovers = (): SerpMovers => ({
  windowDays: 7,
  items: [
    {
      date: utcDaysAgo(1),
      keywordId: "kw-1",
      text: "focus timer",
      position: 3,
      storeAppId: "123456789",
      title: "Focus Timer",
      appId: "app-1",
      isCompetitor: false,
    },
    {
      date: utcDaysAgo(1),
      keywordId: "kw-2",
      text: RTL_ENTRANT_KEYWORD,
      position: 7,
      storeAppId: "rtl-store",
      title: "مؤقت بومودورو",
      appId: null,
      isCompetitor: false,
    },
    {
      date: utcDaysAgo(2),
      keywordId: "kw-3",
      text: "study timer for students preparing for long exams",
      position: 9,
      storeAppId: "long-store",
      title: LONG_ENTRANT_TITLE,
      appId: null,
      isCompetitor: false,
    },
  ],
});

const compared = (
  keywordId: string,
  text: string,
  [from, to]: [number | null, number | null],
  extra: Partial<ComparedKeyword> = {},
): ComparedKeyword => ({
  keywordId,
  text,
  country: "us",
  from,
  fromDepth: 200,
  to,
  toDepth: 200,
  isNew: false,
  ...extra,
});

const NEW_KEYWORD = { fromDepth: null, isNew: true };

export const COMPARE_FROM_DAYS_AGO = 30;

export const app1RankingsComparison = (): RankingsComparison => {
  const deepWork = compared("kw-6", "deep work", [null, 9], NEW_KEYWORD);
  const studyTimer = compared("kw-3", "study timer", [null, 7]);
  const focusMusic = compared("kw-7", "focus music", [4, null]);
  const productivity = compared("kw-4", "productivity app", [55, null], {
    toResultCount: 0,
  });
  return {
    from: {
      requested: utcDaysAgo(COMPARE_FROM_DAYS_AGO),
      day: utcDaysAgo(COMPARE_FROM_DAYS_AGO),
      distribution: {
        top1: 0,
        top3: 0,
        top10: 2,
        top50: 3,
        beyond: 1,
        unranked: 1,
      },
      ranked: 4,
      visibility: 18.4,
      averagePosition: 19.8,
      keywords: 6,
      unchecked: 1,
    },
    to: {
      requested: utcDaysAgo(0),
      day: utcDaysAgo(0),
      distribution: {
        top1: 0,
        top3: 1,
        top10: 3,
        top50: 4,
        beyond: 0,
        unranked: 2,
      },
      ranked: 4,
      visibility: 31.2,
      averagePosition: 7.8,
      keywords: 6,
      unchecked: 0,
    },
    newKeywords: 1,
    enteredTopTen: [
      compared("kw-1", "focus timer", [14, 3]),
      studyTimer,
      deepWork,
    ],
    leftTopTen: [focusMusic, compared("kw-2", "pomodoro", [6, 12])],
    newlyRanked: [studyTimer, deepWork],
    noLongerRanked: [focusMusic, productivity],
    changes: [
      {
        id: "compare-chg-1",
        appId: "app-1",
        appName: "Focus Timer",
        isCompetitor: false,
        field: "title",
        before: "Focus Timer",
        after: "Focus Timer Pro",
        capturedAt: `${utcDaysAgo(12)}T08:00:00.000Z`,
      },
      {
        id: "compare-chg-2",
        appId: "app-1",
        appName: "Focus Timer",
        isCompetitor: false,
        field: "subtitle",
        before: "Pomodoro and study",
        after: "Deep work and study",
        capturedAt: `${utcDaysAgo(20)}T08:00:00.000Z`,
      },
    ],
    annotations: [
      {
        id: "compare-annotation-1",
        appId: "app-1",
        date: utcDaysAgo(15),
        label: "Release 5.18.0",
        market: null,
        tag: "release",
        createdAt: "2026-10-01T09:00:00.000Z",
      },
    ],
    checkDays: [
      ...[0, 1, 2, 3, 4, 5, 6, 7].map(utcDaysAgo),
      utcDaysAgo(COMPARE_FROM_DAYS_AGO),
      utcDaysAgo(33),
    ],
  };
};

const emptyDistribution = {
  top1: 0,
  top3: 0,
  top10: 0,
  top50: 0,
  beyond: 0,
  unranked: 0,
};

const emptySide = (requested: string) => ({
  requested,
  day: null,
  distribution: emptyDistribution,
  ranked: 0,
  visibility: 0,
  averagePosition: null,
  keywords: 0,
  unchecked: 0,
});

export const emptyRankingsComparison = (): RankingsComparison => ({
  from: emptySide(utcDaysAgo(COMPARE_FROM_DAYS_AGO)),
  to: emptySide(utcDaysAgo(0)),
  newKeywords: 0,
  enteredTopTen: [],
  leftTopTen: [],
  newlyRanked: [],
  noLongerRanked: [],
  changes: [],
  annotations: [],
  checkDays: [],
});
