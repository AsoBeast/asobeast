import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import type { AdminConversion, AdminOverview } from '@asobeast/shared';
import { App } from 'supertest/types';
import { configureAdminSurfaces } from '../src/admin-surfaces';
import { addDays, startOfUtcDay, utcToday } from '../src/analytics/days';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { MAX_CHECK_DAY_LAG } from '../src/jobs/capture-window';
import { PrismaService } from '../src/prisma/prisma.service';
import { truncateUsers } from './helpers/api-tokens';
import { rowsReadFrom, statementsSent } from './helpers/rows-read';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, pauseQueues } from './obliterate-queues';

const OVERVIEW = '/admin/support/overview';
const CONVERSION = '/admin/support/conversion';
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const LATE_EVENING_MS = 23.5 * 60 * MINUTE_MS;
const IMPORTED_AT = new Date(
  addDays(utcToday(), -20).getTime() + LATE_EVENING_MS,
);
const KEYWORDS = 200;
const HISTORY_DAYS = 18;

interface Check {
  afterMs: number;
  position: number | null;
  daysBehind?: number;
}

interface FirstDayCase {
  name: string;
  checks: Check[];
  isCompetitor?: boolean;
  ranked: boolean;
}

const CASES: FirstDayCase[] = [
  {
    name: 'ranked within the hour',
    checks: [{ afterMs: 10 * MINUTE_MS, position: 3 }],
    ranked: true,
  },
  {
    name: 'ranked just after midnight',
    checks: [{ afterMs: 40 * MINUTE_MS, position: 3 }],
    ranked: true,
  },
  {
    name: 'ranked exactly one day later',
    checks: [{ afterMs: DAY_MS, position: 3 }],
    ranked: true,
  },
  {
    name: 'given a check from the day before its import',
    checks: [{ afterMs: 10 * MINUTE_MS, position: 3, daysBehind: 1 }],
    ranked: true,
  },
  {
    name: 'given the oldest check that still counts as fresh',
    checks: [
      { afterMs: 10 * MINUTE_MS, position: 3, daysBehind: MAX_CHECK_DAY_LAG },
    ],
    ranked: true,
  },
  {
    name: 'ranked a moment too late',
    checks: [{ afterMs: DAY_MS + 1, position: 3 }],
    ranked: false,
  },
  {
    name: 'found only after its first day',
    checks: [
      { afterMs: 10 * MINUTE_MS, position: null },
      { afterMs: 3 * DAY_MS, position: 3 },
    ],
    ranked: false,
  },
  { name: 'never checked', checks: [], ranked: false },
  {
    name: 'a competitor',
    checks: [{ afterMs: 10 * MINUTE_MS, position: 3 }],
    isCompetitor: true,
    ranked: false,
  },
];

describe('First day ranking reads of the support reports (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let owner: Awaited<ReturnType<typeof ownerAgent>>;

  const workspaceOf = (index: number) => `ws_first_day_${index}`;

  const resetWorkspaces = () =>
    prisma.workspace.deleteMany({
      where: { id: { not: DEFAULT_WORKSPACE_ID } },
    });

  const seedImport = async (
    index: number,
    isCompetitor = false,
  ): Promise<string> => {
    const workspaceId = workspaceOf(index);
    await prisma.workspace.create({
      data: { id: workspaceId, name: workspaceId, createdAt: IMPORTED_AT },
    });
    const { id } = await prisma.app.create({
      data: {
        workspaceId,
        store: 'APP_STORE',
        storeAppId: `30000000${index}`,
        name: workspaceId,
        createdAt: IMPORTED_AT,
        isCompetitor,
      },
    });
    return id;
  };

  const seedChecks = async (index: number, appId: string, checks: Check[]) => {
    for (const [
      order,
      { afterMs, position, daysBehind = 0 },
    ] of checks.entries()) {
      const keyword = await prisma.keyword.create({
        data: {
          text: `first day ${index} ${order}`,
          store: 'APP_STORE',
          country: 'us',
        },
      });
      const createdAt = new Date(IMPORTED_AT.getTime() + afterMs);
      await prisma.keywordRanking.create({
        data: {
          appId,
          workspaceId: workspaceOf(index),
          keywordId: keyword.id,
          date: addDays(startOfUtcDay(createdAt), -daysBehind),
          position,
          createdAt,
        },
      });
    }
  };

  const rankedOnFirstDay = async () => {
    const overview = (await owner.get(OVERVIEW).expect(200))
      .body as AdminOverview;
    const conversion = (await owner.get(CONVERSION).expect(200))
      .body as AdminConversion;
    return {
      overview: overview.activation?.rankedWithinADay,
      conversion: conversion.funnel.find(
        ({ key }) => key === 'ranked-within-a-day',
      )?.count,
    };
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    useCookies(app);
    configureAdminSurfaces(app);
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    await truncateUsers(prisma);
    owner = await ownerAgent(app);
  });

  beforeEach(async () => {
    await resetWorkspaces();
    await prisma.keyword.deleteMany({});
  });

  afterAll(async () => {
    await resetWorkspaces();
    await prisma.keyword.deleteMany({});
    await truncateUsers(prisma);
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it.each(CASES)(
    'judges an app $name',
    async ({ checks, isCompetitor, ranked }) => {
      const appId = await seedImport(0, isCompetitor);
      await seedChecks(0, appId, checks);

      const count = ranked ? 1 : 0;
      await expect(rankedOnFirstDay()).resolves.toEqual({
        overview: count,
        conversion: count,
      });
    },
  );

  it.each([
    { path: OVERVIEW, analyzed: true },
    { path: OVERVIEW, analyzed: false },
    { path: CONVERSION, analyzed: true },
    { path: CONVERSION, analyzed: false },
  ])(
    '$path reads no ranking recorded after the first day, analyzed: $analyzed',
    async ({ path, analyzed }) => {
      const appId = await seedImport(0);
      await prisma.$executeRaw`
        INSERT INTO "Keyword" ("id", "text", "store", "country")
        SELECT 'later-' || k, 'later phrase ' || k, 'APP_STORE', 'us'
        FROM generate_series(1, ${KEYWORDS}::int) k`;
      await prisma.$executeRaw`
        INSERT INTO "KeywordRanking"
          ("appId", "workspaceId", "keywordId", "date", "position", "createdAt")
        SELECT ${appId}, ${workspaceOf(0)}, 'later-' || k,
               ${IMPORTED_AT}::date + d, 1 + k % 40,
               ${IMPORTED_AT}::date + d + interval '12 hours'
        FROM generate_series(1, ${KEYWORDS}::int) k,
             generate_series(2, ${HISTORY_DAYS}::int) d`;
      if (analyzed) {
        await prisma.$executeRawUnsafe('ANALYZE "KeywordRanking", "App"');
      }

      const statements = (
        await statementsSent(app.get(PrismaService), () =>
          owner.get(path).expect(200),
        )
      ).filter(({ sql }) => sql.includes('"KeywordRanking"'));

      expect(statements).toHaveLength(1);
      await expect(
        rowsReadFrom(prisma, statements[0], 'KeywordRanking'),
      ).resolves.toBe(0);
    },
  );
});
