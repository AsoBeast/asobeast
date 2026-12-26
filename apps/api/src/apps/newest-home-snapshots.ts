import { type AppSnapshot, Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { HOME_LISTING } from './listing';

type SnapshotReader = Pick<PrismaService, '$queryRaw'>;

export interface StoredListing {
  country: string | null;
  localization: string | null;
}

export async function newestHomeRaws(
  client: SnapshotReader,
  appIds: readonly string[],
): Promise<Map<string, Prisma.JsonValue>> {
  const rows = await newestRows<Pick<AppSnapshot, 'appId' | 'raw'>>(
    client,
    appIds,
    Prisma.sql`newest."appId", newest.raw`,
    HOME_LISTING,
  );
  return new Map(rows.map(({ appId, raw }) => [appId, raw]));
}

export async function newestSnapshots(
  client: SnapshotReader,
  appIds: readonly string[],
  listing: StoredListing = HOME_LISTING,
): Promise<Map<string, AppSnapshot>> {
  const rows = await newestRows<AppSnapshot>(
    client,
    appIds,
    Prisma.sql`newest.*`,
    listing,
  );
  return new Map(rows.map((snapshot) => [snapshot.appId, snapshot]));
}

async function newestRows<Row>(
  client: SnapshotReader,
  appIds: readonly string[],
  columns: Prisma.Sql,
  { country, localization }: StoredListing,
): Promise<Row[]> {
  if (appIds.length === 0) return [];
  const ids = [...new Set(appIds)];
  return client.$queryRaw<Row[]>`
    SELECT ${columns}
    FROM unnest(${ids}::text[]) AS listed(id)
    CROSS JOIN LATERAL (
      SELECT * FROM "AppSnapshot"
      WHERE "appId" = listed.id
        AND "country" ${storedAs(country)}
        AND "localization" ${storedAs(localization)}
      ORDER BY "country" DESC, "localization" DESC, "capturedAt" DESC
      LIMIT 1
    ) newest
  `;
}

function storedAs(value: string | null): Prisma.Sql {
  return value === null ? Prisma.sql`IS NULL` : Prisma.sql`= ${value}`;
}
