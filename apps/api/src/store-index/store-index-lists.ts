import { SERP_DEPTH } from '@asobeast/shared';
import { addDays, toDateKey } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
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

interface TopTenRow {
  keywordId: string;
  day: string;
  apps: string[];
  capturedAt: Date;
}

export async function loadTopTens(
  prisma: PrismaService,
  keywordIds: readonly string[],
  from: Date,
  to: Date,
): Promise<Map<string, KeywordDays>> {
  const rows = await prisma.$queryRaw<TopTenRow[]>`
    SELECT "keywordId", to_char(date, 'YYYY-MM-DD') AS day,
      array_agg("storeAppId" ORDER BY position) AS apps,
      max("createdAt") AS "capturedAt"
    FROM "SerpEntry"
    WHERE "keywordId" = ANY(${[...keywordIds]})
      AND date BETWEEN ${toDateKey(from)}::date AND ${toDateKey(to)}::date
      AND position <= ${SERP_DEPTH}
    GROUP BY "keywordId", date`;
  const lists = new Map<string, KeywordDays>();
  for (const { keywordId, day, apps, capturedAt } of rows) {
    const days = lists.get(keywordId) ?? new Map<string, DayList>();
    lists.set(keywordId, days);
    days.set(day, { apps, capturedAt });
  }
  return lists;
}

const listOn = (days: KeywordDays, day: Date): DayList | undefined =>
  days.get(toDateKey(day));

export interface PairsDay {
  day: Date;
  baseline: BaselineDays;
}

type DistanceCache = Map<number, number | null>;

function measuredDistance(days: KeywordDays, day: Date): number | null {
  const before = listOn(days, addDays(day, -1));
  const after = listOn(days, day);
  if (before === undefined || after === undefined) return null;
  const yesterday = topOf(before.apps);
  const today = topOf(after.apps);
  if (yesterday.length < MIN_LIST_LENGTH || today.length < MIN_LIST_LENGTH) {
    return null;
  }
  return rankBiasedDistance(yesterday, today);
}

function distancesOn(
  days: KeywordDays,
  pairDays: readonly Date[],
  cache: DistanceCache,
): number[] {
  return pairDays.flatMap((day) => {
    const key = day.getTime();
    if (!cache.has(key)) cache.set(key, measuredDistance(days, day));
    const distance = cache.get(key) ?? null;
    return distance === null ? [] : [distance];
  });
}

function keywordBaselineOf(
  days: KeywordDays,
  baseline: BaselineDays,
  cache: DistanceCache,
): Pick<KeywordPair, 'baseline' | 'inherited'> {
  const inEpoch = distancesOn(days, baseline.inEpoch, cache);
  if (inEpoch.length >= MIN_BASELINE_DAYS) {
    return { baseline: inEpoch, inherited: false };
  }
  const inherited = distancesOn(days, baseline.inherited, cache);
  return {
    baseline: [...inEpoch, ...inherited],
    inherited: inherited.length > 0,
  };
}

function addKeyword(
  result: DayPairs,
  days: KeywordDays,
  { day, baseline }: PairsDay,
  cache: DistanceCache,
): void {
  const twoBefore = listOn(days, addDays(day, -2));
  const yesterday = listOn(days, addDays(day, -1));
  const today = listOn(days, day);
  if (twoBefore !== undefined && yesterday !== undefined) {
    result.expected += 1;
    if (today !== undefined) result.checked += 1;
  }
  if (yesterday === undefined || today === undefined) return;
  result.pairs.push({
    yesterday: yesterday.apps,
    today: today.apps,
    gapHours:
      (today.capturedAt.getTime() - yesterday.capturedAt.getTime()) / HOUR_MS,
    ...keywordBaselineOf(days, baseline, cache),
  });
}

export function pairsByDay(
  keywords: ReadonlyMap<string, KeywordDays>,
  pending: readonly PairsDay[],
): DayPairs[] {
  const results: DayPairs[] = pending.map(() => ({
    expected: 0,
    checked: 0,
    pairs: [],
  }));
  for (const days of keywords.values()) {
    const cache: DistanceCache = new Map();
    pending.forEach((pairsDay, index) =>
      addKeyword(results[index], days, pairsDay, cache),
    );
  }
  return results;
}
