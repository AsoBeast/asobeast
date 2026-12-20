import './helpers/enable-billing';
import { PAID_PLAN_NAMES } from '@asobeast/shared';
import { Store } from '@prisma/client';
import { Job } from 'bullmq';
import { ActionsGenerator } from '../src/actions/actions.generator';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { JOBS, utcDateKey } from '../src/jobs/jobs.types';
import {
  createPipelineHarness,
  type PipelineHarness,
} from './helpers/pipeline-harness';

const DAY_MS = 86_400_000;

describe('Workspaces of the nightly action run (e2e)', () => {
  jest.setTimeout(30_000);

  let harness: PipelineHarness;
  let generate: jest.SpyInstance;
  let actionId: string;

  const updateWorkspace = (data: {
    plan?: string;
    suspendedAt?: Date | null;
  }) =>
    harness.prisma.workspace.update({
      where: { id: DEFAULT_WORKSPACE_ID },
      data,
    });

  const completeDailyRun = () =>
    harness.pipelineWorker.process({
      name: JOBS.DAILY_COMPLETE,
      data: {
        date: utcDateKey(),
        apps: 1,
        keywords: 0,
        categories: 0,
        reviews: 0,
      },
      timestamp: Date.now(),
    } as Job);

  const snoozedAction = () =>
    harness.prisma.actionItem.findUniqueOrThrow({
      where: { id: actionId },
      select: { status: true, snoozedUntil: true },
    });

  beforeAll(async () => {
    harness = await createPipelineHarness();
  });

  beforeEach(async () => {
    await harness.reset();
    await updateWorkspace({ plan: PAID_PLAN_NAMES[0], suspendedAt: null });
    generate = jest.spyOn(
      harness.app.get(ActionsGenerator, { strict: false }),
      'generateForWorkspace',
    );
    const app = await harness.seedApp(Store.APP_STORE, 'roster-app');
    const now = new Date();
    const action = await harness.prisma.actionItem.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        appId: app.id,
        rule: 'metadata.fix_lint',
        category: 'metadata',
        store: Store.APP_STORE,
        country: 'us',
        fingerprint: 'roster-snoozed',
        status: 'SNOOZED',
        snoozedUntil: new Date(now.getTime() - DAY_MS),
        priority: 'high',
        impact: 50,
        formulaVersion: 'test',
        evidence: {},
        lastSeenAt: now,
      },
    });
    actionId = action.id;
  });

  afterEach(async () => {
    await harness.settle();
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await updateWorkspace({ plan: 'free', suspendedAt: null });
    await harness.close();
  });

  it.each([
    ['suspended', { suspendedAt: new Date() }, { suspendedAt: null }],
    ['unentitled', { plan: 'free' }, { plan: PAID_PLAN_NAMES[0] }],
  ])(
    'leaves the actions of a workspace that is %s alone until it is collected again',
    async (_state, stopped, collected) => {
      const before = await snoozedAction();
      await updateWorkspace(stopped);

      await completeDailyRun();

      expect(generate).not.toHaveBeenCalled();
      expect(await snoozedAction()).toEqual(before);

      await updateWorkspace(collected);
      await completeDailyRun();

      expect(generate).toHaveBeenCalledTimes(1);
      expect((await snoozedAction()).status).not.toBe('SNOOZED');
    },
  );

  it('does not visit a workspace without an app', async () => {
    await harness.prisma.app.deleteMany();

    await completeDailyRun();

    expect(generate).not.toHaveBeenCalled();
  });
});
