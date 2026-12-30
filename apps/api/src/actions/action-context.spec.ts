import { Store } from '@prisma/client';
import { isDeepStrictEqual } from 'node:util';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DailyBudget,
  TrackedKeywordItem,
  UnknownStorefrontError,
} from '@asobeast/shared';
import { Env } from '../config/env';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { DEFAULT_WORKSPACE_ID } from '../common/tenancy/default-workspace';
import { ActionFunnelReader } from './action-funnel';
import { PrismaService } from '../prisma/prisma.service';
import { sentSql } from '../prisma/sent-sql.fixture';
import { askedOf, historyRowsOf } from '../rankings/check-histories.fixture';
import { KeywordsService } from '../keywords/keywords.service';
import {
  ActionsMetadataAudit,
  MetadataService,
} from '../metadata/metadata.service';
import { missingListing } from '../apps/missing-listing';
import {
  COMPETITOR_CHANGE_WINDOW_DAYS,
  COMPETITOR_RANKING_WINDOW_DAYS,
  COMPETITOR_SNAPSHOT_WINDOW_DAYS,
} from './action-competitors';
import {
  ActionContextLoader,
  CONTEXT_SERP_WINDOW_DAYS,
  CONTEXT_WINDOW_DAYS,
} from './action-context';
import { RATING_DECLINE_RECENT_DAYS } from './rules/reviews-investigate-rating-decline';
import { KEYWORD_FIELD_RELEASE_DAYS } from './rules/indexed-changes';
import { keywordActionFingerprint } from './action-fingerprint';

const NOW = new Date('2026-07-30T03:00:00.000Z');
const DAY_MS = 86_400_000;

const budget: DailyBudget = {
  apps: 1,
  keywords: 10,
  categories: 0,
  reviews: 1,
  total: 12,
  capacityPerDay: 100,
  utilization: 0.12,
  stores: [],
};

const keyword = (
  keywordId: string,
  country: string,
  overrides: Partial<TrackedKeywordItem> = {},
): TrackedKeywordItem => ({
  keywordId,
  text: `phrase ${keywordId}`,
  country,
  source: 'MANUAL',
  active: true,
  latestPosition: 4,
  latestDepth: 200,
  previousPosition: 4,
  positionDelta1d: null,
  positionDelta7d: null,
  traffic: 5,
  difficulty: 4,
  volume: 50,
  relevance: 70,
  opportunity: 55,
  bucket: null,
  scoredAt: null,
  scoreProvenance: null,
  serpVolatility7d: null,
  ...overrides,
});

const APP = {
  id: 'app_1',
  name: 'Budget',
  store: 'APP_STORE' as const,
  storeAppId: '1000',
  country: 'us',
  delistedAt: null as Date | null,
  unlistedMarkets: [] as string[],
  defaultLocalization: null as string | null,
  appLocalizations: [] as Array<{ localization: string }>,
  competitors: [{ id: 'comp_1', storeAppId: '2000', name: 'Rival' }],
};

const AUDIT_ROW = {
  appId: 'app_1',
  date: new Date('2026-07-29T00:00:00.000Z'),
  overall: 61,
  coveredWeight: 85,
  totalWeight: 100,
  factors: [
    { id: 'screenshots', score: 3, weight: 15 },
    { id: 'title', score: null, weight: 20 },
    'not a factor',
  ],
};

interface PrismaStubData {
  apps?: Array<typeof APP>;
  rankings?: Array<{
    appId: string;
    keywordId: string;
    date: Date;
    position: number | null;
    depth?: number;
    resultCount?: number | null;
  }>;
  changeEvents?: Array<{
    appId: string;
    field: string;
    country?: string | null;
    capturedAt: Date;
    after?: string | null;
    app?: { name: string | null };
  }>;
  reviews?: Array<Record<string, unknown>>;
  reviewCaptureStarts?: Array<{
    appId: string;
    _min: { createdAt: Date | null };
  }>;
  auditScores?: Array<typeof AUDIT_ROW>;
  snapshots?: Array<{
    appId: string;
    version?: string | null;
    capturedAt?: Date;
    storeUpdatedAt: Date | null;
  }>;
  serpDays?: Array<{
    keywordId: string;
    day: string;
    positions: number[];
    apps: string[];
    titles: string[];
  }>;
  heldActions?: HeldActionRow[];
  dailyRuns?: { date: Date; completedAt: Date }[];
  keywordFields?: Array<{
    appId: string;
    localization: string;
    updatedAt: Date;
  }>;
  marketSnapshots?: unknown[];
  searchEpochs?: Array<{ store: Store; source: string; firstSeenAt: Date }>;
}

interface HeldActionRow {
  appId: string;
  fingerprint: string;
  rule?: string;
  status?: string;
  store?: string;
  country?: string;
  keywordId?: string | null;
  evidence?: unknown;
  lastSeenAt?: Date;
  verifiedAt?: Date | null;
  firstSeenAt?: Date;
  closedAt?: Date | null;
}

type Filter = string | { in: string[] } | { not: string };

interface HeldWhere {
  appId?: { in: string[] };
  rule: Filter;
  status?: Filter;
  verifiedAt?: null;
  OR?: Array<{ status: Filter; verifiedAt?: null }>;
  keywordId?: { not: null };
  lastSeenAt?: { gte: Date };
}

const passes = (filter: Filter, value: string): boolean => {
  if (typeof filter === 'string') return filter === value;
  if ('in' in filter) return filter.in.includes(value);
  return filter.not !== value;
};

const heldRows = (rows: readonly HeldActionRow[], where: HeldWhere) =>
  rows
    .filter(
      ({
        appId,
        rule = 'metadata.fix_lint',
        status = 'OPEN',
        keywordId = null,
        lastSeenAt = NOW,
        verifiedAt = null,
      }) =>
        (where.appId === undefined || where.appId.in.includes(appId)) &&
        passes(where.rule, rule) &&
        (where.status === undefined || passes(where.status, status)) &&
        (where.verifiedAt === undefined || verifiedAt === null) &&
        (where.OR === undefined ||
          where.OR.some(
            (branch) =>
              passes(branch.status, status) &&
              (branch.verifiedAt === undefined || verifiedAt === null),
          )) &&
        (where.keywordId === undefined || keywordId !== null) &&
        (where.lastSeenAt === undefined ||
          lastSeenAt.getTime() >= where.lastSeenAt.gte.getTime()),
    )
    .map(
      ({
        appId,
        fingerprint,
        store = 'APP_STORE',
        country = 'us',
        keywordId = null,
        evidence = {},
        firstSeenAt = NOW,
        status = 'OPEN',
        closedAt = null,
      }) => ({
        appId,
        fingerprint,
        store,
        country,
        keywordId,
        evidence,
        firstSeenAt,
        status,
        closedAt,
      }),
    );

const readsSnapshotDays = (call: unknown[]) =>
  sentSql(call).sql.includes('AS titles');

const snapshotDayReads = (prisma: ReturnType<typeof buildPrisma>) =>
  prisma.$queryRaw.mock.calls
    .filter(readsSnapshotDays)
    .map((call) => sentSql(call).values);

const isHistoryRead = (call: unknown[]): boolean =>
  sentSql(call).sql.includes('FROM "KeywordRanking"');

const answerOf = (data: PrismaStubData, call: unknown[]): unknown[] => {
  if (readsSnapshotDays(call)) return data.serpDays ?? [];
  if (!isHistoryRead(call)) return [];
  return historyRowsOf(data.rankings ?? [], call);
};

const historyReads = (prisma: ReturnType<typeof buildPrisma>) =>
  prisma.$queryRaw.mock.calls.filter(isHistoryRead).map(askedOf);

const buildPrisma = (data: PrismaStubData = {}) => ({
  app: { findMany: jest.fn(() => Promise.resolve(data.apps ?? [APP])) },
  keywordRanking: {
    findMany: jest.fn(() => Promise.resolve(data.rankings ?? [])),
  },
  changeEvent: {
    findMany: jest.fn(() => Promise.resolve(data.changeEvents ?? [])),
  },
  review: {
    findMany: jest.fn(() => Promise.resolve(data.reviews ?? [])),
    groupBy: jest.fn(() => Promise.resolve(data.reviewCaptureStarts ?? [])),
  },
  auditScore: {
    findMany: jest.fn(() => Promise.resolve(data.auditScores ?? [])),
  },
  appSnapshot: {
    findMany: jest.fn((args: { where: { country?: unknown } }) =>
      Promise.resolve(
        isDeepStrictEqual(args.where.country, { not: null })
          ? (data.marketSnapshots ?? [])
          : (data.snapshots ?? []),
      ),
    ),
  },
  serpEntry: { findMany: jest.fn(() => Promise.resolve([])) },
  $queryRaw: jest.fn((...call: unknown[]) =>
    Promise.resolve(answerOf(data, call)),
  ),
  actionItem: {
    findMany: jest.fn((args: { where: HeldWhere }) =>
      Promise.resolve(heldRows(data.heldActions ?? [], args.where)),
    ),
  },
  dailyRun: { findMany: jest.fn(() => Promise.resolve(data.dailyRuns ?? [])) },
  searchSourceEpoch: {
    findMany: jest.fn(() => Promise.resolve(data.searchEpochs ?? [])),
  },
  keywordField: {
    findMany: jest.fn(() => Promise.resolve(data.keywordFields ?? [])),
  },
});

const workspaceScope = {
  require: () => DEFAULT_WORKSPACE_ID,
} as unknown as WorkspaceContext;

const noFunnels = {
  forApps: jest.fn(() => Promise.resolve(new Map())),
} as unknown as ActionFunnelReader;

const loaderFor = (
  prisma: ReturnType<typeof buildPrisma>,
  tracked: TrackedKeywordItem[] = [],
  funnels: ActionFunnelReader = noFunnels,
): ActionContextLoader =>
  new ActionContextLoader(
    prisma as unknown as PrismaService,
    {
      get: jest.fn((key: keyof Env) =>
        key === 'ALERT_REVIEW_SCORE_MAX' ? 2 : 5,
      ),
    } as unknown as ConfigService<Env, true>,
    {
      listTracked: jest.fn(
        (
          _appId: string,
          _sort: undefined,
          _country: undefined,
          options?: { brandFacts?: boolean },
        ) =>
          Promise.resolve(
            options?.brandFacts
              ? tracked
              : tracked.map((item) => ({ ...item, keywordClass: undefined })),
          ),
      ),
    } as unknown as KeywordsService,
    {
      listingsOf: jest.fn(),
      auditForActions: jest.fn(() =>
        Promise.resolve({
          coverage: [],
          fields: [],
          appId: 'app_1',
          placements: new Map(),
        }),
      ),
    } as unknown as MetadataService,
    workspaceScope,
    funnels,
  );

const settle = () => new Promise((resolve) => setImmediate(resolve));

type Read = (...args: unknown[]) => unknown;

const gate = (prisma: ReturnType<typeof buildPrisma>): Array<() => void> => {
  const waiting: Array<() => void> = [];
  const gated = (read: Read) =>
    jest.fn(
      (...args: unknown[]) =>
        new Promise((resolve) => {
          waiting.push(() => resolve(read(...args)));
        }),
    );
  const reads = prisma as unknown as Record<
    string,
    Read | Record<string, Read>
  >;
  for (const [name, delegate] of Object.entries(reads)) {
    if (typeof delegate === 'function') {
      reads[name] = gated(delegate);
    } else {
      for (const [method, read] of Object.entries(delegate)) {
        delegate[method] = gated(read);
      }
    }
  }
  return waiting;
};

const roundsOf = async (
  run: Promise<unknown>,
  waiting: Array<() => void>,
): Promise<number[]> => {
  const rounds: number[] = [];
  for (;;) {
    await settle();
    const started = waiting.splice(0);
    if (started.length === 0) break;
    rounds.push(started.length);
    started.forEach((release) => release());
  }
  await run;
  return rounds;
};

describe('ActionContextLoader', () => {
  it('returns an empty workspace without loading anything else', async () => {
    const prisma = buildPrisma({ apps: [] });

    const context = await loaderFor(prisma).load(budget, NOW);

    expect(context).toMatchObject({
      workspaceId: 'ws_default',
      apps: [],
      reviewScoreMax: 2,
      rankDropThreshold: 5,
    });
    expect(prisma.keywordRanking.findMany).not.toHaveBeenCalled();
  });

  describe('store search changes', () => {
    const FIRST = new Date('2026-07-01T00:00:00.000Z');
    const SECOND = new Date('2026-07-25T00:00:00.000Z');

    it('carries the revision changes of each store', async () => {
      const context = await loaderFor(
        buildPrisma({
          searchEpochs: [
            {
              store: 'APP_STORE',
              source: 'app_store:1:direct',
              firstSeenAt: FIRST,
            },
            {
              store: 'APP_STORE',
              source: 'app_store:2:direct',
              firstSeenAt: SECOND,
            },
          ],
        }),
      ).load(budget, NOW);

      expect(context.searchRevisionChanges.get('APP_STORE')).toEqual([SECOND]);
    });

    it('carries no change without epochs', async () => {
      const context = await loaderFor(buildPrisma()).load(budget, NOW);

      expect(context.searchRevisionChanges.size).toBe(0);
    });

    it('reads no epoch for an empty workspace', async () => {
      const prisma = buildPrisma({ apps: [] });

      const context = await loaderFor(prisma).load(budget, NOW);

      expect(context.searchRevisionChanges.size).toBe(0);
      expect(prisma.searchSourceEpoch.findMany).not.toHaveBeenCalled();
    });
  });

  it('carries the class of every tracked keyword into the context', async () => {
    const context = await loaderFor(buildPrisma(), [
      keyword('kw_1', 'us', { keywordClass: 'competitorBrand' }),
    ]).load(budget, NOW);

    expect(context.apps[0].trackedKeywords[0].keywordClass).toBe(
      'competitorBrand',
    );
  });

  it('loads only primary apps and keeps competitors as evidence', async () => {
    const prisma = buildPrisma();
    const context = await loaderFor(prisma, [keyword('kw_1', 'us')]).load(
      budget,
      NOW,
    );

    const appArgs = prisma.app.findMany.mock.calls[0][0] as unknown as {
      where: { isCompetitor: boolean };
    };

    expect(appArgs.where.isCompetitor).toBe(false);
    expect(context.apps.map((app) => app.id)).toEqual(['app_1']);
    expect(context.apps[0].competitorAppIdsByStoreAppId.get('2000')).toBe(
      'comp_1',
    );
    expect(context.apps[0].storeAppId).toBe('1000');
  });

  it('reads whether the store still lists the app and in which markets', async () => {
    const prisma = buildPrisma({
      apps: [
        APP,
        {
          ...APP,
          id: 'app_2',
          storeAppId: '2000',
          delistedAt: new Date('2026-07-28T00:00:00.000Z'),
          unlistedMarkets: ['de'],
        },
      ],
    });

    const context = await loaderFor(prisma, [keyword('kw_1', 'us')]).load(
      budget,
      NOW,
    );

    expect(
      context.apps.map((app) => [
        app.id,
        app.delisted,
        [...app.unlistedMarkets],
      ]),
    ).toEqual([
      ['app_1', false, []],
      ['app_2', true, ['de']],
    ]);
  });

  it('issues one bulk query per concern, never one per keyword', async () => {
    const prisma = buildPrisma();
    await loaderFor(prisma, [
      keyword('kw_1', 'us'),
      keyword('kw_2', 'us'),
      keyword('kw_3', 'de'),
    ]).load(budget, NOW);

    expect(prisma.keywordRanking.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.changeEvent.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.review.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.auditScore.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.appSnapshot.findMany).toHaveBeenCalledTimes(3);
    expect(snapshotDayReads(prisma)).toHaveLength(1);
    expect(prisma.serpEntry.findMany).not.toHaveBeenCalled();
  });

  it('reads competitor changes in a bounded window', async () => {
    const prisma = buildPrisma();
    await loaderFor(prisma, [
      keyword('kw_1', 'us'),
      keyword('kw_2', 'us', { active: false }),
      keyword('kw_3', 'de'),
    ]).load(budget, NOW);

    expect(prisma.changeEvent.findMany.mock.calls[1]).toEqual([
      expect.objectContaining({
        where: {
          appId: { in: ['comp_1'] },
          country: null,
          localization: null,
          field: { in: ['title', 'subtitle', 'summary', 'description'] },
          capturedAt: {
            gte: new Date(
              NOW.getTime() - COMPETITOR_CHANGE_WINDOW_DAYS * DAY_MS,
            ),
          },
        },
      }),
    ]);
  });

  it('reads competitor ranks only for keywords an overtake can use, of competitors that changed', async () => {
    const checked = new Date('2026-07-26T00:00:00.000Z');
    const own = (keywordId: string, position: number | null) => ({
      appId: 'app_1',
      keywordId,
      date: checked,
      position,
    });
    const prisma = buildPrisma({
      apps: [
        {
          ...APP,
          competitors: [
            { id: 'comp_1', storeAppId: '2000', name: 'Rival' },
            { id: 'comp_2', storeAppId: '3000', name: 'Quiet rival' },
          ],
        },
      ],
      rankings: [
        own('kw_top', 20),
        own('kw_low', 21),
        own('kw_unchecked', null),
        own('kw_thin', 2),
        own('kw_loose', 2),
        own('kw_paused', 2),
        own('kw_de', 2),
      ],
      changeEvents: [
        {
          appId: 'comp_1',
          field: 'title',
          after: 'Rival Budget',
          capturedAt: new Date('2026-07-27T05:00:00.000Z'),
          app: { name: 'Rival' },
        },
      ],
    });
    await loaderFor(prisma, [
      keyword('kw_top', 'us'),
      keyword('kw_low', 'us'),
      keyword('kw_unchecked', 'us'),
      keyword('kw_thin', 'us', { volume: 19 }),
      keyword('kw_loose', 'us', { relevance: null }),
      keyword('kw_paused', 'us', { active: false }),
      keyword('kw_de', 'de'),
    ]).load(budget, NOW);

    expect(historyReads(prisma)).toEqual([
      {
        appId: 'comp_1',
        keywordIds: ['kw_top'],
        from: new Date(NOW.getTime() - COMPETITOR_RANKING_WINDOW_DAYS * DAY_MS)
          .toISOString()
          .slice(0, 10),
      },
    ]);
  });

  it('reads each app competitor ranks for its own keywords', async () => {
    const checked = new Date('2026-07-26T00:00:00.000Z');
    const changed = (appId: string) => ({
      appId,
      field: 'title',
      after: 'Rival Budget',
      capturedAt: new Date('2026-07-27T05:00:00.000Z'),
      app: { name: 'Rival' },
    });
    const prisma = buildPrisma({
      apps: [
        APP,
        {
          ...APP,
          id: 'app_2',
          storeAppId: '1001',
          competitors: [{ id: 'comp_2', storeAppId: '3000', name: 'Other' }],
        },
      ],
      rankings: [
        { appId: 'app_1', keywordId: 'kw_1', date: checked, position: 4 },
        { appId: 'app_2', keywordId: 'kw_2', date: checked, position: 4 },
      ],
      changeEvents: [changed('comp_1'), changed('comp_2')],
    });
    await loaderFor(prisma, [
      keyword('kw_1', 'us'),
      keyword('kw_2', 'us'),
    ]).load(budget, NOW);

    expect(historyReads(prisma)).toEqual([
      expect.objectContaining({ appId: 'comp_1', keywordIds: ['kw_1'] }),
      expect.objectContaining({ appId: 'comp_2', keywordIds: ['kw_2'] }),
    ]);
  });

  it('keys competitor captures by competitor and keyword', async () => {
    const date = new Date('2026-07-28T00:00:00.000Z');
    const prisma = buildPrisma({
      rankings: [
        { appId: 'comp_1', keywordId: 'kw_1', date, position: 3 },
        { appId: 'app_1', keywordId: 'kw_1', date, position: 7 },
      ],
      changeEvents: [
        {
          appId: 'comp_1',
          field: 'title',
          after: 'Rival Budget',
          capturedAt: date,
          app: { name: 'Rival' },
        },
      ],
    });

    const context = await loaderFor(prisma, [keyword('kw_1', 'us')]).load(
      budget,
      NOW,
    );

    expect(context.apps[0].competitors).toEqual([
      { id: 'comp_1', name: 'Rival' },
    ]);
    expect(context.apps[0].competitorChanges).toEqual([
      {
        competitorAppId: 'comp_1',
        competitorName: 'Rival',
        field: 'title',
        after: 'Rival Budget',
        capturedAt: date,
      },
    ]);
    expect(context.apps[0].competitorRankingDays.get('comp_1~kw_1')).toEqual([
      { date: '2026-07-28', position: 3 },
    ]);
  });

  it('reads when each review was answered and when replies were checked', async () => {
    const repliedAt = new Date('2026-07-28T10:00:00.000Z');
    const replyCheckedAt = new Date('2026-07-29T03:00:00.000Z');
    const prisma = buildPrisma({
      reviews: [
        {
          id: 'rev_1',
          appId: 'app_1',
          score: 2,
          title: null,
          text: 'slow',
          version: '1.0',
          reviewedAt: new Date('2026-07-27T00:00:00.000Z'),
          repliedAt,
          replyCheckedAt,
        },
      ],
    });

    const context = await loaderFor(prisma).load(budget, NOW);

    expect(prisma.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          repliedAt: true,
          replyCheckedAt: true,
        }) as unknown,
      }),
    );
    expect(context.apps[0].reviews[0]).toMatchObject({
      repliedAt,
      replyCheckedAt,
    });
  });

  it('reads since when the reviews of each app are captured', async () => {
    const capturedAt = new Date('2026-06-01T08:00:00.000Z');
    const prisma = buildPrisma({
      reviewCaptureStarts: [
        { appId: 'app_1', _min: { createdAt: capturedAt } },
      ],
    });

    const context = await loaderFor(prisma).load(budget, NOW);

    expect(prisma.review.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['appId'],
        _min: { createdAt: true },
      }),
    );
    expect(context.apps[0].reviewsCapturedSince).toEqual(capturedAt);
  });

  it('reads no capture start for an app without stored reviews', async () => {
    const context = await loaderFor(buildPrisma({})).load(budget, NOW);

    expect(context.apps[0].reviewsCapturedSince).toBeNull();
  });

  describe('the reviews an answered reply action named', () => {
    const replyAction = (overrides: Partial<HeldActionRow> = {}) => ({
      appId: 'app_1',
      fingerprint: 'fp_reply',
      rule: 'reviews.reply_negative',
      status: 'DONE',
      evidence: { sampleReviewIds: ['r_old', 'r_new'] },
      ...overrides,
    });
    const loadedWith = async (action: HeldActionRow) => {
      const prisma = buildPrisma({ heldActions: [action] });
      prisma.review.findMany.mockImplementation(((args: {
        where: { id?: { in: string[] } };
      }) =>
        Promise.resolve(
          (args.where.id?.in ?? []).map((id) => ({ id })),
        )) as never);
      const context = await loaderFor(prisma).load(budget, NOW);
      return { prisma, replied: context.apps[0].repliedNamedReviews };
    };

    it('finds their replies by id, however old the reviews are', async () => {
      const { prisma, replied } = await loadedWith(replyAction());

      expect(prisma.review.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['r_old', 'r_new'] }, repliedAt: { not: null } },
        select: { id: true },
      });
      expect([...replied]).toEqual(['r_old', 'r_new']);
    });

    it.each([
      ['an open action', { status: 'OPEN' }],
      ['an action already confirmed', { verifiedAt: NOW }],
      ['an action that named no review', { evidence: {} }],
    ])('reads none for %s', async (_name, overrides) => {
      const { prisma, replied } = await loadedWith(replyAction(overrides));

      expect(replied.size).toBe(0);
      expect(prisma.review.findMany).toHaveBeenCalledTimes(1);
    });
  });

  it('reads your newest store update and each competitor newest one', async () => {
    const own = new Date('2026-03-01T00:00:00.000Z');
    const rival = new Date('2026-07-10T00:00:00.000Z');
    const prisma = buildPrisma({
      snapshots: [
        {
          appId: 'app_1',
          version: '2.0',
          capturedAt: new Date('2026-07-29T03:00:00.000Z'),
          storeUpdatedAt: own,
        },
        {
          appId: 'app_1',
          version: '1.9',
          capturedAt: new Date('2026-07-01T03:00:00.000Z'),
          storeUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
        { appId: 'comp_1', storeUpdatedAt: rival },
        { appId: 'comp_9', storeUpdatedAt: rival },
      ],
    });

    const context = await loaderFor(prisma).load(budget, NOW);

    expect(prisma.appSnapshot.findMany.mock.calls[0]).toEqual([
      expect.objectContaining({
        select: {
          appId: true,
          version: true,
          capturedAt: true,
          storeUpdatedAt: true,
        },
      }),
    ]);
    expect(prisma.appSnapshot.findMany.mock.calls[2]).toEqual([
      {
        where: {
          appId: { in: ['comp_1'] },
          country: null,
          localization: null,
          capturedAt: {
            gte: new Date(
              NOW.getTime() - COMPETITOR_SNAPSHOT_WINDOW_DAYS * DAY_MS,
            ),
          },
        },
        orderBy: { capturedAt: 'desc' },
        distinct: ['appId'],
        select: { appId: true, storeUpdatedAt: true },
      },
    ]);
    expect(context.apps[0].latestStoreUpdatedAt).toEqual(own);
    expect(context.apps[0].competitorUpdatedAt).toEqual([rival]);
  });

  it('keeps the last known store update when the newest snapshot has none', async () => {
    const known = new Date('2026-03-01T00:00:00.000Z');
    const prisma = buildPrisma({
      snapshots: [
        {
          appId: 'app_1',
          version: '2.0',
          capturedAt: new Date('2026-07-29T03:00:00.000Z'),
          storeUpdatedAt: null,
        },
        {
          appId: 'app_1',
          version: '2.0',
          capturedAt: new Date('2026-07-28T03:00:00.000Z'),
          storeUpdatedAt: known,
        },
      ],
    });

    const context = await loaderFor(prisma).load(budget, NOW);

    expect(context.apps[0].latestStoreUpdatedAt).toEqual(known);
  });

  it('bounds the ranking window and the shorter SERP window', async () => {
    const prisma = buildPrisma();
    await loaderFor(prisma, [keyword('kw_1', 'us')]).load(budget, NOW);

    const rankingArgs = prisma.keywordRanking.findMany.mock
      .calls[0][0] as unknown as { where: { date: { gte: Date } } };

    expect(rankingArgs.where.date.gte).toEqual(
      new Date(NOW.getTime() - CONTEXT_WINDOW_DAYS * DAY_MS),
    );
    expect(snapshotDayReads(prisma)[0][1]).toBe(
      new Date(NOW.getTime() - CONTEXT_SERP_WINDOW_DAYS * DAY_MS)
        .toISOString()
        .slice(0, 10),
    );
  });

  it('keeps the depth of every check', async () => {
    const prisma = buildPrisma({
      rankings: [
        {
          appId: 'app_1',
          keywordId: 'kw_1',
          date: new Date('2026-07-27T00:00:00.000Z'),
          position: null,
          depth: 30,
        },
        {
          appId: 'app_1',
          keywordId: 'kw_1',
          date: new Date('2026-07-28T00:00:00.000Z'),
          position: 4,
          depth: 200,
        },
      ],
    });

    const context = await loaderFor(prisma, [keyword('kw_1', 'us')]).load(
      budget,
      NOW,
    );

    expect(context.apps[0].rankingDaysByKeyword.get('kw_1')).toEqual([
      { date: '2026-07-27', position: null, depth: 30 },
      { date: '2026-07-28', position: 4, depth: 200 },
    ]);
    expect(prisma.keywordRanking.findMany.mock.calls[0][0]).toMatchObject({
      select: {
        appId: true,
        keywordId: true,
        date: true,
        position: true,
        depth: true,
      },
    });
  });

  it('carries whether a check found the search empty', async () => {
    const prisma = buildPrisma({
      rankings: [
        {
          appId: 'app_1',
          keywordId: 'kw_1',
          date: new Date('2026-07-28T00:00:00.000Z'),
          position: null,
          depth: 200,
          resultCount: 0,
        },
      ],
    });

    const context = await loaderFor(prisma, [keyword('kw_1', 'us')]).load(
      budget,
      NOW,
    );

    expect(context.apps[0].rankingDaysByKeyword.get('kw_1')).toEqual([
      { date: '2026-07-28', position: null, depth: 200, resultCount: 0 },
    ]);
    expect(prisma.keywordRanking.findMany.mock.calls[0][0]).toMatchObject({
      select: { resultCount: true },
    });
  });

  it('reads only the top 10 of each SERP day', async () => {
    const prisma = buildPrisma();
    await loaderFor(prisma, [keyword('kw_1', 'us')]).load(budget, NOW);

    expect(snapshotDayReads(prisma)[0][2]).toBe(10);
  });

  it('groups tracked keywords by market', async () => {
    const context = await loaderFor(buildPrisma(), [
      keyword('kw_1', 'us'),
      keyword('kw_2', 'de'),
      keyword('kw_3', 'de'),
    ]).load(budget, NOW);

    expect([...context.apps[0].keywordsByCountry.keys()].sort()).toEqual([
      'de',
      'us',
    ]);
    expect(context.apps[0].keywordsByCountry.get('de')).toHaveLength(2);
  });

  describe('market listings', () => {
    const titleAudit = (country: string): ActionsMetadataAudit =>
      ({
        appId: 'app_1',
        coverage: [],
        fields: [
          {
            field: 'title',
            value: country,
            chars: 2,
            limit: 30,
            indexed: true,
            issues: [],
          },
        ],
        placements: new Map([[`kw_in_${country}`, []]]),
      }) as unknown as ActionsMetadataAudit;

    const marketLoader = (
      audit: (appId: string, country: string) => Promise<ActionsMetadataAudit>,
      prisma = buildPrisma(),
    ): ActionContextLoader =>
      new ActionContextLoader(
        prisma as unknown as PrismaService,
        {
          get: jest.fn((key: keyof Env) =>
            key === 'ALERT_REVIEW_SCORE_MAX' ? 2 : 5,
          ),
        } as unknown as ConfigService<Env, true>,
        {
          listTracked: jest.fn(() =>
            Promise.resolve([
              keyword('kw_1', 'us'),
              keyword('kw_2', 'tr'),
              keyword('kw_3', 'de'),
              keyword('kw_4', 'fr'),
              keyword('kw_5', 'jp', { active: false }),
              keyword('kw_6', 'tr'),
            ]),
          ),
        } as unknown as KeywordsService,
        {
          listingsOf: jest.fn(),
          auditForActions: audit,
        } as unknown as MetadataService,
        workspaceScope,
        noFunnels,
      );

    it('audits every market with an active keyword once, in country order', async () => {
      const audit = jest.fn((_appId: string, country: string) =>
        Promise.resolve(titleAudit(country)),
      );

      const context = await marketLoader(audit).load(budget, NOW);

      expect(audit.mock.calls.map(([, country]) => country)).toEqual([
        'us',
        'de',
        'fr',
        'tr',
      ]);
      expect(context.apps[0].metadataFields[0].value).toBe('us');
      expect(
        context.apps[0].marketMetadata.map((market) => [
          market.country,
          market.fields[0].value,
        ]),
      ).toEqual([
        ['de', 'de'],
        ['fr', 'fr'],
        ['tr', 'tr'],
      ]);
    });

    it('carries the placements of the home market and of each other market', async () => {
      const audit = jest.fn((_appId: string, country: string) =>
        Promise.resolve(titleAudit(country)),
      );

      const context = await marketLoader(audit).load(budget, NOW);

      expect([...context.apps[0].placements.keys()]).toEqual(['kw_in_us']);
      expect(
        context.apps[0].marketMetadata.map((market) => [
          ...market.placements.keys(),
        ]),
      ).toEqual([['kw_in_de'], ['kw_in_fr'], ['kw_in_tr']]);
    });

    it('audits the markets of an app one at a time', async () => {
      let running = 0;
      let most = 0;
      const audit = jest.fn(async (_appId: string, country: string) => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setImmediate(resolve));
        running -= 1;
        return titleAudit(country);
      });

      await marketLoader(audit).load(budget, NOW);

      expect(audit).toHaveBeenCalledTimes(4);
      expect(most).toBe(1);
    });

    it('skips a market whose listing was never captured or that is no storefront', async () => {
      const audit = jest.fn((_appId: string, country: string) => {
        if (country === 'fr') return Promise.reject(missingListing('fr'));
        if (country === 'tr') {
          return Promise.reject(new UnknownStorefrontError('APP_STORE', 'tr'));
        }
        return Promise.resolve(titleAudit(country));
      });

      const context = await marketLoader(audit).load(budget, NOW);

      expect(context.apps).toHaveLength(1);
      expect(
        context.apps[0].marketMetadata.map((market) => market.country),
      ).toEqual(['de']);
    });

    it('leaves the app out when a market audit fails unexpectedly', async () => {
      const audit = jest.fn((_appId: string, country: string) =>
        country === 'de'
          ? Promise.reject(new Error('Timed out fetching a new connection'))
          : Promise.resolve(titleAudit(country)),
      );

      const context = await marketLoader(audit).load(budget, NOW);

      expect(context.apps).toEqual([]);
    });

    it('carries the fingerprints of the live lint actions of each app', async () => {
      const prisma = buildPrisma({
        heldActions: [
          { appId: 'app_1', fingerprint: 'fp_au_subtitle' },
          { appId: 'app_other', fingerprint: 'fp_other' },
        ],
      });

      const context = await marketLoader(
        (_appId, country) => Promise.resolve(titleAudit(country)),
        prisma,
      ).load(budget, NOW);

      expect(prisma.actionItem.findMany).toHaveBeenCalledWith({
        where: {
          appId: { in: ['app_1'] },
          rule: 'metadata.fix_lint',
          status: { not: 'RESOLVED' },
        },
        select: { appId: true, fingerprint: true },
      });
      expect([...context.apps[0].heldLintFingerprints]).toEqual([
        'fp_au_subtitle',
      ]);
    });

    it('carries the fingerprints of the open and snoozed capped actions of each app', async () => {
      const prisma = buildPrisma({
        heldActions: [
          {
            appId: 'app_1',
            fingerprint: 'fp_push',
            rule: 'keyword.push_to_top10',
            status: 'OPEN',
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_prune',
            rule: 'keyword.prune',
            status: 'SNOOZED',
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_theme_done',
            rule: 'reviews.investigate_theme',
            status: 'DONE',
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_theme',
            rule: 'reviews.investigate_theme',
            status: 'OPEN',
          },
          { appId: 'app_1', fingerprint: 'fp_lint' },
          {
            appId: 'app_other',
            fingerprint: 'fp_other',
            rule: 'keyword.prune',
            status: 'OPEN',
          },
        ],
      });

      const context = await marketLoader(
        (_appId, country) => Promise.resolve(titleAudit(country)),
        prisma,
      ).load(budget, NOW);

      expect([...context.apps[0].heldCappedFingerprints].sort()).toEqual([
        'fp_prune',
        'fp_push',
        'fp_theme',
      ]);
    });

    it('carries the theme and version of every stored theme action of each app', async () => {
      const theme = (status: string, evidence: unknown) => ({
        appId: 'app_1',
        fingerprint: `fp_${status}`,
        rule: 'reviews.investigate_theme',
        status,
        evidence,
      });
      const prisma = buildPrisma({
        heldActions: [
          theme('DONE', { theme: 'crashes', version: '4.2.0' }),
          theme('DISMISSED', { theme: 'login broken', version: '4.1.0' }),
          theme('RESOLVED', { theme: 'slow sync' }),
        ],
      });

      const context = await marketLoader(
        (_appId, country) => Promise.resolve(titleAudit(country)),
        prisma,
      ).load(budget, NOW);

      expect(prisma.actionItem.findMany).toHaveBeenCalledWith({
        where: { appId: { in: ['app_1'] }, rule: 'reviews.investigate_theme' },
        select: { appId: true, evidence: true },
      });
      expect([...context.apps[0].storedThemes].sort()).toEqual([
        'crashes~4.2.0',
        'login broken~4.1.0',
      ]);
    });

    it('carries the fingerprints of the dismissed keyword actions of each app', async () => {
      const prisma = buildPrisma({
        heldActions: [
          {
            appId: 'app_1',
            fingerprint: 'fp_add',
            rule: 'keyword.add_uncovered',
            status: 'DISMISSED',
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_push',
            rule: 'keyword.push_to_top10',
            status: 'DISMISSED',
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_open',
            rule: 'keyword.add_uncovered',
            status: 'OPEN',
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_prune',
            rule: 'keyword.prune',
            status: 'DISMISSED',
          },
        ],
      });

      const context = await marketLoader(
        (_appId, country) => Promise.resolve(titleAudit(country)),
        prisma,
      ).load(budget, NOW);

      expect([...context.apps[0].declinedKeywordFingerprints].sort()).toEqual([
        'fp_add',
        'fp_push',
      ]);
    });

    it('carries the rank drops the owner closed with the last day they told', async () => {
      const prisma = buildPrisma({
        dailyRuns: [{ date: NOW, completedAt: NOW }],
        heldActions: [
          {
            appId: 'app_1',
            fingerprint: 'fp_dismissed',
            rule: 'rank.investigate_drop',
            status: 'DISMISSED',
            closedAt: NOW,
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_open',
            rule: 'rank.investigate_drop',
            status: 'OPEN',
          },
        ],
      });

      const context = await marketLoader(
        (_appId, country) => Promise.resolve(titleAudit(country)),
        prisma,
      ).load(budget, NOW);

      expect([...context.apps[0].closedDrops]).toEqual([
        ['fp_dismissed', NOW.toISOString().slice(0, 10)],
      ]);
    });

    describe('a pushed move that may not be live', () => {
      const DAY = 86_400_000;
      const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);
      const moving = {
        placements: [
          {
            field: 'subtitle',
            words: 'habit tracker',
            needs: 13,
            free: 20,
            room: true,
            removes: { field: 'keywordField', words: 'habit,tracker' },
          },
        ],
      };
      const push = (
        keywordId: string,
        overrides: Partial<HeldActionRow> = {},
      ): HeldActionRow => ({
        appId: 'app_1',
        fingerprint: `fp_${keywordId}`,
        rule: 'keyword.push_to_top10',
        status: 'OPEN',
        keywordId,
        evidence: moving,
        lastSeenAt: daysAgo(1),
        ...overrides,
      });
      const addFingerprint = (keywordId: string) =>
        keywordActionFingerprint('keyword.add_uncovered', {
          appId: 'app_1',
          store: 'APP_STORE',
          country: 'us',
          keywordId,
        });
      const load = (prisma: ReturnType<typeof buildPrisma>) =>
        marketLoader(
          (_appId, country) => Promise.resolve(titleAudit(country)),
          prisma,
        ).load(budget, NOW);

      it('carries the add fingerprints of keywords whose pushed move may not be live', async () => {
        const prisma = buildPrisma({
          heldActions: [
            push('kw_1'),
            push('kw_2', { status: 'RESOLVED', lastSeenAt: daysAgo(2) }),
            push('kw_3', { status: 'DONE', lastSeenAt: daysAgo(13) }),
            push('kw_4', { status: 'DISMISSED' }),
            push('kw_5', {
              evidence: {
                placements: [
                  {
                    field: 'subtitle',
                    words: 'habit',
                    needs: 5,
                    free: 20,
                    room: true,
                  },
                ],
              },
            }),
            push('kw_6', { lastSeenAt: daysAgo(15) }),
            push('kw_10', { evidence: { blockedBy: ['no-room'] } }),
            push('kw_7', { rule: 'keyword.add_uncovered' }),
            push('kw_8', { rule: 'keyword.prune' }),
            push('kw_9', { appId: 'app_other' }),
          ],
        });

        const context = await load(prisma);

        expect([...context.apps[0].movedKeywordFingerprints].sort()).toEqual(
          ['kw_1', 'kw_2', 'kw_3'].map(addFingerprint).sort(),
        );
      });

      it('reads push rows only for the moved words', async () => {
        const prisma = buildPrisma();

        await load(prisma);

        expect(prisma.actionItem.findMany).toHaveBeenCalledWith({
          where: {
            appId: { in: ['app_1'] },
            rule: 'keyword.push_to_top10',
            status: { not: 'DISMISSED' },
            keywordId: { not: null },
            lastSeenAt: { gte: new Date('2026-07-16T03:00:00.000Z') },
          },
          select: {
            appId: true,
            store: true,
            country: true,
            keywordId: true,
            evidence: true,
          },
        });
      });
    });
  });

  it('builds a per-market visibility series from the stored rankings', async () => {
    const prisma = buildPrisma({
      rankings: [
        {
          appId: 'app_1',
          keywordId: 'kw_1',
          date: new Date('2026-07-29T00:00:00.000Z'),
          position: 1,
        },
        {
          appId: 'app_1',
          keywordId: 'kw_2',
          date: new Date('2026-07-29T00:00:00.000Z'),
          position: null,
        },
      ],
    });

    const context = await loaderFor(prisma, [
      keyword('kw_1', 'us'),
      keyword('kw_2', 'de'),
    ]).load(budget, NOW);

    expect(context.apps[0].visibilityByCountry.get('us')).toEqual([
      { date: '2026-07-29', visibility: 100 },
    ]);
    expect(context.apps[0].visibilityByCountry.get('de')).toEqual([
      { date: '2026-07-29', visibility: 0 },
    ]);
  });

  it('reads each search day of a keyword as one row, never one per listed app', async () => {
    const prisma = buildPrisma({
      serpDays: [
        {
          keywordId: 'kw_1',
          day: '2026-07-28',
          positions: [1],
          apps: ['9'],
          titles: ['Nine'],
        },
        {
          keywordId: 'kw_1',
          day: '2026-07-29',
          positions: [1, 3],
          apps: ['9', '8'],
          titles: ['Nine', 'Eight'],
        },
      ],
    });

    const context = await loaderFor(prisma, [keyword('kw_1', 'us')]).load(
      budget,
      NOW,
    );
    const days = context.apps[0].serpDaysByKeyword.get('kw_1');

    expect(days).toEqual([
      {
        date: '2026-07-28',
        entries: [{ position: 1, storeAppId: '9', title: 'Nine' }],
      },
      {
        date: '2026-07-29',
        entries: [
          { position: 1, storeAppId: '9', title: 'Nine' },
          { position: 3, storeAppId: '8', title: 'Eight' },
        ],
      },
    ]);
  });

  it('reads the newest audit snapshot and labels its factors', async () => {
    const context = await loaderFor(
      buildPrisma({ auditScores: [AUDIT_ROW] }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].audit).toMatchObject({
      date: '2026-07-29',
      overall: 61,
      coveredWeight: 85,
      totalWeight: 100,
    });
    expect(context.apps[0].audit?.factors).toEqual([
      {
        id: 'screenshots',
        label: 'Screenshots',
        weight: 15,
        score: 3,
        confidence: 1,
        checks: [],
      },
      {
        id: 'title',
        label: 'Title',
        weight: 20,
        score: null,
        confidence: 1,
        checks: [],
      },
    ]);
  });

  it('reads confidence and keeps only well formed stored checks', async () => {
    const context = await loaderFor(
      buildPrisma({
        auditScores: [
          {
            ...AUDIT_ROW,
            factors: [
              {
                id: 'screenshots',
                score: 3,
                weight: 15,
                confidence: 0.6,
                checks: [
                  {
                    id: 'screenshots-count',
                    label: 'Screenshot count',
                    status: 'fail',
                    score: 2,
                  },
                  {
                    id: 'screenshots-captions',
                    label: 'Screenshot captions',
                    status: 'unanswered',
                    score: null,
                  },
                  { id: 'broken', label: 'Broken', status: 'maybe', score: 1 },
                  { id: 'no-label', status: 'fail', score: 0 },
                  'not a check',
                ],
              },
            ],
          } as unknown as typeof AUDIT_ROW,
        ],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].audit?.factors).toEqual([
      {
        id: 'screenshots',
        label: 'Screenshots',
        weight: 15,
        score: 3,
        confidence: 0.6,
        checks: [
          {
            id: 'screenshots-count',
            label: 'Screenshot count',
            status: 'fail',
            score: 2,
          },
          {
            id: 'screenshots-captions',
            label: 'Screenshot captions',
            status: 'unanswered',
            score: null,
          },
        ],
      },
    ]);
  });

  it('treats a stored factor with malformed checks or confidence as legacy', async () => {
    const context = await loaderFor(
      buildPrisma({
        auditScores: [
          {
            ...AUDIT_ROW,
            factors: [
              {
                id: 'screenshots',
                score: 3,
                weight: 15,
                confidence: 'high',
                checks: 'none',
              },
            ],
          } as unknown as typeof AUDIT_ROW,
        ],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].audit?.factors).toEqual([
      {
        id: 'screenshots',
        label: 'Screenshots',
        weight: 15,
        score: 3,
        confidence: 1,
        checks: [],
      },
    ]);
  });

  it('reports no audit for an object shaped legacy factors row', async () => {
    const context = await loaderFor(
      buildPrisma({
        auditScores: [{ ...AUDIT_ROW, factors: { title: 8 } as unknown as [] }],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].audit).toBeNull();
  });

  it('reports no audit when the stored factors are unusable', async () => {
    const context = await loaderFor(
      buildPrisma({
        auditScores: [{ ...AUDIT_ROW, factors: 'broken' as unknown as [] }],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].audit).toBeNull();
  });

  it('reads the change events of every market and keeps the market of each', async () => {
    const context = await loaderFor(
      buildPrisma({
        changeEvents: [
          { appId: 'app_1', field: 'title', country: null, capturedAt: NOW },
          { appId: 'app_1', field: 'subtitle', country: 'de', capturedAt: NOW },
        ],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].changeEvents).toEqual([
      { field: 'title', country: 'us', capturedAt: NOW },
      { field: 'subtitle', country: 'de', capturedAt: NOW },
    ]);
  });

  it('reads market events through one scoped query', async () => {
    const prisma = buildPrisma();
    await loaderFor(prisma, [keyword('kw_1', 'us')]).load(budget, NOW);
    const rankingArgs = prisma.keywordRanking.findMany.mock
      .calls[0][0] as unknown as { where: { date: { gte: Date } } };

    expect(prisma.changeEvent.findMany.mock.calls[0]).toEqual([
      expect.objectContaining({
        where: {
          appId: { in: ['app_1'] },
          localization: null,
          capturedAt: { gte: rankingArgs.where.date.gte },
        },
        select: { appId: true, field: true, country: true, capturedAt: true },
      }),
    ]);
  });

  it('drops change events whose field is not a known change field', async () => {
    const context = await loaderFor(
      buildPrisma({
        changeEvents: [
          { appId: 'app_1', field: 'title', capturedAt: NOW },
          { appId: 'app_1', field: 'mystery', capturedAt: NOW },
        ],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].changeEvents).toEqual([
      { field: 'title', country: 'us', capturedAt: NOW },
    ]);
  });

  it('reads the keyword field saves a release in the window may carry', async () => {
    const savedAt = new Date(NOW.getTime() - 40 * DAY_MS);
    const prisma = buildPrisma({
      apps: [{ ...APP, defaultLocalization: 'es-MX' }],
      keywordFields: [
        { appId: 'app_1', localization: 'en-US', updatedAt: savedAt },
      ],
    });

    const context = await loaderFor(prisma, []).load(budget, NOW);

    expect(prisma.keywordField.findMany).toHaveBeenCalledWith({
      where: {
        appId: { in: ['app_1'] },
        updatedAt: {
          gte: new Date(
            NOW.getTime() -
              (CONTEXT_WINDOW_DAYS + KEYWORD_FIELD_RELEASE_DAYS) * DAY_MS,
          ),
        },
      },
      select: { appId: true, localization: true, updatedAt: true },
    });
    const appArgs = prisma.app.findMany.mock.calls[0][0] as unknown as {
      select: Record<string, unknown>;
    };
    expect(appArgs.select.defaultLocalization).toBe(true);
    expect(context.apps[0].defaultLocalization).toBe('es-MX');
    expect(context.apps[0].keywordFieldSaves).toEqual([
      { localization: 'en-US', savedAt },
    ]);
  });

  it('reads the localizations recorded for each app', async () => {
    const prisma = buildPrisma({
      apps: [
        {
          ...APP,
          appLocalizations: [{ localization: 'en-US' }, { localization: 'de' }],
        },
      ],
    });

    const context = await loaderFor(prisma, []).load(budget, NOW);

    const appArgs = prisma.app.findMany.mock.calls[0][0] as unknown as {
      select: Record<string, unknown>;
    };
    expect(appArgs.select.appLocalizations).toEqual({
      select: { localization: true },
    });
    expect(context.apps[0].recordedLocalizations).toEqual(
      new Set(['en-US', 'de']),
    );
  });

  it('anchors each app on its held rows of the anchored rules', async () => {
    const context = await loaderFor(
      buildPrisma({
        heldActions: [
          {
            appId: 'app_1',
            fingerprint: 'fp_open',
            rule: 'rank.investigate_unexplained_drop',
            evidence: { since: '2026-07-10', visibilityBefore: 63.1 },
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_verified',
            rule: 'conversion.investigate_drop',
            status: 'DONE',
            verifiedAt: NOW,
          },
          {
            appId: 'app_1',
            fingerprint: 'fp_resolved',
            rule: 'reviews.investigate_rating_decline',
            status: 'RESOLVED',
          },
        ],
      }),
      [],
    ).load(budget, NOW);

    expect([...context.apps[0].anchors.entries()]).toEqual([
      [
        'fp_open',
        {
          since: '2026-07-10',
          evidence: { since: '2026-07-10', visibilityBefore: 63.1 },
        },
      ],
    ]);
  });

  it('reads the latest and previous distinct versions from snapshots', async () => {
    const context = await loaderFor(
      buildPrisma({
        snapshots: [
          { appId: 'app_1', version: '4.2.0', capturedAt: NOW },
          { appId: 'app_1', version: '4.2.0', capturedAt: NOW },
          { appId: 'app_1', version: '4.1.0', capturedAt: NOW },
        ],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].latestVersion).toBe('4.2.0');
    expect(context.apps[0].previousVersion).toBe('4.1.0');
  });

  it('lists the releases of the window, newest first', async () => {
    const context = await loaderFor(
      buildPrisma({
        snapshots: [
          {
            appId: 'app_1',
            version: '4.2.0',
            capturedAt: NOW,
            storeUpdatedAt: null,
          },
          {
            appId: 'app_1',
            version: '4.2.0',
            capturedAt: new Date('2026-07-20T03:00:00.000Z'),
            storeUpdatedAt: null,
          },
          {
            appId: 'app_1',
            version: '4.1.0',
            capturedAt: new Date('2026-07-10T03:00:00.000Z'),
            storeUpdatedAt: new Date('2026-07-08T00:00:00.000Z'),
          },
        ],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].releases).toEqual([
      { version: '4.2.0', releasedAt: new Date('2026-07-20T03:00:00.000Z') },
      { version: '4.1.0', releasedAt: new Date('2026-07-08T00:00:00.000Z') },
    ]);
  });

  it('reads the ratings of the other markets over the recent rating decline days', async () => {
    const capturedAt = new Date('2026-07-20T03:00:00.000Z');
    const prisma = buildPrisma({
      marketSnapshots: [
        {
          appId: 'app_1',
          country: 'de',
          capturedAt,
          ratingAvg: 4.4,
          ratingCount: 310,
        },
      ],
    });

    const context = await loaderFor(prisma, []).load(budget, NOW);

    expect(prisma.appSnapshot.findMany).toHaveBeenCalledWith({
      where: {
        appId: { in: ['app_1'] },
        country: { not: null },
        localization: null,
        capturedAt: {
          gte: new Date(NOW.getTime() - RATING_DECLINE_RECENT_DAYS * DAY_MS),
        },
      },
      select: {
        appId: true,
        country: true,
        capturedAt: true,
        ratingAvg: true,
        ratingCount: true,
      },
    });
    expect(context.apps[0].marketRatings).toEqual([
      { country: 'de', capturedAt, ratingAvg: 4.4, ratingCount: 310 },
    ]);
  });

  it('reports no previous version for a first release', async () => {
    const context = await loaderFor(
      buildPrisma({
        snapshots: [{ appId: 'app_1', version: '1.0.0', capturedAt: NOW }],
      }),
      [],
    ).load(budget, NOW);

    expect(context.apps[0].latestVersion).toBe('1.0.0');
    expect(context.apps[0].previousVersion).toBeNull();
  });

  it('skips the SERP query entirely when nothing is tracked', async () => {
    const prisma = buildPrisma();

    await loaderFor(prisma, []).load(budget, NOW);

    expect(snapshotDayReads(prisma)).toEqual([]);
  });

  it('skips an app whose derived data vanished mid-run instead of failing', async () => {
    const prisma = buildPrisma({
      apps: [APP, { ...APP, id: 'app_2', storeAppId: '2000' }],
    });
    const loader = new ActionContextLoader(
      prisma as unknown as PrismaService,
      {
        get: jest.fn((key: keyof Env) =>
          key === 'ALERT_REVIEW_SCORE_MAX' ? 2 : 5,
        ),
      } as unknown as ConfigService<Env, true>,
      {
        listTracked: jest.fn((appId: string) =>
          appId === 'app_2'
            ? Promise.reject(new Error(`App ${appId} not found`))
            : Promise.resolve([keyword('kw_1', 'us')]),
        ),
      } as unknown as KeywordsService,
      {
        listingsOf: jest.fn(),
        auditForActions: jest.fn(() =>
          Promise.resolve({
            coverage: [],
            fields: [],
            appId: 'app_1',
            placements: new Map(),
          }),
        ),
      } as unknown as MetadataService,
      workspaceScope,
      noFunnels,
    );

    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const context = await loader.load(budget, NOW);

    expect(context.apps.map((app) => app.id)).toEqual(['app_1']);
    expect(logged).toHaveBeenCalledWith(
      'skipping app app_2 in this action run',
      expect.objectContaining({ message: 'App app_2 not found' }),
    );
    logged.mockRestore();
  });

  it('opens the reads before the apps in four rounds', async () => {
    const prisma = buildPrisma();
    const waiting = gate(prisma);

    const rounds = await roundsOf(loaderFor(prisma).load(budget, NOW), waiting);

    expect(rounds.slice(0, 5)).toEqual([1, 3, 3, 7, 4]);
  });

  it('derives one app at a time', async () => {
    const prisma = buildPrisma({
      apps: [APP, { ...APP, id: 'app_2', storeAppId: '2000' }],
    });
    let finishFirst: (rows: TrackedKeywordItem[]) => void = () => undefined;
    const listTracked = jest.fn((appId: string) =>
      appId === 'app_1'
        ? new Promise<TrackedKeywordItem[]>((resolve) => {
            finishFirst = resolve;
          })
        : Promise.resolve([keyword('kw_2', 'us')]),
    );
    const loader = new ActionContextLoader(
      prisma as unknown as PrismaService,
      {
        get: jest.fn((key: keyof Env) =>
          key === 'ALERT_REVIEW_SCORE_MAX' ? 2 : 5,
        ),
      } as unknown as ConfigService<Env, true>,
      { listTracked } as unknown as KeywordsService,
      {
        listingsOf: jest.fn(),
        auditForActions: jest.fn(() =>
          Promise.resolve({
            coverage: [],
            fields: [],
            appId: 'app_1',
            placements: new Map(),
          }),
        ),
      } as unknown as MetadataService,
      workspaceScope,
      noFunnels,
    );

    const run = loader.load(budget, NOW);
    while (listTracked.mock.calls.length === 0) await settle();
    await settle();

    expect(listTracked.mock.calls.map(([appId]) => appId)).toEqual(['app_1']);

    finishFirst([keyword('kw_1', 'us')]);
    const context = await run;

    expect(listTracked.mock.calls.map(([appId]) => appId)).toEqual([
      'app_1',
      'app_2',
    ]);
    expect(context.apps.map((app) => app.id)).toEqual(['app_1', 'app_2']);
  });

  it('returns an empty workspace when every app vanished mid-run', async () => {
    const prisma = buildPrisma();
    const loader = new ActionContextLoader(
      prisma as unknown as PrismaService,
      {
        get: jest.fn(() => 2),
      } as unknown as ConfigService<Env, true>,
      {
        listTracked: jest.fn(() => Promise.reject(new Error('App not found'))),
      } as unknown as KeywordsService,
      {
        listingsOf: jest.fn(),
        auditForActions: jest.fn(() =>
          Promise.resolve({
            coverage: [],
            fields: [],
            appId: 'app_1',
            placements: new Map(),
          }),
        ),
      } as unknown as MetadataService,
      workspaceScope,
      noFunnels,
    );

    const context = await loader.load(budget, NOW);

    expect(context.apps).toEqual([]);
    expect(snapshotDayReads(prisma)).toEqual([]);
  });

  it('attaches the funnel of each connected app and an empty one otherwise', async () => {
    const prisma = buildPrisma({
      apps: [APP, { ...APP, id: 'app_2', storeAppId: '2000' }],
    });
    const funnel = {
      completeThrough: '2026-07-27',
      days: [
        { date: '2026-07-27', pageViews: 10, gets: 2, uniqueImpressions: 50 },
      ],
      pages: [],
    };
    const forApps = jest.fn(() =>
      Promise.resolve(new Map([['app_1', funnel]])),
    );

    const context = await loaderFor(prisma, [], {
      forApps,
    } as unknown as ActionFunnelReader).load(budget, NOW);

    expect(forApps).toHaveBeenCalledWith(
      [
        expect.objectContaining({ id: 'app_1', country: 'us' }),
        expect.objectContaining({ id: 'app_2' }),
      ],
      NOW,
      35,
    );
    expect(context.apps[0].funnel).toBe(funnel);
    expect(context.apps[1].funnel).toMatchObject({ days: [], pages: [] });
  });
});
