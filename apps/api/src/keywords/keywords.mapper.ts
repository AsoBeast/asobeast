import { Keyword, KeywordMetric, KeywordRanking } from '@prisma/client';
import {
  CURRENT_FORMULA_VERSIONS,
  isCheckFresh,
  isKeywordClass,
  isRanked,
  isScoringConfidence,
  isScoringSource,
  KEYWORD_RECENT_POSITION_DAYS,
  KeywordClass,
  KeywordRecentPosition,
  RankMilestoneTier,
  ScoreProvenance,
  ScoreSignals,
  SerpFlag,
  tierOf,
  TrackedKeywordItem,
  utcDayOf,
} from '@asobeast/shared';
import { appOpportunity } from '../scoring/keyword-opportunity';
import {
  readScoreSignals,
  SerpLeader,
  serpLeadersOf,
} from '../scoring/score-signals';
import { contentWords } from './brand-words';
import { dropStreakOf } from './keyword-drop-streak';
import type { RetainedPositionFacts } from './keyword-position-facts';
import { KeywordFieldIndex, reportedSource } from './keyword-field-index';
import type { KeywordMarker } from './keyword-marks';
import { sharesLeaderName } from './leader-brands';
import type { OwnIdentity } from './leader-words';

const DELTA_WINDOW_DAYS = 7;

export interface TrackedKeywordRow {
  keywordId: string;
  source: TrackedKeywordItem['source'];
  active: boolean;
  relevance: number | null;
  tags: string[];
  note: string | null;
  keywordClass: string | null;
  createdAt: Date;
  keyword: {
    text: string;
    country: string;
    store: Keyword['store'];
    rankings: Pick<
      KeywordRanking,
      'position' | 'date' | 'depth' | 'resultCount'
    >[];
    metrics: Pick<
      KeywordMetric,
      | 'traffic'
      | 'difficulty'
      | 'date'
      | 'scoringSource'
      | 'formulaVersion'
      | 'confidence'
      | 'capturedAt'
      | 'stats'
    >[];
  };
}

type TrackedMetric = TrackedKeywordRow['keyword']['metrics'][number];

type ScoreEvidence = Pick<TrackedKeywordItem, 'scoreSignals' | 'scoreOutdated'>;

function scoreEvidence(
  metric: TrackedMetric | null,
  store: TrackedKeywordRow['keyword']['store'],
  signals: ScoreSignals | null,
): ScoreEvidence {
  if (!metric) {
    return {};
  }
  return {
    scoreSignals: signals,
    scoreOutdated: metric.formulaVersion !== CURRENT_FORMULA_VERSIONS[store],
  };
}

function toScoreProvenance(
  metric: TrackedMetric | null,
): ScoreProvenance | null {
  if (
    !metric ||
    !isScoringSource(metric.scoringSource) ||
    !metric.formulaVersion ||
    !metric.capturedAt ||
    !isScoringConfidence(metric.confidence)
  ) {
    return null;
  }
  return {
    source: metric.scoringSource,
    formulaVersion: metric.formulaVersion,
    capturedAt: metric.capturedAt.toISOString(),
    confidence: metric.confidence,
  };
}

function positionDelta7d(
  rankings: Pick<KeywordRanking, 'position' | 'date'>[],
): number | null {
  const latest = rankings[0];
  if (!latest || latest.position === null) {
    return null;
  }
  const cutoff = new Date(latest.date);
  cutoff.setUTCDate(cutoff.getUTCDate() - DELTA_WINDOW_DAYS);
  const past = rankings.find(
    (ranking) => ranking.date <= cutoff && ranking.position !== null,
  );
  if (!past || past.position === null) {
    return null;
  }
  return latest.position - past.position;
}

function previousDayPosition(
  rankings: Pick<KeywordRanking, 'position' | 'date'>[],
): number | null {
  const latest = rankings[0];
  if (!latest) {
    return null;
  }
  const target = new Date(latest.date);
  target.setUTCDate(target.getUTCDate() - 1);
  const targetKey = target.toISOString().slice(0, 10);
  const previous = rankings.find(
    (ranking) => ranking.date.toISOString().slice(0, 10) === targetKey,
  );
  return previous ? previous.position : null;
}

type LastRankedFacts = Required<
  Pick<TrackedKeywordItem, 'lastRankedPosition' | 'lastRankedOn'>
>;

const NOT_LOST: LastRankedFacts = {
  lastRankedPosition: null,
  lastRankedOn: null,
};

function lastRankedFacts(
  rankings: Pick<KeywordRanking, 'position' | 'date'>[],
): LastRankedFacts {
  const [latest, ...earlier] = rankings;
  if (!latest || isRanked(latest.position)) {
    return NOT_LOST;
  }
  const found = earlier.find(
    (ranking): ranking is typeof ranking & { position: number } =>
      isRanked(ranking.position),
  );
  return found
    ? { lastRankedPosition: found.position, lastRankedOn: utcDayOf(found.date) }
    : NOT_LOST;
}

export interface HeldFacts {
  bestPosition: number | null;
  positionDeltaFromBest: number | null;
  daysInTier: number | null;
  heldTier: RankMilestoneTier | null;
}

export function heldFacts(
  hold: RetainedPositionFacts | null,
  latestPosition: number | null,
  active: boolean,
  today: Date,
): HeldFacts {
  if (!hold) {
    return {
      bestPosition: null,
      positionDeltaFromBest: null,
      daysInTier: null,
      heldTier: null,
    };
  }
  const bestPosition =
    hold.bestPosition != null && latestPosition !== null
      ? Math.min(hold.bestPosition, latestPosition)
      : (hold.bestPosition ?? null);
  const fresh = isCheckFresh(hold.latestDate, utcDayOf(today));
  const daysInTier =
    hold.daysInTier != null && active && fresh ? hold.daysInTier : null;
  return {
    bestPosition,
    positionDeltaFromBest:
      latestPosition !== null && bestPosition !== null
        ? latestPosition - bestPosition
        : null,
    daysInTier,
    heldTier: daysInTier === null ? null : tierOf(hold.latestPosition),
  };
}

type PositionFacts = Pick<
  TrackedKeywordItem,
  | 'latestPosition'
  | 'latestDepth'
  | 'latestResultCount'
  | 'latestCheckedOn'
  | 'previousPosition'
  | 'positionDelta1d'
  | 'positionDelta7d'
> &
  LastRankedFacts &
  Partial<
    Pick<
      TrackedKeywordItem,
      | 'bestPosition'
      | 'positionDeltaFromBest'
      | 'daysInTier'
      | 'heldTier'
      | 'dropStreak'
      | 'recentPositions'
    >
  >;

function dropStreakFact(
  rankings: TrackedKeywordRow['keyword']['rankings'],
  active: boolean,
  today: Date,
): number | null {
  const latest = rankings[0];
  if (
    !active ||
    !latest ||
    !isCheckFresh(utcDayOf(latest.date), utcDayOf(today))
  ) {
    return null;
  }
  return dropStreakOf(rankings);
}

export function recentPositions(
  rankings: Pick<KeywordRanking, 'position' | 'date'>[],
): KeywordRecentPosition[] {
  const latest = rankings[0];
  if (!latest) return [];
  const from = new Date(latest.date);
  from.setUTCDate(from.getUTCDate() - (KEYWORD_RECENT_POSITION_DAYS - 1));
  return rankings
    .filter((ranking) => ranking.date >= from)
    .map((ranking) => ({
      date: utcDayOf(ranking.date),
      position: ranking.position,
    }))
    .reverse();
}

function positionFacts(
  rankings: TrackedKeywordRow['keyword']['rankings'],
  hold: RetainedPositionFacts | null | undefined,
  active: boolean,
): PositionFacts {
  const latest = rankings[0] ?? null;
  const latestPosition = latest?.position ?? null;
  const previousPosition = previousDayPosition(rankings);
  const today = new Date();
  return {
    latestPosition,
    latestDepth: latest?.depth ?? null,
    latestResultCount: latest?.resultCount ?? null,
    latestCheckedOn: latest ? utcDayOf(latest.date) : null,
    previousPosition,
    positionDelta1d:
      latestPosition !== null && previousPosition !== null
        ? latestPosition - previousPosition
        : null,
    positionDelta7d: positionDelta7d(rankings),
    ...lastRankedFacts(rankings),
    ...(hold === undefined
      ? {}
      : {
          ...heldFacts(hold, latestPosition, active, today),
          dropStreak: dropStreakFact(rankings, active, today),
          recentPositions: recentPositions(rankings),
        }),
  };
}

export type KeywordClassOf = (keyword: {
  text: string;
  country: string;
  flags: readonly SerpFlag[];
  serpRelevance: number | null;
  leaders?: readonly SerpLeader[];
}) => KeywordClass;

export interface AppFacts {
  snapshotText: string;
  marketTexts?: ReadonlyMap<string, string>;
  inKeywordField?: KeywordFieldIndex;
  uncovered?: (keyword: { country: string; text: string }) => boolean;
  marks?: KeywordMarker;
  classOf?: KeywordClassOf;
  ownIdentityOf?: (country: string) => OwnIdentity;
}

export function classFacts(
  row: Pick<TrackedKeywordRow, 'keywordClass'> & {
    keyword: Pick<TrackedKeywordRow['keyword'], 'text' | 'country'>;
  },
  { classOf, ownIdentityOf }: Pick<AppFacts, 'classOf' | 'ownIdentityOf'>,
  signals: ScoreSignals | null,
  leaders: readonly SerpLeader[],
): Pick<
  TrackedKeywordItem,
  'keywordClass' | 'keywordClassSource' | 'possibleBrand'
> {
  if (!classOf) return {};
  if (isKeywordClass(row.keywordClass)) {
    return { keywordClass: row.keywordClass, keywordClassSource: 'owner' };
  }
  const keywordClass = classOf({
    text: row.keyword.text,
    country: row.keyword.country,
    flags: signals?.flags ?? [],
    serpRelevance: signals?.serpRelevance ?? null,
    leaders,
  });
  const possibleBrand =
    keywordClass === 'generic' &&
    ownIdentityOf !== undefined &&
    sharesLeaderName(
      contentWords(row.keyword.text),
      leaders,
      ownIdentityOf(row.keyword.country),
    );
  return {
    keywordClass,
    keywordClassSource: 'detected',
    ...(possibleBrand ? { possibleBrand } : {}),
  };
}

function listingMarks(
  app: AppFacts,
  keyword: TrackedKeywordRow['keyword'],
): Pick<TrackedKeywordItem, 'matchedIn'> {
  const segments = app.marks?.(keyword) ?? null;
  return segments ? { matchedIn: segments } : {};
}

const NO_APP_FACTS: AppFacts = { snapshotText: '' };

export function toTrackedKeywordItem(
  row: TrackedKeywordRow,
  app: AppFacts = NO_APP_FACTS,
  serpVolatility7d: number | null = null,
  hold?: RetainedPositionFacts | null,
): TrackedKeywordItem {
  const metric = row.keyword.metrics[0] ?? null;
  const positions = positionFacts(row.keyword.rankings, hold, row.active);
  const { latestPosition, latestDepth } = positions;
  const traffic = metric?.traffic ?? null;
  const difficulty = metric?.difficulty ?? null;
  const source = reportedSource(
    row.source,
    app.inKeywordField?.(row.keyword.country, row.keyword.text) ?? false,
  );
  const stats = metric?.stats;
  const signals = readScoreSignals(stats);
  const { volume, relevance, opportunity } = appOpportunity({
    source,
    keywordText: row.keyword.text,
    snapshotText: app.marketTexts?.get(row.keyword.country) ?? app.snapshotText,
    relevanceOverride: row.relevance,
    traffic,
    difficulty,
    ranking: { position: latestPosition, checked: latestDepth !== null },
  });
  return {
    keywordId: row.keywordId,
    text: row.keyword.text,
    country: row.keyword.country,
    source,
    active: row.active,
    ...positions,
    traffic,
    difficulty,
    volume,
    relevance,
    opportunity,
    bucket: null,
    scoredAt: metric ? metric.date.toISOString().slice(0, 10) : null,
    scoreProvenance: toScoreProvenance(metric),
    serpVolatility7d,
    ...scoreEvidence(metric, row.keyword.store, signals),
    tags: row.tags,
    note: row.note,
    trackedAt: row.createdAt.toISOString(),
    ...(app.uncovered && row.active
      ? { uncovered: app.uncovered(row.keyword) }
      : {}),
    ...listingMarks(app, row.keyword),
    ...classFacts(row, app, signals, serpLeadersOf(stats)),
  };
}
