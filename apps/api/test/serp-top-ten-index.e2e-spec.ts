import { Prisma, PrismaClient } from '@prisma/client';
import { SERP_DEPTH } from '@asobeast/shared';
import { loadSerpDays } from '../src/keywords/keyword-serp-days';
import { testDb } from './helpers/test-db';

const INDEX = 'SerpEntry_top_ten_idx';
const KEYWORDS = 20;

type RawArguments = [TemplateStringsArray | Prisma.Sql, ...unknown[]];

const statementOf = ([query, ...values]: RawArguments): Prisma.Sql =>
  'raw' in query ? Prisma.sql(query, ...values) : query;

describe('The top ten index (e2e)', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = testDb();
    await prisma.$executeRaw`DELETE FROM "Keyword" WHERE id LIKE 'top-ten-%'`;
    await prisma.$executeRaw`
      INSERT INTO "Keyword" (id, text, store, country)
      SELECT 'top-ten-' || k, 'top ten phrase ' || k, 'APP_STORE', 'us'
      FROM generate_series(1, ${KEYWORDS}::int) k`;
    await prisma.$executeRaw`
      INSERT INTO "SerpEntry" ("keywordId", "date", position, "storeAppId", title)
      SELECT 'top-ten-' || k, DATE '2026-11-30' - d, p, 'app-' || p, 'Title'
      FROM generate_series(1, ${KEYWORDS}::int) k,
           generate_series(0, 8) d,
           generate_series(1, 30) p`;
    await prisma.$executeRawUnsafe('VACUUM ANALYZE "SerpEntry"');
  });

  afterAll(async () => {
    await prisma.$executeRaw`DELETE FROM "Keyword" WHERE id LIKE 'top-ten-%'`;
    await prisma.$disconnect();
  });

  it('is a valid index of the top ten that carries the listed app', async () => {
    const indexes = await prisma.$queryRaw<
      { definition: string; valid: boolean }[]
    >`
      SELECT pg_get_indexdef(i.indexrelid) AS definition, i.indisvalid AS valid
      FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
      WHERE c.relname = ${INDEX}`;

    expect(indexes).toEqual([
      {
        definition: `CREATE INDEX "${INDEX}" ON public."SerpEntry" USING btree ("keywordId", date, "position") INCLUDE ("storeAppId") WHERE ("position" <= ${SERP_DEPTH})`,
        valid: true,
      },
    ]);
  });

  it('holds everything the top ten days of a tracked list need', async () => {
    const sent: Prisma.Sql[] = [];
    const recorder = {
      $queryRaw: (...args: RawArguments) => {
        const statement = statementOf(args);
        sent.push(statement);
        return prisma.$queryRaw(statement);
      },
    } as unknown as PrismaClient;
    const keywordIds = Array.from(
      { length: KEYWORDS },
      (_, index) => `top-ten-${index + 1}`,
    );

    const days = await loadSerpDays(recorder, keywordIds);
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      await tx.$executeRaw`SET LOCAL enable_bitmapscan = off`;
      return tx.$queryRaw<unknown[]>`
        EXPLAIN (FORMAT JSON) ${sent[sent.length - 1]}`;
    });

    expect(days.get('top-ten-1')?.get('2026-11-30')).toEqual(
      Array.from({ length: SERP_DEPTH }, (_, index) => `app-${index + 1}`),
    );
    expect(JSON.stringify(plan)).toContain(`"Node Type":"Index Only Scan"`);
    expect(JSON.stringify(plan)).toContain(INDEX);
  });
});
