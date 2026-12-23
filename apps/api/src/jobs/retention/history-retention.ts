import { toDateKey } from '../../analytics/days';
import { deleteInChunks } from './delete-in-chunks';
import type { RawClient } from './serp-retention';

export function pruneRankings(
  db: RawClient,
  cutoff: Date,
  limit?: number,
): Promise<number> {
  return pruneEachApp(db, (appId) =>
    deleteInChunks(
      (rows) => db.$executeRaw`
        DELETE FROM "KeywordRanking" WHERE ctid = ANY(ARRAY(
          SELECT ctid FROM "KeywordRanking"
          WHERE "appId" = ${appId} AND "date" < ${toDateKey(cutoff)}::date
          ORDER BY "date" LIMIT ${rows}::int
        ))`,
      limit,
    ),
  );
}

export function pruneSnapshots(
  db: RawClient,
  cutoff: Date,
  limit?: number,
): Promise<number> {
  return pruneEachApp(db, async (appId) => {
    const kept = await newestSnapshots(db, appId);
    return deleteInChunks(
      (rows) => db.$executeRaw`
        DELETE FROM "AppSnapshot" WHERE ctid = ANY(ARRAY(
          SELECT ctid FROM "AppSnapshot"
          WHERE "appId" = ${appId} AND "capturedAt" < ${cutoff}
            AND id <> ALL(${kept}::text[])
          ORDER BY "capturedAt" LIMIT ${rows}::int
        ))`,
      limit,
    );
  });
}

async function pruneEachApp(
  db: RawClient,
  prune: (appId: string) => Promise<number>,
): Promise<number> {
  const apps = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "App" ORDER BY id`;
  let deleted = 0;
  for (const { id } of apps) deleted += await prune(id);
  return deleted;
}

async function newestSnapshots(
  db: RawClient,
  appId: string,
): Promise<string[]> {
  const newest = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT ON ("country", "localization") id
    FROM "AppSnapshot" WHERE "appId" = ${appId}
    ORDER BY "country", "localization", "capturedAt" DESC, id DESC`;
  return newest.map(({ id }) => id);
}
