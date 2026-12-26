import { Prisma } from '@prisma/client';

export const eachKeyword = (
  keywordIds: readonly string[],
  found: Prisma.Sql,
): Prisma.Sql => Prisma.sql`
  SELECT listed.id AS "keywordId", found.*
  FROM unnest(${[...new Set(keywordIds)]}::text[]) AS listed(id)
  CROSS JOIN LATERAL (${found}) found`;
