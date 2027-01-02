import {
  ActionDroppedKeyword,
  positionWeight,
  TrackedKeywordItem,
  UNSCORED_TRAFFIC,
} from '@asobeast/shared';
import type { ActionRankingDay } from '../action-context';
import { actionFingerprint } from '../action-fingerprint';
import { searchChangedSince } from '../search-change-window';
import { comparableVisibility } from './comparable-visibility';
import {
  confirmedDays,
  confirmedRankings,
  DROP_CONFIRMING_DAYS,
} from './confirmed-checks';
import { droppedSince } from './dropped-keywords';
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
  droppedBy,
  fellEnough,
  Market,
  ownChangeDays,
  UNEXPLAINED_RECENT_DAYS,
  UNEXPLAINED_WINDOW_DAYS,
  VisibilityShift,
  visibilityShift,
} from './unexplained-drop-market';
import { dateBefore, dateDaysAgo, daysBetween, windowStart } from './window';

const DROP_SHOWN_DAYS = 7;

const lastToldDay = (changedOn: string): string =>
  dateBefore(changedOn, DROP_SHOWN_DAYS - REGRESSION_WINDOW_DAYS - 1);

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

function agedChangeDay(market: Market): string | null {
  const start = windowStart(market.now, REGRESSION_WINDOW_DAYS);
  return (
    ownChangeDays(market.app, market.country)
      .filter(
        (day) =>
          day < start &&
          !crossesSearchChange(market, day) &&
          dropAfterChange(market, day).passes,
      )
      .at(-1) ?? null
  );
}

const toldUntilClosing = (
  { app, country }: Market,
  changedOn: string,
): string | undefined =>
  app.closedDrops.get(
    actionFingerprint({
      rule: 'rank.investigate_drop',
      appId: app.id,
      store: app.store,
      country,
      keywordId: null,
      discriminator: changedOn,
    }),
  );

const lastConfirmed = (
  checks: readonly ActionRankingDay[],
): ActionRankingDay | undefined => confirmedDays(checks).at(-1);

function fellSince(market: Market, toldOn: string): boolean {
  const { app, active, now, rankDropThreshold } = market;
  const today = dateDaysAgo(now, 0);
  const rankingDays = new Map<string, ActionRankingDay[]>();
  for (const { keywordId } of active) {
    const checks = app.rankingDaysByKeyword.get(keywordId) ?? [];
    const told = lastConfirmed(checks.filter(({ date }) => date <= toldOn));
    const current = lastConfirmed(checks);
    if (told && current) {
      rankingDays.set(keywordId, [
        { ...told, date: toldOn },
        { ...current, date: today },
      ]);
    }
  }
  const levels = comparableVisibility(active, rankingDays, [toldOn], [today]);
  const dropped = droppedSince({
    checks: 'seen',
    keywords: active,
    rankingDays,
    since: toldOn,
    threshold: rankDropThreshold,
  });
  return (
    levels === null ||
    droppedBy(levels) ||
    dropped.length >= REGRESSION_MIN_DROPPED_KEYWORDS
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

function toldByEarlierDrop(market: Market): string | null {
  const blamed = blamedChangeDay(market);
  const changedOn = blamed ?? agedChangeDay(market);
  if (changedOn === null) return null;
  const toldOn =
    toldUntilClosing(market, changedOn) ??
    (blamed === null ? lastToldDay(changedOn) : null);
  return toldOn !== null && fellSince(market, toldOn) ? null : changedOn;
}

function toldDaysOutOfReach(market: Market): string[] {
  const lastAge = REGRESSION_WINDOW_DAYS + UNEXPLAINED_WINDOW_DAYS;
  const told: string[] = [];
  for (let age = REGRESSION_WINDOW_DAYS; age < lastAge; age += 1) {
    const changedOn = dateDaysAgo(market.now, age);
    const toldOn = toldUntilClosing(market, changedOn);
    const measured = market.active.some(
      (keyword) => sinceChange(market, changedOn)(keyword).length > 0,
    );
    if (toldOn !== undefined && !measured) told.push(toldOn);
  }
  return told;
}

function fellAgainAfter(
  { app, active, rankDropThreshold }: Market,
  { baselineDates, laterDates }: VisibilityShift,
  toldOn: string,
): boolean {
  const before = baselineDates.filter((date) => date > toldOn);
  const since = before.at(-1);
  const levels = comparableVisibility(
    active,
    confirmedRankings(app.rankingDaysByKeyword, active),
    before,
    laterDates.slice(-UNEXPLAINED_RECENT_DAYS),
  );
  if (since === undefined || levels === null) return false;
  const dropped = droppedSince({
    checks: 'confirmed',
    keywords: active,
    rankingDays: app.rankingDaysByKeyword,
    since,
    threshold: rankDropThreshold,
  });
  return fellEnough(levels, dropped);
}

function toldBeforeClosing(market: Market): boolean {
  const told = toldDaysOutOfReach(market);
  const shift =
    told.length === 0
      ? null
      : visibilityShift(market.app, market.country, market.now);
  if (shift === null) return false;
  return told.some(
    (toldOn) =>
      !fellSince(market, toldOn) && !fellAgainAfter(market, shift, toldOn),
  );
}

export function deepensEarlierDrop(
  market: Market,
  dropped: readonly ActionDroppedKeyword[],
): boolean {
  const changedOn = toldByEarlierDrop(market);
  if (changedOn === null) return toldBeforeClosing(market);
  const { keywordIds } = dropAfterChange(market, changedOn);
  const others = visibilityShift(
    withoutPositions(market, keywordIds),
    market.country,
    market.now,
  )?.confirmed;
  if (!others) return false;
  return !fellEnough(
    others,
    dropped.filter(({ keywordId }) => !keywordIds.has(keywordId)),
  );
}
