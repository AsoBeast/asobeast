import { PrismaClient } from '@prisma/client';
import { loadSerpDays } from '../src/keywords/keyword-serp-days';
import { testDb } from './helpers/test-db';

const BUSY_KEYWORDS = 4_000;
const BUSY_DAYS = 120;
const STATEMENT_LIMIT = '25ms';
const NEWEST_DAY = '2026-11-30';

describe('Top ten days of tracked keywords (e2e)', () => {
  let prisma: PrismaClient;

  const seedKeywords = (prefix: string, count: number) =>
    prisma.$executeRaw`
      INSERT INTO "Keyword" ("id", "text", "store", "country")
      SELECT ${prefix} || k, ${prefix} || ' phrase ' || k, 'APP_STORE', 'us'
      FROM generate_series(1, ${count}::int) k`;

  const seedResults = (
    keywordId: string,
    daysBefore: number,
    positions: number[],
  ) =>
    prisma.$executeRaw`
      INSERT INTO "SerpEntry"
        ("keywordId", "date", "position", "storeAppId", "title")
      SELECT ${keywordId}, ${NEWEST_DAY}::date - ${daysBefore}::int, p,
             'app-' || p, 'Title ' || p
      FROM unnest(${positions}::int[]) p`;

  const limited = <T>(read: (tx: PrismaClient) => Promise<T>) =>
    prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(
          `SET LOCAL statement_timeout = '${STATEMENT_LIMIT}'`,
        );
        return read(tx as PrismaClient);
      },
      { timeout: 10_000 },
    );

  beforeAll(async () => {
    prisma = testDb();
    await prisma.$executeRaw`DELETE FROM "Keyword" WHERE "id" LIKE 'serp-days-%'`;
    await seedKeywords('serp-days-busy-', BUSY_KEYWORDS);
    await prisma.$executeRaw`
      INSERT INTO "SerpEntry"
        ("keywordId", "date", "position", "storeAppId", "title")
      SELECT 'serp-days-busy-' || k, ${NEWEST_DAY}::date - d, 1,
             'leader-' || k, 'Leader ' || k
      FROM generate_series(1, ${BUSY_KEYWORDS}::int) k,
           generate_series(0, ${BUSY_DAYS - 1}::int) d`;
    await seedKeywords('serp-days-quiet-', 3);
    for (const keyword of [1, 2, 3]) {
      await seedResults(`serp-days-quiet-${keyword}`, 200, [2, 3, 4]);
    }
    await seedKeywords('serp-days-old-', 1);
    await seedKeywords('serp-days-recent-', 1);
    await seedResults('serp-days-old-1', 30, [1, 2]);
    await seedResults('serp-days-old-1', 11, [2]);
    await seedResults('serp-days-old-1', 10, [3]);
    await seedResults('serp-days-old-1', 4, [3, 11]);
    await seedResults('serp-days-recent-1', 12, [1, 2]);
    await seedResults('serp-days-recent-1', 2, [1]);
    await prisma.$executeRawUnsafe('ANALYZE "SerpEntry"');
  }, 120_000);

  afterAll(async () => {
    await prisma.$executeRaw`DELETE FROM "Keyword" WHERE "id" LIKE 'serp-days-%'`;
    await prisma.$disconnect();
  });

  it('answers keywords no search ever listed first without walking every first place', async () => {
    const days = await limited((tx) =>
      loadSerpDays(tx, [
        'serp-days-quiet-1',
        'serp-days-quiet-2',
        'serp-days-quiet-3',
      ]),
    );

    expect(days).toEqual(new Map());
  });

  it('reads the eight days before the newest first place of any keyword', async () => {
    const days = await loadSerpDays(prisma, [
      'serp-days-old-1',
      'serp-days-recent-1',
    ]);

    expect(days).toEqual(
      new Map([
        [
          'serp-days-old-1',
          new Map([
            ['2026-11-20', ['app-3']],
            ['2026-11-26', ['app-3']],
          ]),
        ],
        ['serp-days-recent-1', new Map([['2026-11-28', ['app-1']]])],
      ]),
    );
  });
});
