import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

interface HomeRaw {
  appId: string;
  raw: Prisma.JsonValue;
}

export async function newestHomeRaws(
  client: Pick<PrismaService, '$queryRaw'>,
  appIds: readonly string[],
): Promise<Map<string, Prisma.JsonValue>> {
  if (appIds.length === 0) return new Map();
  const ids = [...new Set(appIds)];
  const rows = await client.$queryRaw<HomeRaw[]>`
    SELECT listed.id AS "appId", newest.raw
    FROM unnest(${ids}::text[]) AS listed(id)
    CROSS JOIN LATERAL (
      SELECT raw FROM "AppSnapshot"
      WHERE "appId" = listed.id
        AND "country" IS NULL
        AND "localization" IS NULL
      ORDER BY "country" DESC, "localization" DESC, "capturedAt" DESC
      LIMIT 1
    ) newest
  `;
  return new Map(rows.map(({ appId, raw }) => [appId, raw]));
}
