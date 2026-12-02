import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { SearchSourceEpochs } from '../src/store-index/search-source-epochs';
import { testDb } from './helpers/test-db';
import { obliterateQueues } from './obliterate-queues';

describe('search source epochs (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = testDb();
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE "SearchSourceEpoch"`;
  });

  afterAll(async () => {
    await prisma.$executeRaw`TRUNCATE "SearchSourceEpoch"`;
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('records the source of each store when the api starts', async () => {
    const before = new Date();
    await app.get(SearchSourceEpochs).onApplicationBootstrap();
    const after = new Date();
    const rows = await prisma.searchSourceEpoch.findMany({
      orderBy: { source: 'asc' },
    });
    expect(rows.map(({ store, source }) => ({ store, source }))).toEqual([
      { store: 'APP_STORE', source: 'app_store:1:direct' },
      { store: 'GOOGLE_PLAY', source: 'google_play:1:direct' },
    ]);
    for (const row of rows) {
      expect(row.firstSeenAt.getTime()).toBeGreaterThanOrEqual(
        before.getTime(),
      );
      expect(row.firstSeenAt.getTime()).toBeLessThanOrEqual(after.getTime());
    }
  });

  it('keeps one row per source across restarts', async () => {
    const epochs = app.get(SearchSourceEpochs);
    await epochs.record(new Date());
    await epochs.record(new Date());
    expect(await prisma.searchSourceEpoch.count()).toBe(2);
  });

  it('records a source once when two starts race', async () => {
    const epochs = app.get(SearchSourceEpochs);
    await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        epochs.record(new Date(Date.UTC(2026, 11, 2, 0, 30, index))),
      ),
    );
    expect(await prisma.searchSourceEpoch.count()).toBe(2);
  });

  it('answers every epoch oldest first per store', async () => {
    await prisma.searchSourceEpoch.createMany({
      data: [
        {
          store: 'GOOGLE_PLAY',
          source: 'google_play:2:direct',
          firstSeenAt: new Date('2026-12-07T10:00:00.000Z'),
        },
        {
          store: 'GOOGLE_PLAY',
          source: 'google_play:1:direct',
          firstSeenAt: new Date('2026-10-01T00:00:00.000Z'),
        },
        {
          store: 'APP_STORE',
          source: 'app_store:1:direct',
          firstSeenAt: new Date('2026-10-02T00:00:00.000Z'),
        },
      ],
    });
    const history = await app.get(SearchSourceEpochs).history();
    const sourcesOf = (store: string): string[] =>
      history.filter((row) => row.store === store).map((row) => row.source);
    expect(sourcesOf('GOOGLE_PLAY')).toEqual([
      'google_play:1:direct',
      'google_play:2:direct',
    ]);
    expect(sourcesOf('APP_STORE')).toEqual(['app_store:1:direct']);
  });
});
