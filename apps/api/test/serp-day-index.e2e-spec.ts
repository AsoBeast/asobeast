import { execSync } from 'child_process';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';
import { testDb } from './helpers/test-db';

const INDEX = 'SerpEntry_date_position_idx';

describe('The search result day index (e2e)', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    prisma = testDb();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('is a valid btree on day and position', async () => {
    const indexes = await prisma.$queryRaw<
      { definition: string; valid: boolean }[]
    >`
      SELECT pg_get_indexdef(i.indexrelid) AS definition, i.indisvalid AS valid
      FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
      WHERE c.relname = ${INDEX}`;

    expect(indexes).toEqual([
      {
        definition: `CREATE INDEX "${INDEX}" ON public."SerpEntry" USING btree (date, "position")`,
        valid: true,
      },
    ]);
  });

  it('serves the rows of one day below the top ten', async () => {
    await prisma.$executeRaw`
      INSERT INTO "Keyword" (id, text, store, country)
      SELECT 'k' || n, 'phrase ' || n, 'APP_STORE', 'us'
      FROM generate_series(1, 2) n`;
    await prisma.$executeRaw`
      INSERT INTO "SerpEntry" ("keywordId", "date", position, "storeAppId", title)
      SELECT 'k' || k, DATE '2026-11-19' + d, p, 's' || p, 'Title'
      FROM generate_series(1, 2) k,
           generate_series(0, 2) d,
           generate_series(1, 15) p`;

    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      return tx.$queryRaw<unknown[]>`
        EXPLAIN (FORMAT JSON)
        SELECT ctid FROM "SerpEntry"
        WHERE "date" = DATE '2026-11-20' AND position > 10 LIMIT 5`;
    });

    expect(JSON.stringify(plan)).toContain(INDEX);
  });
});
