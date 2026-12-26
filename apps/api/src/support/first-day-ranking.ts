import { Prisma } from '@prisma/client';
import { MAX_CHECK_DAY_LAG } from '../jobs/capture-window';

export const FIRST_DAY_RANKING = Prisma.sql`
  SELECT 1 FROM "KeywordRanking" r
  WHERE r."appId" = a."id"
    AND r."position" IS NOT NULL
    AND r."createdAt" <= a."createdAt" + interval '1 day'
    AND r."date" BETWEEN a."createdAt"::date - ${MAX_CHECK_DAY_LAG}::int
      AND (a."createdAt" + interval '1 day')::date
  LIMIT 1`;
