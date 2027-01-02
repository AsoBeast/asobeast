import { toDateKey } from '../analytics/days';
import { chunksOf } from '../common/chunks';
import type { PrismaService } from '../prisma/prisma.service';

const LEAST_SORT_MEMORY = '32MB';
const CHECKS_PER_KEYWORD = 31;

interface CheckColumns {
  keywordIds: string[];
  positions: (number | null)[];
}

export interface DayChecks extends CheckColumns {
  appId: string;
  date: Date;
}

interface AskedChecks {
  appIds: readonly string[];
  keywordIds: readonly string[];
  days: readonly Date[];
}

type DayRead = Omit<AskedChecks, 'keywordIds'>;

export const dayReads = (
  appIds: readonly string[],
  days: readonly Date[],
): DayRead[] => {
  const daysPerRead = Math.max(
    1,
    Math.floor(CHECKS_PER_KEYWORD / appIds.length),
  );
  return chunksOf(days, daysPerRead).flatMap((part) =>
    chunksOf(appIds, CHECKS_PER_KEYWORD).map((apps) => ({
      appIds: apps,
      days: part,
    })),
  );
};

interface DayRow {
  appId: string;
  date: Date;
  checks: CheckColumns;
}

export const newestDayFirst = (checks: readonly DayChecks[]): DayChecks[] =>
  [...checks].sort((a, b) => b.date.getTime() - a.date.getTime());

export async function dayChecks(
  prisma: PrismaService,
  { appIds, keywordIds, days }: AskedChecks,
): Promise<DayChecks[]> {
  if (!appIds.length || !keywordIds.length || !days.length) return [];
  const rows = await prisma.withTransaction(async (tx) => {
    await tx.$executeRaw`
      SELECT set_config('jit', 'off', true),
        set_config('work_mem', greatest(
          pg_size_bytes(current_setting('work_mem')),
          pg_size_bytes(${LEAST_SORT_MEMORY})
        ) / 1024 || 'kB', true)`;
    return tx.$queryRaw<DayRow[]>`
    SELECT asked.date, checked."appId", checked.checks
    FROM unnest(${days.map(toDateKey)}::date[]) AS asked(date)
    CROSS JOIN LATERAL (
      SELECT "appId",
        json_build_object(
          'keywordIds', array_agg("keywordId"),
          'positions', array_agg(position)
        ) AS checks
      FROM "KeywordRanking"
      WHERE "KeywordRanking".date = asked.date
        AND "appId" = ANY(${appIds}::text[])
        AND "keywordId" = ANY(${keywordIds}::text[])
      GROUP BY "appId"
    ) AS checked`;
  });
  return rows.map(({ appId, date, checks }) => ({ appId, date, ...checks }));
}
