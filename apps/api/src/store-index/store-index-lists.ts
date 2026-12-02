import { addDays, toDateKey } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { TOP_TEN_ROWS } from '../rankings/top-ten';
import { rankBiasedDistance, topOf } from './rank-biased-overlap';
import { BaselineDays } from './store-index-calendar';
import { KeywordPair } from './store-index-day';
import { MIN_BASELINE_DAYS, MIN_LIST_LENGTH } from './store-index-method';

const HOUR_MS = 3_600_000;

export interface DayList {
  apps: string[];
  capturedAt: Date;
}

export type KeywordDays = Map<string, DayList>;

export interface DayPairs {
  expected: number;
  checked: number;
  pairs: KeywordPair[];
}

export async function loadTopTens(
  prisma: PrismaService,
  keywordIds: readonly string[],
  from: Date,
  to: Date,
): Promise<Map<string, KeywordDays>> {
  const rows = await prisma.serpEntry.findMany({
    where: {
      keywordId: { in: [...keywordIds] },
      date: { gte: from, lte: to },
      ...TOP_TEN_ROWS,
    },
    orderBy: [{ keywordId: 'asc' }, { date: 'asc' }, { position: 'asc' }],
    select: { keywordId: true, date: true, storeAppId: true, createdAt: true },
  });
  const lists = new Map<string, KeywordDays>();
  for (const row of rows) {
    const days = lists.get(row.keywordId) ?? new Map<string, DayList>();
    lists.set(row.keywordId, days);
    const key = toDateKey(row.date);
    const list = days.get(key) ?? { apps: [], capturedAt: row.createdAt };
    days.set(key, list);
    list.apps.push(row.storeAppId);
    if (row.createdAt > list.capturedAt) list.capturedAt = row.createdAt;
  }
  return lists;
}

const listOn = (days: KeywordDays, day: Date): DayList | undefined =>
  days.get(toDateKey(day));

function distancesOn(days: KeywordDays, pairDays: readonly Date[]): number[] {
  return pairDays.flatMap((day) => {
    const before = listOn(days, addDays(day, -1));
    const after = listOn(days, day);
    if (before === undefined || after === undefined) return [];
    const yesterday = topOf(before.apps);
    const today = topOf(after.apps);
    if (yesterday.length < MIN_LIST_LENGTH || today.length < MIN_LIST_LENGTH) {
      return [];
    }
    return [rankBiasedDistance(yesterday, today)];
  });
}

function keywordBaselineOf(
  days: KeywordDays,
  baseline: BaselineDays,
): Pick<KeywordPair, 'baseline' | 'inherited'> {
  const inEpoch = distancesOn(days, baseline.inEpoch);
  if (inEpoch.length >= MIN_BASELINE_DAYS) {
    return { baseline: inEpoch, inherited: false };
  }
  const inherited = distancesOn(days, baseline.inherited);
  return {
    baseline: [...inEpoch, ...inherited],
    inherited: inherited.length > 0,
  };
}

export function dayPairs(
  keywords: ReadonlyMap<string, KeywordDays>,
  day: Date,
  baseline: BaselineDays,
): DayPairs {
  const result: DayPairs = { expected: 0, checked: 0, pairs: [] };
  for (const days of keywords.values()) {
    const twoBefore = listOn(days, addDays(day, -2));
    const yesterday = listOn(days, addDays(day, -1));
    const today = listOn(days, day);
    if (twoBefore !== undefined && yesterday !== undefined) {
      result.expected += 1;
      if (today !== undefined) result.checked += 1;
    }
    if (yesterday === undefined || today === undefined) continue;
    result.pairs.push({
      yesterday: yesterday.apps,
      today: today.apps,
      gapHours:
        (today.capturedAt.getTime() - yesterday.capturedAt.getTime()) / HOUR_MS,
      ...keywordBaselineOf(days, baseline),
    });
  }
  return result;
}
