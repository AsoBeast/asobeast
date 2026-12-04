import { execSync } from 'child_process';
import { join } from 'path';
import { PrismaClient, Store } from '@prisma/client';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { migrationSql } from './helpers/migration-sql';
import { testDb } from './helpers/test-db';

interface Rating {
  ratingAvg: number | null;
  ratingCount: number | null;
}

const UNRATED = { ratingAvg: 0, ratingCount: 0 };
const CLEARED = { ratingAvg: null, ratingCount: 0 };

describe('the unrated app store average migration', () => {
  const sql = migrationSql('clear_unrated_app_store_average');
  let prisma: PrismaClient;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const runMigration = async () => {
    for (const statement of sql.split(';')) {
      if (statement.trim()) await prisma.$executeRawUnsafe(statement);
    }
  };

  const seedApp = (store: Store, storeAppId: string, primaryAppId?: string) =>
    prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store,
        storeAppId,
        country: 'us',
        name: storeAppId,
        ...(primaryAppId ? { isCompetitor: true, primaryAppId } : {}),
      },
    });

  const snapshotOf = (appId: string, rating: Rating, country?: string) =>
    prisma.appSnapshot.create({
      data: {
        appId,
        title: 'App',
        description: 'Text',
        raw: {},
        country,
        ...rating,
      },
      select: { id: true },
    });

  const snapshotRating = (id: string) =>
    prisma.appSnapshot.findUniqueOrThrow({
      where: { id },
      select: { ratingAvg: true, ratingCount: true },
    });

  const keywordOf = (store: Store) =>
    prisma.keyword.create({ data: { text: 'habit', store, country: 'us' } });

  const serpOf = (keywordId: string, position: number, rating: Rating) =>
    prisma.serpEntry.create({
      data: {
        keywordId,
        date: new Date('2026-11-27'),
        position,
        storeAppId: `app-${position}`,
        title: 'Result',
        ...rating,
      },
    });

  const serpRatings = (keywordId: string) =>
    prisma.serpEntry.findMany({
      where: { keywordId },
      orderBy: { position: 'asc' },
      select: { ratingAvg: true, ratingCount: true },
    });

  it('clears the zero average of every unrated app store listing', async () => {
    const primary = await seedApp(Store.APP_STORE, '6769630751');
    const competitor = await seedApp(Store.APP_STORE, '6827589424', primary.id);
    const home = await snapshotOf(primary.id, UNRATED);
    const market = await snapshotOf(primary.id, UNRATED, 'de');
    const rival = await snapshotOf(competitor.id, UNRATED);

    await runMigration();

    expect(await snapshotRating(home.id)).toEqual(CLEARED);
    expect(await snapshotRating(market.id)).toEqual(CLEARED);
    expect(await snapshotRating(rival.id)).toEqual(CLEARED);
  });

  it.each([
    [
      'a rated app store listing',
      Store.APP_STORE,
      { ratingAvg: 4.6, ratingCount: 120 },
    ],
    [
      'a zero average with ratings',
      Store.APP_STORE,
      { ratingAvg: 0, ratingCount: 3 },
    ],
    [
      'an unrated google play listing',
      Store.GOOGLE_PLAY,
      { ratingAvg: null, ratingCount: null },
    ],
    ['a google play listing stored as zero', Store.GOOGLE_PLAY, UNRATED],
  ])('leaves %s as it is', async (_, store, rating) => {
    const app = await seedApp(store, `${store}-1`);
    const { id } = await snapshotOf(app.id, rating);

    await runMigration();

    expect(await snapshotRating(id)).toEqual(rating);
  });

  it('clears the zero average of unrated app store search results only', async () => {
    const apple = await keywordOf(Store.APP_STORE);
    const play = await keywordOf(Store.GOOGLE_PLAY);
    await serpOf(apple.id, 1, { ratingAvg: 4.2, ratingCount: 50 });
    await serpOf(apple.id, 2, UNRATED);
    await serpOf(play.id, 1, UNRATED);

    await runMigration();

    expect(await serpRatings(apple.id)).toEqual([
      { ratingAvg: 4.2, ratingCount: 50 },
      CLEARED,
    ]);
    expect(await serpRatings(play.id)).toEqual([UNRATED]);
  });
});
