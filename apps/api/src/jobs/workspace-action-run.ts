import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { messageOf } from '../actions/action-context';
import {
  ActionGenerationResult,
  ActionsGenerator,
} from '../actions/actions.generator';
import { ActionsNotifier } from '../actions/actions.notifier';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { DailyBudgetService } from './daily-budget.service';
import {
  actionsGeneratedKey,
  actionsSuppressedKey,
  QUEUES,
} from './jobs.types';

@Injectable()
export class WorkspaceActionRun {
  private readonly logger = new Logger(WorkspaceActionRun.name);

  constructor(
    @InjectQueue(QUEUES.PIPELINE) private readonly pipelineQueue: Queue,
    private readonly budget: DailyBudgetService,
    private readonly actions: ActionsGenerator,
    private readonly actionsNotifier: ActionsNotifier,
    private readonly workspace: WorkspaceContext,
  ) {}

  async run(): Promise<ActionGenerationResult> {
    const workspaceId = this.workspace.require('an action run');
    const budget = await this.budget.estimate();
    const result = await this.actions.generateForWorkspace(budget);
    try {
      await this.actionsNotifier.notify(result.openedActions);
    } finally {
      await this.record(workspaceId, result);
    }
    return result;
  }

  private async record(
    workspaceId: string,
    result: ActionGenerationResult,
  ): Promise<void> {
    try {
      const client = await this.pipelineQueue.getBackend().client;
      await client.set(
        actionsSuppressedKey(workspaceId),
        String(result.suppressedByCap),
      );
      await client.set(
        actionsGeneratedKey(workspaceId),
        new Date().toISOString(),
      );
    } catch (error) {
      this.logger.warn(
        `could not record the action run of ${workspaceId}: ${messageOf(error)}`,
      );
    }
  }
}
