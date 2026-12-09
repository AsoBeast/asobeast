import {
  COMPETITOR_MOVE_KINDS,
  CompetitorMove,
  CompetitorMoveApp,
  CompetitorMoveCheck,
  CompetitorMoveKeyword,
  utcDayOf,
} from '@asobeast/shared';
import { RankMove, rankMoveSince } from './competitor-rank-moves';
import { DailyCounts, newestRatingSpike } from './competitor-rating-spike';
import { DepthCheck } from './competitor-recent-checks';

export interface VersionEventRow {
  before: string | null;
  after: string | null;
  capturedAt: Date;
}

export interface MovesCompetitor {
  app: CompetitorMoveApp;
  delistedAt: Date | null;
  versions: readonly VersionEventRow[];
  ratingCounts: DailyCounts;
}

export interface MovesKeyword {
  keyword: CompetitorMoveKeyword;
  checks: ReadonlyMap<string, readonly DepthCheck[]>;
}

export interface MovesInput {
  appId: string;
  since: string;
  today: string;
  competitors: readonly MovesCompetitor[];
  keywords: readonly MovesKeyword[];
}

interface OrderedMove {
  move: CompetitorMove;
  competitorOrder: number;
}

const toMoveCheck = ({
  date,
  position,
  depth,
  resultCount,
}: DepthCheck): CompetitorMoveCheck => ({ date, position, depth, resultCount });

type KnownVersion = VersionEventRow & { after: string };

function versionMove(
  competitor: MovesCompetitor,
  since: string,
): CompetitorMove[] {
  const newest = competitor.versions
    .filter(
      (event): event is KnownVersion =>
        event.after !== null && utcDayOf(event.capturedAt) >= since,
    )
    .reduce<KnownVersion | null>(
      (latest, event) =>
        latest === null || event.capturedAt > latest.capturedAt
          ? event
          : latest,
      null,
    );
  return newest === null
    ? []
    : [
        {
          kind: 'version',
          date: utcDayOf(newest.capturedAt),
          competitor: competitor.app,
          from: newest.before,
          to: newest.after,
        },
      ];
}

function ratingSpikeMove(
  competitor: MovesCompetitor,
  { since, today }: MovesInput,
): CompetitorMove[] {
  const spike = newestRatingSpike(competitor.ratingCounts, since, today);
  return spike === null
    ? []
    : [{ kind: 'ratingSpike', competitor: competitor.app, ...spike }];
}

function toCompetitorMove(
  move: RankMove,
  competitor: CompetitorMoveApp,
  keyword: CompetitorMoveKeyword,
): CompetitorMove {
  const base = { date: move.date, competitor, keyword };
  return move.kind === 'overtook'
    ? {
        ...base,
        kind: move.kind,
        you: toMoveCheck(move.you),
        them: toMoveCheck(move.rival),
      }
    : {
        ...base,
        kind: move.kind,
        from: toMoveCheck(move.from),
        to: toMoveCheck(move.to),
      };
}

function rankMoves(
  competitor: MovesCompetitor,
  { appId, since, keywords }: MovesInput,
): CompetitorMove[] {
  return keywords.flatMap(({ keyword, checks }) => {
    const move = rankMoveSince(
      checks.get(appId) ?? [],
      checks.get(competitor.app.id) ?? [],
      since,
    );
    return move === null
      ? []
      : [toCompetitorMove(move, competitor.app, keyword)];
  });
}

function movesOf(
  competitor: MovesCompetitor,
  input: MovesInput,
): CompetitorMove[] {
  if (competitor.delistedAt !== null) {
    const date = utcDayOf(competitor.delistedAt);
    return date >= input.since
      ? [{ kind: 'delisted', date, competitor: competitor.app }]
      : [];
  }
  return [
    ...versionMove(competitor, input.since),
    ...ratingSpikeMove(competitor, input),
    ...rankMoves(competitor, input),
  ];
}

const keywordOf = (move: CompetitorMove): CompetitorMoveKeyword | null =>
  'keyword' in move ? move.keyword : null;

function displayOrder(a: OrderedMove, b: OrderedMove): number {
  const left = keywordOf(a.move);
  const right = keywordOf(b.move);
  return (
    COMPETITOR_MOVE_KINDS.indexOf(a.move.kind) -
      COMPETITOR_MOVE_KINDS.indexOf(b.move.kind) ||
    b.move.date.localeCompare(a.move.date) ||
    a.competitorOrder - b.competitorOrder ||
    (left?.text ?? '').localeCompare(right?.text ?? '') ||
    (left?.country ?? '').localeCompare(right?.country ?? '')
  );
}

export function competitorMoves(input: MovesInput): CompetitorMove[] {
  return input.competitors
    .flatMap((competitor, competitorOrder) =>
      movesOf(competitor, input).map((move) => ({ move, competitorOrder })),
    )
    .sort(displayOrder)
    .map(({ move }) => move);
}
