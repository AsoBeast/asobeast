import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { addDays, toDateKey, utcToday } from '../src/analytics/days';
import { AppModule } from '../src/app.module';
import { CrossTenantAccess } from '../src/common/tenancy/cross-tenant-access';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import {
  pruneRankings,
  pruneSnapshots,
} from '../src/jobs/retention/history-retention';
import { PrismaService } from '../src/prisma/prisma.service';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const TABLES = ['KeywordRanking', 'AppSnapshot'];

const REMOVE_DELETE_LOG = [
  ...TABLES.map(
    (table) => `DROP TRIGGER IF EXISTS history_delete_logged ON "${table}"`,
  ),
  'DROP FUNCTION IF EXISTS history_delete_logged()',
  'DROP TABLE IF EXISTS history_delete_log',
];

const CREATE_DELETE_LOG = [
  'CREATE TABLE history_delete_log (txid bigint NOT NULL)',
  `CREATE FUNCTION history_delete_logged() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN
     INSERT INTO history_delete_log VALUES (txid_current());
     RETURN OLD;
   END $$`,
  ...TABLES.map(
    (table) =>
      `CREATE TRIGGER history_delete_logged AFTER DELETE ON "${table}"
       FOR EACH ROW EXECUTE FUNCTION history_delete_logged()`,
  ),
  'GRANT INSERT ON history_delete_log TO asobeast_app',
];

const CUTOFF = addDays(utcToday(), -10);

describe('Ranking and snapshot retention (e2e)', () => {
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
    await runAll([
      'TRUNCATE TABLE "Keyword", "App" CASCADE',
      'TRUNCATE TABLE history_delete_log',
    ]);
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
      update: {},
    });
    await prisma.app.createMany({
      data: ['app-a', 'app-b'].map((id) => ({
        id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: 'APP_STORE' as const,
        storeAppId: id,
        country: 'us',
      })),
    });
  });

  afterAll(async () => {
    await runAll(REMOVE_DELETE_LOG);
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const prune = (run: typeof pruneRankings, limit: number) =>
    app
      .get(CrossTenantAccess)
      .becauseThisWorkIsNotOwnedByOneWorkspace('retention spec', () =>
        run(app.get(PrismaService), CUTOFF, limit),
      );

  const rowsPerTransaction = async () => {
    const rows = await prisma.$queryRaw<{ deleted: number }[]>`
      SELECT count(*)::int AS deleted FROM history_delete_log GROUP BY txid`;
    return rows.map((row) => row.deleted);
  };

  const seedRankings = async () => {
    await prisma.$executeRaw`
      INSERT INTO "Keyword" (id, text, store, country)
      SELECT 'k' || n, 'phrase ' || n, 'APP_STORE', 'us'
      FROM generate_series(1, 3) n`;
    await prisma.$executeRaw`
      INSERT INTO "KeywordRanking" ("appId", "keywordId", "workspaceId", "date", depth)
      SELECT app, 'k' || k, ${DEFAULT_WORKSPACE_ID}, ${toDateKey(CUTOFF)}::date - age, 200
      FROM unnest(ARRAY['app-a', 'app-b']) app,
           generate_series(1, 3) k,
           generate_series(0, 5) age`;
  };

  const seedSnapshots = async () => {
    const snapshot = (
      id: string,
      age: number,
      listing: { country?: string; localization?: string } = {},
      appId = 'app-a',
    ) => ({
      id,
      appId,
      title: id,
      description: '',
      raw: {},
      capturedAt: addDays(CUTOFF, -age),
      ...listing,
    });
    const german = { country: 'de' };
    const spanish = { country: 'us', localization: 'es-MX' };
    await prisma.appSnapshot.createMany({
      data: [
        ...[5, 4, 3, 2].map((age) => snapshot(`home-${age}`, age)),
        ...[5, 4, 3].map((age) => snapshot(`de-${age}`, age, german)),
        ...[5, 4].map((age) => snapshot(`es-${age}`, age, spanish)),
        ...[5, 4, 0].map((age) => snapshot(`b-${age}`, age, {}, 'app-b')),
      ],
    });
  };

  const snapshotIds = async () =>
    (
      await prisma.appSnapshot.findMany({
        select: { id: true },
        orderBy: { id: 'asc' },
      })
    ).map(({ id }) => id);

  it('deletes old rankings in chunks and keeps the day of the cutoff', async () => {
    await seedRankings();

    await expect(prune(pruneRankings, 4)).resolves.toBe(30);

    const kept = await prisma.keywordRanking.findMany({
      select: { date: true },
    });
    expect(kept).toHaveLength(6);
    expect(new Set(kept.map(({ date }) => toDateKey(date)))).toEqual(
      new Set([toDateKey(CUTOFF)]),
    );
    const perTransaction = await rowsPerTransaction();
    expect(Math.max(...perTransaction)).toBeLessThanOrEqual(4);
    expect(perTransaction.length).toBeGreaterThan(2);
  });

  it('keeps the newest snapshot of every listing, however old it is', async () => {
    await seedSnapshots();

    await expect(prune(pruneSnapshots, 2)).resolves.toBe(8);

    expect(await snapshotIds()).toEqual(['b-0', 'de-3', 'es-4', 'home-2']);
    const perTransaction = await rowsPerTransaction();
    expect(Math.max(...perTransaction)).toBeLessThanOrEqual(2);
    expect(perTransaction.length).toBeGreaterThan(2);
  });

  it('keeps the progress of the chunks before one that fails', async () => {
    await seedRankings();
    await prisma.$executeRawUnsafe(
      `CREATE OR REPLACE FUNCTION history_delete_logged() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN
         IF OLD."appId" = 'app-b' THEN RAISE EXCEPTION 'refused'; END IF;
         RETURN OLD;
       END $$`,
    );

    await expect(prune(pruneRankings, 4)).rejects.toThrow('refused');

    await runAll([...REMOVE_DELETE_LOG, ...CREATE_DELETE_LOG]);
    await expect(
      prisma.keywordRanking.groupBy({ by: ['appId'], _count: true }),
    ).resolves.toEqual(
      expect.arrayContaining([
        { appId: 'app-a', _count: 3 },
        { appId: 'app-b', _count: 18 },
      ]),
    );
  });
});
