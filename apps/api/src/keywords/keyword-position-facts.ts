import { RANK_MILESTONE_TIERS } from '@asobeast/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface RetainedPositionFacts {
  bestPosition: number | null;
  daysInTier: number | null;
  latestPosition: number | null;
  latestDate: string;
}

interface RetainedPositionRow {
  keywordId: string;
  bestPosition: number | null;
  daysInTier: number | null;
  latestPosition: number | null;
  latestDate: string;
}

const tierBound = Prisma.raw(
  `CASE ${RANK_MILESTONE_TIERS.map(
    (tier) => `WHEN latest.latest_position <= ${tier} THEN ${tier}`,
  ).join(' ')} END`,
);

export async function retainedPositionFacts(
  prisma: PrismaService,
  appId: string,
  keywordIds: string[],
): Promise<Map<string, RetainedPositionFacts>> {
  if (keywordIds.length === 0) {
    return new Map();
  }
  const rows = await prisma.$queryRaw<RetainedPositionRow[]>`
    WITH latest AS (
      SELECT r."keywordId" AS kw, r."date", r."position",
             FIRST_VALUE(r."date") OVER newest AS latest_date,
             FIRST_VALUE(r."position") OVER newest AS latest_position
      FROM "KeywordRanking" r
      WHERE r."appId" = ${appId}
        AND r."keywordId" IN (${Prisma.join(keywordIds)})
      WINDOW newest AS (PARTITION BY r."keywordId" ORDER BY r."date" DESC)
    ),
    flagged AS (
      SELECT kw, "date", "position", latest_date, latest_position,
             COALESCE("position" <= ${tierBound}, FALSE) AS in_tier
      FROM latest
    ),
    islands AS (
      SELECT kw, "date", "position", latest_date, latest_position, in_tier,
             "date" - (ROW_NUMBER() OVER (
               PARTITION BY kw, in_tier ORDER BY "date"
             ))::int AS grp
      FROM flagged
    ),
    runs AS (
      SELECT kw, "position", latest_date, latest_position, in_tier, grp,
             FIRST_VALUE(in_tier) OVER newest AS latest_in_tier,
             FIRST_VALUE(grp) OVER newest AS latest_grp
      FROM islands
      WINDOW newest AS (PARTITION BY kw ORDER BY "date" DESC)
    )
    SELECT kw AS "keywordId",
           MIN("position") AS "bestPosition",
           NULLIF(COUNT(*) FILTER (
             WHERE in_tier AND latest_in_tier AND grp = latest_grp
           ), 0)::int AS "daysInTier",
           MAX(latest_position) AS "latestPosition",
           MAX(to_char(latest_date, 'YYYY-MM-DD')) AS "latestDate"
    FROM runs
    GROUP BY kw`;
  return new Map(
    rows.map((row) => [
      row.keywordId,
      {
        bestPosition: row.bestPosition,
        daysInTier: row.daysInTier,
        latestPosition: row.latestPosition,
        latestDate: row.latestDate,
      },
    ]),
  );
}
