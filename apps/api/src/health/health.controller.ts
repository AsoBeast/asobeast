import { InjectQueue } from '@nestjs/bullmq';
import { Controller, Get } from '@nestjs/common';
import {
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthStatus, PipelineHealth } from '@asobeast/shared';
import { Queue } from 'bullmq';
import { Public } from '../auth/decorators/public.decorator';
import { TimedOutError, withTimeout } from '../common/async/with-timeout';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { LAST_DAILY_RUN_KEY, QUEUES } from '../jobs/jobs.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  probeWrite,
  refusedWriteOf,
  type WriteProbe,
} from '../redis/refused-write';
import { type DatabaseOutage, DatabaseUnavailableError } from './health.errors';

const STALE_MS = 26 * 60 * 60 * 1000;
const REDIS_TIMEOUT_MS = 1000;
const DATABASE_TIMEOUT_MS = 2000;

interface PipelineSignals {
  redis: 'up' | 'down';
  pipeline: PipelineHealth | null;
}

interface RedisClient extends WriteProbe {
  ping(): Promise<string>;
  get(key: string): Promise<string | null>;
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.PIPELINE) private readonly pipelineQueue: Queue,
    @InjectQueue(QUEUES.APP_STORE) private readonly appStoreQueue: Queue,
    @InjectQueue(QUEUES.GPLAY) private readonly gplayQueue: Queue,
    @InjectQueue(QUEUES.ALERTS) private readonly alertsQueue: Queue,
    private readonly crossTenant: CrossTenantAccess,
  ) {}

  private operatorView<T>(work: () => Promise<T>): Promise<T> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      'pipeline health is an operator signal across every workspace',
      work,
    );
  }

  @Get()
  @Public()
  @ApiOperation({ summary: 'Liveness, database and pipeline health check' })
  @ApiServiceUnavailableResponse({
    description:
      'The database cannot be reached or did not answer in time. The body is the error envelope with status, db, redis and pipeline added, and Retry-After says when to try again',
  })
  async check(): Promise<HealthStatus> {
    const [outage, signals] = await Promise.all([
      this.databaseOutage(),
      this.pipelineSignals(),
    ]);

    if (outage) {
      throw new DatabaseUnavailableError(
        {
          status: 'error',
          db: 'down',
          redis: signals.redis,
          pipeline: signals.pipeline,
        },
        outage,
      );
    }

    return {
      status: 'ok',
      db: 'up',
      redis: signals.redis,
      pipeline: signals.pipeline,
    };
  }

  private async databaseOutage(): Promise<DatabaseOutage | null> {
    try {
      await withTimeout(
        this.prisma.$queryRaw`SELECT 1`,
        DATABASE_TIMEOUT_MS,
        'database timeout',
      );
      return null;
    } catch (error) {
      return error instanceof TimedOutError ? 'slow' : 'unreachable';
    }
  }

  private async pipelineSignals(): Promise<PipelineSignals> {
    try {
      const client = await withTimeout(
        this.pingRedis(),
        REDIS_TIMEOUT_MS,
        'redis timeout',
      );
      const [redis, pipeline] = await Promise.all([
        this.writesTo(client),
        this.pipelineOf(client),
      ]);
      return { redis, pipeline };
    } catch {
      return { redis: 'down', pipeline: null };
    }
  }

  private async pingRedis(): Promise<RedisClient> {
    const client = (await this.pipelineQueue.getBackend()
      .client) as unknown as RedisClient;
    await client.ping().catch(acceptRefusedWrite);
    return client;
  }

  private async writesTo(client: RedisClient): Promise<'up' | 'down'> {
    try {
      await withTimeout(probeWrite(client), REDIS_TIMEOUT_MS, 'redis timeout');
      return 'up';
    } catch {
      return 'down';
    }
  }

  private async pipelineOf(
    client: RedisClient,
  ): Promise<PipelineHealth | null> {
    try {
      return await withTimeout(
        this.readPipeline(client),
        REDIS_TIMEOUT_MS,
        'pipeline timeout',
      );
    } catch {
      return null;
    }
  }

  private async readPipeline(client: RedisClient): Promise<PipelineHealth> {
    const [
      iso,
      stored,
      appCount,
      appStoreFailed,
      gplayFailed,
      alertsFailed,
      actions,
    ] = await Promise.all([
      client.get(LAST_DAILY_RUN_KEY),
      this.prisma.dailyRun.aggregate({
        _max: { startedAt: true, completedAt: true },
      }),
      this.operatorView(() => this.prisma.app.count()),
      this.appStoreQueue.getFailedCount(),
      this.gplayQueue.getFailedCount(),
      this.alertsQueue.getFailedCount(),
      this.actionSignals(),
    ]);

    const lastDailyRunAt =
      stored._max.completedAt?.toISOString() ?? iso ?? null;
    return {
      lastDailyRunAt,
      lastDailyRunStartedAt: stored._max.startedAt?.toISOString() ?? null,
      stale: isStale(lastDailyRunAt, appCount),
      failedJobs: appStoreFailed + gplayFailed + alertsFailed,
      actions,
    };
  }

  private async actionSignals(): Promise<PipelineHealth['actions']> {
    try {
      const [latest, open] = await this.operatorView(() =>
        Promise.all([
          this.prisma.actionItem.aggregate({ _max: { lastSeenAt: true } }),
          this.prisma.actionItem.count({ where: { status: 'OPEN' } }),
        ]),
      );
      return {
        generatedAt: latest._max.lastSeenAt?.toISOString() ?? null,
        open,
      };
    } catch {
      return { generatedAt: null, open: 0 };
    }
  }
}

const acceptRefusedWrite = (error: unknown): void => {
  if (refusedWriteOf(error) === undefined) throw error;
};

function isStale(lastDailyRunAt: string | null, appCount: number): boolean {
  if (!lastDailyRunAt || appCount === 0) {
    return false;
  }
  return Date.now() - new Date(lastDailyRunAt).getTime() > STALE_MS;
}
