import './daily-redis';
import { execSync } from 'child_process';
import { join } from 'path';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { AlertPayload } from '@asobeast/shared';
import { Job, Queue, Worker } from 'bullmq';
import { alertBackoff, AlertsWorker } from '../../src/alerts/alerts.worker';
import { MailerService } from '../../src/alerts/mailer.service';
import { WebhookDelivery } from '../../src/alerts/webhook-delivery';
import { AppModule } from '../../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../../src/common/tenancy/default-workspace';
import { JOBS, QUEUES } from '../../src/jobs/jobs.types';
import { DailyBudgetService } from '../../src/jobs/daily-budget.service';
import { PipelineService } from '../../src/jobs/pipeline.service';
import { PipelineWorker } from '../../src/jobs/pipeline.worker';
import { StoreJobsHandler } from '../../src/jobs/store-jobs.handler';
import {
  closeWorkers,
  obliterateQueues,
  pauseQueues,
  waitForIdleQueues,
} from '../obliterate-queues';
import { useCookies } from './session';
import { asWorkspace } from './tenancy';
import { testDb } from './test-db';

const TRUNCATED_TABLES =
  '"App", "Keyword", "AlertEvent", "Webhook", "EmailAlert", "AlertDelivery", "DailyRun"';

export const ALERT_WEBHOOK_URL = 'https://hooks.example.com/test';

const DELIVERIES: ReadonlySet<string> = new Set([
  JOBS.DELIVER_ALERT,
  JOBS.DELIVER_EMAIL,
]);

export type AlertEventName = 'rank.dropped' | 'metadata.changed';

export interface PipelineHarness {
  app: INestApplication;
  prisma: PrismaClient;
  pipeline: PipelineService;
  budget: DailyBudgetService;
  pipelineWorker: PipelineWorker;
  storeJobs: { handle: jest.Mock<Promise<void>, [Job]> };
  webhookDelivery: {
    send: jest.Mock<Promise<void>, [string, string | null, AlertPayload]>;
    attempt: jest.Mock;
  };
  mailer: { enabled: boolean; send: jest.Mock };
  queue: (name: string) => Queue;
  allJobs: (name: string) => Promise<Job[]>;
  resumeQueues: () => Promise<void>;
  waitFor: (
    assertion: () => void | Promise<void>,
    timeout?: number,
  ) => Promise<void>;
  seedApp: (
    store: Store,
    storeAppId: string,
    isCompetitor?: boolean,
    primaryAppId?: string | null,
    country?: string,
  ) => Promise<{ id: string; workspaceId: string }>;
  seedKeyword: (
    appId: string,
    store: Store,
    text: string,
    country?: string,
  ) => Promise<{ id: string }>;
  seedAlert: (
    appId: string,
    dedupeKey: string,
    event: AlertEventName,
    workspaceId?: string,
  ) => Promise<void>;
  seedWebhook: (workspaceId?: string) => Promise<unknown>;
  asWorkspace: <T>(work: () => Promise<T>) => Promise<T>;
  reset: () => Promise<void>;
  settle: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createPipelineHarness(): Promise<PipelineHarness> {
  const storeJobs = {
    handle: jest.fn<Promise<void>, [Job]>().mockResolvedValue(undefined),
  };
  const webhookDelivery = {
    send: jest
      .fn<Promise<void>, [string, string | null, AlertPayload]>()
      .mockResolvedValue(undefined),
    attempt: jest.fn(),
  };
  const mailer = {
    enabled: true,
    send: jest.fn().mockResolvedValue(undefined),
  };

  execSync('pnpm prisma migrate deploy', {
    cwd: join(__dirname, '..', '..'),
    env: process.env,
    stdio: 'ignore',
  });

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(StoreJobsHandler)
    .useValue(storeJobs)
    .overrideProvider(WebhookDelivery)
    .useValue(webhookDelivery)
    .overrideProvider(MailerService)
    .useValue(mailer)
    .compile();

  const app = moduleFixture.createNestApplication();
  useCookies(app);
  await app.init();
  await closeWorkers(app);

  const queue = (name: string): Queue =>
    app.get<Queue>(getQueueToken(name), { strict: false });

  await pauseQueues(app);
  await obliterateQueues(app);
  await queue(QUEUES.PIPELINE).obliterate({ force: true });
  await pauseQueues(app);

  const prisma = testDb();
  const pipeline = app.get(PipelineService);
  const budget = app.get(DailyBudgetService);
  const pipelineWorker = app.get(PipelineWorker);
  const alertsWorker = app.get(AlertsWorker);

  const workerFor = (
    name: string,
    process: (job: Job) => Promise<void>,
    concurrency: number,
  ): Worker => {
    const target = queue(name);
    return new Worker(name, process, {
      connection: target.opts.connection,
      prefix: target.opts.prefix,
      concurrency,
      settings: { backoffStrategy: alertBackoff },
    });
  };

  let runtimeWorkers: Worker[] = [];

  const startWorkers = async (): Promise<void> => {
    runtimeWorkers = [
      workerFor(QUEUES.PIPELINE, (job) => pipelineWorker.process(job), 1),
      ...[QUEUES.APP_STORE, QUEUES.GPLAY].map((name) =>
        workerFor(name, (job) => storeJobs.handle(job), 10),
      ),
      workerFor(
        QUEUES.ALERTS,
        async (job) => {
          if (!DELIVERIES.has(job.name)) return alertsWorker.process(job);
          const data = job.data as { payload: AlertPayload };
          await webhookDelivery.send(ALERT_WEBHOOK_URL, null, data.payload);
        },
        5,
      ),
    ];
    await Promise.all(runtimeWorkers.map((worker) => worker.waitUntilReady()));
  };

  const stopWorkers = (): Promise<void[]> =>
    Promise.all(runtimeWorkers.map((worker) => worker.close(true)));

  await startWorkers();

  await prisma.workspace.upsert({
    where: { id: DEFAULT_WORKSPACE_ID },
    update: {},
    create: { id: DEFAULT_WORKSPACE_ID, name: 'Default' },
  });

  const allJobs = (name: string): Promise<Job[]> =>
    queue(name).getJobs([
      'wait',
      'paused',
      'prioritized',
      'waiting-children',
      'active',
      'delayed',
      'completed',
      'failed',
    ]);

  return {
    app,
    prisma,
    pipeline,
    budget,
    pipelineWorker,
    storeJobs,
    webhookDelivery,
    mailer,
    queue,
    allJobs,

    resumeQueues: async () => {
      await Promise.all(
        Object.values(QUEUES).map((name) => queue(name).resume()),
      );
    },

    waitFor: async (assertion, timeout = 15_000) => {
      const deadline = Date.now() + timeout;
      let lastError: unknown;
      while (Date.now() < deadline) {
        try {
          await assertion();
          return;
        } catch (error) {
          lastError = error;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }
      throw lastError;
    },

    seedApp: (
      store,
      storeAppId,
      isCompetitor = false,
      primaryAppId = null,
      country = 'us',
    ) =>
      prisma.app.create({
        data: {
          workspaceId: DEFAULT_WORKSPACE_ID,
          store,
          storeAppId,
          country,
          name: storeAppId,
          isCompetitor,
          primaryAppId,
        },
      }),

    seedKeyword: async (appId, store, text, country = 'us') => {
      const keyword = await prisma.keyword.create({
        data: { text, store, country },
      });
      await prisma.trackedKeyword.create({
        data: { appId, keywordId: keyword.id, source: 'MANUAL', active: true },
      });
      return keyword;
    },

    seedAlert: async (
      appId,
      dedupeKey,
      event,
      workspaceId = DEFAULT_WORKSPACE_ID,
    ) => {
      const payload =
        event === 'rank.dropped'
          ? {
              event,
              occurredAt: '2026-07-27T03:30:00.000Z',
              app: { id: appId, name: 'Primary' },
              keyword: { id: 'keyword', text: 'planner' },
              from: 3,
              to: 12,
              threshold: 5,
            }
          : {
              event,
              occurredAt: '2026-07-27T03:31:00.000Z',
              app: { id: appId, name: 'Competitor', isCompetitor: true },
              changes: [{ field: 'title', before: 'Old', after: 'New' }],
            };
      await prisma.alertEvent.create({
        data: {
          workspaceId,
          appId,
          event,
          dedupeKey,
          payload,
        },
      });
    },

    seedWebhook: (workspaceId = DEFAULT_WORKSPACE_ID) =>
      prisma.webhook.create({
        data: {
          workspaceId,
          url: 'https://hooks.example.com/daily',
          events: ['rank.dropped', 'metadata.changed'],
        },
      }),

    asWorkspace: (work) => asWorkspace(app, work),

    reset: async () => {
      await pauseQueues(app);
      await waitForIdleQueues(app);
      await stopWorkers();
      await obliterateQueues(app);
      await queue(QUEUES.PIPELINE).obliterate({ force: true });
      await pauseQueues(app);
      await startWorkers();
      await prisma.$executeRawUnsafe(
        `TRUNCATE TABLE ${TRUNCATED_TABLES} RESTART IDENTITY CASCADE`,
      );
      storeJobs.handle.mockReset().mockResolvedValue(undefined);
      webhookDelivery.send.mockReset().mockResolvedValue(undefined);
      webhookDelivery.attempt.mockReset();
      mailer.send.mockReset().mockResolvedValue(undefined);
    },

    settle: async () => {
      await pauseQueues(app);
      await waitForIdleQueues(app);
    },

    close: async () => {
      await prisma.$disconnect();
      await pauseQueues(app);
      await stopWorkers();
      await obliterateQueues(app);
      await queue(QUEUES.PIPELINE).obliterate({ force: true });
      await app.close();
    },
  };
}
