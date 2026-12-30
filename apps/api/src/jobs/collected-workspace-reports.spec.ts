import { Logger } from '@nestjs/common';
import { AlertFlushService } from '../alerts/alert-flush.service';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { WorkspaceFanOut } from '../common/tenancy/workspace-fanout';
import { PrismaService } from '../prisma/prisma.service';
import { ActiveWorkspaces } from './active-workspaces';
import { CheckedToday } from './checked-today';
import { CollectedWorkspaceReports } from './collected-workspace-reports';
import { ScheduledActionRun } from './scheduled-action-run';

const DATE = '2026-12-20';

describe('CollectedWorkspaceReports', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  const build = (collected: Record<string, boolean>) => {
    const workspace = new WorkspaceContext();
    const here = () => workspace.require('the test');
    const steps: string[] = [];
    const step = (name: string) =>
      jest.fn<Promise<void>, unknown[]>(() => {
        steps.push(`${name} ${here()}`);
        return Promise.resolve();
      });
    const checkedToday = {
      allChecked: jest.fn(() => Promise.resolve(collected[here()])),
    };
    const actionRun = { run: step('actions') };
    const alertFlush = { flush: step('flush') };
    const activeWorkspaces = {
      forDailyRun: jest.fn().mockResolvedValue(Object.keys(collected)),
    };
    const reports = new CollectedWorkspaceReports(
      activeWorkspaces as unknown as ActiveWorkspaces,
      new WorkspaceFanOut(
        {} as PrismaService,
        workspace,
        new CrossTenantAccess(workspace),
      ),
      checkedToday as unknown as CheckedToday,
      actionRun as unknown as ScheduledActionRun,
      alertFlush as unknown as AlertFlushService,
    );
    return { reports, steps, checkedToday, actionRun, alertFlush, here };
  };

  it('sends a collected workspace its report with the actions in it', async () => {
    const { reports, steps, checkedToday, actionRun } = build({
      ws_one: true,
    });

    await expect(reports.send(DATE)).resolves.toEqual({
      sent: 1,
      waiting: 0,
      failure: null,
    });

    expect(steps).toEqual(['actions ws_one', 'flush ws_one']);
    expect(checkedToday.allChecked).toHaveBeenCalledWith(new Date(DATE));
    expect(actionRun.run).toHaveBeenCalledWith(DATE);
  });

  it('leaves a workspace that is still collected to the completion', async () => {
    const { reports, steps } = build({ ws_one: false, ws_two: true });

    await expect(reports.send(DATE)).resolves.toEqual({
      sent: 1,
      waiting: 1,
      failure: null,
    });

    expect(steps).toEqual(['actions ws_two', 'flush ws_two']);
  });

  it('holds the report of a workspace whose actions failed and serves the others', async () => {
    const { reports, steps, actionRun } = build({ ws_one: true, ws_two: true });
    actionRun.run.mockRejectedValueOnce(new Error('detector exploded'));

    const { sent, waiting, failure } = await reports.send(DATE);

    expect({ sent, waiting }).toEqual({ sent: 1, waiting: 0 });
    expect(failure?.message).toContain('ws_one');
    expect(failure?.message).toContain('detector exploded');
    expect(steps).toEqual(['actions ws_two', 'flush ws_two']);
  });

  it('names a workspace whose report could not be queued', async () => {
    const { reports, alertFlush } = build({ ws_one: true, ws_two: true });
    alertFlush.flush.mockRejectedValueOnce(new Error('queue refused'));

    const { sent, failure } = await reports.send(DATE);

    expect(sent).toBe(1);
    expect(failure?.message).toContain('ws_one');
  });
});
