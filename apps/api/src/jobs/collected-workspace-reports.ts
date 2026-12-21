import { Injectable } from '@nestjs/common';
import { AlertFlushService } from '../alerts/alert-flush.service';
import {
  WorkspaceFanOut,
  workspaceFailure,
} from '../common/tenancy/workspace-fanout';
import { ActiveWorkspaces } from './active-workspaces';
import { CheckedToday } from './checked-today';
import { WorkspaceActionRun } from './workspace-action-run';

export interface CollectedReports {
  sent: number;
  waiting: number;
  failure: Error | null;
}

@Injectable()
export class CollectedWorkspaceReports {
  constructor(
    private readonly activeWorkspaces: ActiveWorkspaces,
    private readonly fanOut: WorkspaceFanOut,
    private readonly checkedToday: CheckedToday,
    private readonly actionRun: WorkspaceActionRun,
    private readonly alertFlush: AlertFlushService,
  ) {}

  async send(date: string): Promise<CollectedReports> {
    const { results, failures } = await this.fanOut.eachOf(
      await this.activeWorkspaces.forDailyRun(),
      () => this.sendOnceCollected(new Date(date)),
    );
    const sent = results.filter(Boolean).length;
    return {
      sent,
      waiting: results.length - sent,
      failure: workspaceFailure(
        failures,
        'failed to get its report at the deadline',
      ),
    };
  }

  private async sendOnceCollected(date: Date): Promise<boolean> {
    if (!(await this.checkedToday.allChecked(date))) return false;
    await this.actionRun.run();
    await this.alertFlush.flush();
    return true;
  }
}
