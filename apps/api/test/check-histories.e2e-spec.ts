import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Store } from '@prisma/client';
import { App } from 'supertest/types';
import { addDays, utcToday } from '../src/analytics/days';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { PrismaService } from '../src/prisma/prisma.service';
import { checkHistories, DayCheck } from '../src/rankings/check-histories';
import { testDb } from './helpers/test-db';

const TODAY = utcToday();
const KEYWORDS = ['kw-daily', 'kw-gaps', 'kw-lost', 'kw-empty', 'kw-other'];
const DAYS: Record<string, number[]> = {
  'kw-daily': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  'kw-gaps': [0, 4, 9, 40],
  'kw-lost': [2, 3],
  'kw-empty': [],
};
const AFTERNOON_MS = 15 * 60 * 60 * 1000;
const OTHER_WORKSPACE_ID = 'ws_check_histories';

describe('Keyword check histories (e2e)', () => {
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
        depth: day % 2 === 0 ? 30 : 200,
        resultCount: day % 4 === 0 ? 0 : null,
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
    appId = await seedApp('4001', DEFAULT_WORKSPACE_ID);
    siblingAppId = await seedApp('4003', DEFAULT_WORKSPACE_ID);
    foreignAppId = await seedApp('4002', OTHER_WORKSPACE_ID);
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

  const rowByRow = async (from: Date, to?: Date) => {
    const rows = await app.get(PrismaService).keywordRanking.findMany({
      where: {
        appId,
        keywordId: { in: KEYWORDS },
        date: { gte: from, ...(to && { lte: to }) },
      },
      orderBy: { date: 'desc' },
      select: {
        keywordId: true,
        date: true,
        position: true,
        depth: true,
        resultCount: true,
      },
    });
    const histories = new Map<string, DayCheck[]>();
    for (const { keywordId, ...check } of rows) {
      histories.set(keywordId, [...(histories.get(keywordId) ?? []), check]);
    }
    return histories;
  };

  it.each([
    ['an open window', -9, undefined],
    ['a closed window', -9, -2],
    ['one day', -4, -4],
    ['a window before every check', -400, -300],
  ])('answers the rows of %s, newest first', async (_, from, to) => {
    const window = {
      from: addDays(TODAY, from),
      to: to === undefined ? undefined : addDays(TODAY, to),
    };
    await inWorkspace(async () => {
      const histories = await checkHistories(
        app.get(PrismaService),
        appId,
        KEYWORDS,
        window,
      );
      expect(histories).toEqual(await rowByRow(window.from, window.to));
    });
  });

  it('answers the rows of two named days and none between', async () => {
    const today = await inWorkspace(() => rowByRow(TODAY, TODAY));
    const earlier = await inWorkspace(() =>
      rowByRow(addDays(TODAY, -4), addDays(TODAY, -4)),
    );

    const histories = await inWorkspace(() =>
      checkHistories(app.get(PrismaService), appId, KEYWORDS, {
        in: [addDays(TODAY, -4), TODAY],
      }),
    );

    expect([...histories.keys()].sort()).toEqual(['kw-daily', 'kw-gaps']);
    for (const [keywordId, checks] of histories) {
      expect(checks).toEqual([
        ...(today.get(keywordId) ?? []),
        ...(earlier.get(keywordId) ?? []),
      ]);
    }
  });

  it('reads the days of bounds that carry a time', async () => {
    const from = new Date(addDays(TODAY, -4).getTime() + AFTERNOON_MS);
    const to = new Date(addDays(TODAY, -1).getTime() + AFTERNOON_MS);
    await inWorkspace(async () => {
      const histories = await checkHistories(
        app.get(PrismaService),
        appId,
        KEYWORDS,
        { from, to },
      );
      expect(histories).toEqual(await rowByRow(from, to));
      expect(histories.get('kw-daily')).toHaveLength(4);
    });
  });

  it('answers nothing for an app of another workspace', async () => {
    const histories = await inWorkspace(() =>
      checkHistories(app.get(PrismaService), foreignAppId, KEYWORDS, {
        from: addDays(TODAY, -9),
      }),
    );
    expect(histories.size).toBe(0);
  });
});
