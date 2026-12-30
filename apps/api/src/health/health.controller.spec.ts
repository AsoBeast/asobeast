import { Queue } from 'bullmq';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { HealthController } from './health.controller';
import { DatabaseUnavailableError } from './health.errors';
import { PrismaService } from '../prisma/prisma.service';

const HOUR_MS = 60 * 60 * 1000;

interface Options {
  dbUp?: boolean;
  dbHangs?: boolean;
  redisUp?: boolean;
  refusedWrite?: string;
  refusedPing?: string;
  lastRun?: string | null;
  storedRun?: { startedAt: Date | null; completedAt: Date | null };
  storedRunFails?: boolean;
  appCount?: number;
  appStoreFailed?: number;
  gplayFailed?: number;
  alertsFailed?: number;
  queueReadable?: boolean;
  actions?: { generatedAt: Date | null; open: number };
}

function build(options: Options = {}) {
  const {
    dbUp = true,
    dbHangs = false,
    redisUp = true,
    refusedWrite,
    refusedPing,
    lastRun = new Date().toISOString(),
    storedRun = { startedAt: null, completedAt: null },
    storedRunFails = false,
    appCount = 1,
    appStoreFailed = 0,
    gplayFailed = 0,
    alertsFailed = 0,
    queueReadable = true,
    actions = { generatedAt: null, open: 0 },
  } = options;

  const client = {
    ping: jest.fn(() => {
      if (refusedPing) return Promise.reject(new Error(refusedPing));
      return redisUp
        ? Promise.resolve('PONG')
        : Promise.reject(new Error('down'));
    }),
    set: jest.fn(() =>
      refusedWrite
        ? Promise.reject(new Error(refusedWrite))
        : Promise.resolve('OK'),
    ),
    get: jest.fn().mockResolvedValue(lastRun),
  };

  const databaseCall = <T>(value: T) =>
    dbUp
      ? jest.fn().mockResolvedValue(value)
      : jest.fn().mockRejectedValue(new Error('unreachable'));

  const prisma = {
    $queryRaw: dbHangs
      ? jest.fn(() => new Promise(() => undefined))
      : databaseCall([{ '?column?': 1 }]),
    app: { count: databaseCall(appCount) },
    dailyRun: {
      aggregate: storedRunFails
        ? jest.fn().mockRejectedValue(new Error('unreachable'))
        : databaseCall({ _max: storedRun }),
    },
    actionItem: {
      aggregate: databaseCall({ _max: { lastSeenAt: actions.generatedAt } }),
      count: databaseCall(actions.open),
    },
  } as unknown as PrismaService;

  const pipelineQueue = {
    getBackend: () => ({ client: Promise.resolve(client) }),
  } as unknown as Queue;
  const appStoreQueue = {
    getFailedCount: queueReadable
      ? jest.fn().mockResolvedValue(appStoreFailed)
      : jest.fn().mockRejectedValue(new Error('read failed')),
  } as unknown as Queue;
  const gplayQueue = {
    getFailedCount: jest.fn().mockResolvedValue(gplayFailed),
  } as unknown as Queue;
  const alertsQueue = {
    getFailedCount: jest.fn().mockResolvedValue(alertsFailed),
  } as unknown as Queue;

  return new HealthController(
    prisma,
    pipelineQueue,
    appStoreQueue,
    gplayQueue,
    alertsQueue,
    new CrossTenantAccess(new WorkspaceContext()),
  );
}

describe('HealthController', () => {
  it('reports ok with a fresh run and no failures', async () => {
    const lastRun = new Date(Date.now() - HOUR_MS).toISOString();
    const result = await build({ lastRun }).check();

    expect(result).toEqual({
      status: 'ok',
      db: 'up',
      redis: 'up',
      pipeline: {
        lastDailyRunAt: lastRun,
        lastDailyRunStartedAt: null,
        stale: false,
        failedJobs: 0,
        actions: { generatedAt: null, open: 0 },
      },
    });
  });

  it('reports the action center generation timestamp and open count', async () => {
    const generatedAt = new Date('2026-07-30T03:10:00.000Z');
    const result = await build({
      actions: { generatedAt, open: 7 },
    }).check();

    expect(result.pipeline?.actions).toEqual({
      generatedAt: generatedAt.toISOString(),
      open: 7,
    });
  });

  it('flags a stale pipeline when the last run is older than 26h and apps exist', async () => {
    const result = await build({
      lastRun: new Date(Date.now() - 30 * HOUR_MS).toISOString(),
      appCount: 3,
    }).check();

    expect(result.pipeline?.stale).toBe(true);
  });

  it('is not stale on a fresh install with no apps', async () => {
    const result = await build({
      lastRun: new Date(Date.now() - 30 * HOUR_MS).toISOString(),
      appCount: 0,
    }).check();

    expect(result.pipeline?.stale).toBe(false);
  });

  it('is not stale when no run has been recorded yet', async () => {
    const result = await build({ lastRun: null, appCount: 2 }).check();

    expect(result.pipeline?.lastDailyRunAt).toBeNull();
    expect(result.pipeline?.stale).toBe(false);
  });

  it('reports stale from the stored run when redis lost its timestamp', async () => {
    const completedAt = new Date(Date.now() - 27 * HOUR_MS);
    const result = await build({
      lastRun: null,
      storedRun: { startedAt: completedAt, completedAt },
    }).check();

    expect(result.pipeline?.lastDailyRunAt).toBe(completedAt.toISOString());
    expect(result.pipeline?.stale).toBe(true);
  });

  it('prefers the stored run over the redis timestamp', async () => {
    const completedAt = new Date(Date.now() - HOUR_MS);
    const result = await build({
      lastRun: new Date(Date.now() - 30 * HOUR_MS).toISOString(),
      storedRun: { startedAt: completedAt, completedAt },
    }).check();

    expect(result.pipeline?.lastDailyRunAt).toBe(completedAt.toISOString());
    expect(result.pipeline?.stale).toBe(false);
  });

  it('falls back to the redis timestamp until a stored run finished', async () => {
    const lastRun = new Date(Date.now() - HOUR_MS).toISOString();
    const result = await build({ lastRun }).check();

    expect(result.pipeline?.lastDailyRunAt).toBe(lastRun);
  });

  it('tells a run in progress from the last finished one', async () => {
    const startedAt = new Date(Date.now() - 2 * HOUR_MS);
    const completedAt = new Date(Date.now() - 23 * HOUR_MS);
    const result = await build({
      lastRun: null,
      storedRun: { startedAt, completedAt },
    }).check();

    expect(result.pipeline?.lastDailyRunStartedAt).toBe(
      startedAt.toISOString(),
    );
    expect(result.pipeline?.lastDailyRunAt).toBe(completedAt.toISOString());
  });

  it('reports no run on a fresh instance', async () => {
    const result = await build({ lastRun: null }).check();

    expect(result.pipeline).toMatchObject({
      lastDailyRunAt: null,
      lastDailyRunStartedAt: null,
      stale: false,
    });
  });

  it('answers without a pipeline when the stored run cannot be read', async () => {
    const result = await build({ storedRunFails: true }).check();

    expect(result.pipeline).toBeNull();
    expect(result.redis).toBe('up');
  });

  it('sums failed jobs across the app store, gplay and alerts queues', async () => {
    const result = await build({
      appStoreFailed: 2,
      gplayFailed: 4,
      alertsFailed: 3,
    }).check();

    expect(result.pipeline?.failedJobs).toBe(9);
  });

  it('degrades to redis down and pipeline null when redis is unreachable', async () => {
    const result = await build({ redisUp: false }).check();

    expect(result.status).toBe('ok');
    expect(result.db).toBe('up');
    expect(result.redis).toBe('down');
    expect(result.pipeline).toBeNull();
  });

  it('reports redis down beside its pipeline while redis refuses writes', async () => {
    const result = await build({
      refusedWrite: "OOM command not allowed when used memory > 'maxmemory'.",
      appStoreFailed: 2,
    }).check();

    expect(result.status).toBe('ok');
    expect(result.redis).toBe('down');
    expect(result.pipeline?.failedJobs).toBe(2);
  });

  it('keeps the pipeline when redis refuses the ping as it refuses writes', async () => {
    const reply = 'MISCONF Redis is configured to save RDB snapshots';

    const result = await build({
      refusedPing: reply,
      refusedWrite: reply,
      appStoreFailed: 2,
    }).check();

    expect(result.redis).toBe('down');
    expect(result.pipeline?.failedJobs).toBe(2);
  });

  it('reports redis up and no pipeline when a pipeline read fails after the ping', async () => {
    const result = await build({ queueReadable: false }).check();

    expect(result).toEqual({
      status: 'ok',
      db: 'up',
      redis: 'up',
      pipeline: null,
    });
  });

  it('throws the database error carrying the health signals when the database is unreachable', async () => {
    const error = await build({ dbUp: false, redisUp: false })
      .check()
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DatabaseUnavailableError);
    expect((error as DatabaseUnavailableError).health).toEqual({
      status: 'error',
      db: 'down',
      redis: 'down',
      pipeline: null,
    });
    expect((error as DatabaseUnavailableError).retryAfterSeconds).toBe(5);
    expect((error as Error).message).toBe(
      'The database cannot be reached. Try again in 5 seconds.',
    );
  });

  it('answers the database as down when every connection stays busy', async () => {
    const startedAt = Date.now();

    const error = await build({ dbHangs: true })
      .check()
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DatabaseUnavailableError);
    expect(Date.now() - startedAt).toBeLessThan(3_000);
    expect((error as Error).message).toBe(
      'The database did not answer in time. Try again in 5 seconds.',
    );
  });

  it('reports redis up and no pipeline when only the database is down', async () => {
    const error = await build({ dbUp: false, redisUp: true })
      .check()
      .catch((caught: unknown) => caught);

    expect((error as DatabaseUnavailableError).health).toEqual({
      status: 'error',
      db: 'down',
      redis: 'up',
      pipeline: null,
    });
  });
});
