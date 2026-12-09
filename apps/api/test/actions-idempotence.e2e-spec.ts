import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ActionsGenerator } from '../src/actions/actions.generator';
import { testDb } from './helpers/test-db';
import { ACTION_REOPEN_AFTER_DAYS } from '../src/actions/action-lifecycle';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { obliterateQueues } from './obliterate-queues';
import {
  ACTION_DAY,
  generateActionsAt,
  seedUncoveredKeyword,
} from './helpers/action-seed';

const D = ACTION_DAY;

interface RunReader {
  loadExisting: (workspaceId: string) => Promise<unknown>;
}

describe('action generation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let providerCalls = 0;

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
      .useValue({
        get: () => {
          providerCalls += 1;
          throw new Error('generation must never touch a store');
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = testDb();

    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const runAt = (now: Date) => generateActionsAt(app, now);

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const changeAfterRunRead = (change: () => Promise<unknown>) => {
    const generator = app.get<ActionsGenerator, RunReader>(ActionsGenerator);
    const load = generator.loadExisting.bind(generator);
    jest.spyOn(generator, 'loadExisting').mockImplementationOnce(async (id) => {
      const existing = await load(id);
      await change();
      return existing;
    });
  };

  const storedActions = () =>
    prisma.actionItem.findMany({
      where: { workspaceId: DEFAULT_WORKSPACE_ID },
      select: {
        status: true,
        resolvedAt: true,
        verifiedAt: true,
        reopenCount: true,
      },
    });

  const eventCount = (type: string) =>
    prisma.actionEvent.count({ where: { type } });

  it('opens nothing new on a second run over unchanged data', async () => {
    await seedUncoveredKeyword(prisma);

    const first = await runAt(D(0));
    const second = await runAt(D(0));

    expect(first.opened).toBeGreaterThan(0);
    expect(second).toMatchObject({ opened: 0, resolved: 0, reopened: 0 });
    expect(second.refreshed).toBe(first.opened);
    expect(providerCalls).toBe(0);

    const rows = await prisma.actionItem.findMany({
      where: { workspaceId: DEFAULT_WORKSPACE_ID },
      select: { firstSeenAt: true, status: true },
    });
    expect(rows.every((row) => row.status === 'OPEN')).toBe(true);
    expect(
      rows.every((row) => row.firstSeenAt.getTime() === D(0).getTime()),
    ).toBe(true);
  });

  it('reopens a done action whose rule keeps firing for fourteen days', async () => {
    await seedUncoveredKeyword(prisma);
    const first = await runAt(D(0));
    expect(first.opened).toBeGreaterThan(0);

    await prisma.actionItem.updateMany({
      where: { workspaceId: DEFAULT_WORKSPACE_ID },
      data: { status: 'DONE', closedAt: D(0) },
    });

    for (let day = 1; day < ACTION_REOPEN_AFTER_DAYS; day += 1) {
      const run = await runAt(D(-day));
      expect(run).toMatchObject({ reopened: 0, touched: first.opened });
    }
    const due = await runAt(D(-ACTION_REOPEN_AFTER_DAYS));

    expect(due.reopened).toBe(first.opened);
    const rows = await prisma.actionItem.findMany({
      where: { workspaceId: DEFAULT_WORKSPACE_ID },
      select: { status: true, reopenCount: true },
    });
    expect(rows.every((row) => row.status === 'OPEN')).toBe(true);
    expect(rows.every((row) => row.reopenCount === 1)).toBe(true);
  });

  it('confirms a done action once its rule stops firing and reopens it when it returns', async () => {
    await seedUncoveredKeyword(prisma);
    const first = await runAt(D(0));
    expect(first.opened).toBeGreaterThan(0);
    await prisma.actionItem.updateMany({
      where: { workspaceId: DEFAULT_WORKSPACE_ID },
      data: { status: 'DONE', closedAt: D(0) },
    });
    const coverKeyword = (title: string) =>
      prisma.appSnapshot.updateMany({ data: { title } });

    await coverKeyword('Budget Planner Expense Tracker');
    const marking = await runAt(D(-1));
    const verifying = await runAt(D(-2));
    const quiet = await runAt(D(-3));
    const verified = await prisma.actionItem.findMany({
      where: { workspaceId: DEFAULT_WORKSPACE_ID },
      select: { verifiedAt: true },
    });
    await coverKeyword('Budget Planner');
    const firstBack = await runAt(D(-4));
    const returned = await runAt(D(-5));

    expect(marking).toMatchObject({ verified: 0, touched: first.opened });
    expect(verifying.verified).toBe(first.opened);
    expect(
      verified.every((row) => row.verifiedAt?.getTime() === D(-2).getTime()),
    ).toBe(true);
    expect(quiet).toMatchObject({ verified: 0, reopened: 0, touched: 0 });
    expect(firstBack).toMatchObject({ reopened: 0, touched: first.opened });
    expect(returned.reopened).toBe(first.opened);
    const rows = await prisma.actionItem.findMany({
      where: { workspaceId: DEFAULT_WORKSPACE_ID },
      select: { status: true, reopenCount: true, verifiedAt: true },
    });
    expect(rows).toEqual(
      rows.map(() => ({ status: 'OPEN', reopenCount: 1, verifiedAt: null })),
    );
  });

  it('resolves an action only on the second day its rule is silent', async () => {
    await seedUncoveredKeyword(prisma);
    const first = await runAt(D(0));
    await prisma.appSnapshot.updateMany({
      data: { title: 'Budget Planner Expense Tracker' },
    });
    const missedSince = () =>
      prisma.actionItem.findMany({
        where: { workspaceId: DEFAULT_WORKSPACE_ID },
        select: { status: true, missedSince: true },
      });

    const marked = await runAt(D(-1));
    const afterMark = await missedSince();
    const resolved = await runAt(D(-2));

    expect(first.opened).toBeGreaterThan(0);
    expect(afterMark).toHaveLength(first.opened);
    expect(marked).toMatchObject({ resolved: 0, touched: first.opened });
    expect(afterMark).toEqual(
      afterMark.map(() => ({ status: 'OPEN', missedSince: D(-1) })),
    );
    expect(resolved.resolved).toBe(first.opened);
    expect(await missedSince()).toEqual(
      afterMark.map(() => ({ status: 'RESOLVED', missedSince: null })),
    );
  });

  it('keeps an action a person closed while the run was reading it', async () => {
    await seedUncoveredKeyword(prisma);
    await runAt(D(0));
    await prisma.actionItem.updateMany({ data: { missedSince: D(0) } });
    await prisma.appSnapshot.updateMany({
      data: { title: 'Budget Planner Expense Tracker' },
    });
    changeAfterRunRead(() =>
      prisma.actionItem.updateMany({
        data: { status: 'DONE', closedAt: D(0) },
      }),
    );

    const run = await runAt(D(-1));

    expect(run).toMatchObject({ resolved: 0, verified: 0 });
    expect(await storedActions()).toEqual([
      { status: 'DONE', resolvedAt: null, verifiedAt: null, reopenCount: 0 },
    ]);
    expect(await eventCount('resolved')).toBe(0);
  });

  it('keeps an action a person closed while its evidence was being refreshed', async () => {
    await seedUncoveredKeyword(prisma);
    await runAt(D(0));
    changeAfterRunRead(() =>
      prisma.actionItem.updateMany({
        data: { status: 'DONE', closedAt: D(0) },
      }),
    );

    const run = await runAt(D(-1));

    expect(run).toMatchObject({ refreshed: 0, opened: 0 });
    expect(await storedActions()).toEqual([
      { status: 'DONE', resolvedAt: null, verifiedAt: null, reopenCount: 0 },
    ]);
  });

  it('does not confirm a fix on an action a person reopened while the run was reading', async () => {
    await seedUncoveredKeyword(prisma);
    await runAt(D(0));
    await prisma.actionItem.updateMany({
      data: { status: 'DONE', closedAt: D(0), missedSince: D(0) },
    });
    await prisma.appSnapshot.updateMany({
      data: { title: 'Budget Planner Expense Tracker' },
    });
    changeAfterRunRead(() =>
      prisma.actionItem.updateMany({
        data: { status: 'OPEN', closedAt: null, reopenCount: { increment: 1 } },
      }),
    );

    const run = await runAt(D(-1));

    expect(run).toMatchObject({ verified: 0 });
    expect(await storedActions()).toEqual([
      { status: 'OPEN', resolvedAt: null, verifiedAt: null, reopenCount: 1 },
    ]);
    expect(await eventCount('verified')).toBe(0);
  });
});
