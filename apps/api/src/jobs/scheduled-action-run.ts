import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  ActionGenerationResult,
  emptyActionRun,
} from '../actions/actions.generator';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { ErrorTracking } from '../observability/error-tracking.service';
import { FailFastRedis } from '../redis/fail-fast-redis';
import { WorkspaceActionRun } from './workspace-action-run';

const MARK_SECONDS = 2 * 24 * 60 * 60;

const markOf = (workspaceId: string, date: string): string =>
  `asobeast:action-run:${date}:${workspaceId}`;

export class InterruptedActionRunError extends Error {
  constructor(workspaceId: string, date: string) {
    super(
      `The actions of workspace ${workspaceId} were left out of the run of ${date}, because the process ended while an earlier attempt worked them out.`,
    );
    this.name = 'InterruptedActionRunError';
  }
}

@Injectable()
export class ScheduledActionRun {
  private readonly logger = new Logger(ScheduledActionRun.name);
  private readonly process = randomUUID();

  constructor(
    private readonly redis: FailFastRedis,
    private readonly actionRun: WorkspaceActionRun,
    private readonly workspace: WorkspaceContext,
    private readonly tracking: ErrorTracking,
  ) {}

  async run(date: string): Promise<ActionGenerationResult> {
    const workspaceId = this.workspace.require('a scheduled action run');
    const mark = markOf(workspaceId, date);
    if (await this.wasInterrupted(mark)) {
      const interrupted = new InterruptedActionRunError(workspaceId, date);
      this.logger.error('a workspace was skipped', interrupted);
      this.tracking.capture(interrupted);
      return emptyActionRun();
    }
    try {
      return await this.actionRun.run();
    } finally {
      await this.onMarks((client) => client.del(mark));
    }
  }

  private async wasInterrupted(mark: string): Promise<boolean> {
    const markedBy = await this.onMarks((client) =>
      client.set(mark, this.process, 'EX', MARK_SECONDS, 'NX', 'GET'),
    );
    return Boolean(markedBy) && markedBy !== this.process;
  }

  private async onMarks<T>(
    work: (client: Redis) => Promise<T>,
  ): Promise<T | undefined> {
    try {
      return await this.redis.run(work);
    } catch (error) {
      this.logger.warn('an action run goes on without its mark', error);
      return undefined;
    }
  }
}
