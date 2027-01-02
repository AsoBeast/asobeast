import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, PrismaClient, Store } from '@prisma/client';
import { App } from 'supertest/types';
import { addDays, toDateKey, utcToday } from '../src/analytics/days';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { PrismaService } from '../src/prisma/prisma.service';
import { dayChecks, type DayChecks } from '../src/rankings/day-checks';
import { testDb } from './helpers/test-db';

const TODAY = utcToday();
const KEYWORDS = ['kw-daily', 'kw-gaps', 'kw-lost', 'kw-empty', 'kw-other'];
const DAYS: Record<string, number[]> = {
  'kw-daily': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  'kw-gaps': [0, 4, 9, 40],
  'kw-lost': [2, 3],
  'kw-empty': [],
};
const OTHER_WORKSPACE_ID = 'ws_day_checks';

describe('Checks of named days (e2e)', () => {
  let app: INestApplication<App>;
  const prisma = testDb();
  let appId: string;
  let siblingAppId: string;
  let foreignAppId: string;

  const inWorkspace = <T>(work: () => Promise<T>) =>
    app.get(WorkspaceContext).run(DEFAULT_WORKSPACE_ID, work);

  const seedApp = async (storeAppId: string, workspaceId: string) =>
    (
      await prisma.app.create({
        data: {
          workspaceId,
          store: Store.APP_STORE,
          storeAppId,
          country: 'us',
        },
      })
    ).id;

  const seedChecks = (
    owner: string,
    workspaceId: string,
    keywordId: string,
    days: number[],
  ) =>
    prisma.keywordRanking.createMany({
      data: days.map((day) => ({
        appId: owner,
        workspaceId,
        keywordId,
        date: addDays(TODAY, -day),
        position: day % 3 === 0 ? null : day + 1,
      })),
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    await prisma.workspace.createMany({
      data: [DEFAULT_WORKSPACE_ID, OTHER_WORKSPACE_ID].map((id) => ({ id })),
      skipDuplicates: true,
    });
    await prisma.keyword.createMany({
      data: KEYWORDS.map((id) => ({
        id,
        text: id,
        store: Store.APP_STORE,
        country: 'us',
      })),
    });
    appId = await seedApp('5001', DEFAULT_WORKSPACE_ID);
    siblingAppId = await seedApp('5003', DEFAULT_WORKSPACE_ID);
    foreignAppId = await seedApp('5002', OTHER_WORKSPACE_ID);
    for (const [keywordId, days] of Object.entries(DAYS)) {
      await seedChecks(appId, DEFAULT_WORKSPACE_ID, keywordId, days);
    }
    await seedChecks(
      siblingAppId,
      DEFAULT_WORKSPACE_ID,
      'kw-daily',
      [0, 1, 20],
    );
    await seedChecks(siblingAppId, DEFAULT_WORKSPACE_ID, 'kw-other', [1, 2]);
    await seedChecks(foreignAppId, OTHER_WORKSPACE_ID, 'kw-daily', [0, 1]);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  const flat = (rows: readonly DayChecks[]) =>
    rows
      .flatMap(({ appId: owner, date, keywordIds, positions }) =>
        keywordIds.map((keywordId, index) => ({
          appId: owner,
          keywordId,
          day: toDateKey(date),
          position: positions[index],
        })),
      )
      .sort(byKey);

  const byKey = (a: object, b: object) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b));

  const rowByRow = async (
    appIds: string[],
    keywordIds: string[],
    days: Date[],
  ) => {
    const rows = await app.get(PrismaService).keywordRanking.findMany({
      where: {
        appId: { in: appIds },
        keywordId: { in: keywordIds },
        date: { in: days },
      },
      select: { appId: true, keywordId: true, date: true, position: true },
    });
    return rows
      .map(({ date, position, ...key }) => ({
        ...key,
        day: toDateKey(date),
        position,
      }))
      .sort(byKey);
  };

  const daysAgo = (days: number[]) => days.map((day) => addDays(TODAY, -day));

  it.each([
    ['one day', KEYWORDS, [0]],
    ['days apart', KEYWORDS, [0, 4, 40]],
    ['days without a check', KEYWORDS, [2, 77]],
    ['some keywords', ['kw-gaps', 'kw-other'], [0, 1, 2, 3, 4]],
  ])('answers the rows of %s for each app', async (_, keywordIds, ago) => {
    const appIds = [appId, siblingAppId];
    const days = daysAgo(ago);

    await inWorkspace(async () => {
      const checks = await dayChecks(app.get(PrismaService), {
        appIds,
        keywordIds,
        days,
      });

      const rows = await rowByRow(appIds, keywordIds, days);
      expect(rows.length).toBeGreaterThan(0);
      expect(flat(checks)).toEqual(rows);
      expect(checks).toHaveLength(
        new Set(rows.map((row) => `${row.appId} ${row.day}`)).size,
      );
    });
  });

  const sortMemory = async (
    client: Pick<PrismaClient, '$queryRaw'>,
  ): Promise<string> => {
    const [{ setting }] = await client.$queryRaw<{ setting: string }[]>`
      SELECT current_setting('work_mem') AS setting`;
    return setting;
  };

  const sortMemoryWhileReading = async (
    configured: string,
  ): Promise<string> => {
    const service = app.get(PrismaService);
    let whileReading = '';
    const watched = {
      withTransaction: <T>(
        run: (tx: Prisma.TransactionClient) => Promise<T>,
      ): Promise<T> =>
        service.withTransaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('work_mem', ${configured}, true)`;
          const answer = await run(tx);
          whileReading = await sortMemory(tx);
          return answer;
        }),
    } as PrismaService;
    await dayChecks(watched, {
      appIds: [appId],
      keywordIds: KEYWORDS,
      days: daysAgo([0]),
    });
    return whileReading;
  };

  it.each([
    ['raises a small sort memory', '4MB', '32MB'],
    ['keeps a larger sort memory', '64MB', '64MB'],
  ])('%s while it reads', async (_, configured, whileReading) => {
    await inWorkspace(async () => {
      const before = await sortMemory(app.get(PrismaService));

      expect(await sortMemoryWhileReading(configured)).toBe(whileReading);
      expect(await sortMemory(app.get(PrismaService))).toBe(before);
    });
  });

  it('answers nothing for an app of another workspace', async () => {
    const checks = await inWorkspace(() =>
      dayChecks(app.get(PrismaService), {
        appIds: [foreignAppId],
        keywordIds: KEYWORDS,
        days: daysAgo([0, 1]),
      }),
    );

    expect(checks).toEqual([]);
  });
});
