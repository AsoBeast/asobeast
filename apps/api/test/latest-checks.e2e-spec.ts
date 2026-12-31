import { execSync } from 'child_process';
import { join } from 'path';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import { addDays, toDateKey, utcToday } from '../src/analytics/days';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { latestChecks } from '../src/keywords/latest-checks';
import { PrismaService } from '../src/prisma/prisma.service';
import { rowsReadFrom, statementsSent } from './helpers/rows-read';
import { testDb } from './helpers/test-db';

type Check = [daysAgo: number, position: number | null];
type History = Record<string, Check[]>;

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

const checkKey = (appId: string, keywordId: string) => `${appId}:${keywordId}`;

describe('latestChecks (e2e)', () => {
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
      {
        appId: string;
        keywordId: string;
        date: Date;
        position: number | null;
      }[]
    >`
      SELECT DISTINCT ON ("appId", "keywordId")
        "appId", "keywordId", "date", "position"
      FROM "KeywordRanking"
      WHERE "appId" IN (${Prisma.join(appIds)})
        AND "keywordId" IN (${Prisma.join(keywordIds)})
      ORDER BY "appId", "keywordId", "date" DESC`;
    return new Map(
      rows.map(({ appId, keywordId, date, position }) => [
        checkKey(appId, keywordId),
        { day: toDateKey(date), position },
      ]),
    );
  };

  const service = () =>
    ({
      $queryRaw: prisma.$queryRaw.bind(prisma),
      withTransaction: (run: (tx: PrismaClient) => unknown) => run(prisma),
    }) as unknown as PrismaService;

  const readLatest = async (appIds: string[], keywordIds: string[]) => {
    const latest = await latestChecks(service(), appIds, keywordIds);
    return new Map(
      [...latest].flatMap(([appId, checks]) =>
        [...checks].map(([keywordId, check]) => [
          checkKey(appId, keywordId),
          check,
        ]),
      ),
    );
  };

  const positionsOf = (
    latest: ReadonlyMap<string, { position: number | null }>,
  ) =>
    Object.fromEntries(
      [...latest].map(([key, { position }]) => [key, position]),
    );

  const checksReadFor = async (
    appIds: string[],
    keywordIds: string[],
    isCounted: (statement: Prisma.Sql) => boolean = () => true,
  ) => {
    const statements = await statementsSent(prisma, () =>
      latestChecks(service(), appIds, keywordIds),
    );
    let read = 0;
    for (const statement of statements.filter(isCounted)) {
      read += await rowsReadFrom(prisma, statement, 'KeywordRanking');
    }
    return read;
  };

  it('answers what the whole history answers', async () => {
    await seed(HISTORIES);
    const appIds = Object.keys(HISTORIES);

    const latest = await readLatest(appIds, KEYWORDS);

    expect(latest).toEqual(await newestOfWholeHistory(appIds, KEYWORDS));
    expect(positionsOf(latest)).toEqual({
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

  const daily = (days: number, from = 0): Check[] =>
    Array.from({ length: days }, (_, day) => [from + day, 7]);

  it('reads one check per app and keyword when every keyword was checked today', async () => {
    const history = { recent: daily(60), 'recent miss': daily(60) };
    const apps = ['own', 'first', 'second', 'third'];
    await seed(Object.fromEntries(apps.map((id) => [id, history])));

    expect(await checksReadFor(apps, Object.keys(history))).toBe(
      apps.length * Object.keys(history).length,
    );
  });

  it('reads only the missed keyword of an app further back beside a new app', async () => {
    const unchecked = 'old miss';
    await seed({
      own: {
        recent: daily(60),
        'recent miss': daily(60),
        [unchecked]: daily(5, 20),
      },
      newcomer: {},
    });

    const read = await checksReadFor(
      ['own', 'newcomer'],
      ['recent', 'recent miss', unchecked],
      ({ values }) => values[0] !== 'newcomer',
    );

    expect(read).toBeLessThanOrEqual(2 * 3 + 5);
  });

  it('answers only the apps and the keywords asked for', async () => {
    await seed(HISTORIES);

    const latest = await readLatest(['rival'], ['just outside']);

    expect(positionsOf(latest)).toEqual({ 'rival:just outside': 10 });
  });

  it('reads nothing without a keyword or without an app', async () => {
    await seed(HISTORIES);

    expect(await checksReadFor(['own'], [])).toBe(0);
    expect(await readLatest(['own'], [])).toEqual(new Map());
    expect(await readLatest([], ['recent'])).toEqual(new Map());
  });
});
