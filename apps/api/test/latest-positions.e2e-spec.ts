import { execSync } from 'child_process';
import { join } from 'path';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import { addDays, utcToday } from '../src/analytics/days';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { latestPositions, positionKey } from '../src/keywords/keyword-gaps';
import { PrismaService } from '../src/prisma/prisma.service';
import { testDb } from './helpers/test-db';

type Check = [daysAgo: number, position: number | null];
type History = Record<string, Check[]>;

interface OlderCheck {
  keywordId: string;
  position: number | null;
}

const RECENT: Check[] = [
  [0, 5],
  [1, 9],
  [40, 1],
  [80, 2],
];

const HISTORIES: Record<string, History> = {
  own: {
    recent: RECENT,
    'recent miss': [
      [0, null],
      [1, 4],
      [30, 6],
    ],
    'window edge': [
      [14, 7],
      [15, 2],
    ],
    'just outside': [
      [15, 8],
      [30, 3],
    ],
    'old miss': [
      [20, null],
      [25, 6],
    ],
    'dated ahead': [
      [-1, 3],
      [0, 12],
    ],
  },
  rival: {
    recent: [[60, 11]],
    'recent miss': [
      [2, 1],
      [50, null],
    ],
    'just outside': [[3, 10]],
  },
  dormant: {
    recent: [
      [90, 21],
      [120, 20],
    ],
    'old miss': [
      [90, null],
      [120, 2],
    ],
  },
  newcomer: {},
};

const KEYWORDS = [...Object.keys(HISTORIES.own), 'never checked'];

describe('latestPositions (e2e)', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    prisma = testDb();
  });

  beforeEach(async () => {
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const seed = async (histories: Record<string, History>) => {
    await prisma.keyword.createMany({
      data: KEYWORDS.map((text) => ({
        id: text,
        text,
        store: Store.APP_STORE,
        country: 'us',
      })),
    });
    await prisma.app.createMany({
      data: Object.keys(histories).map((id) => ({
        id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: id,
        country: 'us',
        name: id,
      })),
    });
    await prisma.keywordRanking.createMany({
      data: Object.entries(histories).flatMap(([appId, history]) =>
        Object.entries(history).flatMap(([keywordId, checks]) =>
          checks.map(([daysAgo, position]) => ({
            appId,
            workspaceId: DEFAULT_WORKSPACE_ID,
            keywordId,
            date: addDays(utcToday(), -daysAgo),
            position,
          })),
        ),
      ),
    });
  };

  const newestOfWholeHistory = async (
    appIds: string[],
    keywordIds: string[],
  ) => {
    const rows = await prisma.$queryRaw<
      { appId: string; keywordId: string; position: number | null }[]
    >`
      SELECT DISTINCT ON ("appId", "keywordId") "appId", "keywordId", "position"
      FROM "KeywordRanking"
      WHERE "appId" IN (${Prisma.join(appIds)})
        AND "keywordId" IN (${Prisma.join(keywordIds)})
      ORDER BY "appId", "keywordId", "date" DESC`;
    return new Map(
      rows.map((row) => [positionKey(row.appId, row.keywordId), row.position]),
    );
  };

  const readLatest = async (appIds: string[], keywordIds: string[]) => {
    const recentRows: number[] = [];
    const lookBacks: OlderCheck[][] = [];
    const counted = prisma.$extends({
      query: {
        keywordRanking: {
          async findMany({ args, query }) {
            const rows = await query(args);
            recentRows.push(rows.length);
            return rows;
          },
        },
        async $queryRaw({ args, query }) {
          const rows = (await query(args)) as OlderCheck[];
          lookBacks.push(rows);
          return rows;
        },
      },
    });
    const latest = await latestPositions(
      counted as unknown as PrismaService,
      appIds,
      keywordIds,
    );
    return { latest, recentRows, lookBacks };
  };

  it('answers what the whole history answers', async () => {
    await seed(HISTORIES);
    const appIds = Object.keys(HISTORIES);

    const { latest } = await readLatest(appIds, KEYWORDS);

    expect(latest).toEqual(await newestOfWholeHistory(appIds, KEYWORDS));
    expect(Object.fromEntries(latest)).toEqual({
      'own:recent': 5,
      'own:recent miss': null,
      'own:window edge': 7,
      'own:just outside': 8,
      'own:old miss': null,
      'own:dated ahead': 3,
      'rival:recent': 11,
      'rival:recent miss': 1,
      'rival:just outside': 10,
      'dormant:recent': 21,
      'dormant:old miss': null,
    });
  });

  it('reads no older check when every keyword has a recent one', async () => {
    await seed({ own: { recent: RECENT }, rival: { recent: RECENT } });

    const { latest, recentRows, lookBacks } = await readLatest(
      ['own', 'rival'],
      ['recent'],
    );

    expect(latest).toEqual(
      new Map([
        ['own:recent', 5],
        ['rival:recent', 5],
      ]),
    );
    expect(recentRows).toEqual([4]);
    expect(lookBacks).toEqual([]);
  });

  it('looks back only for the keywords an app has no recent check of', async () => {
    await seed({
      own: { recent: RECENT, 'just outside': HISTORIES.own['just outside'] },
      rival: { recent: RECENT, 'just outside': [[0, 2]] },
    });

    const { latest, recentRows, lookBacks } = await readLatest(
      ['own', 'rival'],
      ['recent', 'just outside'],
    );

    expect(Object.fromEntries(latest)).toEqual({
      'own:recent': 5,
      'own:just outside': 8,
      'rival:recent': 5,
      'rival:just outside': 2,
    });
    expect(recentRows).toEqual([5]);
    expect(lookBacks).toEqual([[{ keywordId: 'just outside', position: 8 }]]);
  });

  it('looks back once for every app with a gap', async () => {
    await seed({
      own: { 'just outside': HISTORIES.own['just outside'] },
      rival: HISTORIES.dormant,
    });

    const { recentRows, lookBacks } = await readLatest(
      ['own', 'rival'],
      ['recent', 'just outside', 'old miss'],
    );

    expect(recentRows).toEqual([0]);
    expect(lookBacks).toEqual([
      [{ keywordId: 'just outside', position: 8 }],
      [
        { keywordId: 'old miss', position: null },
        { keywordId: 'recent', position: 21 },
      ],
    ]);
  });

  it('never reads the history of a checked keyword because another app is new', async () => {
    const daily = (from: number): Check[] =>
      Array.from({ length: 60 }, (_, day) => [from + day, 7]);
    await seed({
      own: {
        recent: daily(0),
        'recent miss': daily(0),
        'old miss': daily(20),
      },
      newcomer: {},
    });

    const { latest, lookBacks } = await readLatest(
      ['own', 'newcomer'],
      ['recent', 'recent miss', 'old miss'],
    );

    expect(lookBacks).toEqual([[{ keywordId: 'old miss', position: 7 }], []]);
    expect(Object.fromEntries(latest)).toEqual({
      'own:recent': 7,
      'own:recent miss': 7,
      'own:old miss': 7,
    });
  });

  it('answers only the apps and the keywords asked for', async () => {
    await seed(HISTORIES);

    const { latest } = await readLatest(['rival'], ['just outside']);

    expect(Object.fromEntries(latest)).toEqual({ 'rival:just outside': 10 });
  });

  it('reads nothing without a keyword or without an app', async () => {
    await seed(HISTORIES);

    expect(await readLatest(['own'], [])).toEqual({
      latest: new Map(),
      recentRows: [],
      lookBacks: [],
    });
    expect((await readLatest([], ['recent'])).latest).toEqual(new Map());
  });
});
