import { SERP_DEPTH } from '@asobeast/shared';
import { toDateKey } from '../../analytics/days';
import type { PrismaService } from '../../prisma/prisma.service';
import { utcCutoff } from './cutoff';
import { deleteInChunks } from './delete-in-chunks';

export type RawWriter = Pick<PrismaService, '$executeRaw'>;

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

export async function pruneSerpEntries(
  db: RawWriter,
  { cutoff, deepCutoff }: SerpWindows,
  limit?: number,
): Promise<number> {
  const all = cutoff ? await pruneDaysBefore(db, cutoff, limit) : 0;
  const deep = deepCutoff
    ? await pruneBelowTopTenBefore(db, deepCutoff, limit)
    : 0;
  return all + deep;
}

function pruneDaysBefore(
  db: RawWriter,
  cutoff: Date,
  limit?: number,
): Promise<number> {
  return deleteInChunks(
    (rows) => db.$executeRaw`
      DELETE FROM "SerpEntry" WHERE ctid = ANY(ARRAY(
        SELECT ctid FROM "SerpEntry"
        WHERE "date" < ${toDateKey(cutoff)}::date
        LIMIT ${rows}::int
      ))`,
    limit,
  );
}

function pruneBelowTopTenBefore(
  db: RawWriter,
  cutoff: Date,
  limit?: number,
): Promise<number> {
  return deleteInChunks(
    (rows) => db.$executeRaw`
      DELETE FROM "SerpEntry" WHERE ctid = ANY(ARRAY(
        SELECT ctid FROM "SerpEntry"
        WHERE position > ${SERP_DEPTH}::int AND "date" < ${toDateKey(cutoff)}::date
        LIMIT ${rows}::int
      ))`,
    limit,
  );
}
