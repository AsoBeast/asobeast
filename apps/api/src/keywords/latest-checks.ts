import { Prisma } from '@prisma/client';
import { addDays, toDateKey, utcToday } from '../analytics/days';
import { PrismaService } from '../prisma/prisma.service';
import { dayChecks, dayReads, newestDayFirst } from '../rankings/day-checks';

const RECENT_CHECK_DAYS = 14;
const DAYS_READ_WHOLE = 3;

export interface LatestCheck {
  day: string;
  position: number | null;
}

type AppChecks = Map<string, LatestCheck>;

export type LatestChecks = ReadonlyMap<
  string,
  ReadonlyMap<string, LatestCheck>
>;

interface MissedChecks {
  appIds: string[];
  keywordIds: string[];
}

type NewestCheck = LatestCheck & { keywordId: string };

const missedOf = (
  checks: ReadonlyMap<string, unknown>,
  keywordIds: readonly string[],
): string[] =>
  checks.size === keywordIds.length
    ? []
    : keywordIds.filter((keywordId) => !checks.has(keywordId));

function missedIn(
  latest: LatestChecks,
  keywordIds: readonly string[],
): MissedChecks {
  const appIds: string[] = [];
  const missed = new Set<string>();
  for (const [appId, checks] of latest) {
    const missedByApp = missedOf(checks, keywordIds);
    if (missedByApp.length === 0) continue;
    appIds.push(appId);
    missedByApp.forEach((keywordId) => missed.add(keywordId));
  }
  return { appIds, keywordIds: [...missed] };
}

const newestDays = (): Date[][] => {
  const today = utcToday();
  const earlier = Array.from({ length: RECENT_CHECK_DAYS }, (_, day) => [
    addDays(today, -(day + 1)),
  ]);
  return [[addDays(today, 1), today], ...earlier];
};

async function addChecksOf(
  prisma: PrismaService,
  latest: ReadonlyMap<string, AppChecks>,
  { appIds, keywordIds }: MissedChecks,
  days: readonly Date[],
): Promise<boolean> {
  let found = false;
  for (const read of dayReads(appIds, days)) {
    const answered = await dayChecks(prisma, { ...read, keywordIds });
    for (const { appId, date, ...columns } of newestDayFirst(answered)) {
      const checks = latest.get(appId);
      const day = toDateKey(date);
      columns.keywordIds.forEach((keywordId, index) => {
        if (checks?.has(keywordId)) return;
        checks?.set(keywordId, { day, position: columns.positions[index] });
      });
      found = true;
    }
  }
  return found;
}

async function addNewestDays(
  prisma: PrismaService,
  latest: ReadonlyMap<string, AppChecks>,
  keywordIds: readonly string[],
): Promise<void> {
  let daysFound = 0;
  for (const days of newestDays()) {
    const missed = missedIn(latest, keywordIds);
    if (missed.appIds.length === 0) return;
    if (await addChecksOf(prisma, latest, missed, days)) daysFound += 1;
    if (daysFound === DAYS_READ_WHOLE) return;
  }
}

function newestOf(
  prisma: PrismaService,
  appId: string,
  keywordIds: string[],
  days: Prisma.Sql,
): Promise<NewestCheck[]> {
  return prisma.$queryRaw<NewestCheck[]>`
    SELECT DISTINCT ON ("keywordId") "keywordId", "position",
      to_char("date", 'YYYY-MM-DD') AS day
    FROM "KeywordRanking"
    WHERE "appId" = ${appId}
      AND "keywordId" = ANY(${keywordIds}::text[])
      AND ${days}
    ORDER BY "keywordId", "date" DESC`;
}

async function addOlderChecks(
  prisma: PrismaService,
  latest: ReadonlyMap<string, AppChecks>,
  keywordIds: readonly string[],
): Promise<void> {
  const from = addDays(utcToday(), -RECENT_CHECK_DAYS);
  const windows = [
    Prisma.sql`"date" >= ${from}::date`,
    Prisma.sql`"date" < ${from}::date`,
  ];
  for (const [appId, checks] of latest) {
    for (const window of windows) {
      const missed = missedOf(checks, keywordIds);
      if (missed.length === 0) break;
      const newest = await newestOf(prisma, appId, missed, window);
      for (const { keywordId, day, position } of newest) {
        checks.set(keywordId, { day, position });
      }
    }
  }
}

export async function latestChecks(
  prisma: PrismaService,
  appIds: readonly string[],
  keywordIds: readonly string[],
): Promise<LatestChecks> {
  const latest = new Map(
    appIds.map((appId) => [appId, new Map<string, LatestCheck>()] as const),
  );
  if (keywordIds.length === 0) return latest;
  await addNewestDays(prisma, latest, keywordIds);
  await addOlderChecks(prisma, latest, keywordIds);
  return latest;
}
