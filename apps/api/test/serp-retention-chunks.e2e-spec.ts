import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { addDays, toDateKey, utcToday } from '../src/analytics/days';
import { AppModule } from '../src/app.module';
import { CrossTenantAccess } from '../src/common/tenancy/cross-tenant-access';
import { RetentionService } from '../src/jobs/retention.service';
import {
  pruneSerpEntries,
  serpWindows,
} from '../src/jobs/retention/serp-retention';
import { PrismaService } from '../src/prisma/prisma.service';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const REMOVE_DELETE_LOG = [
  'DROP TRIGGER IF EXISTS serp_delete_logged ON "SerpEntry"',
  'DROP FUNCTION IF EXISTS serp_delete_logged()',
  'DROP TABLE IF EXISTS serp_delete_log',
];

const CREATE_DELETE_LOG = [
  'CREATE TABLE serp_delete_log (txid bigint NOT NULL)',
  `CREATE FUNCTION serp_delete_logged() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN
     INSERT INTO serp_delete_log VALUES (txid_current());
     RETURN OLD;
   END $$`,
  `CREATE TRIGGER serp_delete_logged AFTER DELETE ON "SerpEntry"
   FOR EACH ROW EXECUTE FUNCTION serp_delete_logged()`,
  'GRANT INSERT ON serp_delete_log TO asobeast_app',
];

interface StoredDay {
  age: number;
  topTen: number;
  deep: number;
}

describe('Search result retention (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  const runAll = async (statements: string[]) => {
    for (const statement of statements) {
      await prisma.$executeRawUnsafe(statement);
    }
  };

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    await settleBootRegistration(app);
    prisma = testDb();
    await runAll([...REMOVE_DELETE_LOG, ...CREATE_DELETE_LOG]);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Keyword" CASCADE');
    await prisma.$executeRawUnsafe('TRUNCATE TABLE serp_delete_log');
    jest.useFakeTimers({
      now: Date.now(),
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  afterAll(async () => {
    await runAll(REMOVE_DELETE_LOG);
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const seedDays = async (keywords: number, ages: number[]) => {
    await prisma.$executeRaw`
      INSERT INTO "Keyword" (id, text, store, country)
      SELECT 'k' || n, 'phrase ' || n, 'APP_STORE', 'us'
      FROM generate_series(1, ${keywords}::int) n`;
    await prisma.$executeRaw`
      INSERT INTO "SerpEntry" ("keywordId", "date", position, "storeAppId", title)
      SELECT 'k' || k, ${toDateKey(utcToday())}::date - age, p, 's' || p, 'Title'
      FROM generate_series(1, ${keywords}::int) k,
           unnest(${ages}::int[]) age,
           generate_series(1, 50) p`;
  };

  const storedDays = () =>
    prisma.$queryRaw<StoredDay[]>`
      SELECT ${toDateKey(utcToday())}::date - "date" AS age,
             count(*) FILTER (WHERE position <= 10)::int AS "topTen",
             count(*) FILTER (WHERE position > 10)::int AS deep
      FROM "SerpEntry" GROUP BY "date" ORDER BY age`;

  const rowsPerTransaction = async () => {
    const rows = await prisma.$queryRaw<{ deleted: number }[]>`
      SELECT count(*)::int AS deleted FROM serp_delete_log GROUP BY txid`;
    return rows.map((row) => row.deleted);
  };

  const expiredRows = (days: number, deepDays: number) =>
    prisma.serpEntry.count({
      where: {
        OR: [
          ...(days > 0 ? [{ date: { lt: addDays(utcToday(), -days) } }] : []),
          ...(deepDays > 0
            ? [
                {
                  position: { gt: 10 },
                  date: { lt: addDays(utcToday(), -deepDays) },
                },
              ]
            : []),
        ],
      },
    });

  const pruneWindows = (days: number, deepDays: number, limit?: number) =>
    app
      .get(CrossTenantAccess)
      .becauseThisWorkIsNotOwnedByOneWorkspace('retention spec', () =>
        pruneSerpEntries(
          app.get(PrismaService),
          serpWindows(days, deepDays, new Date()),
          limit,
        ),
      );

  it('clears a backlog larger than one batch without one transaction deleting it all', async () => {
    await seedDays(40, [0, 30, 31, 32, 33, 34, 35, 36, 37, 38, 90, 91, 92]);
    const expired = await expiredRows(90, 30);

    const deleted = await app.get(RetentionService).prune();

    const perTransaction = await rowsPerTransaction();
    expect(Math.max(...perTransaction)).toBeLessThanOrEqual(5_000);
    expect(perTransaction.length).toBeGreaterThan(1);
    expect(deleted.serpEntry).toBe(expired);
    expect(perTransaction.reduce((sum, rows) => sum + rows, 0)).toBe(expired);
    expect(await storedDays()).toEqual([
      { age: 0, topTen: 400, deep: 1600 },
      { age: 30, topTen: 400, deep: 1600 },
      ...[31, 32, 33, 34, 35, 36, 37, 38, 90].map((age) => ({
        age,
        topTen: 400,
        deep: 0,
      })),
    ]);
  });

  it.each([
    {
      windows: 'the main window longer than the deep one',
      days: 5,
      deepDays: 2,
      kept: [
        { age: 0, topTen: 20, deep: 80 },
        { age: 2, topTen: 20, deep: 80 },
        { age: 3, topTen: 20, deep: 0 },
        { age: 5, topTen: 20, deep: 0 },
      ],
    },
    {
      windows: 'the main window off',
      days: 0,
      deepDays: 2,
      kept: [
        { age: 0, topTen: 20, deep: 80 },
        { age: 2, topTen: 20, deep: 80 },
        { age: 3, topTen: 20, deep: 0 },
        { age: 5, topTen: 20, deep: 0 },
        { age: 6, topTen: 20, deep: 0 },
        { age: 400, topTen: 20, deep: 0 },
      ],
    },
    {
      windows: 'the deep window off',
      days: 5,
      deepDays: 0,
      kept: [0, 2, 3, 5].map((age) => ({ age, topTen: 20, deep: 80 })),
    },
    {
      windows: 'the deep window longer than the main one',
      days: 2,
      deepDays: 5,
      kept: [0, 2].map((age) => ({ age, topTen: 20, deep: 80 })),
    },
    {
      windows: 'both windows off',
      days: 0,
      deepDays: 0,
      kept: [0, 2, 3, 5, 6, 400].map((age) => ({ age, topTen: 20, deep: 80 })),
    },
  ])(
    'keeps exactly the rows inside the windows with $windows',
    async ({ days, deepDays, kept }) => {
      await seedDays(2, [0, 2, 3, 5, 6, 400]);
      const expired = await expiredRows(days, deepDays);

      await expect(pruneWindows(days, deepDays, 30)).resolves.toBe(expired);

      expect(await storedDays()).toEqual(kept);
      const perTransaction = await rowsPerTransaction();
      expect(Math.max(0, ...perTransaction)).toBeLessThanOrEqual(30);
    },
  );

  it('continues where an interrupted night stopped and then finds nothing left', async () => {
    await seedDays(2, [0, 6, 7]);
    await prisma.$executeRaw`
      DELETE FROM "SerpEntry" WHERE ctid = ANY(ARRAY(
        SELECT ctid FROM "SerpEntry" WHERE "date" < ${toDateKey(utcToday())}::date LIMIT 70
      ))`;

    await expect(pruneWindows(5, 2, 50)).resolves.toBe(130);
    await expect(pruneWindows(5, 2, 50)).resolves.toBe(0);

    expect(await storedDays()).toEqual([{ age: 0, topTen: 20, deep: 80 }]);
  });

  it('deletes nothing from an empty table', async () => {
    await expect(pruneWindows(5, 2)).resolves.toBe(0);
  });
});
