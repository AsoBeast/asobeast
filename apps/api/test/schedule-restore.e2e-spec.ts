import './helpers/due-daily-run';
import { execSync } from 'child_process';
import { join } from 'path';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import { AlertsWorker } from '../src/alerts/alerts.worker';
import { AppModule } from '../src/app.module';
import { JOBS, QUEUES, utcDateKey } from '../src/jobs/jobs.types';
import { PipelineWorker } from '../src/jobs/pipeline.worker';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { NO_STORE_REGISTRY } from './helpers/no-store-registry';
import { testDb } from './helpers/test-db';
import {
  closeWorkers,
  obliterateQueues,
  settleBootRegistration,
} from './obliterate-queues';

describe('Schedules restored after redis lost its data (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  const queue = (name: string): Queue =>
    app.get<Queue>(getQueueToken(name), { strict: false });

  const flushRedis = async (): Promise<void> => {
    const client = (await queue(QUEUES.PIPELINE).getBackend()
      .client) as unknown as { flushdb(): Promise<string> };
    await client.flushdb();
  };

  beforeAll(async () => {
    execSync('pnpm prisma migrate deploy', {
      cwd: join(__dirname, '..'),
      env: process.env,
      stdio: 'ignore',
    });
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue(NO_STORE_REGISTRY)
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    await settleBootRegistration(app);
    await closeWorkers(app);
    prisma = testDb();
  });

  beforeEach(async () => {
    await prisma.dailyRun.deleteMany({
      where: { date: new Date(utcDateKey()) },
    });
    await flushRedis();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await obliterateQueues(app);
    await app.close();
  });

  it('puts every pipeline scheduler back', async () => {
    expect(await queue(QUEUES.PIPELINE).getJobSchedulers()).toEqual([]);

    await app.get(PipelineWorker).recheckSchedules();

    const schedulers = await queue(QUEUES.PIPELINE).getJobSchedulers();
    expect(schedulers.map(({ key }) => key)).toEqual(
      expect.arrayContaining([
        'daily',
        'weekly',
        'retention',
        'digest',
        'audit',
      ]),
    );
    expect(schedulers.find(({ key }) => key === 'daily')?.pattern).toBe(
      process.env.CRON_DAILY,
    );
  });

  it('leaves the store canary off, so a suite never reaches a real store', async () => {
    await app.get(PipelineWorker).recheckSchedules();

    const keys = (await queue(QUEUES.PIPELINE).getJobSchedulers()).map(
      ({ key }) => key,
    );
    expect(keys).toContain('daily');
    expect(keys).not.toContain('store-canary');
  });

  it('enqueues the day that is due', async () => {
    await app.get(PipelineWorker).recheckSchedules();

    expect(
      await queue(QUEUES.PIPELINE).getJob(`daily-run~${utcDateKey()}`),
    ).toBeDefined();
  });

  it('puts the alerts relay back', async () => {
    await app.get(AlertsWorker).registerSchedules();

    const schedulers = await queue(QUEUES.ALERTS).getJobSchedulers();
    expect(schedulers.map(({ key }) => key)).toContain(JOBS.RELAY_ALERTS);
  });
});
