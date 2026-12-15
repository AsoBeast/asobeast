import { SERP_DEPTH } from '@asobeast/shared';
import { addDays, toDateKey } from '../../analytics/days';
import type { PrismaService } from '../../prisma/prisma.service';
import { utcCutoff } from './cutoff';
import { deleteInChunks } from './delete-in-chunks';

const KEEP_NONE = 0;

export type RawClient = Pick<PrismaService, '$executeRaw' | '$queryRaw'>;

export interface SerpWindows {
  cutoff: Date | null;
  deepCutoff: Date | null;
}

export function serpWindows(
  serpDays: number,
  deepDays: number,
  now: Date,
): SerpWindows {
  return {
    cutoff: serpDays === 0 ? null : utcCutoff(serpDays, now),
    deepCutoff: deepDays === 0 ? null : utcCutoff(deepDays, now),
  };
}

export function daysBetween(from: Date, untilExclusive: Date): Date[] {
  const days: Date[] = [];
  for (let day = from; day < untilExclusive; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}

export async function pruneSerpEntries(
  db: RawClient,
  { cutoff, deepCutoff }: SerpWindows,
  limit?: number,
): Promise<number> {
  const until = latest(cutoff, deepCutoff);
  if (!until) {
    return 0;
  }
  const oldest = await oldestStoredDay(db);
  if (!oldest) {
    return 0;
  }
  let deleted = 0;
  for (const day of daysBetween(oldest, until)) {
    const keepDepth = cutoff && day < cutoff ? KEEP_NONE : SERP_DEPTH;
    deleted += await pruneDayBelow(db, toDateKey(day), keepDepth, limit);
  }
  return deleted;
}

function latest(a: Date | null, b: Date | null): Date | null {
  if (!a || !b) {
    return a ?? b;
  }
  return a > b ? a : b;
}

async function oldestStoredDay(db: RawClient): Promise<Date | null> {
  const [{ oldest }] = await db.$queryRaw<[{ oldest: Date | null }]>`
    SELECT min("date") AS oldest FROM "SerpEntry"`;
  return oldest;
}

function pruneDayBelow(
  db: RawClient,
  day: string,
  keepDepth: number,
  limit?: number,
): Promise<number> {
  return deleteInChunks(
    (rows) => db.$executeRaw`
      DELETE FROM "SerpEntry" WHERE ctid = ANY(ARRAY(
        SELECT ctid FROM "SerpEntry"
        WHERE "date" = ${day}::date AND position > ${keepDepth}::int
        ORDER BY position LIMIT ${rows}::int
      ))`,
    limit,
  );
}
