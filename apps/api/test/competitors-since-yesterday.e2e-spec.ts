import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { CompetitorsSinceYesterday } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  addDays,
  toDateKey,
  utcToday,
} from '../src/analytics/analytics.support';
import { testDb } from './helpers/test-db';
import { ownerAgent, useCookies } from './helpers/session';
import { obliterateQueues, pauseQueues } from './obliterate-queues';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { NO_STORE_REGISTRY } from './helpers/no-store-registry';

describe('GET /apps/:id/competitors/since-yesterday (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  let created = 0;
  let today = utcToday();

  const dayKey = (offset: number): string => toDateKey(addDays(today, offset));
  const dayAt = (offset: number, time = '00:00:00'): Date =>
    new Date(`${dayKey(offset)}T${time}.000Z`);

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(NO_STORE_REGISTRY)
      .compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    today = utcToday();
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const createApp = (
    name: string,
    primaryAppId: string | null = null,
    delistedAt: Date | null = null,
  ) => {
    created += 1;
    return prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: `${created}`,
        country: 'us',
        name,
        isCompetitor: primaryAppId !== null,
        primaryAppId,
        delistedAt,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, created)),
      },
    });
  };

  const snapshot = (appId: string, capturedAt: Date, ratingCount = 100) =>
    prisma.appSnapshot.create({
      data: {
        appId,
        title: 'Title',
        description: 'desc',
        ratingCount,
        raw: {},
        capturedAt,
      },
    });

  const version = (
    appId: string,
    before: string,
    after: string,
    capturedAt: Date,
  ) =>
    prisma.changeEvent.create({
      data: { appId, field: 'version', before, after, capturedAt },
    });

  const trackKeyword = async (
    appId: string,
    text: string,
    country = 'us',
    active = true,
  ) => {
    const keyword = await prisma.keyword.create({
      data: { text, store: Store.APP_STORE, country },
    });
    await prisma.trackedKeyword.create({
      data: { appId, keywordId: keyword.id, source: 'MANUAL', active },
    });
    return keyword.id;
  };

  const ranks = async (
    appId: string,
    keywordId: string,
    positions: Record<number, number | null>,
    resultCount = 50,
  ) => {
    for (const [offset, position] of Object.entries(positions)) {
      await prisma.keywordRanking.create({
        data: {
          appId,
          workspaceId: DEFAULT_WORKSPACE_ID,
          keywordId,
          date: addDays(today, Number(offset)),
          position,
          depth: 200,
          resultCount,
        },
      });
    }
  };

  const sinceYesterday = async (
    id: string,
  ): Promise<CompetitorsSinceYesterday> => {
    const response = await api
      .get(`/apps/${id}/competitors/since-yesterday`)
      .expect(200);
    return response.body as CompetitorsSinceYesterday;
  };

  it('answers each kind of move since yesterday', async () => {
    const primary = await createApp('Primary');
    const alpha = await createApp('Alpha', primary.id);
    const bravo = await createApp('Bravo', primary.id);
    const charlie = await createApp('Charlie', primary.id);
    const delta = await createApp('Delta', primary.id, dayAt(-1, '04:00:00'));

    await version(alpha.id, '1.0', '2.0', dayAt(0, '03:00:00'));
    for (let offset = -30; offset <= -1; offset += 1) {
      await snapshot(alpha.id, dayAt(offset, '03:00:00'), 1150 + 5 * offset);
    }
    await snapshot(alpha.id, dayAt(0, '03:00:00'), 1245);
    await version(delta.id, '3.0', '3.1', dayAt(-1, '03:00:00'));

    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    const gifMaker = await trackKeyword(primary.id, 'gif maker', 'de');
    await ranks(bravo.id, memeMaker, { [-1]: 14, 0: 7 });
    await ranks(primary.id, gifMaker, { [-2]: 9, [-1]: 11 });
    await ranks(bravo.id, gifMaker, { [-2]: 12, [-1]: 8 });
    await ranks(charlie.id, memeMaker, { [-2]: 7, [-1]: 15, 0: null });

    const answer = await sinceYesterday(primary.id);

    expect(answer.appId).toBe(primary.id);
    expect(answer.since).toBe(dayKey(-1));
    expect(
      answer.moves.map((move) => [move.kind, move.competitor.name, move.date]),
    ).toEqual([
      ['delisted', 'Delta', dayKey(-1)],
      ['version', 'Alpha', dayKey(0)],
      ['ratingSpike', 'Alpha', dayKey(0)],
      ['overtook', 'Bravo', dayKey(-1)],
      ['enteredTopTen', 'Bravo', dayKey(0)],
      ['leftTopTen', 'Charlie', dayKey(0)],
    ]);
    expect(answer.moves[1]).toMatchObject({ from: '1.0', to: '2.0' });
    expect(answer.moves[2]).toMatchObject({ added: 100, usual: 5 });
    expect(answer.moves[3]).toMatchObject({
      keyword: { id: gifMaker, text: 'gif maker', country: 'de' },
      you: { date: dayKey(-1), position: 11 },
      them: { date: dayKey(-1), position: 8 },
    });
    expect(answer.moves[4]).toMatchObject({
      keyword: { text: 'meme maker', country: 'us' },
      from: { position: 14 },
      to: { position: 7 },
    });
  });

  it("keeps yesterday's moves after a refresh past midnight", async () => {
    const primary = await createApp('Primary');
    const alpha = await createApp('Alpha', primary.id);
    await version(alpha.id, '1.0', '2.0', dayAt(-1, '03:00:00'));
    await snapshot(primary.id, dayAt(0, '00:05:00'));
    await snapshot(alpha.id, dayAt(0, '00:05:00'));

    const answer = await sinceYesterday(primary.id);

    expect(answer.moves).toEqual([
      {
        kind: 'version',
        date: dayKey(-1),
        competitor: { id: alpha.id, name: 'Alpha', iconUrl: null },
        from: '1.0',
        to: '2.0',
      },
    ]);
  });

  it('leaves out moves before yesterday', async () => {
    const primary = await createApp('Primary');
    const alpha = await createApp('Alpha', primary.id);
    await version(alpha.id, '1.0', '2.0', dayAt(-2, '23:59:00'));
    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    await ranks(alpha.id, memeMaker, { [-3]: 14, [-2]: 6, [-1]: 6, 0: 6 });

    expect((await sinceYesterday(primary.id)).moves).toEqual([]);
  });

  it('judges an entry against the checks before a pause', async () => {
    const primary = await createApp('Primary');
    const bravo = await createApp('Bravo', primary.id);
    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    await ranks(bravo.id, memeMaker, { [-8]: 6, [-7]: 12, 0: 8 });

    expect((await sinceYesterday(primary.id)).moves).toEqual([]);
  });

  it.each([2, 6, 40])(
    'judges an entry against a check %i days back',
    async (daysBack) => {
      const primary = await createApp('Primary');
      const bravo = await createApp('Bravo', primary.id);
      const memeMaker = await trackKeyword(primary.id, 'meme maker');
      await ranks(bravo.id, memeMaker, { [-daysBack]: 6, [-1]: 12, 0: 8 });

      expect((await sinceYesterday(primary.id)).moves).toEqual([]);
    },
  );

  it("judges yesterday's entry against a check far before the last one", async () => {
    const primary = await createApp('Primary');
    const bravo = await createApp('Bravo', primary.id);
    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    await ranks(bravo.id, memeMaker, { [-40]: 6, [-2]: 12, [-1]: 8, 0: 8 });

    expect((await sinceYesterday(primary.id)).moves).toEqual([]);
  });

  it('compares an overtake across a long pause of the app alone', async () => {
    const primary = await createApp('Primary');
    const bravo = await createApp('Bravo', primary.id);
    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    await ranks(primary.id, memeMaker, { [-40]: 9, 0: 12 });
    await ranks(bravo.id, memeMaker, {
      [-40]: 14,
      [-30]: 8,
      [-20]: 8,
      [-12]: 8,
      [-11]: 8,
      [-10]: 8,
      [-3]: 8,
      [-2]: 8,
      [-1]: 8,
      0: 8,
    });

    const { moves } = await sinceYesterday(primary.id);

    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      kind: 'overtook',
      date: dayKey(0),
      you: { position: 12 },
      them: { position: 8 },
    });
  });

  it('keeps a steady rival quiet beside one whose checks have just started', async () => {
    const primary = await createApp('Primary');
    const steady = await createApp('Steady', primary.id);
    const newcomer = await createApp('Newcomer', primary.id);
    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    const gifMaker = await trackKeyword(primary.id, 'gif maker');
    for (const keywordId of [memeMaker, gifMaker]) {
      for (const id of [primary.id, steady.id]) {
        await ranks(id, keywordId, {
          [-5]: 3,
          [-4]: 3,
          [-3]: 3,
          [-2]: 3,
          [-1]: 3,
          0: 3,
        });
      }
    }
    await ranks(newcomer.id, memeMaker, { [-1]: 30, 0: 4 });
    await ranks(newcomer.id, gifMaker, { 0: 4 });

    const { moves } = await sinceYesterday(primary.id);

    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      kind: 'enteredTopTen',
      competitor: { name: 'Newcomer' },
      keyword: { text: 'meme maker' },
    });
  });

  it('compares an overtake on the days the app was checked', async () => {
    const primary = await createApp('Primary');
    const bravo = await createApp('Bravo', primary.id);
    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    await ranks(primary.id, memeMaker, { [-4]: 9, 0: 12 });
    await ranks(bravo.id, memeMaker, {
      [-4]: 14,
      [-3]: 11,
      [-2]: 11,
      [-1]: 11,
      0: 11,
    });

    expect((await sinceYesterday(primary.id)).moves).toMatchObject([
      {
        kind: 'overtook',
        date: dayKey(0),
        you: { date: dayKey(0), position: 12 },
        them: { date: dayKey(0), position: 11 },
      },
    ]);
  });

  it('reads no check dated after today', async () => {
    const primary = await createApp('Primary');
    const bravo = await createApp('Bravo', primary.id);
    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    await ranks(bravo.id, memeMaker, {
      [-3]: 6,
      [-2]: 12,
      [-1]: 8,
      0: 7,
      1: 6,
    });

    expect((await sinceYesterday(primary.id)).moves).toEqual([]);
  });

  it('reads only active keywords', async () => {
    const primary = await createApp('Primary');
    const bravo = await createApp('Bravo', primary.id);
    const paused = await trackKeyword(primary.id, 'sticker maker', 'us', false);
    await ranks(bravo.id, paused, { [-1]: 14, 0: 7 });

    expect((await sinceYesterday(primary.id)).moves).toEqual([]);
  });

  it('answers a lost position as not found within its depth', async () => {
    const primary = await createApp('Primary');
    const charlie = await createApp('Charlie', primary.id);
    const memeMaker = await trackKeyword(primary.id, 'meme maker');
    await ranks(charlie.id, memeMaker, { [-2]: 4 });
    await ranks(charlie.id, memeMaker, { [-1]: null, 0: null }, 0);

    const [move] = (await sinceYesterday(primary.id)).moves;

    expect(move).toMatchObject({
      kind: 'leftTopTen',
      from: { date: dayKey(-2), position: 4, depth: 200, resultCount: 50 },
      to: { date: dayKey(0), position: null, depth: 200, resultCount: 0 },
    });
  });

  it('answers no moves for a competitor id', async () => {
    const primary = await createApp('Primary');
    const alpha = await createApp('Alpha', primary.id);
    await version(alpha.id, '1.0', '2.0', dayAt(0, '03:00:00'));

    expect(await sinceYesterday(alpha.id)).toEqual({
      appId: alpha.id,
      since: dayKey(-1),
      moves: [],
    });
  });

  it('answers 404 for an unknown app', async () => {
    await api
      .get('/apps/clxunknownapp0000000000000/competitors/since-yesterday')
      .expect(404);
  });

  it('answers no moves without competitors', async () => {
    const primary = await createApp('Primary');

    expect((await sinceYesterday(primary.id)).moves).toEqual([]);
  });
});
