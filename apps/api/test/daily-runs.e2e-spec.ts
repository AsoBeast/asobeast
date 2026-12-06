import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DailyRuns } from '@asobeast/shared';
import { AppModule } from '../src/app.module';
import { addDays, toDateKey, utcToday } from '../src/analytics/days';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { seedApiToken } from './helpers/api-tokens';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { closeWorkers, pauseQueues } from './obliterate-queues';

describe('Daily run days (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  const daysAgo = (days: number): Date => addDays(utcToday(), -days);
  const keyOf = (days: number): string => toDateKey(daysAgo(days));

  const ranDaysAgo = (days: number) => ({
    date: daysAgo(days),
    claimedBy: `repeat:daily:${days}`,
    startedAt: new Date(daysAgo(days).getTime() + 3 * 3_600_000),
    fannedOutAt: new Date(daysAgo(days).getTime() + 3 * 3_600_000 + 60_000),
    completedAt: new Date(daysAgo(days).getTime() + 4 * 3_600_000),
  });

  const daysOf = async (query: string): Promise<DailyRuns['days']> => {
    const response = await api.get(`/jobs/daily-runs${query}`).expect(200);
    return (response.body as DailyRuns).days;
  };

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
    useCookies(app);
    await app.init();
    await closeWorkers(app);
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
    await prisma.dailyRun.deleteMany();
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
    await prisma.dailyRun.deleteMany();
    await prisma.$disconnect();
    await app.close();
  });

  it('marks the days between two runs as missed', async () => {
    await prisma.dailyRun.createMany({ data: [ranDaysAgo(5), ranDaysAgo(3)] });

    const days = await daysOf(`?from=${keyOf(6)}&to=${keyOf(1)}`);

    expect(days.map(({ date, state }) => [date, state])).toEqual([
      [keyOf(5), 'ran'],
      [keyOf(4), 'missed'],
      [keyOf(3), 'ran'],
      [keyOf(2), 'missed'],
      [keyOf(1), 'missed'],
    ]);
    expect(days[0]).toEqual({
      date: keyOf(5),
      state: 'ran',
      startedAt: ranDaysAgo(5).startedAt.toISOString(),
      completedAt: ranDaysAgo(5).completedAt.toISOString(),
    });
  });

  it('answers the 30 days ending today, without today before it runs', async () => {
    await prisma.dailyRun.createMany({ data: [ranDaysAgo(40)] });

    const days = await daysOf('');

    expect(days).toHaveLength(29);
    expect(days[0].date).toBe(keyOf(29));
    expect(days.at(-1)?.date).toBe(keyOf(1));
  });

  it('answers an empty list before any run was recorded', async () => {
    await expect(daysOf('')).resolves.toEqual([]);
  });

  it('refuses a range that ends before it starts', async () => {
    await api
      .get(`/jobs/daily-runs?from=${keyOf(1)}&to=${keyOf(3)}`)
      .expect(400);
  });

  it('refuses a range longer than a year', async () => {
    await api
      .get(`/jobs/daily-runs?from=${keyOf(400)}&to=${keyOf(0)}`)
      .expect(400);
  });

  it('refuses a date that is not a calendar date', async () => {
    await api.get('/jobs/daily-runs?from=yesterday').expect(400);
  });

  it('refuses an ISO date that is not written as a calendar day', async () => {
    await api.get('/jobs/daily-runs?from=2026-335').expect(400);
    await api.get('/jobs/daily-runs?to=2026-W48-1').expect(400);
  });

  it('calls a past attempt that never fanned out missed', async () => {
    await prisma.dailyRun.createMany({
      data: [
        ranDaysAgo(3),
        { ...ranDaysAgo(2), fannedOutAt: null, completedAt: null },
        ranDaysAgo(1),
      ],
    });

    const days = await daysOf(`?from=${keyOf(3)}&to=${keyOf(1)}`);

    expect(days[1]).toEqual({
      date: keyOf(2),
      state: 'missed',
      startedAt: ranDaysAgo(2).startedAt.toISOString(),
      completedAt: null,
    });
  });

  it('answers a read scoped token', async () => {
    await prisma.dailyRun.createMany({ data: [ranDaysAgo(2)] });
    const token = await seedApiToken(prisma, {
      seed: 'dailyrunsreader',
      email: 'daily-runs-reader@example.com',
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'member',
      scope: 'read',
    });

    const response = await request(app.getHttpServer())
      .get(`/jobs/daily-runs?from=${keyOf(2)}&to=${keyOf(2)}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect((response.body as DailyRuns).days).toEqual([
      expect.objectContaining({ date: keyOf(2), state: 'ran' }),
    ]);
  });
});
