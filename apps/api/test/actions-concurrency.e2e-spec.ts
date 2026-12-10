import { execSync } from 'child_process';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import {
  ACTION_FORMULA_VERSION,
  ActionBulkUpdateResult,
  ActionItem,
} from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ActionEventRecorder } from '../src/actions/action-events';
import { ActionsGenerator } from '../src/actions/actions.generator';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import {
  ACTION_DAY,
  generateActionsAt,
  seedUncoveredKeyword,
} from './helpers/action-seed';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, settleBootRegistration } from './obliterate-queues';

const LOCK_WAIT_MS = 300;
const CONCURRENT_REQUESTS = 5;
const DAY_MS = 86_400_000;

type StepWrite = (tx: unknown, events: unknown[]) => Promise<boolean>;

interface RunWriter {
  applyEachApp: (steps: Array<{ write: StepWrite }>) => Promise<unknown>;
}

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

describe('Action transitions under concurrency (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;
  let appId: string;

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
          throw new Error('this suite must never touch a store');
        },
      })
      .compile();
    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await settleBootRegistration(app);
    prisma = testDb();
    await prisma.workspace.upsert({
      where: { id: DEFAULT_WORKSPACE_ID },
      update: {},
      create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
    });
    api = await ownerAgent(app);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "App", "Keyword" RESTART IDENTITY CASCADE',
    );
    const created = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '1234567890',
        country: 'us',
        name: 'Habit Tracker',
      },
    });
    appId = created.id;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  const seedAction = async (
    overrides: Record<string, unknown> = {},
  ): Promise<string> => {
    const now = new Date();
    const row = await prisma.actionItem.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        appId,
        rule: 'metadata.fix_lint',
        category: 'metadata',
        store: Store.APP_STORE,
        country: 'us',
        fingerprint: `fp_${Math.random().toString(36).slice(2)}`,
        status: 'OPEN',
        priority: 'high',
        impact: 71,
        formulaVersion: ACTION_FORMULA_VERSION,
        evidence: {},
        firstSeenAt: now,
        lastSeenAt: now,
        ...overrides,
      },
    });
    return row.id;
  };

  const patch = (id: string, body: object) =>
    api
      .patch(`/actions/${id}`)
      .send(body)
      .then((res) => res);

  const bulkPatch = (ids: string[], body: object) =>
    api
      .patch('/actions')
      .send({ ids, ...body })
      .then((res) => res);

  const eventTypes = async (id: string): Promise<string[]> => {
    const events = await prisma.actionEvent.findMany({
      where: { actionId: id },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      select: { type: true },
    });
    return events.map((event) => event.type);
  };

  const holdNextEventWrite = () => {
    const recorder = app.get(ActionEventRecorder, { strict: false });
    const record = recorder.record.bind(recorder);
    let enter!: () => void;
    let release!: () => void;
    const inside = new Promise<void>((resolve) => (enter = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    jest
      .spyOn(recorder, 'record')
      .mockImplementationOnce(async (tx, events) => {
        await record(tx, events);
        enter();
        await released;
      });
    return { inside, release };
  };

  const holdBeforeLastRunWrite = () => {
    const generator = app.get<ActionsGenerator, RunWriter>(ActionsGenerator);
    const applyEachApp = generator.applyEachApp.bind(generator);
    let enter!: () => void;
    let release!: () => void;
    const inside = new Promise<void>((resolve) => (enter = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    let held = false;
    jest.spyOn(generator, 'applyEachApp').mockImplementation((steps) => {
      const last = steps.at(-1);
      if (held || last === undefined) return applyEachApp(steps);
      held = true;
      return applyEachApp([
        ...steps.slice(0, -1),
        {
          ...last,
          write: async (tx, events) => {
            enter();
            await released;
            return last.write(tx, events);
          },
        },
      ]);
    });
    return { inside, release };
  };

  it('records one done event when a second done arrives while the first is still committing', async () => {
    const id = await seedAction();
    const held = holdNextEventWrite();

    const first = patch(id, { status: 'DONE' });
    await held.inside;
    const second = patch(id, { status: 'DONE' });
    await pause(LOCK_WAIT_MS);
    held.release();
    const [firstRes, secondRes] = await Promise.all([first, second]);

    expect(firstRes.status).toBe(200);
    expect(secondRes.status).toBe(200);
    expect((secondRes.body as ActionItem).status).toBe('DONE');
    expect(await eventTypes(id)).toEqual(['done']);
  });

  it('records one done event when the same request is sent at once', async () => {
    const id = await seedAction();

    const responses = await Promise.all(
      Array.from({ length: CONCURRENT_REQUESTS }, () =>
        patch(id, { status: 'DONE' }),
      ),
    );

    expect(responses.map((res) => res.status)).toEqual(
      Array(CONCURRENT_REQUESTS).fill(200),
    );
    expect(await eventTypes(id)).toEqual(['done']);
  });

  it('counts one reopen when a closed action is reopened at once', async () => {
    const id = await seedAction({ status: 'DONE', closedAt: new Date() });

    await Promise.all(
      Array.from({ length: 3 }, () => patch(id, { status: 'OPEN' })),
    );

    expect(await eventTypes(id)).toEqual(['reopened']);
    const row = await prisma.actionItem.findUniqueOrThrow({
      where: { id },
      select: { reopenCount: true },
    });
    expect(row.reopenCount).toBe(1);
  });

  it('records one dismissal when the same reason is sent at once', async () => {
    const id = await seedAction();

    await Promise.all(
      Array.from({ length: 3 }, () =>
        patch(id, { status: 'DISMISSED', reason: 'not_relevant' }),
      ),
    );

    expect(await eventTypes(id)).toEqual(['dismissed']);
  });

  it('records one event per action when overlapping bulk closes arrive in opposite order', async () => {
    const ids = [await seedAction(), await seedAction(), await seedAction()];

    const responses = await Promise.all([
      bulkPatch(ids, { status: 'DONE' }),
      bulkPatch([...ids].reverse(), { status: 'DONE' }),
    ]);

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    for (const res of responses) {
      const body = res.body as ActionBulkUpdateResult;
      expect(body.items).toHaveLength(ids.length);
      expect(body.conflicts).toEqual([]);
    }
    for (const id of ids) {
      expect(await eventTypes(id)).toEqual(['done']);
    }
  });

  it('lets a bulk close wait for a run writing the same actions in the opposite order', async () => {
    const missedSince = new Date(Date.now() - DAY_MS);
    const high = await seedAction({
      id: 'act_b',
      fingerprint: 'fp_1',
      missedSince,
    });
    const low = await seedAction({
      id: 'act_a',
      fingerprint: 'fp_2',
      missedSince,
    });
    const held = holdBeforeLastRunWrite();

    const run = generateActionsAt(app, new Date());
    await held.inside;
    const bulk = bulkPatch([low, high], { status: 'DONE' });
    await pause(LOCK_WAIT_MS);
    held.release();
    const [runResult, bulkRes] = await Promise.all([run, bulk]);

    expect(runResult.resolved).toBe(2);
    expect(bulkRes.status).toBe(200);
  });

  it('lets two runs create one action between them', async () => {
    await seedUncoveredKeyword(prisma);
    const held = holdBeforeLastRunWrite();

    const first = generateActionsAt(app, ACTION_DAY(0));
    await held.inside;
    const second = generateActionsAt(app, ACTION_DAY(0));
    await pause(LOCK_WAIT_MS);
    held.release();
    const results = await Promise.all([first, second]);

    const rows = await prisma.actionItem.findMany({
      where: { workspaceId: DEFAULT_WORKSPACE_ID },
      select: { id: true, fingerprint: true },
    });
    const opened = await prisma.actionEvent.count({
      where: { type: 'opened' },
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.fingerprint)).size).toBe(rows.length);
    expect(opened).toBe(rows.length);
    expect(results[0].opened + results[1].opened).toBe(rows.length);
  });

  it('undoes once when undo arrives twice and refuses the second', async () => {
    const id = await seedAction();
    await patch(id, { status: 'DONE' });

    const responses = await Promise.all([
      patch(id, { status: 'OPEN', revert: true }),
      patch(id, { status: 'OPEN', revert: true }),
    ]);

    expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
    const row = await prisma.actionItem.findUniqueOrThrow({
      where: { id },
      select: { status: true, reopenCount: true },
    });
    expect(row).toEqual({ status: 'OPEN', reopenCount: 0 });
  });

  it('undoes one change when an undo after a second snooze arrives twice', async () => {
    const id = await seedAction();
    const earlier = new Date(Date.now() + 3 * DAY_MS).toISOString();
    const later = new Date(Date.now() + 5 * DAY_MS).toISOString();
    await patch(id, { status: 'SNOOZED', snoozedUntil: earlier });
    await patch(id, { status: 'SNOOZED', snoozedUntil: later });
    await patch(id, { status: 'DONE' });

    const responses = await Promise.all(
      Array.from({ length: 2 }, () =>
        patch(id, { status: 'SNOOZED', snoozedUntil: later, revert: true }),
      ),
    );

    expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await eventTypes(id)).toEqual(['snoozed', 'snoozed']);
    const row = await prisma.actionItem.findUniqueOrThrow({
      where: { id },
      select: { status: true, snoozedUntil: true },
    });
    expect(row).toEqual({ status: 'SNOOZED', snoozedUntil: new Date(later) });
  });

  it('keeps both decisions when two different outcomes arrive at once', async () => {
    const id = await seedAction();

    await Promise.all([
      patch(id, { status: 'DONE' }),
      patch(id, { status: 'DISMISSED' }),
    ]);

    expect((await eventTypes(id)).sort()).toEqual(['dismissed', 'done']);
  });
});
