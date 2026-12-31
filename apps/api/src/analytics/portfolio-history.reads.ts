import { Prisma } from '@prisma/client';
import {
  PortfolioHistoryDays,
  PortfolioHistoryScope,
  Store,
} from '@asobeast/shared';
import { chunksOf } from '../common/chunks';
import { scoreHistories, scoresOn } from '../keywords/score-histories';
import type { PrismaService } from '../prisma/prisma.service';
import { checkHistories } from '../rankings/check-histories';
import { referenceDate, TrackedRow } from './analytics.support';
import { addDays, DAY_MS } from './days';
import type { ChartedList, Scores } from './portfolio-charts';

const CHECKS_PER_READ = 100_000;

const TRACKED = {
  keywordId: true,
  source: true,
  relevance: true,
  keyword: { select: { text: true, country: true } },
} satisfies Prisma.TrackedKeywordSelect;

export interface TrackedList {
  appId: string;
  store: Store;
  referenceDate: Date;
  tracked: Prisma.TrackedKeywordGetPayload<{ select: typeof TRACKED }>[];
}

interface DayRead {
  lists: ChartedList[];
  days: Date[];
}

export async function trackedLists(
  prisma: PrismaService,
  scope: PortfolioHistoryScope,
): Promise<TrackedList[]> {
  const apps = await prisma.app.findMany({
    where: { isCompetitor: false, id: scope.appId, store: scope.store },
    select: { id: true, store: true },
  });
  const lists = await Promise.all(
    apps.map(async ({ id: appId, store }) => {
      const reference = await referenceDate(prisma, { appId });
      if (!reference) return [];
      const tracked = await prisma.trackedKeyword.findMany({
        where: { appId, active: true },
        orderBy: { createdAt: 'asc' },
        select: TRACKED,
      });
      return [{ appId, store, referenceDate: reference, tracked }];
    }),
  );
  return lists.flat();
}

export async function chartedList(
  prisma: PrismaService,
  { appId, referenceDate: to, tracked }: TrackedList,
  days: PortfolioHistoryDays,
): Promise<ChartedList> {
  const keywordIds = tracked.map(({ keywordId }) => keywordId);
  const from = addDays(to, -2 * days);
  const scores = await scoreHistories(prisma, keywordIds, { from, to });
  return { appId, keywordIds, scores, from, to };
}

export async function comparedRows(
  prisma: PrismaService,
  { appId, referenceDate: reference, tracked }: TrackedList,
  scores: Scores,
  days: PortfolioHistoryDays,
): Promise<TrackedRow[]> {
  const keywordIds = tracked.map(({ keywordId }) => keywordId);
  const start = addDays(reference, -days);
  const [newest, earliest] = await Promise.all(
    [
      { from: addDays(reference, -1), to: reference },
      { from: addDays(start, -1), to: addDays(start, 1) },
    ].map((window) => checkHistories(prisma, appId, keywordIds, window)),
  );
  const compared = [0, -1, 1 - days, -days, -days - 1].map((day) =>
    addDays(reference, day),
  );
  return tracked.map((row) => ({
    ...row,
    keyword: {
      ...row.keyword,
      metrics: scoresOn(scores.get(row.keywordId), compared),
      rankings: [newest, earliest].flatMap(
        (checks) => checks.get(row.keywordId) ?? [],
      ),
    },
  }));
}

const daysOf = ({ from, to }: ChartedList): number[] =>
  Array.from(
    { length: (to.getTime() - from.getTime()) / DAY_MS + 1 },
    (_, day) => addDays(from, day).getTime(),
  );

export const keywordsOf = (lists: readonly ChartedList[]): string[] => [
  ...new Set(lists.flatMap(({ keywordIds }) => keywordIds)),
];

export function historyReads(lists: readonly ChartedList[]): DayRead[] {
  const keywords = lists.reduce((sum, list) => sum + list.keywordIds.length, 0);
  const days = [...new Set(lists.flatMap(daysOf))]
    .sort((a, b) => a - b)
    .map((time) => new Date(time));
  const daysPerRead = Math.max(1, Math.floor(CHECKS_PER_READ / keywords));
  return chunksOf(days, daysPerRead).map((part) => ({
    days: part,
    lists: lists.filter(({ from, to }) =>
      part.some((day) => day >= from && day <= to),
    ),
  }));
}
