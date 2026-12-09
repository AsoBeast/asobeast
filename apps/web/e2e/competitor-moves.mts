import type {
  CompetitorMove,
  CompetitorMoveApp,
  CompetitorMoveCheck,
  CompetitorMoveKeyword,
  CompetitorsSinceYesterday,
} from "@asobeast/shared";
import { RANK_DEPTH } from "@asobeast/shared";
import { utcDaysAgo } from "./fixtures.mts";

export const COMPETITOR_MOVES_STATE_COOKIE = "e2e_competitor_moves_state";

const TODAY = utcDaysAgo(0);
const YESTERDAY = utcDaysAgo(1);

export const MOVES_RIVAL: CompetitorMoveApp = {
  id: "comp-1",
  name: "Rival Focus",
  iconUrl: null,
};

export const MOVES_GONE: CompetitorMoveApp = {
  id: "comp-gone",
  name: "Gone Timer",
  iconUrl: null,
};

export const MOVES_POMODORO: CompetitorMoveKeyword = {
  id: "kw-2",
  text: "pomodoro",
  country: "us",
};

const STUDY_TIMER: CompetitorMoveKeyword = {
  id: "kw-3",
  text: "study timer",
  country: "us",
};

export const MOVES_POLISH: CompetitorMoveKeyword = {
  id: "kw-pl-history",
  text: "minutnik skupienia",
  country: "pl",
};

const check = (
  date: string,
  position: number | null,
  resultCount: number | null = null,
): CompetitorMoveCheck => ({
  date,
  position,
  depth: RANK_DEPTH,
  resultCount,
});

const MOVES: CompetitorMove[] = [
  { kind: "delisted", date: YESTERDAY, competitor: MOVES_GONE },
  {
    kind: "version",
    date: TODAY,
    competitor: MOVES_RIVAL,
    from: "2.0.0",
    to: "2.1.0",
  },
  {
    kind: "ratingSpike",
    date: TODAY,
    competitor: MOVES_RIVAL,
    added: 160,
    usual: 20,
  },
  {
    kind: "overtook",
    date: TODAY,
    competitor: MOVES_RIVAL,
    keyword: MOVES_POMODORO,
    you: check(TODAY, 11),
    them: check(TODAY, 8),
  },
  {
    kind: "enteredTopTen",
    date: TODAY,
    competitor: MOVES_RIVAL,
    keyword: MOVES_POLISH,
    from: check(YESTERDAY, null),
    to: check(TODAY, 6),
  },
  {
    kind: "leftTopTen",
    date: TODAY,
    competitor: MOVES_RIVAL,
    keyword: STUDY_TIMER,
    from: check(utcDaysAgo(2), 7),
    to: check(TODAY, null, 0),
  },
];

const since = (moves: CompetitorMove[]): CompetitorsSinceYesterday => ({
  appId: "app-1",
  since: YESTERDAY,
  moves,
});

export const APP_1_COMPETITOR_MOVES = since(MOVES);

export function manyMoves(): CompetitorsSinceYesterday {
  return since(
    Array.from({ length: 11 }, (_, index) => ({
      kind: "version",
      date: TODAY,
      competitor: {
        id: `comp-many-${index + 1}`,
        name: `Rival ${index + 1}`,
        iconUrl: null,
      },
      from: "1.0.0",
      to: `1.${index + 1}.0`,
    })),
  );
}

export function competitorMovesOf(
  appId: string,
  state: string | undefined,
): CompetitorsSinceYesterday {
  if (state === "many") return manyMoves();
  if (state === "quiet" || appId !== "app-1") {
    return { appId, since: YESTERDAY, moves: [] };
  }
  return APP_1_COMPETITOR_MOVES;
}
