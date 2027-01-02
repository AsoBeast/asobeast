import {
  ChangeField,
  isChangeField,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { toDateKey } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { checkHistories } from '../rankings/check-histories';
import type { ActionRankingDay } from './action-context';
import { REGRESSION_INDEXED_FIELDS } from './rules/rank-investigate-drop';
import { HOME_EVENTS, HOME_LISTING } from '../apps/listing';
import { type OwnCheck, overtakeKeywordIds } from './rules/overtake-keywords';

export const COMPETITOR_CHANGE_WINDOW_DAYS = 14;
export const COMPETITOR_RANKING_WINDOW_DAYS = 21;
export const COMPETITOR_SNAPSHOT_WINDOW_DAYS = 35;

export interface ActionCompetitor {
  id: string;
  name: string | null;
}

export interface ActionCompetitorChange {
  competitorAppId: string;
  competitorName: string | null;
  field: ChangeField;
  after: string | null;
  capturedAt: Date;
}

interface CompetitorChangeRow {
  appId: string;
  field: string;
  after: string | null;
  capturedAt: Date;
  app: { name: string | null };
}

interface CompetitorSnapshotRow {
  appId: string;
  storeUpdatedAt: Date | null;
}

export type CompetitorRankingDays = Map<
  string,
  ReadonlyMap<string, ActionRankingDay[]>
>;

export interface CompetitorRows {
  changes: CompetitorChangeRow[];
  rankingDays: CompetitorRankingDays;
  snapshots: CompetitorSnapshotRow[];
}

export const competitorRankingKey = (
  competitorAppId: string,
  keywordId: string,
): string => `${competitorAppId}~${keywordId}`;

const daysBefore = (now: Date, days: number): Date =>
  new Date(now.getTime() - days * 86_400_000);

interface LiveApp {
  app: { id: string; country: string; competitors: ActionCompetitor[] };
  tracked: TrackedKeywordItem[];
}

export function homeKeywordIds(
  live: LiveApp[],
): Map<string, ReadonlySet<string>> {
  return new Map(
    live.map(({ app, tracked }) => [
      app.id,
      new Set(
        tracked
          .filter(
            (keyword) => keyword.active && keyword.country === app.country,
          )
          .map((keyword) => keyword.keywordId),
      ),
    ]),
  );
}

interface PairRead {
  competitorIds: string[];
  keywordIds: string[];
}

async function competitorRankingDays(
  prisma: PrismaService,
  pairs: readonly PairRead[],
  now: Date,
): Promise<CompetitorRankingDays> {
  const from = daysBefore(now, COMPETITOR_RANKING_WINDOW_DAYS);
  const dayKeys = new Map<number, string>();
  const dayKeyOf = (date: Date): string => {
    const known = dayKeys.get(date.getTime()) ?? toDateKey(date);
    dayKeys.set(date.getTime(), known);
    return known;
  };
  const rankingDays: CompetitorRankingDays = new Map();
  for (const { competitorIds, keywordIds } of pairs) {
    for (const competitorId of competitorIds) {
      const histories = await checkHistories(prisma, competitorId, keywordIds, {
        from,
      });
      rankingDays.set(
        competitorId,
        new Map(
          [...histories].map(([keywordId, checks]) => [
            keywordId,
            checks
              .map(({ date, position }) => ({ date: dayKeyOf(date), position }))
              .reverse(),
          ]),
        ),
      );
    }
  }
  return rankingDays;
}

function overtakePairs(
  live: readonly LiveApp[],
  ownChecksByApp: ReadonlyMap<string, readonly OwnCheck[]>,
  changes: readonly { appId: string }[],
): PairRead[] {
  const changed = new Set(changes.map((change) => change.appId));
  return live.flatMap(({ app, tracked }) => {
    const competitorIds = app.competitors
      .map(({ id }) => id)
      .filter((id) => changed.has(id));
    const keywordIds =
      competitorIds.length === 0
        ? []
        : overtakeKeywordIds(
            app.country,
            tracked,
            ownChecksByApp.get(app.id) ?? [],
          );
    return keywordIds.length === 0 ? [] : [{ competitorIds, keywordIds }];
  });
}

export async function loadCompetitorRows(
  prisma: PrismaService,
  live: LiveApp[],
  ownChecksByApp: ReadonlyMap<string, readonly OwnCheck[]>,
  now: Date,
): Promise<CompetitorRows> {
  const competitorIds = live.flatMap(({ app }) =>
    app.competitors.map(({ id }) => id),
  );
  if (competitorIds.length === 0) {
    return { changes: [], rankingDays: new Map(), snapshots: [] };
  }
  const [changes, snapshots] = await Promise.all([
    prisma.changeEvent.findMany({
      where: {
        appId: { in: competitorIds },
        ...HOME_EVENTS,
        field: { in: [...REGRESSION_INDEXED_FIELDS] },
        capturedAt: { gte: daysBefore(now, COMPETITOR_CHANGE_WINDOW_DAYS) },
      },
      select: {
        appId: true,
        field: true,
        after: true,
        capturedAt: true,
        app: { select: { name: true } },
      },
      orderBy: { capturedAt: 'asc' },
    }),
    prisma.appSnapshot.findMany({
      where: {
        appId: { in: competitorIds },
        ...HOME_LISTING,
        capturedAt: { gte: daysBefore(now, COMPETITOR_SNAPSHOT_WINDOW_DAYS) },
      },
      orderBy: { capturedAt: 'desc' },
      distinct: ['appId'],
      select: { appId: true, storeUpdatedAt: true },
    }),
  ]);
  const rankingDays = await competitorRankingDays(
    prisma,
    overtakePairs(live, ownChecksByApp, changes),
    now,
  );
  return { changes, rankingDays, snapshots };
}

function competitorChangesFor(
  competitors: ActionCompetitor[],
  rows: CompetitorRows,
): ActionCompetitorChange[] {
  const ids = new Set(competitors.map((competitor) => competitor.id));
  return rows.changes.flatMap((row) =>
    ids.has(row.appId) && isChangeField(row.field)
      ? [
          {
            competitorAppId: row.appId,
            competitorName: row.app.name,
            field: row.field,
            after: row.after,
            capturedAt: row.capturedAt,
          },
        ]
      : [],
  );
}

function competitorRankingDaysFor(
  competitors: ActionCompetitor[],
  keywordIds: ReadonlySet<string>,
  { rankingDays }: CompetitorRows,
): Map<string, ActionRankingDay[]> {
  return new Map(
    competitors.flatMap(({ id }) =>
      [...(rankingDays.get(id) ?? [])]
        .filter(([keywordId]) => keywordIds.has(keywordId))
        .map(([keywordId, days]): [string, ActionRankingDay[]] => [
          competitorRankingKey(id, keywordId),
          days,
        ]),
    ),
  );
}

export function competitorContext(
  competitors: ActionCompetitor[],
  keywordIds: ReadonlySet<string>,
  rows: CompetitorRows,
): {
  competitors: ActionCompetitor[];
  competitorChanges: ActionCompetitorChange[];
  competitorRankingDays: Map<string, ActionRankingDay[]>;
  competitorUpdatedAt: Date[];
} {
  const ids = new Set(competitors.map((competitor) => competitor.id));
  return {
    competitors: competitors.map(({ id, name }) => ({ id, name })),
    competitorChanges: competitorChangesFor(competitors, rows),
    competitorRankingDays: competitorRankingDaysFor(
      competitors,
      keywordIds,
      rows,
    ),
    competitorUpdatedAt: rows.snapshots.flatMap((row) =>
      ids.has(row.appId) && row.storeUpdatedAt ? [row.storeUpdatedAt] : [],
    ),
  };
}
