import {
  ActionDroppedKeyword,
  positionWeight,
  TrackedKeywordItem,
  UNSCORED_TRAFFIC,
} from '@asobeast/shared';
import type { ActionRankingDay } from '../action-context';
import { actionFingerprint } from '../action-fingerprint';
import { searchChangedSince } from '../search-change-window';
import { confirmedDays, DROP_CONFIRMING_DAYS } from './confirmed-checks';
import {
  blamedChangeDay,
  REGRESSION_MEAN_DAYS,
  REGRESSION_MIN_DROPPED_KEYWORDS,
  REGRESSION_MIN_VISIBILITY_DROP,
  REGRESSION_ONSET_MAX_DAYS,
  REGRESSION_RECOVERY_TOLERANCE,
  REGRESSION_WINDOW_DAYS,
} from './rank-investigate-drop';
import {
  fellEnough,
  Market,
  ownChangeDays,
  visibilityShift,
} from './unexplained-drop-market';
import { daysBetween, windowStart } from './window';

interface SinceChange {
  keywordId: string;
  traffic: number;
  level: number;
  place: number | null;
  later: ActionRankingDay[];
}

type Fell = (keyword: SinceChange, check: ActionRankingDay) => boolean;

const levelOf = ({ position }: ActionRankingDay): number =>
  100 * positionWeight(position);

const meanLevel = (checks: readonly ActionRankingDay[]): number =>
  checks.reduce((sum, check) => sum + levelOf(check), 0) / checks.length;

const sinceChange =
  ({ app }: Market, changedOn: string) =>
  ({ keywordId, traffic }: TrackedKeywordItem): SinceChange[] => {
    const checks = confirmedDays(app.rankingDaysByKeyword.get(keywordId) ?? []);
    const before = checks
      .filter(({ date }) => date < changedOn)
      .slice(-REGRESSION_MEAN_DAYS);
    const last = before.at(-1);
    return last === undefined
      ? []
      : [
          {
            keywordId,
            traffic: traffic ?? UNSCORED_TRAFFIC,
            level: meanLevel(before),
            place: last.position,
            later: checks.filter(({ date }) => date >= changedOn),
          },
        ];
  };

const lostPlaces =
  (threshold: number): Fell =>
  ({ place }, { position }) =>
    place !== null && (position === null || position - place >= threshold);

const lostVisibility: Fell = ({ level }, check) =>
  level - levelOf(check) >= REGRESSION_MIN_VISIBILITY_DROP;

function lastingFallStart(keyword: SinceChange, fell: Fell): string | null {
  let start: string | null = null;
  let back = 0;
  for (const check of keyword.later) {
    if (fell(keyword, check)) {
      start ??= check.date;
      back = 0;
    } else if (
      levelOf(check) >=
      keyword.level - REGRESSION_RECOVERY_TOLERANCE
    ) {
      back += 1;
      if (back === DROP_CONFIRMING_DAYS) start = null;
    } else {
      back = 0;
    }
  }
  return start;
}

function lostAfter(changedOn: string, { level, later }: SinceChange): number {
  const levels = later
    .filter(
      ({ date }) => daysBetween(changedOn, date) <= REGRESSION_ONSET_MAX_DAYS,
    )
    .map(levelOf);
  return level - Math.min(level, ...levels);
}

function makeADrop(
  fallen: readonly SinceChange[],
  keywords: readonly SinceChange[],
  changedOn: string,
): boolean {
  if (fallen.length >= REGRESSION_MIN_DROPPED_KEYWORDS) return true;
  const total = keywords.reduce((sum, { traffic }) => sum + traffic, 0);
  const lost = fallen.reduce(
    (sum, keyword) => sum + keyword.traffic * lostAfter(changedOn, keyword),
    0,
  );
  return total > 0 && lost / total >= REGRESSION_MIN_VISIBILITY_DROP;
}

interface DropAfterChange {
  keywordIds: ReadonlySet<string>;
  passes: boolean;
}

function dropAfterChange(market: Market, changedOn: string): DropAfterChange {
  const keywords = market.active.flatMap(sinceChange(market, changedOn));
  const fellAfterChange = (fell: Fell) =>
    keywords.filter((keyword) => {
      const start = lastingFallStart(keyword, fell);
      return (
        start !== null &&
        daysBetween(changedOn, start) <= REGRESSION_ONSET_MAX_DAYS
      );
    });
  const byPlaces = lostPlaces(market.rankDropThreshold);
  const byEither: Fell = (keyword, check) =>
    byPlaces(keyword, check) || lostVisibility(keyword, check);
  const named = fellAfterChange(byPlaces);
  const fallen = makeADrop(named, keywords, changedOn)
    ? named
    : fellAfterChange(byEither);
  return {
    keywordIds: new Set(fallen.map(({ keywordId }) => keywordId)),
    passes: makeADrop(fallen, keywords, changedOn),
  };
}

export interface FreshFall {
  comparedFrom: string;
  fellOn: string | null;
  mayHaveStartedEarlier: boolean;
  dropped: readonly ActionDroppedKeyword[];
}

function crossesSearchChange(
  { app, country, searchChanges, now }: Market,
  changedOn: string,
): boolean {
  const [comparedFrom] = (app.visibilityByCountry.get(country) ?? [])
    .map(({ date }) => date)
    .filter((date) => date < changedOn)
    .sort()
    .slice(-REGRESSION_MEAN_DAYS);
  return (
    comparedFrom !== undefined &&
    searchChangedSince(searchChanges, comparedFrom, now)
  );
}

function agedChangeDay(
  market: Market,
  { fellOn, mayHaveStartedEarlier }: FreshFall,
): string | null {
  if (fellOn === null) return null;
  const start = windowStart(market.now, REGRESSION_WINDOW_DAYS);
  const lastShownDays = REGRESSION_WINDOW_DAYS - DROP_CONFIRMING_DAYS;
  return (
    ownChangeDays(market.app, market.country)
      .filter(
        (day) =>
          day < start &&
          (mayHaveStartedEarlier ||
            daysBetween(day, fellOn) <= lastShownDays) &&
          !crossesSearchChange(market, day) &&
          dropAfterChange(market, day).passes,
      )
      .at(-1) ?? null
  );
}

function closedBefore(
  { app, country }: Market,
  changedOn: string,
  { comparedFrom, fellOn, mayHaveStartedEarlier }: FreshFall,
): boolean {
  const startedNoEarlierThan = mayHaveStartedEarlier ? comparedFrom : fellOn;
  const closedOn = app.closedDrops.get(
    actionFingerprint({
      rule: 'rank.investigate_drop',
      appId: app.id,
      store: app.store,
      country,
      keywordId: null,
      discriminator: changedOn,
    }),
  );
  return (
    closedOn !== undefined &&
    (startedNoEarlierThan === null || closedOn < startedNoEarlierThan)
  );
}

function withoutPositions(
  { app }: Market,
  keywordIds: ReadonlySet<string>,
): Market['app'] {
  return {
    ...app,
    rankingDaysByKeyword: new Map(
      [...app.rankingDaysByKeyword].map(([keywordId, days]) => [
        keywordId,
        keywordIds.has(keywordId)
          ? days.map((day) => ({ ...day, position: null }))
          : days,
      ]),
    ),
  };
}

export function deepensEarlierDrop(market: Market, fall: FreshFall): boolean {
  const changedOn = blamedChangeDay(market) ?? agedChangeDay(market, fall);
  if (changedOn === null || closedBefore(market, changedOn, fall)) {
    return false;
  }
  const { keywordIds } = dropAfterChange(market, changedOn);
  const others = visibilityShift(
    withoutPositions(market, keywordIds),
    market.country,
    market.now,
  )?.confirmed;
  if (!others) return false;
  return !fellEnough(
    others,
    fall.dropped.filter(({ keywordId }) => !keywordIds.has(keywordId)),
  );
}
