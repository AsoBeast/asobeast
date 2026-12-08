import { execSync } from 'child_process';
import { join } from 'path';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Queue } from 'bullmq';
import { AppModule } from '../src/app.module';
import { QUEUES } from '../src/jobs/jobs.types';
import { PipelineSchedules } from '../src/jobs/pipeline-schedules';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { NO_STORE_REGISTRY } from './helpers/no-store-registry';
import {
  closeWorkers,
  obliterateQueues,
  settleBootRegistration,
} from './obliterate-queues';

describe('Scheduler restart (e2e)', () => {
  let app: INestApplication;
  let queue: Queue;

  const iterationId = (next: number | undefined): string =>
    `repeat:daily:${next}`;

  const dropIteration = async (id: string): Promise<void> => {
    const client = (await queue.getBackend().client) as unknown as {
      zrem(key: string, member: string): Promise<number>;
      del(key: string): Promise<number>;
    };
    await client.zrem(queue.keys.delayed, id);
    await client.del(queue.toKey(id));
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
    queue = app.get<Queue>(getQueueToken(QUEUES.PIPELINE), { strict: false });
  });

  beforeEach(async () => {
    await queue.removeJobScheduler('daily');
    await app.get(PipelineSchedules).register();
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await obliterateQueues(app);
    await app.close();
  });

  it('keeps the overdue daily job when the schedules are registered again', async () => {
    const scheduler = await queue.getJobScheduler('daily');
    const id = iterationId(scheduler?.next);
    jest.spyOn(Date, 'now').mockReturnValue(Number(scheduler?.next) + 500);
    expect(await queue.getJob(id)).toBeDefined();

    await app.get(PipelineSchedules).register();

    expect(await queue.getJob(id)).toBeDefined();
    expect((await queue.getJobScheduler('daily'))?.next).toBe(scheduler?.next);
  });

  it('writes the scheduler again when its next iteration is gone', async () => {
    const scheduler = await queue.getJobScheduler('daily');
    await dropIteration(iterationId(scheduler?.next));
    expect(await queue.getJobState(iterationId(scheduler?.next))).toBe(
      'unknown',
    );

    await app.get(PipelineSchedules).register();

    const restored = await queue.getJobScheduler('daily');
    expect(restored?.next).toBeDefined();
    expect(await queue.getJobState(iterationId(restored?.next))).toBe(
      'delayed',
    );
  });
});
