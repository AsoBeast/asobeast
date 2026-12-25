import { Store } from '@prisma/client';
import { FlowJob, FlowOpts, FlowProducer, Queue } from 'bullmq';
import {
  CategoryBucket,
  CategoryRanksService,
} from '../category-ranks/category-ranks.service';
import { ChartFollowsService } from '../charts/chart-follows.service';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { WorkspaceFanOut } from '../common/tenancy/workspace-fanout';
import { DEFAULT_WORKSPACE_ID } from '../common/tenancy/default-workspace';
import { TrackedKeywordAccess } from '../keywords/tracked-keyword.access';
import { PrismaService } from '../prisma/prisma.service';
import { DailyCategoryBuckets } from './daily-category-buckets.service';
import {
  DEFERRED_JOB_OPTIONS,
  FIRST_SCORE_JOB_OPTIONS,
  JOB_OPTIONS,
  REVIEW_SYNC_JOB_OPTIONS,
  SCHEDULED_JOB_OPTIONS,
} from './job-options';
import { JOBS, QUEUES } from './jobs.types';
import { QuotaService } from '../auth/quota.service';
import { ActiveWorkspaces } from './active-workspaces';
import { CheckedToday } from './checked-today';
import { DailyCapacity } from './daily-capacity.service';
import { DailyFlow } from './daily-flow';
import {
  DailyTargetsCollector,
  type KeywordTarget,
} from './daily-targets.service';
import { OverLimitRegistry } from './over-limit.registry';
import { dedupeChildren, PipelineService } from './pipeline.service';

const workspace = new WorkspaceContext();
const fanOut = {
  each: <T>(_justification: string, work: () => Promise<T>) =>
    workspace.run(DEFAULT_WORKSPACE_ID, async () => ({
      results: [await work()],
      failures: [],
    })),
  eachOf: <T>(_workspaceIds: string[], work: () => Promise<T>) =>
    workspace.run(DEFAULT_WORKSPACE_ID, async () => ({
      results: [await work()],
      failures: [],
    })),
} as unknown as WorkspaceFanOut;

const activeWorkspaces = {
  forDailyRun: jest.fn().mockResolvedValue([DEFAULT_WORKSPACE_ID]),
} as unknown as ActiveWorkspaces;

const quotaOff = {
  limitFor: () => Promise.resolve(null),
} as unknown as QuotaService;

const hostCapacity = (itunesRpm = 15, gplayRpm = 10) =>
  ({
    perDay: (store: string) =>
      Promise.resolve(
        (store === 'GOOGLE_PLAY' ? gplayRpm : itunesRpm) * 60 * 24,
      ),
  }) as unknown as DailyCapacity;

const overLimit = {
  state: jest.fn().mockResolvedValue({ since: null, notifiedAt: null }),
  recordWithinLimit: jest.fn().mockResolvedValue(undefined),
  recordOverLimit: jest.fn().mockResolvedValue(undefined),
} as unknown as OverLimitRegistry;

const twoWorkspaces = {
  each: <T>(_justification: string, work: () => Promise<T>) =>
    workspace.run(DEFAULT_WORKSPACE_ID, async () => ({
      results: [await work()],
      failures: [],
    })),
  eachOf: async <T>(_ids: string[], work: () => Promise<T>) => ({
    results: [
      await workspace.run('ws_one', work),
      await workspace.run('ws_two', work),
    ],
    failures: [],
  }),
} as unknown as WorkspaceFanOut;

describe('PipelineService', () => {
  const fixedDate = new Date('2026-07-27T23:59:59.000Z');

  const buildQueue = (waiting = 0, delayed = 0, scheduled = 0) => {
    const stored = new Map<string, { data: unknown }>();
    return {
      add: jest
        .fn<Promise<void>, [string, unknown, Record<string, unknown>?]>()
        .mockImplementation((_name, data, opts) => {
          const jobId = String(opts?.jobId);
          if (!stored.has(jobId)) stored.set(jobId, { data });
          return Promise.resolve();
        }),
      getJob: jest.fn((jobId: string) => Promise.resolve(stored.get(jobId))),
      remove: jest.fn().mockResolvedValue(1),
      getRanges: jest.fn().mockResolvedValue([]),
      getCountsPerPriority: jest
        .fn()
        .mockResolvedValue({ 0: waiting, 1: scheduled }),
      getDelayedCount: jest.fn().mockResolvedValue(delayed),
    };
  };
  const buildFlowProducer = () => ({
    add: jest
      .fn<Promise<unknown>, [FlowJob, FlowOpts?]>()
      .mockResolvedValue(undefined),
  });
  const dailyJobsOf = (flow: FlowJob): FlowJob[] =>
    (flow.children ?? []).filter((child) => child.name !== JOBS.DAILY_HOLD);
  const buildCategoryRanks = (buckets: CategoryBucket[] = []) => ({
    buckets: jest.fn().mockResolvedValue(buckets),
  });
  const buildChartFollows = (buckets: CategoryBucket[] = []) => ({
    buckets: jest.fn().mockResolvedValue(buckets),
  });
  const emptyPrisma = () => ({
    app: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: jest.fn().mockResolvedValue([]),
    trackedKeyword: { findMany: jest.fn().mockResolvedValue([]) },
  });
  const passThrough = () => ({
    uncheckedOf: jest.fn((keywords: KeywordTarget[]) =>
      Promise.resolve(keywords),
    ),
  });
  const buildTrackedKeywords = (store: Store = 'APP_STORE') => ({
    require: jest.fn().mockResolvedValue({
      id: 'keyword',
      text: 'habit tracker',
      store,
      country: 'us',
    }),
  });

  const buildService = ({
    appStoreQueue = buildQueue(),
    gplayQueue = buildQueue(),
    flowProducer = buildFlowProducer(),
    prisma = emptyPrisma(),
    categoryRanks = buildCategoryRanks(),
    chartFollows = buildChartFollows(),
    trackedKeywords = buildTrackedKeywords(),
    quota = quotaOff,
    capacity = hostCapacity(),
    workspaces = fanOut,
    checkedToday = passThrough(),
  }: {
    appStoreQueue?: ReturnType<typeof buildQueue>;
    gplayQueue?: ReturnType<typeof buildQueue>;
    flowProducer?: ReturnType<typeof buildFlowProducer>;
    prisma?: unknown;
    categoryRanks?: ReturnType<typeof buildCategoryRanks>;
    chartFollows?: ReturnType<typeof buildChartFollows>;
    trackedKeywords?: ReturnType<typeof buildTrackedKeywords>;
    quota?: QuotaService;
    capacity?: DailyCapacity;
    workspaces?: WorkspaceFanOut;
    checkedToday?: ReturnType<typeof passThrough>;
  } = {}) => ({
    appStoreQueue,
    gplayQueue,
    flowProducer,
    trackedKeywords,
    checkedToday,
    service: new PipelineService(
      appStoreQueue as unknown as Queue,
      gplayQueue as unknown as Queue,
      new DailyFlow(
        flowProducer as unknown as FlowProducer,
        buildQueue() as unknown as Queue,
        appStoreQueue as unknown as Queue,
        gplayQueue as unknown as Queue,
      ),
      prisma as PrismaService,
      categoryRanks as unknown as CategoryRanksService,
      new DailyCategoryBuckets(
        categoryRanks as unknown as CategoryRanksService,
        chartFollows as unknown as ChartFollowsService,
      ),
      new DailyTargetsCollector(prisma as PrismaService),
      workspace,
      workspaces,
      trackedKeywords as unknown as TrackedKeywordAccess,
      activeWorkspaces,
      quota,
      overLimit,
      capacity,
      checkedToday as unknown as CheckedToday,
    ),
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(fixedDate);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('schedules a followed chart as a category bucket', async () => {
    const bucket: CategoryBucket = {
      collection: 'free',
      genre: '6007',
      country: 'us',
      store: 'APP_STORE',
    };
    const followed: CategoryBucket = { ...bucket, genre: '6014' };
    const { service, flowProducer } = buildService({
      categoryRanks: buildCategoryRanks([bucket]),
      chartFollows: buildChartFollows([followed, { ...bucket }]),
      workspaces: {
        ...fanOut,
        eachOf: async <T>(_ids: string[], work: () => Promise<T>) => ({
          results: [await workspace.run('ws_one', work)],
          failures: [],
        }),
      } as unknown as WorkspaceFanOut,
    });

    const summary = await service.fanOutDaily();

    expect(summary.categories).toBe(2);
    const [flow] = flowProducer.add.mock.calls[0] as [FlowJob];
    expect(
      flow.children
        ?.filter((child) => child.name === JOBS.CHECK_CATEGORY)
        .map((child) => child.data as CategoryBucket),
    ).toEqual([
      expect.objectContaining(bucket),
      expect.objectContaining(followed),
    ]);
  });

  it('queues the followed categories on a manual workspace run', async () => {
    const followed: CategoryBucket = {
      collection: 'paid',
      genre: '6014',
      country: 'us',
      store: 'APP_STORE',
    };
    const { service, appStoreQueue } = buildService({
      chartFollows: buildChartFollows([followed]),
    });

    const summary = await service.fanOutWorkspaceDaily(DEFAULT_WORKSPACE_ID);

    expect(summary.categories).toBe(1);
    expect(appStoreQueue.add).toHaveBeenCalledWith(
      JOBS.CHECK_CATEGORY,
      expect.objectContaining(followed),
      expect.anything(),
    );
  });

  it('leaves the followed categories out of a per app run', async () => {
    const chartFollows = buildChartFollows([
      { collection: 'paid', genre: '6014', country: 'us', store: 'APP_STORE' },
    ]);
    const { service } = buildService({
      chartFollows,
      prisma: {
        app: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'primary',
            store: 'APP_STORE',
            country: 'us',
            isCompetitor: false,
            competitors: [],
            tracked: [],
          }),
        },
      },
    });

    const summary = await service.fanOutApp('primary');

    expect(summary.categories).toBe(0);
    expect(chartFollows.buckets).not.toHaveBeenCalled();
  });

  it('covers only the plan limit once an over-limit workspace runs out of grace', async () => {
    const prisma = {
      app: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'primary', isCompetitor: false, store: 'APP_STORE' },
          ]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      trackedKeyword: {
        findMany: jest.fn().mockResolvedValue(
          ['k3', 'k1', 'k2'].map((keywordId) => ({
            keywordId,
            keyword: { store: 'APP_STORE' },
          })),
        ),
      },
    };
    const recordOverLimit = jest.fn().mockResolvedValue(undefined);
    const { service, flowProducer } = buildService({
      prisma,
      quota: {
        limitFor: jest.fn().mockResolvedValue(2),
      } as unknown as QuotaService,
    });
    (overLimit.state as jest.Mock).mockResolvedValue({
      since: new Date('2026-07-01T00:00:00Z'),
      notifiedAt: new Date('2026-07-01T00:00:00Z'),
    });
    (overLimit.recordOverLimit as jest.Mock).mockImplementation(
      recordOverLimit,
    );

    const summary = await service.fanOutDaily();

    expect(summary.keywords).toBe(2);
    expect(recordOverLimit).toHaveBeenCalledWith(
      expect.anything(),
      { used: 3, limit: 2, dropped: 1 },
      expect.any(Date),
    );
    const [flow] = flowProducer.add.mock.calls[0] as [FlowJob];
    expect(
      (flow.children ?? [])
        .filter((child) => child.name === JOBS.CHECK_KEYWORD)
        .map((child) => (child.data as { keywordId: string }).keywordId),
    ).toEqual(['k1', 'k2']);
  });

  describe('a keyword two workspaces share is one job', () => {
    const sharedKeyword = () => ({
      app: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      trackedKeyword: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { keywordId: 'shared', keyword: { store: 'APP_STORE' } },
          ]),
      },
    });

    it('plans it once rather than once per workspace', async () => {
      const { service, flowProducer } = buildService({
        prisma: sharedKeyword(),
        workspaces: twoWorkspaces,
      });

      const summary = await service.fanOutDaily();

      const [flow] = flowProducer.add.mock.calls[0] as [FlowJob];
      const checks = (flow.children ?? []).filter(
        (child) => child.name === JOBS.CHECK_KEYWORD,
      );
      expect(checks).toHaveLength(1);
      expect(summary.keywords).toBe(1);
    });

    it('never counts the duplicate against the daily capacity', async () => {
      const { service, flowProducer } = buildService({
        prisma: sharedKeyword(),
        workspaces: twoWorkspaces,
        appStoreQueue: buildQueue(21_590),
        capacity: hostCapacity(15, 10),
      });

      await service.fanOutDaily();

      const [flow] = flowProducer.add.mock.calls[0] as [FlowJob];
      expect(dailyJobsOf(flow)).toHaveLength(1);
    });
  });

  describe('a keyword already checked today', () => {
    const twoKeywords = (markets: unknown[] = []) => ({
      app: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'primary',
            isCompetitor: false,
            store: 'APP_STORE',
            country: 'us',
            primaryAppId: null,
          },
        ]),
      },
      $queryRaw: jest.fn().mockResolvedValue(markets),
      trackedKeyword: {
        findMany: jest.fn().mockResolvedValue([
          { keywordId: 'kw1', keyword: { store: 'APP_STORE' } },
          { keywordId: 'kw2', keyword: { store: 'APP_STORE' } },
        ]),
      },
    });
    const dropping = (keywordId: string, inWorkspace?: string) => ({
      uncheckedOf: jest.fn((keywords: KeywordTarget[]) =>
        Promise.resolve(
          inWorkspace !== undefined && workspace.current !== inWorkspace
            ? keywords
            : keywords.filter((keyword) => keyword.keywordId !== keywordId),
        ),
      ),
    });
    const childrenOf = (flowProducer: ReturnType<typeof buildFlowProducer>) =>
      dailyJobsOf(flowProducer.add.mock.calls[0][0]);
    const checkIds = (children: FlowJob[]) =>
      children
        .filter((child) => child.name === JOBS.CHECK_KEYWORD)
        .map((child) => child.opts?.jobId);

    it('queues no daily check for it', async () => {
      const { service, flowProducer } = buildService({
        prisma: twoKeywords(),
        checkedToday: dropping('kw1'),
      });

      await service.fanOutDaily();

      const children = childrenOf(flowProducer);
      expect(checkIds(children)).toEqual(['daily~check~kw2~2026-07-27']);
      expect(
        children
          .filter((child) => child.name !== JOBS.CHECK_KEYWORD)
          .map((child) => child.opts?.jobId),
      ).toEqual([
        'daily~refresh~primary~2026-07-27',
        'daily~reviews~primary~2026-07-27',
      ]);
    });

    it('still refreshes its markets', async () => {
      const { service, flowProducer } = buildService({
        prisma: twoKeywords([
          { appId: 'primary', country: 'de', keywordId: 'kw1' },
        ]),
        checkedToday: dropping('kw1'),
      });

      await service.fanOutDaily();

      expect(
        childrenOf(flowProducer)
          .filter((child) => child.name === JOBS.REFRESH_APP)
          .map((child) => child.data as { appId: string; country?: string }),
      ).toEqual([
        expect.objectContaining({ appId: 'primary' }),
        expect.objectContaining({ appId: 'primary', country: 'de' }),
      ]);
    });

    it('counts only the checks it queued', async () => {
      const { service, flowProducer } = buildService({
        prisma: twoKeywords(),
        checkedToday: dropping('kw1'),
      });

      const summary = await service.fanOutDaily();

      expect(summary.keywords).toBe(1);
      expect(
        (flowProducer.add.mock.calls[0] as [FlowJob])[0].data,
      ).toMatchObject({ keywords: 1 });
    });

    it('asks with the day it plans', async () => {
      const checkedToday = passThrough();
      const { service } = buildService({
        prisma: twoKeywords(),
        checkedToday,
      });

      await service.scheduleDaily('2026-07-26');

      expect(checkedToday.uncheckedOf).toHaveBeenCalledWith(
        [
          { keywordId: 'kw1', store: 'APP_STORE' },
          { keywordId: 'kw2', store: 'APP_STORE' },
        ],
        new Date('2026-07-26T00:00:00.000Z'),
      );
    });

    it('keeps the keyword when another workspace still needs it', async () => {
      const { service, flowProducer } = buildService({
        prisma: twoKeywords(),
        workspaces: twoWorkspaces,
        checkedToday: dropping('kw1', 'ws_one'),
      });

      await service.fanOutDaily();

      expect(
        checkIds(childrenOf(flowProducer)).filter(
          (jobId) => jobId === 'daily~check~kw1~2026-07-27',
        ),
      ).toHaveLength(1);
    });

    it('checks everything on a manual workspace run', async () => {
      const checkedToday = passThrough();
      const { service } = buildService({
        prisma: twoKeywords(),
        checkedToday,
      });

      await service.fanOutWorkspaceDaily(DEFAULT_WORKSPACE_ID);

      expect(checkedToday.uncheckedOf).not.toHaveBeenCalled();
    });
  });

  describe('deduplication only collapses jobs bullmq would collapse', () => {
    it('keeps two children that carry no job id of their own', () => {
      const withoutIds = [
        { name: JOBS.CHECK_KEYWORD, queueName: QUEUES.APP_STORE, data: {} },
        { name: JOBS.CHECK_KEYWORD, queueName: QUEUES.APP_STORE, data: {} },
      ];

      expect(dedupeChildren(withoutIds)).toHaveLength(2);
    });

    it('collapses two children that share a queue and a job id', () => {
      const shared = [
        {
          name: JOBS.CHECK_KEYWORD,
          queueName: QUEUES.APP_STORE,
          data: {},
          opts: { jobId: 'daily~check~k1~2026-07-27' },
        },
        {
          name: JOBS.CHECK_KEYWORD,
          queueName: QUEUES.APP_STORE,
          data: {},
          opts: { jobId: 'daily~check~k1~2026-07-27' },
        },
      ];

      expect(dedupeChildren(shared)).toHaveLength(1);
    });

    it('keeps one job id that appears on two different queues', () => {
      const crossQueue = [
        {
          name: JOBS.CHECK_KEYWORD,
          queueName: QUEUES.APP_STORE,
          data: {},
          opts: { jobId: 'same' },
        },
        {
          name: JOBS.CHECK_KEYWORD,
          queueName: QUEUES.GPLAY,
          data: {},
          opts: { jobId: 'same' },
        },
      ];

      expect(dedupeChildren(crossQueue)).toHaveLength(2);
    });
  });

  describe('degradation is planned per store', () => {
    const targetsOf = (apps: string[], keywords: string[]) => ({
      app: {
        findMany: jest.fn().mockResolvedValue(
          apps.map((store, index) => ({
            id: `app-${index}`,
            isCompetitor: false,
            store,
          })),
        ),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      trackedKeyword: {
        findMany: jest.fn().mockResolvedValue(
          keywords.map((store, index) => ({
            keywordId: `kw-${store}-${index}`,
            keyword: { store },
          })),
        ),
      },
    });

    const stagesOf = (flowProducer: ReturnType<typeof buildFlowProducer>) => {
      const [flow] = flowProducer.add.mock.calls[0] as [FlowJob];
      return (flow.children ?? []).map((child) => ({
        name: child.name,
        queue: child.queueName,
      }));
    };

    it('keeps healthy Apple work when Google Play is buried', async () => {
      const { service, flowProducer } = buildService({
        prisma: targetsOf(['APP_STORE', 'GOOGLE_PLAY'], ['APP_STORE']),
        gplayQueue: buildQueue(3_000),
        capacity: hostCapacity(15, 10),
      });

      await service.fanOutDaily();

      const stages = stagesOf(flowProducer);
      expect(
        stages.some(
          (stage) =>
            stage.queue === QUEUES.APP_STORE && stage.name === JOBS.REFRESH_APP,
        ),
      ).toBe(true);
      expect(
        stages.some(
          (stage) =>
            stage.queue === QUEUES.GPLAY && stage.name === JOBS.REFRESH_APP,
        ),
      ).toBe(false);
    });

    it('sheds Apple work when Apple is buried, whatever room Play has', async () => {
      const { service, flowProducer } = buildService({
        prisma: targetsOf(['APP_STORE', 'GOOGLE_PLAY'], ['APP_STORE']),
        appStoreQueue: buildQueue(60_000),
        capacity: hostCapacity(15, 10),
      });

      await service.fanOutDaily();

      const stages = stagesOf(flowProducer);
      expect(
        stages.some(
          (stage) =>
            stage.queue === QUEUES.APP_STORE && stage.name === JOBS.REFRESH_APP,
        ),
      ).toBe(false);
      expect(
        stages.some(
          (stage) =>
            stage.queue === QUEUES.GPLAY && stage.name === JOBS.REFRESH_APP,
        ),
      ).toBe(true);
    });

    it('counts the scheduled jobs waiting with a priority in the backlog', async () => {
      const { service, flowProducer } = buildService({
        prisma: targetsOf(['APP_STORE', 'GOOGLE_PLAY'], ['APP_STORE']),
        appStoreQueue: buildQueue(0, 0, 60_000),
        capacity: hostCapacity(15, 10),
      });

      await service.fanOutDaily();

      const stages = stagesOf(flowProducer);
      expect(
        stages.some(
          (stage) =>
            stage.queue === QUEUES.APP_STORE && stage.name === JOBS.REFRESH_APP,
        ),
      ).toBe(false);
      expect(
        stages.some(
          (stage) =>
            stage.queue === QUEUES.GPLAY && stage.name === JOBS.REFRESH_APP,
        ),
      ).toBe(true);
    });

    it('asks for the waiting and the scheduled counts only', async () => {
      const appStoreQueue = buildQueue();
      const gplayQueue = buildQueue();
      const { service } = buildService({
        prisma: targetsOf(['APP_STORE', 'GOOGLE_PLAY'], ['APP_STORE']),
        appStoreQueue,
        gplayQueue,
      });

      await service.fanOutDaily();

      for (const queue of [appStoreQueue, gplayQueue]) {
        expect(queue.getCountsPerPriority).toHaveBeenCalledWith([
          0,
          SCHEDULED_JOB_OPTIONS.priority,
        ]);
      }
    });

    it('never sheds a rank check on either store', async () => {
      const { service, flowProducer } = buildService({
        prisma: targetsOf(
          ['APP_STORE', 'GOOGLE_PLAY'],
          ['APP_STORE', 'GOOGLE_PLAY'],
        ),
        appStoreQueue: buildQueue(60_000),
        gplayQueue: buildQueue(60_000),
      });

      await service.fanOutDaily();

      const checks = stagesOf(flowProducer).filter(
        (stage) => stage.name === JOBS.CHECK_KEYWORD,
      );
      expect(checks.map((stage) => stage.queue).sort()).toEqual(
        [QUEUES.APP_STORE, QUEUES.GPLAY].sort(),
      );
    });
  });

  it('adds one daily flow with every deduplicated store-routed target', async () => {
    const prisma = {
      app: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'primary', isCompetitor: false, store: 'APP_STORE' },
          { id: 'competitor', isCompetitor: true, store: 'GOOGLE_PLAY' },
        ]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      trackedKeyword: {
        findMany: jest.fn().mockResolvedValue([
          { keywordId: 'apple-keyword', keyword: { store: 'APP_STORE' } },
          { keywordId: 'apple-keyword', keyword: { store: 'APP_STORE' } },
          { keywordId: 'gplay-keyword', keyword: { store: 'GOOGLE_PLAY' } },
        ]),
      },
    };
    const bucket: CategoryBucket = {
      collection: 'free',
      genre: '6007',
      country: 'us',
      store: 'APP_STORE',
    };
    const { service, flowProducer, appStoreQueue, gplayQueue } = buildService({
      prisma,
      categoryRanks: buildCategoryRanks([bucket, bucket]),
    });

    const summary = await service.fanOutDaily();

    expect(summary).toEqual({
      apps: 2,
      keywords: 2,
      categories: 1,
      reviews: 1,
    });
    expect(appStoreQueue.add).not.toHaveBeenCalled();
    expect(gplayQueue.add).not.toHaveBeenCalled();
    expect(flowProducer.add).toHaveBeenCalledTimes(1);
    const [flow, options] = flowProducer.add.mock.calls[0] as [
      FlowJob,
      { queuesOptions: Record<string, unknown> },
    ];
    expect(flow).toMatchObject({
      name: JOBS.DAILY_COMPLETE,
      queueName: QUEUES.PIPELINE,
      data: { date: '2026-07-27', ...summary },
      opts: { ...JOB_OPTIONS, jobId: 'daily-complete~2026-07-27' },
    });
    const children = dailyJobsOf(flow);
    expect(children).toHaveLength(6);
    expect(children.map(({ name, queueName }) => [name, queueName])).toEqual([
      [JOBS.REFRESH_APP, QUEUES.APP_STORE],
      [JOBS.REFRESH_APP, QUEUES.GPLAY],
      [JOBS.CHECK_KEYWORD, QUEUES.APP_STORE],
      [JOBS.CHECK_KEYWORD, QUEUES.GPLAY],
      [JOBS.SYNC_REVIEWS, QUEUES.APP_STORE],
      [JOBS.CHECK_CATEGORY, QUEUES.APP_STORE],
    ]);
    expect(
      children
        .filter(({ name }) => name === JOBS.CHECK_KEYWORD)
        .map(({ data }) => data as Record<string, unknown>),
    ).toEqual([
      expect.objectContaining({
        keywordId: 'apple-keyword',
        origin: 'scheduled',
      }),
      expect.objectContaining({
        keywordId: 'gplay-keyword',
        origin: 'scheduled',
      }),
    ]);
    for (const child of children) {
      expect(child.opts).toMatchObject({
        ...JOB_OPTIONS,
        ...(child.name === JOBS.SYNC_REVIEWS ? REVIEW_SYNC_JOB_OPTIONS : {}),
        removeDependencyOnFailure: true,
      });
      expect(child.opts?.jobId).toMatch(/^daily~[A-Za-z0-9_~-]+~2026-07-27$/);
      expect(child.opts?.jobId).not.toContain(':');
    }
    expect(options.queuesOptions).toEqual({
      [QUEUES.PIPELINE]: { defaultJobOptions: JOB_OPTIONS },
      [QUEUES.APP_STORE]: { defaultJobOptions: JOB_OPTIONS },
      [QUEUES.GPLAY]: { defaultJobOptions: JOB_OPTIONS },
    });
  });

  it('adds a runnable deterministic root when the day has no targets', async () => {
    const { service, flowProducer } = buildService();

    await expect(service.fanOutDaily()).resolves.toEqual({
      apps: 0,
      keywords: 0,
      categories: 0,
      reviews: 0,
    });

    const [flow] = flowProducer.add.mock.calls[0];
    expect(flow).toMatchObject({
      name: JOBS.DAILY_COMPLETE,
      opts: { jobId: 'daily-complete~2026-07-27' },
    });
    expect(dailyJobsOf(flow)).toEqual([]);
  });

  it('reuses the same daily graph on a scheduler retry', async () => {
    const { service, flowProducer } = buildService();

    await service.fanOutDaily();
    await service.fanOutDaily();

    expect(flowProducer.add).toHaveBeenCalledTimes(2);
    expect(flowProducer.add.mock.calls[1]).toEqual(
      flowProducer.add.mock.calls[0],
    );
  });

  it('answers a workspace failure from scheduleDaily after adding the flow', async () => {
    const failing = {
      ...fanOut,
      eachOf: <T>(_ids: string[], work: () => Promise<T>) =>
        workspace.run(DEFAULT_WORKSPACE_ID, async () => ({
          results: [await work()],
          failures: [{ workspaceId: 'ws_broken', error: new Error('boom') }],
        })),
    } as unknown as WorkspaceFanOut;
    const { service, flowProducer } = buildService({ workspaces: failing });

    const { summary, failure } = await service.scheduleDaily('2026-07-27');

    expect(flowProducer.add).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({
      apps: 0,
      keywords: 0,
      categories: 0,
      reviews: 0,
    });
    expect(failure?.message).toBe(
      'workspace ws_broken failed to schedule its daily run: boom',
    );
  });

  it('surfaces an atomic flow creation failure', async () => {
    const flowProducer = buildFlowProducer();
    flowProducer.add.mockRejectedValueOnce(new Error('redis unavailable'));
    const { service } = buildService({ flowProducer });

    await expect(service.fanOutDaily()).rejects.toThrow('redis unavailable');
  });

  it('keeps a manual app fan out parent-free and reviews only the primary', async () => {
    const appStoreQueue = buildQueue();
    const gplayQueue = buildQueue();
    const prisma = {
      app: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'primary',
          store: 'APP_STORE',
          isCompetitor: false,
          competitors: [{ id: 'competitor', store: 'GOOGLE_PLAY' }],
          tracked: [
            { keywordId: 'keyword', keyword: { store: 'APP_STORE' } },
            { keywordId: 'keyword', keyword: { store: 'APP_STORE' } },
          ],
        }),
      },
    };
    const { service, flowProducer } = buildService({
      appStoreQueue,
      gplayQueue,
      prisma,
    });

    const summary = await service.fanOutApp('primary');

    expect(summary).toEqual({
      apps: 2,
      keywords: 1,
      categories: 0,
      reviews: 1,
    });
    expect(flowProducer.add).not.toHaveBeenCalled();
    const reviewSyncs = appStoreQueue.add.mock.calls.filter(
      ([name]) => name === JOBS.SYNC_REVIEWS,
    );
    expect(reviewSyncs).toHaveLength(1);
    expect(reviewSyncs[0][2]).toMatchObject(REVIEW_SYNC_JOB_OPTIONS);
    expect(
      gplayQueue.add.mock.calls.filter(([name]) => name === JOBS.SYNC_REVIEWS),
    ).toHaveLength(0);
    const calls = [
      ...appStoreQueue.add.mock.calls,
      ...gplayQueue.add.mock.calls,
    ];
    expect(calls.every((call) => !('parent' in (call[2] ?? {})))).toBe(true);
  });

  it('leaves the origin off a manual app run', async () => {
    const appStoreQueue = buildQueue();
    const prisma = {
      app: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'primary',
          store: 'APP_STORE',
          isCompetitor: false,
          competitors: [],
          tracked: [{ keywordId: 'keyword', keyword: { store: 'APP_STORE' } }],
        }),
      },
    };
    const { service } = buildService({ appStoreQueue, prisma });

    await service.fanOutApp('primary');

    const checks = appStoreQueue.add.mock.calls.filter(
      ([name]) => name === JOBS.CHECK_KEYWORD,
    );
    expect(checks).toHaveLength(1);
    expect(checks[0][1]).toMatchObject({ keywordId: 'keyword' });
    expect(checks[0][1]).not.toHaveProperty('origin');
  });

  describe('a manual run after earlier work', () => {
    const manualApp = () => ({
      app: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'primary',
          store: 'APP_STORE',
          isCompetitor: false,
          competitors: [],
          tracked: [{ keywordId: 'keyword', keyword: { store: 'APP_STORE' } }],
        }),
      },
    });
    const holding = (failed: boolean, completed = false, priority = 0) => ({
      priority,
      changePriority: jest.fn().mockResolvedValue(undefined),
      isFailed: jest.fn().mockResolvedValue(failed),
      isCompleted: jest.fn().mockResolvedValue(completed),
    });
    const queueHolding = (
      heldBy: Record<string, ReturnType<typeof holding>>,
    ) => {
      const queue = buildQueue();
      const added = new Map<string, unknown>();
      queue.add.mockImplementation((_name, data, opts) => {
        added.set(String(opts?.jobId), JSON.parse(JSON.stringify(data)));
        return Promise.resolve();
      });
      queue.getJob.mockImplementation((jobId: string) =>
        Promise.resolve(
          added.has(jobId)
            ? { data: added.get(jobId) }
            : heldBy[jobId.split('~')[0]],
        ),
      );
      return queue;
    };

    it('counts only the jobs it queued', async () => {
      const appStoreQueue = queueHolding({
        refresh: holding(false),
        reviews: holding(false),
      });
      const { service } = buildService({
        appStoreQueue,
        prisma: manualApp(),
      });

      await expect(service.fanOutApp('primary')).resolves.toEqual({
        apps: 0,
        keywords: 1,
        categories: 0,
        reviews: 0,
      });
      expect(appStoreQueue.add).toHaveBeenCalledTimes(1);
    });

    it("reads an app's charts even when another app of the workspace read them today", async () => {
      const bucket: CategoryBucket = {
        collection: 'free',
        genre: '6014',
        country: 'us',
        store: 'APP_STORE',
      };
      const app = (id: string) => ({
        id,
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: 'APP_STORE',
        country: 'us',
        isCompetitor: false,
        competitors: [],
        tracked: [],
      });
      const findFirst = jest
        .fn()
        .mockResolvedValueOnce(app('first'))
        .mockResolvedValueOnce(app('second'));
      const appStoreQueue = buildQueue();
      const stored = new Map<string, unknown>();
      appStoreQueue.add.mockImplementation((_name, data, opts) => {
        stored.set(String(opts?.jobId), JSON.parse(JSON.stringify(data)));
        return Promise.resolve();
      });
      appStoreQueue.getJob.mockImplementation((jobId: string) =>
        Promise.resolve(
          stored.has(jobId)
            ? { data: stored.get(jobId), ...holding(false) }
            : undefined,
        ),
      );
      const { service } = buildService({
        appStoreQueue,
        prisma: { app: { findFirst } },
        categoryRanks: buildCategoryRanks([bucket]),
      });

      await service.fanOutApp('first');
      const second = await service.fanOutApp('second');

      expect(second.categories).toBe(1);
      expect(
        appStoreQueue.add.mock.calls.filter(
          ([name]) => name === JOBS.CHECK_CATEGORY,
        ),
      ).toHaveLength(2);
    });

    it('queues the jobs that failed again and counts them', async () => {
      const appStoreQueue = queueHolding({
        refresh: holding(true),
        check: holding(true),
        reviews: holding(false),
      });
      const { service } = buildService({
        appStoreQueue,
        prisma: manualApp(),
      });

      await expect(service.fanOutApp('primary')).resolves.toEqual({
        apps: 1,
        keywords: 1,
        categories: 0,
        reviews: 0,
      });
      expect(appStoreQueue.remove).toHaveBeenCalledTimes(2);
      expect(appStoreQueue.add).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['failed', holding(true)],
      ['finished', holding(false, true)],
    ])('scores a keyword again when its score job %s today', async (_, job) => {
      const appStoreQueue = queueHolding({ score: job });
      const { service } = buildService({ appStoreQueue });

      await workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.enqueueScore('keyword'),
      );

      expect(appStoreQueue.remove).toHaveBeenCalledWith(
        'score~keyword~2026-07-27',
      );
      expect(appStoreQueue.add).toHaveBeenCalledWith(
        JOBS.SCORE_KEYWORD,
        expect.objectContaining({ keywordId: 'keyword' }),
        { jobId: 'score~keyword~2026-07-27' },
      );
    });

    it('adds no second score while one still waits or runs', async () => {
      const appStoreQueue = queueHolding({ score: holding(false) });
      const { service } = buildService({ appStoreQueue });

      await workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.enqueueScore('keyword'),
      );

      expect(appStoreQueue.add).not.toHaveBeenCalled();
    });

    it('moves a first score that still waits ahead of the daily run', async () => {
      const waiting = holding(false, false, FIRST_SCORE_JOB_OPTIONS.priority);
      const { service } = buildService({
        appStoreQueue: queueHolding({ score: waiting }),
      });

      await workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.enqueueScore('keyword'),
      );

      expect(waiting.changePriority).toHaveBeenCalledWith({ priority: 0 });
    });

    it('keeps the place of a score a person already asked for', async () => {
      const waiting = holding(false);
      const { service } = buildService({
        appStoreQueue: queueHolding({ score: waiting }),
      });

      await workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.enqueueScore('keyword'),
      );

      expect(waiting.changePriority).not.toHaveBeenCalled();
    });
  });

  describe('market listings', () => {
    const marketPrisma = (
      markets: Array<{ appId: string; country: string; keywordId?: string }>,
    ) => ({
      app: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'primary',
            isCompetitor: false,
            store: 'APP_STORE',
            primaryAppId: null,
          },
          {
            id: 'rival',
            isCompetitor: true,
            store: 'APP_STORE',
            primaryAppId: 'primary',
          },
        ]),
      },
      trackedKeyword: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue(markets),
    });

    const refreshChildren = (flow: FlowJob) =>
      (flow.children ?? []).filter((child) => child.name === JOBS.REFRESH_APP);

    const marketOf = (child: FlowJob) =>
      (child.data as { country?: string }).country;

    const flowOf = (flowProducer: ReturnType<typeof buildFlowProducer>) =>
      (flowProducer.add.mock.calls[0] as [FlowJob])[0];

    const refreshCalls = (queue: ReturnType<typeof buildQueue>) =>
      queue.add.mock.calls
        .filter(([name]) => name === JOBS.REFRESH_APP)
        .map(([, data, opts]) => ({
          appId: (data as { appId: string }).appId,
          country: (data as { country?: string }).country,
          jobId: opts?.jobId,
        }));

    it('plans one refresh per app and market beside the home refreshes', async () => {
      const { service, flowProducer } = buildService({
        prisma: marketPrisma([{ appId: 'primary', country: 'de' }]),
      });

      const summary = await service.fanOutDaily();

      const refreshes = refreshChildren(flowOf(flowProducer));
      expect(refreshes).toHaveLength(4);
      expect(
        refreshes
          .filter((child) => marketOf(child) === 'de')
          .map((child) => child.opts?.jobId),
      ).toEqual([
        'daily~refresh~primary~de~2026-07-27',
        'daily~refresh~rival~de~2026-07-27',
      ]);
      expect(
        refreshes
          .filter((child) => marketOf(child) === undefined)
          .map((child) => child.opts?.jobId),
      ).toEqual([
        'daily~refresh~primary~2026-07-27',
        'daily~refresh~rival~2026-07-27',
      ]);
      expect(summary.apps).toBe(4);
    });

    it("plans exactly today's jobs when no market has a keyword", async () => {
      const { service, flowProducer } = buildService({
        prisma: marketPrisma([]),
      });

      const summary = await service.fanOutDaily();

      const refreshes = refreshChildren(flowOf(flowProducer));
      expect(refreshes).toHaveLength(2);
      expect(refreshes.every((child) => marketOf(child) === undefined)).toBe(
        true,
      );
      expect(summary.apps).toBe(2);
    });

    it('captures only the markets whose keywords stay within the plan limit', async () => {
      const prisma = {
        ...marketPrisma([
          { appId: 'primary', country: 'de', keywordId: 'k2_de' },
          { appId: 'primary', country: 'pl', keywordId: 'k3_pl' },
        ]),
        trackedKeyword: {
          findMany: jest.fn().mockResolvedValue(
            ['k1_us', 'k3_pl', 'k2_de'].map((keywordId) => ({
              keywordId,
              keyword: { store: 'APP_STORE' },
            })),
          ),
        },
      };
      const { service, flowProducer } = buildService({
        prisma,
        quota: {
          limitFor: jest.fn().mockResolvedValue(2),
        } as unknown as QuotaService,
      });
      (overLimit.state as jest.Mock).mockResolvedValue({
        since: new Date('2026-07-01T00:00:00Z'),
        notifiedAt: new Date('2026-07-01T00:00:00Z'),
      });

      const summary = await service.fanOutDaily();

      expect(
        refreshChildren(flowOf(flowProducer))
          .filter((child) => marketOf(child) !== undefined)
          .map((child) => child.opts?.jobId),
      ).toEqual([
        'daily~refresh~primary~de~2026-07-27',
        'daily~refresh~rival~de~2026-07-27',
      ]);
      expect(summary.apps).toBe(4);
    });

    it('sheds market listings with the app refreshes under pressure', async () => {
      const { service, flowProducer } = buildService({
        prisma: marketPrisma([{ appId: 'primary', country: 'de' }]),
        appStoreQueue: buildQueue(40_000),
      });

      await service.fanOutDaily();

      expect(refreshChildren(flowOf(flowProducer))).toEqual([]);
    });

    it('queues a market listing on a manual workspace run', async () => {
      const { service, appStoreQueue } = buildService({
        prisma: marketPrisma([{ appId: 'primary', country: 'de' }]),
      });

      const summary = await service.fanOutWorkspaceDaily(DEFAULT_WORKSPACE_ID);

      expect(appStoreQueue.add).toHaveBeenCalledWith(
        JOBS.REFRESH_APP,
        expect.objectContaining({ appId: 'primary', country: 'de' }),
        expect.objectContaining({ jobId: 'refresh~primary~de~2026-07-27' }),
      );
      expect(summary.apps).toBe(4);
    });

    it('queues the markets of one app and its competitors on a per app run', async () => {
      const appStoreQueue = buildQueue();
      const { service } = buildService({
        appStoreQueue,
        prisma: {
          app: {
            findFirst: jest.fn().mockResolvedValue({
              id: 'primary',
              store: 'APP_STORE',
              country: 'us',
              isCompetitor: false,
              competitors: [{ id: 'rival', store: 'APP_STORE' }],
              tracked: [
                {
                  keywordId: 'k_de',
                  keyword: { store: 'APP_STORE', country: 'de' },
                },
                {
                  keywordId: 'k_us',
                  keyword: { store: 'APP_STORE', country: 'us' },
                },
              ],
            }),
          },
        },
      });

      await service.fanOutApp('primary');

      expect(refreshCalls(appStoreQueue)).toEqual([
        {
          appId: 'primary',
          country: undefined,
          jobId: 'refresh~primary~2026-07-27',
        },
        {
          appId: 'rival',
          country: undefined,
          jobId: 'refresh~rival~2026-07-27',
        },
        {
          appId: 'primary',
          country: 'de',
          jobId: 'refresh~primary~de~2026-07-27',
        },
        {
          appId: 'rival',
          country: 'de',
          jobId: 'refresh~rival~de~2026-07-27',
        },
      ]);
    });
  });

  describe('a formula change rescores outdated keywords once', () => {
    const tracked = (keywordId: string, formulaVersion: string | null) => ({
      keywordId,
      keyword: {
        store: 'APP_STORE',
        metrics: formulaVersion === null ? [] : [{ formulaVersion }],
      },
    });
    const prismaWith = (rows: ReturnType<typeof tracked>[]) => ({
      ...emptyPrisma(),
      trackedKeyword: { findMany: jest.fn().mockResolvedValue(rows) },
    });

    it('queues one score job per outdated keyword under the formula version', async () => {
      const { service, appStoreQueue, gplayQueue } = buildService({
        prisma: prismaWith([
          tracked('old', 'app-store-v1'),
          tracked('current', 'app-store-v5'),
          tracked('never', null),
        ]),
      });

      await expect(service.fanOutOutdatedScores()).resolves.toBe(1);

      expect(appStoreQueue.add).toHaveBeenCalledTimes(1);
      expect(appStoreQueue.add).toHaveBeenCalledWith(
        JOBS.SCORE_KEYWORD,
        expect.objectContaining({
          keywordId: 'old',
          workspaceId: DEFAULT_WORKSPACE_ID,
        }),
        { ...DEFERRED_JOB_OPTIONS, jobId: 'score~old~app-store-v5' },
      );
      expect(gplayQueue.add).not.toHaveBeenCalled();
    });

    it('queues nothing when every score is current', async () => {
      const { service, appStoreQueue } = buildService({
        prisma: prismaWith([tracked('current', 'app-store-v5')]),
      });

      await expect(service.fanOutOutdatedScores()).resolves.toBe(0);
      expect(appStoreQueue.add).not.toHaveBeenCalled();
    });

    describe('a workspace the daily run does not collect for', () => {
      const keywordsOf: Record<string, string> = {
        ws_paid: 'paid-keyword',
        ws_free: 'free-keyword',
      };
      const visitsEvery = {
        each: async <T>(_justification: string, work: () => Promise<T>) => ({
          results: [
            await workspace.run('ws_paid', work),
            await workspace.run('ws_free', work),
          ],
          failures: [],
        }),
        eachOf: async <T>(ids: string[], work: () => Promise<T>) => {
          const results: T[] = [];
          for (const id of ids) results.push(await workspace.run(id, work));
          return { results, failures: [] };
        },
      } as unknown as WorkspaceFanOut;
      const prismaPerWorkspace = (formulaVersion: string) => ({
        ...emptyPrisma(),
        trackedKeyword: {
          findMany: jest.fn(() =>
            Promise.resolve([
              tracked(keywordsOf[workspace.current ?? ''], formulaVersion),
            ]),
          ),
        },
      });
      const queuedKeywords = (queue: ReturnType<typeof buildQueue>) =>
        queue.add.mock.calls.map(
          ([, data]) => (data as { keywordId: string }).keywordId,
        );

      beforeEach(() => {
        (activeWorkspaces.forDailyRun as jest.Mock).mockResolvedValueOnce([
          'ws_paid',
        ]);
      });

      it('gets no weekly score jobs', async () => {
        const { service, appStoreQueue } = buildService({
          prisma: prismaPerWorkspace('app-store-v5'),
          workspaces: visitsEvery,
        });

        await expect(service.fanOutScoring()).resolves.toBe(1);
        expect(queuedKeywords(appStoreQueue)).toEqual(['paid-keyword']);
      });

      it('gets no formula rescore jobs', async () => {
        const { service, appStoreQueue } = buildService({
          prisma: prismaPerWorkspace('app-store-v1'),
          workspaces: visitsEvery,
        });

        await expect(service.fanOutOutdatedScores()).resolves.toBe(1);
        expect(queuedKeywords(appStoreQueue)).toEqual(['paid-keyword']);
      });
    });

    it('scores only the keywords the plan covers once the grace period is over', async () => {
      const { service, appStoreQueue } = buildService({
        prisma: prismaWith(
          ['k3', 'k1', 'k2'].map((id) => tracked(id, 'app-store-v5')),
        ),
        quota: {
          limitFor: jest.fn().mockResolvedValue(2),
        } as unknown as QuotaService,
      });
      (overLimit.state as jest.Mock).mockResolvedValueOnce({
        since: new Date('2026-07-01T00:00:00Z'),
        notifiedAt: new Date('2026-07-01T00:00:00Z'),
      });

      await expect(service.fanOutScoring()).resolves.toBe(2);
      expect(
        appStoreQueue.add.mock.calls.map(
          ([, data]) => (data as { keywordId: string }).keywordId,
        ),
      ).toEqual(['k1', 'k2']);
    });

    it('gives weekly score jobs the deferred priority', async () => {
      const { service, appStoreQueue } = buildService({
        prisma: prismaWith([
          tracked('old', 'app-store-v1'),
          tracked('current', 'app-store-v5'),
        ]),
      });

      await service.fanOutScoring();

      expect(appStoreQueue.add).toHaveBeenCalledTimes(2);
      for (const [, , opts] of appStoreQueue.add.mock.calls) {
        expect(opts).toMatchObject(DEFERRED_JOB_OPTIONS);
      }
    });

    it('gives formula rescore jobs the deferred priority', async () => {
      const { service, appStoreQueue } = buildService({
        prisma: prismaWith([tracked('old', 'app-store-v1')]),
      });

      await service.fanOutOutdatedScores();

      expect(appStoreQueue.add).toHaveBeenCalledTimes(1);
      expect(appStoreQueue.add.mock.calls[0][2]).toMatchObject(
        DEFERRED_JOB_OPTIONS,
      );
    });

    it('keeps the weekly scoring bucket for the weekly run', async () => {
      const { service, appStoreQueue } = buildService({
        prisma: prismaWith([tracked('old', 'app-store-v1')]),
      });

      await expect(service.fanOutScoring()).resolves.toBe(1);
      expect(appStoreQueue.add).toHaveBeenCalledWith(
        JOBS.SCORE_KEYWORD,
        expect.objectContaining({ keywordId: 'old' }),
        { ...DEFERRED_JOB_OPTIONS, jobId: 'score~old~2026-W31' },
      );
    });
  });

  describe('work a person started carries no priority', () => {
    const optionsOf = (queue: ReturnType<typeof buildQueue>) =>
      queue.add.mock.calls.map(([, , opts]) => opts ?? {});

    it('gives every child of the daily flow the scheduled priority', async () => {
      const prisma = {
        app: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'primary', isCompetitor: false, store: 'APP_STORE' },
            { id: 'competitor', isCompetitor: true, store: 'GOOGLE_PLAY' },
          ]),
        },
        $queryRaw: jest.fn().mockResolvedValue([]),
        trackedKeyword: {
          findMany: jest.fn().mockResolvedValue([
            { keywordId: 'apple-keyword', keyword: { store: 'APP_STORE' } },
            { keywordId: 'gplay-keyword', keyword: { store: 'GOOGLE_PLAY' } },
          ]),
        },
      };
      const { service, flowProducer } = buildService({
        prisma,
        categoryRanks: buildCategoryRanks([
          {
            collection: 'free',
            genre: '6007',
            country: 'us',
            store: 'APP_STORE',
          },
        ]),
      });

      await service.fanOutDaily();

      const [flow] = flowProducer.add.mock.calls[0] as [FlowJob];
      expect(flow.opts).not.toHaveProperty('priority');
      const children = dailyJobsOf(flow);
      expect(children).toHaveLength(6);
      for (const child of children) {
        expect(child.opts?.priority).toBe(SCHEDULED_JOB_OPTIONS.priority);
      }
    });

    it('leaves a run a person asked for without a priority', async () => {
      const appStoreQueue = buildQueue();
      const gplayQueue = buildQueue();
      const prisma = {
        app: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'primary',
            store: 'APP_STORE',
            isCompetitor: false,
            competitors: [{ id: 'competitor', store: 'GOOGLE_PLAY' }],
            tracked: [
              { keywordId: 'keyword', keyword: { store: 'APP_STORE' } },
            ],
          }),
        },
      };
      const { service } = buildService({ appStoreQueue, gplayQueue, prisma });

      await service.fanOutApp('primary');

      const options = [...optionsOf(appStoreQueue), ...optionsOf(gplayQueue)];
      expect(options.length).toBeGreaterThan(0);
      expect(options.every((opts) => !('priority' in opts))).toBe(true);
    });

    it('leaves a score a person asked for without a priority', async () => {
      const appStoreQueue = buildQueue();
      const { service } = buildService({ appStoreQueue });

      await workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.enqueueScore('keyword'),
      );

      expect(optionsOf(appStoreQueue)).toEqual([
        { jobId: 'score~keyword~2026-07-27' },
      ]);
    });
  });
});
