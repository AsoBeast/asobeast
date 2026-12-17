import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ACTION_FORMULA_VERSION,
  ActionRule,
  KeywordDefendEvidence,
  MetadataField,
  MetadataFixLintEvidence,
} from '@asobeast/shared';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActionContext,
  ActionContextApp,
  ActionContextLoader,
} from './action-context';
import { ActionEventInput, ActionEventRecorder } from './action-events';
import {
  actionContext,
  dailyBudget,
  contextApp,
  keywordRows,
  rankedMarkets,
  rankedSeries,
  ruleSampleContext,
  trackedKeyword,
  detectedAction,
  marketEntry,
} from './rules/rule-context.fixture';
import { actionFingerprint } from './action-fingerprint';
import { detectKeywordDefend } from './rules/keyword-defend';
import { detectMarketImproveCountry } from './rules/market-improve-country';
import { detectRankInvestigateUnexplainedDrop } from './rules/rank-investigate-unexplained-drop';
import { detectKeywordPrune } from './rules/keyword-prune';
import { detectReviewsInvestigateRatingDecline } from './rules/reviews-investigate-rating-decline';
import { detectListingShipUpdate } from './rules/listing-ship-update';
import { ACTION_REOPEN_AFTER_DAYS } from './action-lifecycle';
import { DEFEND_WINDOW_DAYS } from './rules/keyword-defend';
import { OVERTAKE_WINDOW_DAYS } from './rules/competitor-investigate-overtake';
import { REGRESSION_WINDOW_DAYS } from './rules/rank-investigate-drop';
import { dateDaysAgo } from './rules/window';
import { ActionDetector, DetectedAction } from './action-rule';
import { ActionsGenerator } from './actions.generator';

const mockDetectors: ActionDetector[] = [];

jest.mock('./action-rule', () => ({
  get ACTION_DETECTORS() {
    return mockDetectors;
  },
}));

const NOW = new Date('2026-07-30T03:00:00.000Z');
const DAY_MS = 86_400_000;

const budget = dailyBudget();

const appContext = (): ActionContext =>
  actionContext([contextApp()], { workspaceId: 'ws_default' });

const useDetectors = (
  entries: Array<{
    rule: ActionRule;
    detect: (context: ActionContext) => DetectedAction[];
  }>,
): void => {
  mockDetectors.splice(0, mockDetectors.length, ...entries);
};

interface Row {
  id: string;
  fingerprint: string;
  rule: string;
  appId: string;
  country: string;
  status: string;
  priority: string;
  impact: number;
  lastSeenAt: Date;
  closedAt: Date | null;
  verifiedAt: Date | null;
  snoozedUntil: Date | null;
  reopenCount: number;
  keywordId: string | null;
  resolvedAt: Date | null;
  missedSince: Date | null;
  evidence?: unknown;
  aiExplanation?: string | null;
  aiModel?: string | null;
  aiGeneratedAt?: Date | null;
}

type CreatedRow = {
  fingerprint: string;
  keywordId: string | null;
  appId: string;
};

interface SnoozedRow {
  id: string;
  workspaceId: string;
  appId: string;
  priority: string;
  impact: number;
  snoozedUntil: Date;
}

const buildPrisma = (
  rows: Row[] = [],
  changedIds: string[] = [],
  failingAppIds: string[] = [],
  takenFingerprints: string[] = [],
) => {
  const snoozedRows: SnoozedRow[] = [];
  const evidenceRows: Array<{ fingerprint: string; evidence: unknown }> = [];
  const created: Array<Record<string, unknown>> = [];
  const events: ActionEventInput[] = [];
  const updated: Array<{
    where: { id: string };
    data: Record<string, unknown>;
  }> = [];

  const actionItem = {
    findMany: jest.fn(
      (args: {
        select?: Record<string, boolean>;
        where?: Record<string, unknown>;
      }) => {
        if (args.where?.snoozedUntil) {
          return Promise.resolve(snoozedRows);
        }
        if (args.select?.firstSeenAt) {
          return Promise.resolve([
            ...created.map((row, index) => ({
              id: `created_${index}`,
              fingerprint: row.fingerprint as string,
              firstSeenAt: NOW,
            })),
            ...rows.map((row) => ({
              id: row.id,
              fingerprint: row.fingerprint,
              firstSeenAt: NOW,
            })),
          ]);
        }
        if (args.select?.evidence) {
          const ids = (args.where?.id as { in: string[] }).in;
          return Promise.resolve([
            ...rows
              .filter((row) => ids.includes(row.id))
              .map(({ fingerprint, evidence }) => ({ fingerprint, evidence })),
            ...evidenceRows,
          ]);
        }
        return Promise.resolve(rows);
      },
    ),
    createManyAndReturn: jest.fn(
      (args: { data: Array<Record<string, unknown>> }) => {
        const [row] = args.data;
        if (failingAppIds.includes(row.appId as string)) {
          return Promise.reject(new Error('duplicate fingerprint'));
        }
        if (takenFingerprints.includes(row.fingerprint as string)) {
          return Promise.resolve([]);
        }
        created.push(row);
        return Promise.resolve([{ id: `created-${created.length - 1}` }]);
      },
    ),
    updateMany: jest.fn(
      (args: { where: { id: string }; data: Record<string, unknown> }) => {
        if (changedIds.includes(args.where.id)) {
          return Promise.resolve({ count: 0 });
        }
        updated.push(args);
        return Promise.resolve({ count: 1 });
      },
    ),
  };

  const $queryRaw = jest.fn<
    Promise<unknown[]>,
    [TemplateStringsArray, ...unknown[]]
  >(() => Promise.resolve([]));

  const actionEvent = {
    createMany: jest.fn((args: { data: ActionEventInput[] }) => {
      events.push(...args.data);
      return Promise.resolve({ count: args.data.length });
    }),
  };

  return {
    snoozedRows,
    evidenceRows,
    created: created as unknown as CreatedRow[],
    updated,
    events,
    actionItem,
    $queryRaw,
    withTransaction: jest.fn(
      (
        run: (tx: {
          $queryRaw: typeof $queryRaw;
          actionItem: typeof actionItem;
          actionEvent: typeof actionEvent;
        }) => Promise<unknown>,
      ) => run({ $queryRaw, actionItem, actionEvent }),
    ),
  };
};

const buildConfig = (cap: number): ConfigService<Env, true> =>
  ({ get: jest.fn(() => cap) }) as unknown as ConfigService<Env, true>;

const generatorFor = (
  context: ActionContext,
  prisma: ReturnType<typeof buildPrisma>,
  cap = 20,
): ActionsGenerator =>
  new ActionsGenerator(
    prisma as unknown as PrismaService,
    buildConfig(cap),
    {
      load: jest.fn(() => Promise.resolve(context)),
    } as unknown as ActionContextLoader,
    new ActionEventRecorder(),
  );

const fingerprintOf = async (): Promise<string> => {
  const prisma = buildPrisma();
  await generatorFor(appContext(), prisma).generateForWorkspace(budget, NOW);
  return prisma.created[0].fingerprint;
};

const storedRow = (fingerprint: string, overrides: Partial<Row>): Row[] => [
  {
    id: 'act_1',
    fingerprint,
    rule: 'keyword.add_uncovered',
    appId: 'app_1',
    country: 'us',
    status: 'OPEN',
    priority: 'high',
    impact: 70,
    lastSeenAt: NOW,
    closedAt: null,
    verifiedAt: null,
    snoozedUntil: null,
    reopenCount: 0,
    keywordId: null,
    resolvedAt: null,
    missedSince: null,
    evidence: {},
    ...overrides,
  },
];

const CLEARED_EXPLANATION = {
  aiExplanation: null,
  aiModel: null,
  aiGeneratedAt: null,
};

const EXPLAINED = {
  aiExplanation: 'Add it.',
  aiModel: 'gpt-x',
  aiGeneratedAt: NOW,
};

const MISSED_YESTERDAY = new Date(NOW.getTime() - DAY_MS);
const daysBeforeNow = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

describe('ActionsGenerator', () => {
  beforeEach(() => {
    useDetectors([
      {
        rule: 'keyword.add_uncovered',
        detect: () => [detectedAction('keyword.add_uncovered')],
      },
    ]);
  });

  it('does nothing on an empty workspace', async () => {
    useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
    const prisma = buildPrisma();

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result).toMatchObject({
      opened: 0,
      refreshed: 0,
      reopened: 0,
      resolved: 0,
      suppressedByCap: 0,
      openedActions: [],
    });
    expect(prisma.withTransaction).not.toHaveBeenCalled();
  });

  it('creates a stored action with its category, version and priority', async () => {
    const prisma = buildPrisma();

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result.opened).toBe(1);
    expect(prisma.created[0]).toMatchObject({
      appId: 'app_1',
      rule: 'keyword.add_uncovered',
      category: 'metadata',
      status: 'OPEN',
      priority: 'critical',
      impact: 80,
      formulaVersion: ACTION_FORMULA_VERSION,
      firstSeenAt: NOW,
      lastSeenAt: NOW,
    });
    expect(result.openedActions).toEqual([
      expect.objectContaining({
        rule: 'keyword.add_uncovered',
        priority: 'critical',
        impact: 80,
        reopened: false,
      }),
    ]);
  });

  it('is idempotent: a second run on unchanged data opens nothing', async () => {
    const fingerprint = await fingerprintOf();
    const prisma = buildPrisma(storedRow(fingerprint, {}));

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result).toMatchObject({
      opened: 0,
      refreshed: 1,
      reopened: 0,
      resolved: 0,
    });
    expect(prisma.created).toHaveLength(0);
    expect(prisma.updated[0].data).not.toHaveProperty('firstSeenAt');
  });

  it('resolves an open row its rule stopped producing', async () => {
    useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
    const prisma = buildPrisma(
      storedRow('abc', {
        lastSeenAt: new Date(NOW.getTime() - DAY_MS),
        missedSince: MISSED_YESTERDAY,
      }),
    );

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result.resolved).toBe(1);
    expect(prisma.updated[0].data).toMatchObject({
      status: 'RESOLVED',
      resolvedAt: NOW,
      snoozedUntil: null,
    });
  });

  it('leaves the rows of an app the run could not load untouched', async () => {
    useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
    const prisma = buildPrisma(
      storedRow('abc', {
        appId: 'app_skipped',
        status: 'SNOOZED',
        snoozedUntil: new Date(NOW.getTime() + DAY_MS),
      }),
    );

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result.resolved).toBe(0);
    expect(prisma.updated).toHaveLength(0);
    expect(prisma.events).toHaveLength(0);
  });

  it('leaves rows untouched when their detector crashed', async () => {
    useDetectors([
      {
        rule: 'keyword.add_uncovered',
        detect: () => {
          throw new Error('boom');
        },
      },
      { rule: 'keyword.defend', detect: () => [] },
    ]);
    const prisma = buildPrisma([
      ...storedRow('abc', { lastSeenAt: new Date(NOW.getTime() - DAY_MS) }),
      {
        id: 'act_2',
        fingerprint: 'def',
        rule: 'keyword.defend',
        appId: 'app_1',
        country: 'us',
        status: 'OPEN',
        priority: 'high',
        impact: 70,
        lastSeenAt: new Date(NOW.getTime() - DAY_MS),
        closedAt: null,
        verifiedAt: null,
        snoozedUntil: null,
        reopenCount: 0,
        keywordId: null,
        resolvedAt: null,
        missedSince: MISSED_YESTERDAY,
      },
    ]);

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result.resolved).toBe(1);
    expect(prisma.updated.map((write) => write.where.id)).toEqual(['act_2']);
  });

  it('caps only new rows per app and reports the suppression count', async () => {
    useDetectors([
      {
        rule: 'keyword.add_uncovered',
        detect: () =>
          Array.from({ length: 5 }, (_, index) =>
            detectedAction('keyword.add_uncovered', {
              keywordId: `kw_${index}`,
              terms: {
                reach: 1 - index / 10,
                severity: 0.5,
                confidence: 0.5,
              },
            }),
          ),
      },
    ]);
    const prisma = buildPrisma();

    const result = await generatorFor(
      appContext(),
      prisma,
      2,
    ).generateForWorkspace(budget, NOW);

    expect(result.opened).toBe(2);
    expect(result.suppressedByCap).toBe(3);
    expect(
      (prisma.created as unknown as Array<{ keywordId: string }>).map(
        (row) => row.keywordId,
      ),
    ).toEqual(['kw_0', 'kw_1']);
  });

  it('always refreshes existing open rows even past the cap', async () => {
    useDetectors([
      {
        rule: 'keyword.add_uncovered',
        detect: () =>
          Array.from({ length: 3 }, (_, index) =>
            detectedAction('keyword.add_uncovered', {
              keywordId: `kw_${index}`,
            }),
          ),
      },
    ]);
    const probe = buildPrisma();
    await generatorFor(appContext(), probe, 3).generateForWorkspace(
      budget,
      NOW,
    );

    const prisma = buildPrisma(
      probe.created.map((row, index) => ({
        id: `act_${index}`,
        fingerprint: row.fingerprint,
        rule: 'keyword.add_uncovered',
        appId: 'app_1',
        country: 'us',
        status: 'OPEN',
        priority: 'high',
        impact: 70,
        lastSeenAt: NOW,
        closedAt: null,
        verifiedAt: null,
        snoozedUntil: null,
        reopenCount: 0,
        keywordId: null,
        resolvedAt: null,
        missedSince: null,
      })),
    );

    const result = await generatorFor(
      appContext(),
      prisma,
      1,
    ).generateForWorkspace(budget, NOW);

    expect(result).toMatchObject({
      refreshed: 3,
      opened: 0,
      suppressedByCap: 0,
    });
  });

  it('touches a done row inside the reopen gap and reopens it beyond', async () => {
    const fingerprint = await fingerprintOf();
    const inside = buildPrisma(
      storedRow(fingerprint, {
        status: 'DONE',
        lastSeenAt: new Date(NOW.getTime() - DAY_MS),
        closedAt: new Date(
          NOW.getTime() - (ACTION_REOPEN_AFTER_DAYS - 1) * DAY_MS,
        ),
      }),
    );
    const outside = buildPrisma(
      storedRow(fingerprint, {
        status: 'DONE',
        lastSeenAt: new Date(NOW.getTime() - DAY_MS),
        closedAt: new Date(NOW.getTime() - ACTION_REOPEN_AFTER_DAYS * DAY_MS),
      }),
    );

    const touched = await generatorFor(
      appContext(),
      inside,
    ).generateForWorkspace(budget, NOW);
    const reopened = await generatorFor(
      appContext(),
      outside,
    ).generateForWorkspace(budget, NOW);

    expect(touched).toMatchObject({ touched: 1, reopened: 0, opened: 0 });
    expect(inside.updated[0].data).toEqual({ lastSeenAt: NOW });
    expect(reopened).toMatchObject({ reopened: 1, touched: 0 });
    expect(outside.updated[0].data).toMatchObject({
      status: 'OPEN',
      reopenCount: 1,
      closedAt: null,
      resolvedAt: null,
    });
  });

  it('reopens a done row closed fourteen days ago that was touched yesterday', async () => {
    const fingerprint = await fingerprintOf();
    const prisma = buildPrisma(
      storedRow(fingerprint, {
        status: 'DONE',
        lastSeenAt: new Date(NOW.getTime() - DAY_MS),
        closedAt: new Date(NOW.getTime() - ACTION_REOPEN_AFTER_DAYS * DAY_MS),
      }),
    );

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result).toMatchObject({ reopened: 1, touched: 0 });
    expect(prisma.updated[0].data).toMatchObject({ status: 'OPEN' });
  });

  describe('reopening drops the previous episode ai summary', () => {
    const cleared = CLEARED_EXPLANATION;

    it('clears the ai fields when a resolved row reopens', async () => {
      const fingerprint = await fingerprintOf();
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'RESOLVED',
          lastSeenAt: MISSED_YESTERDAY,
          resolvedAt: daysBeforeNow(3),
        }),
      );

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.updated[0].data).toMatchObject({
        status: 'OPEN',
        ...cleared,
      });
    });

    it('clears the ai fields when a done row reopens', async () => {
      const fingerprint = await fingerprintOf();
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'DONE',
          closedAt: new Date(NOW.getTime() - ACTION_REOPEN_AFTER_DAYS * DAY_MS),
        }),
      );

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.updated[0].data).toMatchObject({
        status: 'OPEN',
        ...cleared,
      });
    });
  });

  it('never reopens a dismissed row, however long it keeps firing', async () => {
    const fingerprint = await fingerprintOf();
    const prisma = buildPrisma(
      storedRow(fingerprint, {
        status: 'DISMISSED',
        lastSeenAt: new Date(NOW.getTime() - 365 * DAY_MS),
      }),
    );

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result).toMatchObject({ touched: 1, reopened: 0, opened: 0 });
    expect(prisma.updated[0].data).toEqual({ lastSeenAt: NOW });
  });

  it('wakes a snoozed row whose wake date has passed', async () => {
    const fingerprint = await fingerprintOf();
    const prisma = buildPrisma(
      storedRow(fingerprint, {
        status: 'SNOOZED',
        snoozedUntil: new Date(NOW.getTime() - DAY_MS),
      }),
    );

    await generatorFor(appContext(), prisma).generateForWorkspace(budget, NOW);

    expect(prisma.updated[0].data).toMatchObject({
      status: 'OPEN',
      snoozedUntil: null,
    });
  });

  it('keeps a still-snoozed row snoozed while refreshing its evidence', async () => {
    const fingerprint = await fingerprintOf();
    const prisma = buildPrisma(
      storedRow(fingerprint, {
        status: 'SNOOZED',
        snoozedUntil: new Date(NOW.getTime() + DAY_MS),
      }),
    );

    await generatorFor(appContext(), prisma).generateForWorkspace(budget, NOW);

    expect(prisma.updated[0].data).toMatchObject({
      status: 'SNOOZED',
      lastSeenAt: NOW,
    });
    expect(prisma.updated[0].data).not.toHaveProperty('snoozedUntil');
  });

  describe('lifecycle events', () => {
    it('records an opened event for a new action with its scored priority', async () => {
      const prisma = buildPrisma();

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.events).toEqual([
        {
          workspaceId: 'ws_default',
          actionId: 'created-0',
          appId: 'app_1',
          type: 'opened',
          actor: 'system',
          userId: null,
          status: 'OPEN',
          priority: 'critical',
          impact: 80,
          snoozedUntil: null,
          reason: null,
          occurredAt: NOW,
        },
      ]);
    });

    it('records a resolved event with the stored priority and impact', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma(
        storedRow('abc', { missedSince: MISSED_YESTERDAY }),
      );

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.events).toEqual([
        expect.objectContaining({
          actionId: 'act_1',
          type: 'resolved',
          status: 'RESOLVED',
          priority: 'high',
          impact: 70,
        }),
      ]);
    });

    it('records nothing for a refreshed or touched row', async () => {
      const fingerprint = await fingerprintOf();
      for (const status of ['OPEN', 'DONE', 'DISMISSED']) {
        const prisma = buildPrisma(storedRow(fingerprint, { status }));

        await generatorFor(appContext(), prisma).generateForWorkspace(
          budget,
          NOW,
        );

        expect(prisma.events).toEqual([]);
      }
    });

    it('records a woke event when an expired snooze opens again', async () => {
      const fingerprint = await fingerprintOf();
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'SNOOZED',
          snoozedUntil: new Date(NOW.getTime() - DAY_MS),
        }),
      );

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.events).toEqual([
        expect.objectContaining({ actionId: 'act_1', type: 'woke' }),
      ]);
    });

    it('records a reopened event when a resolved row fires again', async () => {
      const fingerprint = await fingerprintOf();
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'RESOLVED',
          lastSeenAt: MISSED_YESTERDAY,
          resolvedAt: daysBeforeNow(3),
        }),
      );

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.events).toEqual([
        expect.objectContaining({
          actionId: 'act_1',
          type: 'reopened',
          status: 'OPEN',
        }),
      ]);
    });

    it('records nothing for rows whose detector crashed', async () => {
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => {
            throw new Error('boom');
          },
        },
      ]);
      const prisma = buildPrisma(storedRow('abc', {}));

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.events).toEqual([]);
      expect(prisma.withTransaction).not.toHaveBeenCalled();
    });
  });

  describe('verification', () => {
    it('verifies a done row whose rule was evaluated and did not fire', async () => {
      useDetectors([{ rule: 'serp.hold_volatile', detect: () => [] }]);
      const prisma = buildPrisma(
        storedRow('abc', {
          rule: 'serp.hold_volatile',
          status: 'DONE',
          missedSince: MISSED_YESTERDAY,
        }),
      );

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result).toMatchObject({ verified: 1, resolved: 0 });
      expect(prisma.updated[0].data).toEqual({
        verifiedAt: NOW,
        missedSince: null,
      });
      expect(prisma.events).toEqual([
        expect.objectContaining({
          actionId: 'act_1',
          type: 'verified',
          status: 'DONE',
        }),
      ]);
    });

    it('leaves a done row untouched when its detector crashed', async () => {
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => {
            throw new Error('boom');
          },
        },
      ]);
      const prisma = buildPrisma(storedRow('abc', { status: 'DONE' }));

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.verified).toBe(0);
      expect(prisma.updated).toEqual([]);
    });

    it('reopens a verified row that fires again and clears its verification', async () => {
      const fingerprint = await fingerprintOf();
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'DONE',
          closedAt: new Date(NOW.getTime() - 5 * DAY_MS),
          verifiedAt: daysBeforeNow(3),
          lastSeenAt: MISSED_YESTERDAY,
        }),
      );

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.reopened).toBe(1);
      expect(prisma.updated[0].data).toMatchObject({
        status: 'OPEN',
        verifiedAt: null,
      });
      expect(prisma.events).toEqual([
        expect.objectContaining({ type: 'reopened' }),
      ]);
    });
  });

  describe('withheld detections', () => {
    const withheld = (): DetectedAction =>
      detectedAction('keyword.add_uncovered', { withheld: true });

    it('keeps an open row open when its subject is withheld', async () => {
      const fingerprint = await fingerprintOf();
      useDetectors([
        { rule: 'keyword.add_uncovered', detect: () => [withheld()] },
      ]);
      const prisma = buildPrisma(storedRow(fingerprint, {}));

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result).toMatchObject({ resolved: 0, refreshed: 0 });
      expect(prisma.updated).toEqual([]);
    });

    it('does not verify a done row whose subject is withheld', async () => {
      const fingerprint = await fingerprintOf();
      useDetectors([
        { rule: 'keyword.add_uncovered', detect: () => [withheld()] },
      ]);
      const prisma = buildPrisma(storedRow(fingerprint, { status: 'DONE' }));

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.verified).toBe(0);
      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { lastSeenAt: NOW },
      ]);
    });

    const heldFor = (reason: Record<string, unknown>): DetectedAction => {
      const base = withheld();
      return {
        ...base,
        evidence: { ...base.evidence, ...reason },
      };
    };

    it.each([
      ['OPEN', { blockedBy: ['policy-term'] }],
      ['SNOOZED', { heldBy: 'serp.hold_volatile' }],
      ['OPEN', { blockedBy: ['move-unreleased'] }],
      ['SNOOZED', { blockedBy: ['move-unreleased'] }],
    ])(
      'tells a %s row why its keyword waits, keeping its state and dropping its explanation',
      async (status, reason) => {
        const fingerprint = await fingerprintOf();
        const held = heldFor(reason);
        useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [held] }]);
        const prisma = buildPrisma(
          storedRow(fingerprint, {
            status,
            snoozedUntil:
              status === 'SNOOZED' ? new Date(NOW.getTime() + DAY_MS) : null,
          }),
        );

        const result = await generatorFor(
          appContext(),
          prisma,
        ).generateForWorkspace(budget, NOW);

        expect(result).toMatchObject({ resolved: 0, refreshed: 0, opened: 0 });
        expect(prisma.updated).toHaveLength(1);
        expect(prisma.updated[0].where).toMatchObject({ id: 'act_1', status });
        expect(prisma.updated[0].data).toEqual({
          evidence: held.evidence,
          ...CLEARED_EXPLANATION,
        });
        expect(prisma.events).toEqual([]);
      },
    );

    describe('the brand doubt of a held defend action', () => {
      type BrandDoubt = Pick<
        KeywordDefendEvidence,
        'competitorBrand' | 'possibleBrand'
      >;
      const stored: KeywordDefendEvidence = {
        rule: 'keyword.defend',
        yourPosition: 4,
        previousPosition: 2,
        windowDays: 7,
        observedDays: 6,
        entrants: [
          {
            storeAppId: 'rival',
            title: 'Rival',
            position: 3,
            appId: null,
            isCompetitor: false,
          },
        ],
        entrantsAtOrAbove: 1,
        volume: 40,
        volatility: null,
      };
      const unjudged: KeywordDefendEvidence = {
        ...stored,
        yourPosition: 5,
        observedDays: 1,
        entrants: [],
        entrantsAtOrAbove: 0,
      };
      const heldData = async (
        row: KeywordDefendEvidence,
        held: KeywordDefendEvidence,
        overrides: Partial<Row> = {},
      ) => {
        const detection = detectedAction('keyword.defend', {
          evidence: held,
          withheld: true,
        });
        const fingerprint = actionFingerprint(detection);
        useDetectors([{ rule: 'keyword.defend', detect: () => [detection] }]);
        const prisma = buildPrisma(
          storedRow(fingerprint, {
            ...EXPLAINED,
            rule: 'keyword.defend',
            keywordId: 'kw_1',
            evidence: row,
            ...overrides,
          }),
        );
        await generatorFor(appContext(), prisma).generateForWorkspace(
          budget,
          NOW,
        );
        return prisma.updated.map(({ data }) => data);
      };

      it.each<[string, BrandDoubt, BrandDoubt]>([
        ['ends the question', { possibleBrand: true }, {}],
        ['starts the question', {}, { possibleBrand: true }],
        [
          'names the competitor',
          { possibleBrand: true },
          { competitorBrand: true },
        ],
        ['clears the competitor', { competitorBrand: true }, {}],
      ])(
        '%s once the type of the keyword changes, keeping what was measured',
        async (_case, before, after) => {
          await expect(
            heldData({ ...stored, ...before }, { ...unjudged, ...after }),
          ).resolves.toEqual([{ evidence: { ...stored, ...after } }]);
        },
      );

      it('follows a snoozed action too', async () => {
        await expect(
          heldData({ ...stored, possibleBrand: true }, unjudged, {
            status: 'SNOOZED',
            snoozedUntil: new Date(NOW.getTime() + DAY_MS),
          }),
        ).resolves.toEqual([{ evidence: stored }]);
      });

      it('writes nothing while the doubt stays the same', async () => {
        const doubt: BrandDoubt = { possibleBrand: true };

        await expect(
          heldData({ ...stored, ...doubt }, { ...unjudged, ...doubt }),
        ).resolves.toEqual([]);
      });
    });

    describe('the stored explanation follows its evidence', () => {
      const run = async (
        stored: Partial<Row>,
        detected: DetectedAction,
      ): Promise<ReturnType<typeof buildPrisma>> => {
        const fingerprint = await fingerprintOf();
        useDetectors([
          { rule: 'keyword.add_uncovered', detect: () => [detected] },
        ]);
        const prisma = buildPrisma(
          storedRow(fingerprint, { ...EXPLAINED, ...stored }),
        );
        await generatorFor(appContext(), prisma).generateForWorkspace(
          budget,
          NOW,
        );
        return prisma;
      };
      const live = (): DetectedAction =>
        detectedAction('keyword.add_uncovered');

      it('clears the explanation when a live action starts to wait', async () => {
        const held = heldFor({ blockedBy: ['policy-term'] });

        const prisma = await run({}, held);

        expect(prisma.updated[0].data).toEqual({
          evidence: held.evidence,
          ...CLEARED_EXPLANATION,
        });
      });

      it('clears the explanation when the reason it waits changes', async () => {
        const held = heldFor({ blockedBy: ['repeats-title-word'] });

        const prisma = await run(
          { evidence: { blockedBy: ['policy-term'] } },
          held,
        );

        expect(prisma.updated[0].data).toEqual({
          evidence: held.evidence,
          ...CLEARED_EXPLANATION,
        });
      });

      it('keeps the explanation while the same reason holds', async () => {
        const held = heldFor({ blockedBy: ['policy-term'] });

        const prisma = await run(
          { evidence: { blockedBy: ['policy-term'] } },
          held,
        );

        expect(prisma.updated[0].data).toEqual({ evidence: held.evidence });
      });

      it('clears the explanation of a snoozed row whose wait began', async () => {
        const held = heldFor({ heldBy: 'serp.hold_volatile' });

        const prisma = await run(
          {
            status: 'SNOOZED',
            snoozedUntil: new Date(NOW.getTime() + DAY_MS),
          },
          held,
        );

        expect(prisma.updated[0].data).toEqual({
          evidence: held.evidence,
          ...CLEARED_EXPLANATION,
        });
      });

      it('clears the explanation when a waiting action turns live again', async () => {
        const prisma = await run(
          { evidence: { blockedBy: ['policy-term'] } },
          live(),
        );

        expect(prisma.updated[0].data).toMatchObject({
          status: 'OPEN',
          ...CLEARED_EXPLANATION,
        });
      });

      it('keeps the explanation across an ordinary refresh', async () => {
        const prisma = await run({}, live());

        expect(prisma.updated[0].data).not.toHaveProperty('aiExplanation');
        expect(prisma.updated[0].data).not.toHaveProperty('aiModel');
        expect(prisma.updated[0].data).not.toHaveProperty('aiGeneratedAt');
      });
    });

    it('keeps a done row unverified while its keyword waits', async () => {
      const fingerprint = await fingerprintOf();
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => [heldFor({ blockedBy: ['policy-term'] })],
        },
      ]);
      const prisma = buildPrisma(storedRow(fingerprint, { status: 'DONE' }));

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.verified).toBe(0);
      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { lastSeenAt: NOW },
      ]);
    });

    it('touches a dismissed row while its keyword waits', async () => {
      const fingerprint = await fingerprintOf();
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => [heldFor({ blockedBy: ['policy-term'] })],
        },
      ]);
      const prisma = buildPrisma(
        storedRow(fingerprint, { status: 'DISMISSED' }),
      );

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(prisma.updated).toHaveLength(1);
      expect(prisma.updated[0].data).toEqual({ lastSeenAt: NOW });
      expect(prisma.updated[0].where).toMatchObject({ status: 'DISMISSED' });
      expect(result.touched).toBe(1);
      expect(prisma.events).toEqual([]);
    });

    it('touches an unverified done row while its keyword waits', async () => {
      const fingerprint = await fingerprintOf();
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => [heldFor({ blockedBy: ['policy-term'] })],
        },
      ]);
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'DONE',
          verifiedAt: null,
          closedAt: new Date(NOW.getTime() - DAY_MS),
        }),
      );

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { lastSeenAt: NOW },
      ]);
      expect(result.verified).toBe(0);
    });

    it.each([
      [
        'a verified done row',
        { status: 'DONE', verifiedAt: new Date(NOW.getTime() - DAY_MS) },
      ],
      ['a resolved row', { status: 'RESOLVED' }],
    ])('leaves %s alone while its keyword waits', async (_name, overrides) => {
      const fingerprint = await fingerprintOf();
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => [heldFor({ blockedBy: ['policy-term'] })],
        },
      ]);
      const prisma = buildPrisma(storedRow(fingerprint, overrides));

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.updated).toEqual([]);
    });

    it('never creates or counts a withheld detection', async () => {
      useDetectors([
        { rule: 'keyword.add_uncovered', detect: () => [withheld()] },
      ]);
      const prisma = buildPrisma();

      const result = await generatorFor(
        appContext(),
        prisma,
        0,
      ).generateForWorkspace(budget, NOW);

      expect(result).toMatchObject({ opened: 0, suppressedByCap: 0 });
      expect(prisma.created).toEqual([]);
    });
  });

  describe('a listing the store no longer shows', () => {
    const lostContext = (
      overrides: Parameters<typeof contextApp>[0],
    ): ActionContext =>
      actionContext([contextApp(overrides)], { workspaceId: 'ws_default' });

    it('holds a prune detection of a delisted app instead of opening it', async () => {
      useDetectors([
        {
          rule: 'keyword.prune',
          detect: () => [detectedAction('keyword.prune')],
        },
      ]);
      const prisma = buildPrisma();

      const result = await generatorFor(
        lostContext({ delisted: true }),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.opened).toBe(0);
      expect(prisma.created).toEqual([]);
    });

    it('keeps an open defend action of an unlisted market when its rule stops firing', async () => {
      useDetectors([{ rule: 'keyword.defend', detect: () => [] }]);
      const prisma = buildPrisma(
        storedRow('abc', { rule: 'keyword.defend', country: 'de' }),
      );

      const result = await generatorFor(
        lostContext({ unlistedMarkets: new Set(['de']) }),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(0);
      expect(prisma.updated).toEqual([]);
    });

    describe('a lint problem that moved to a listed market', () => {
      const lintEvidence = (offendingText: string | null, chars = 40) => ({
        rule: 'metadata.fix_lint',
        field: 'subtitle',
        chars,
        limit: 30,
        issues: [
          { rule: 'policy-term', message: 'Policy term', offendingText },
        ],
      });
      const lintIn = (country: string, offendingText = 'free') =>
        detectedAction('metadata.fix_lint', {
          country,
          keywordId: null,
          discriminator: 'subtitle',
          evidence: lintEvidence(offendingText) as never,
        });
      const strandedRow = (offendingText = 'free') =>
        storedRow('stranded', {
          rule: 'metadata.fix_lint',
          country: 'au',
          missedSince: MISSED_YESTERDAY,
          evidence: lintEvidence(offendingText),
        });
      const run = (row: Row[], detection: DetectedAction) => {
        useDetectors([
          { rule: 'metadata.fix_lint', detect: () => [detection] },
        ]);
        return generatorFor(
          lostContext({ unlistedMarkets: new Set(['au']) }),
          buildPrisma(row),
        ).generateForWorkspace(budget, NOW);
      };

      it('resolves the action left in the unlisted market', async () => {
        const result = await run(strandedRow(), lintIn('gb'));

        expect(result.resolved).toBe(1);
        expect(result.opened).toBe(1);
      });

      it('resolves a snoozed action left in the unlisted market', async () => {
        const [row] = strandedRow();
        const result = await run(
          [
            {
              ...row,
              status: 'SNOOZED',
              snoozedUntil: new Date(NOW.getTime() + DAY_MS),
            },
          ],
          lintIn('gb'),
        );

        expect(result.resolved).toBe(1);
      });

      it('confirms nothing for a done action left in the unlisted market', async () => {
        const [row] = strandedRow();
        const result = await run([{ ...row, status: 'DONE' }], lintIn('gb'));

        expect(result.verified).toBe(0);
      });

      it('keeps every action held while only unlisted markets show the problem', async () => {
        const [row] = strandedRow();
        const nz = {
          ...row,
          id: 'act_nz',
          fingerprint: 'stranded_nz',
          country: 'nz',
        };
        useDetectors([
          {
            rule: 'metadata.fix_lint',
            detect: () => [{ ...lintIn('au'), withheld: true }],
          },
        ]);

        const result = await generatorFor(
          lostContext({ unlistedMarkets: new Set(['au', 'nz']) }),
          buildPrisma([nz]),
        ).generateForWorkspace(budget, NOW);

        expect(result.resolved).toBe(0);
      });

      it('keeps holding it while the listed market shows a text of another length', async () => {
        const [row] = strandedRow();
        const result = await run(
          [{ ...row, evidence: lintEvidence(null, 31) }],
          {
            ...lintIn('gb'),
            evidence: lintEvidence(null, 32) as never,
          },
        );

        expect(result.resolved).toBe(0);
      });

      it('keeps holding a problem without offending text, which only its text could match', async () => {
        const [row] = strandedRow();
        const result = await run(
          [{ ...row, evidence: lintEvidence(null, 31) }],
          {
            ...lintIn('gb'),
            evidence: lintEvidence(null, 31) as never,
          },
        );

        expect(result.resolved).toBe(0);
      });

      it('keeps holding it while the listed market shows another problem', async () => {
        const result = await run(strandedRow(), lintIn('gb', 'best'));

        expect(result.resolved).toBe(0);
      });
    });

    it('confirms nothing for a done action of a delisted app', async () => {
      useDetectors([
        { rule: 'rank.investigate_unexplained_drop', detect: () => [] },
      ]);
      const prisma = buildPrisma(
        storedRow('abc', {
          rule: 'rank.investigate_unexplained_drop',
          status: 'DONE',
        }),
      );

      const result = await generatorFor(
        lostContext({ delisted: true }),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.verified).toBe(0);
      expect(prisma.updated).toEqual([]);
    });

    const lintRow = (overrides: Partial<Row> = {}): Row[] =>
      storedRow('abc', {
        rule: 'metadata.fix_lint',
        missedSince: MISSED_YESTERDAY,
        ...overrides,
      });

    it('keeps an open lint action of a delisted app when its rule stops firing', async () => {
      useDetectors([{ rule: 'metadata.fix_lint', detect: () => [] }]);
      const prisma = buildPrisma(lintRow());

      const result = await generatorFor(
        lostContext({ delisted: true }),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(0);
      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { missedSince: null },
      ]);
    });

    it('holds a lint detection of an unlisted market instead of opening it', async () => {
      const lintIn = async (country: string) => {
        useDetectors([
          {
            rule: 'metadata.fix_lint',
            detect: () => [
              detectedAction('metadata.fix_lint', { country, keywordId: null }),
            ],
          },
        ]);
        const prisma = buildPrisma();
        const result = await generatorFor(
          lostContext({ unlistedMarkets: new Set(['de']) }),
          prisma,
        ).generateForWorkspace(budget, NOW);
        return { result, prisma };
      };

      const de = await lintIn('de');
      const us = await lintIn('us');

      expect(de.result.opened).toBe(0);
      expect(de.prisma.created).toEqual([]);
      expect(us.result.opened).toBe(1);
    });

    it('confirms nothing for a done lint action of a delisted app', async () => {
      useDetectors([{ rule: 'metadata.fix_lint', detect: () => [] }]);

      const result = await generatorFor(
        lostContext({ delisted: true }),
        buildPrisma(lintRow({ status: 'DONE' })),
      ).generateForWorkspace(budget, NOW);

      expect(result.verified).toBe(0);
    });

    it('still resolves a lint action of a listed app', async () => {
      useDetectors([{ rule: 'metadata.fix_lint', detect: () => [] }]);

      const result = await generatorFor(
        lostContext({}),
        buildPrisma(lintRow()),
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(1);
    });

    it('resolves an open defend action of a market the app is still listed in', async () => {
      useDetectors([{ rule: 'keyword.defend', detect: () => [] }]);
      const prisma = buildPrisma(
        storedRow('abc', {
          rule: 'keyword.defend',
          country: 'us',
          missedSince: MISSED_YESTERDAY,
        }),
      );

      const result = await generatorFor(
        lostContext({ unlistedMarkets: new Set(['de']) }),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(1);
    });
  });

  describe('a listing whose subtitle was not read', () => {
    const unreadContext = (
      coverage: ActionContextApp['coverage'],
    ): ActionContext =>
      actionContext(
        [
          contextApp({
            trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
            coverage,
            subtitleUnread: true,
          }),
        ],
        { workspaceId: 'ws_default' },
      );
    const couldHold = unreadContext([
      {
        keywordId: 'kw_1',
        text: 'photo editor',
        bucket: null,
        uncovered: false,
        fields: [
          { field: 'title', covered: false },
          { field: 'subtitle', covered: false, unread: true },
        ],
      },
    ]);
    const lintEvidence = (field: MetadataField): MetadataFixLintEvidence => ({
      rule: 'metadata.fix_lint',
      field,
      chars: 10,
      limit: 30,
      issues: [],
    });
    const missedRow = (rule: ActionRule, overrides: Partial<Row> = {}) =>
      storedRow('abc', {
        rule,
        keywordId: 'kw_1',
        missedSince: MISSED_YESTERDAY,
        ...overrides,
      });

    it.each([
      'keyword.add_uncovered',
      'keyword.push_to_top10',
      'metadata.fix_lint',
    ] as const)(
      'keeps an open %s action open while the subtitle is not read',
      async (rule) => {
        useDetectors([{ rule, detect: () => [] }]);
        const prisma = buildPrisma(
          missedRow(rule, { evidence: { rule, field: 'keywordField' } }),
        );

        const result = await generatorFor(
          couldHold,
          prisma,
        ).generateForWorkspace(budget, NOW);

        expect(result.resolved).toBe(0);
        expect(prisma.updated.map(({ data }) => data)).toEqual([
          { missedSince: null },
        ]);
      },
    );

    it('holds a lint detection of a market whose subtitle was not read instead of opening it', async () => {
      useDetectors([
        {
          rule: 'metadata.fix_lint',
          detect: () => [
            detectedAction('metadata.fix_lint', {
              keywordId: null,
              discriminator: 'keywordField',
              evidence: lintEvidence('keywordField'),
            }),
          ],
        },
      ]);
      const prisma = buildPrisma();

      const result = await generatorFor(couldHold, prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(result.opened).toBe(0);
      expect(prisma.created).toEqual([]);
    });

    it.each([
      ['keywordField', 0],
      ['title', 1],
    ] as const)(
      'confirms a done %s lint action only when the field never reads the subtitle',
      async (field, verified) => {
        useDetectors([{ rule: 'metadata.fix_lint', detect: () => [] }]);

        const result = await generatorFor(
          couldHold,
          buildPrisma(
            missedRow('metadata.fix_lint', {
              status: 'DONE',
              keywordId: null,
              evidence: lintEvidence(field),
            }),
          ),
        ).generateForWorkspace(budget, NOW);

        expect(result.verified).toBe(verified);
      },
    );

    it('opens a title lint detection of a market whose subtitle was not read', async () => {
      useDetectors([
        {
          rule: 'metadata.fix_lint',
          detect: () => [
            detectedAction('metadata.fix_lint', {
              keywordId: null,
              discriminator: 'title',
              evidence: lintEvidence('title'),
            }),
          ],
        },
      ]);

      const result = await generatorFor(
        couldHold,
        buildPrisma(),
      ).generateForWorkspace(budget, NOW);

      expect(result.opened).toBe(1);
    });

    it('confirms nothing for a done add action while the subtitle is not read', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);

      const result = await generatorFor(
        couldHold,
        buildPrisma(missedRow('keyword.add_uncovered', { status: 'DONE' })),
      ).generateForWorkspace(budget, NOW);

      expect(result.verified).toBe(0);
    });

    it('still resolves an add action whose keyword the title now holds', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);

      const result = await generatorFor(
        unreadContext([
          {
            keywordId: 'kw_1',
            text: 'photo editor',
            bucket: null,
            uncovered: false,
            fields: [
              { field: 'title', covered: true },
              { field: 'subtitle', covered: false, unread: true },
            ],
          },
        ]),
        buildPrisma(missedRow('keyword.add_uncovered')),
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(1);
    });
  });

  describe('a rule short of observed days', () => {
    const day = (offset: number): string =>
      new Date(NOW.getTime() - offset * DAY_MS).toISOString().slice(0, 10);

    it('keeps an open defend action while its search has two days', async () => {
      const context = actionContext(
        [
          contextApp({
            trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
            serpDaysByKeyword: new Map([
              [
                'kw_1',
                [
                  { date: day(1), entries: [] },
                  { date: day(0), entries: [] },
                ],
              ],
            ]),
          }),
        ],
        { workspaceId: 'ws_default' },
      );
      useDetectors([
        {
          rule: 'keyword.defend',
          detect: () => detectKeywordDefend(context, NOW),
        },
      ]);
      const prisma = buildPrisma(
        storedRow(
          actionFingerprint({
            rule: 'keyword.defend',
            appId: 'app_1',
            store: 'APP_STORE',
            country: 'us',
            keywordId: 'kw_1',
            discriminator: null,
          }),
          { rule: 'keyword.defend' },
        ),
      );

      const result = await generatorFor(context, prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(result.resolved).toBe(0);
      expect(prisma.updated).toEqual([]);
    });

    it('keeps an open unexplained drop while too few keywords were checked lately', async () => {
      const context = actionContext(
        [
          contextApp(
            rankedSeries(
              'us',
              {
                ...keywordRows(
                  'kw_kept',
                  2,
                  Array.from({ length: 14 }, () => 2),
                ),
                ...keywordRows('kw_missed', 3, [
                  ...Array.from({ length: 11 }, () => 2),
                  undefined,
                  undefined,
                  undefined,
                ]),
              },
              day(13),
            ),
          ),
        ],
        { workspaceId: 'ws_default' },
      );
      useDetectors([
        {
          rule: 'rank.investigate_unexplained_drop',
          detect: () => detectRankInvestigateUnexplainedDrop(context, NOW),
        },
      ]);
      const prisma = buildPrisma(
        storedRow(
          actionFingerprint({
            rule: 'rank.investigate_unexplained_drop',
            appId: 'app_1',
            store: 'APP_STORE',
            country: 'us',
            keywordId: null,
            discriminator: null,
          }),
          { rule: 'rank.investigate_unexplained_drop' },
        ),
      );

      const result = await generatorFor(context, prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(result.resolved).toBe(0);
      expect(prisma.updated).toEqual([]);
    });

    it('confirms nothing for a done market action while home has six days', async () => {
      const context = actionContext(
        [
          contextApp(
            rankedMarkets(
              rankedSeries(
                'us',
                keywordRows(
                  'us',
                  10,
                  Array.from({ length: 6 }, () => 2),
                ),
                day(5),
              ),
              rankedSeries(
                'de',
                keywordRows(
                  'de',
                  5,
                  Array.from({ length: 6 }, () => 9),
                ),
                day(5),
              ),
            ),
          ),
        ],
        { workspaceId: 'ws_default' },
      );
      useDetectors([
        {
          rule: 'market.improve_country',
          detect: () => detectMarketImproveCountry(context, NOW),
        },
      ]);
      const prisma = buildPrisma(
        storedRow(
          actionFingerprint({
            rule: 'market.improve_country',
            appId: 'app_1',
            store: 'APP_STORE',
            country: 'de',
            keywordId: null,
            discriminator: null,
          }),
          { rule: 'market.improve_country', country: 'de', status: 'DONE' },
        ),
      );

      const result = await generatorFor(context, prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(result.verified).toBe(0);
      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { lastSeenAt: NOW },
      ]);
    });
  });

  describe('a rule short of data', () => {
    const day = (offset: number): string =>
      new Date(NOW.getTime() - offset * DAY_MS).toISOString().slice(0, 10);
    const subject = (rule: ActionRule, keywordId: string | null = null) =>
      actionFingerprint({
        rule,
        appId: 'app_1',
        store: 'APP_STORE',
        country: 'us',
        keywordId,
        discriminator: null,
      });
    const run = (
      context: ActionContext,
      rule: ActionRule,
      detect: () => DetectedAction[],
      row: Partial<Row> = {},
      keywordId: string | null = null,
    ) => {
      useDetectors([{ rule, detect }]);
      const prisma = buildPrisma(
        storedRow(subject(rule, keywordId), { rule, ...row }),
      );
      return generatorFor(context, prisma)
        .generateForWorkspace(budget, NOW)
        .then((result) => ({ result, prisma }));
    };
    const pruneContext = (positions: (number | null)[]) =>
      actionContext(
        [
          contextApp({
            trackedKeywords: [
              trackedKeyword({ keywordId: 'kw_1', volume: 3, relevance: 20 }),
            ],
            rankingDaysByKeyword: new Map([
              [
                'kw_1',
                positions.map((position, index) => ({
                  date: day(positions.length - 1 - index),
                  position,
                })),
              ],
            ]),
          }),
        ],
        {
          workspaceId: 'ws_default',
          budget: dailyBudget({ keywords: 60, total: 62, utilization: 0.8 }),
        },
      );
    const review = (score: number, daysAgo: number, index: number) => ({
      id: `rev_${daysAgo}_${index}`,
      score,
      title: null,
      text: 'fine',
      version: '4.2.0',
      reviewedAt: new Date(NOW.getTime() - (daysAgo + index * 0.1) * DAY_MS),
      repliedAt: null,
      replyCheckedAt: null,
    });

    it('keeps an open prune action while its keyword has twenty nine checks', async () => {
      const context = pruneContext(Array.from({ length: 29 }, () => null));

      const { result, prisma } = await run(
        context,
        'keyword.prune',
        () => detectKeywordPrune(context, NOW),
        {},
        'kw_1',
      );

      expect(result.resolved).toBe(0);
      expect(prisma.updated).toEqual([]);
    });

    it('keeps an open unexplained drop while the baseline has two points', async () => {
      const context = actionContext(
        [
          contextApp(
            rankedSeries(
              'us',
              keywordRows(
                'kw',
                5,
                Array.from({ length: 10 }, () => 2),
              ),
              day(9),
            ),
          ),
        ],
        { workspaceId: 'ws_default' },
      );

      const { result, prisma } = await run(
        context,
        'rank.investigate_unexplained_drop',
        () => detectRankInvestigateUnexplainedDrop(context, NOW),
      );

      expect(result.resolved).toBe(0);
      expect(prisma.updated).toEqual([]);
    });

    it('keeps an open rating decline while the baseline has four reviews', async () => {
      const context = actionContext(
        [
          contextApp({
            latestVersion: '4.2.0',
            reviews: [
              ...[5, 4, 4, 4, 4, 4, 2, 1].map((score, index) =>
                review(score, 1, index),
              ),
              ...[5, 5, 5, 5].map((score, index) => review(score, 20, index)),
            ],
          }),
        ],
        { workspaceId: 'ws_default' },
      );

      const { result, prisma } = await run(
        context,
        'reviews.investigate_rating_decline',
        () => detectReviewsInvestigateRatingDecline(context, NOW),
      );

      expect(result.resolved).toBe(0);
      expect(prisma.updated).toEqual([]);
    });

    it('confirms nothing for a done ship update action while the store date is unknown', async () => {
      const context = actionContext(
        [contextApp({ latestStoreUpdatedAt: null })],
        { workspaceId: 'ws_default' },
      );

      const { result, prisma } = await run(
        context,
        'listing.ship_update',
        () => detectListingShipUpdate(context, NOW),
        { status: 'DONE' },
      );

      expect(result.verified).toBe(0);
      expect(prisma.updated.map((write) => write.data)).toEqual([
        { lastSeenAt: NOW },
      ]);
    });

    it('still resolves the action once the data is judged and the rule no longer fires', async () => {
      const context = pruneContext([
        ...Array.from({ length: 27 }, () => null),
        12,
        12,
        12,
      ]);

      const { result } = await run(
        context,
        'keyword.prune',
        () => detectKeywordPrune(context, NOW),
        { missedSince: new Date(NOW.getTime() - DAY_MS) },
        'kw_1',
      );

      expect(result.resolved).toBe(1);
    });

    it('does not resolve on the first miss of a judged rule', async () => {
      const context = pruneContext([
        ...Array.from({ length: 27 }, () => null),
        12,
        12,
        12,
      ]);

      const { result } = await run(
        context,
        'keyword.prune',
        () => detectKeywordPrune(context, NOW),
        { missedSince: null },
        'kw_1',
      );

      expect(result.resolved).toBe(0);
    });
  });

  describe('new rules leave the existing rules alone', () => {
    const realDetectors =
      jest.requireActual<typeof import('./action-rule')>(
        './action-rule',
      ).ACTION_DETECTORS;
    const NEW_RULES: ActionRule[] = [
      'keyword.push_to_top10',
      'metadata.fix_lint',
      'rank.investigate_unexplained_drop',
      'competitor.investigate_overtake',
      'reviews.investigate_rating_decline',
      'reviews.reply_negative',
      'listing.ship_update',
    ];

    const createdRules = async (detectors: readonly ActionDetector[]) => {
      mockDetectors.splice(0, mockDetectors.length, ...detectors);
      const prisma = buildPrisma();
      await generatorFor(ruleSampleContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );
      return (
        prisma.created as unknown as Array<{
          fingerprint: string;
          rule: string;
        }>
      )
        .filter((row) => !NEW_RULES.includes(row.rule as ActionRule))
        .map((row) => row.fingerprint)
        .sort();
    };

    it('detects the same existing actions with the new detectors registered', async () => {
      const withNew = await createdRules(realDetectors);
      const withoutNew = await createdRules(
        realDetectors.filter((detector) => !NEW_RULES.includes(detector.rule)),
      );

      expect(withNew).toEqual(withoutNew);
      expect(withNew.length).toBeGreaterThan(0);
    });

    it('leaves a decline row alone once a review theme explains it', async () => {
      const decline = realDetectors.filter(
        (detector) => detector.rule === 'reviews.investigate_rating_decline',
      );
      mockDetectors.splice(0, mockDetectors.length, ...decline);
      const reviewAt = (daysAgo: number, index: number) =>
        new Date(NOW.getTime() - (daysAgo + index / 10) * 86_400_000);
      const scored = (
        scores: number[],
        daysAgo: number,
        version: string,
        text = 'fine',
      ) =>
        scores.map((score, index) => ({
          id: `rev_${daysAgo}_${version}_${text}_${index}`,
          score,
          title: null,
          text,
          version,
          reviewedAt: reviewAt(daysAgo, index),
          repliedAt: null,
          replyCheckedAt: null,
        }));
      const declining = (themed: boolean): ActionContext =>
        actionContext([
          contextApp({
            latestVersion: '4.2.0',
            previousVersion: themed ? '4.1.0' : null,
            reviews: [
              ...scored([1, 1, 2], 1, '4.2.0', 'crashes on launch every time'),
              ...scored([4, 3, 3, 3, 3], 2, '4.2.0'),
              ...scored([1], 20, '4.1.0', 'too many adverts'),
              ...[21, 23, 25, 27, 28].flatMap((daysAgo) =>
                scored([5], daysAgo, '4.1.0'),
              ),
            ],
          }),
        ]);
      const first = buildPrisma();
      await generatorFor(declining(false), first).generateForWorkspace(
        budget,
        NOW,
      );
      const fingerprint = first.created[0].fingerprint;

      for (const status of ['OPEN', 'DONE'] as const) {
        const prisma = buildPrisma(
          storedRow(fingerprint, {
            rule: 'reviews.investigate_rating_decline',
            status,
          }),
        );
        const result = await generatorFor(
          declining(true),
          prisma,
        ).generateForWorkspace(budget, NOW);

        expect(result).toMatchObject({ resolved: 0, verified: 0, opened: 0 });
        expect(prisma.updated.map(({ data }) => data)).toEqual(
          status === 'DONE' ? [{ lastSeenAt: NOW }] : [],
        );
      }
    });

    it('neither resolves nor verifies an uncovered keyword while its score is outdated', async () => {
      const add = realDetectors.filter(
        (detector) => detector.rule === 'keyword.add_uncovered',
      );
      mockDetectors.splice(0, mockDetectors.length, ...add);
      const first = buildPrisma();
      await generatorFor(ruleSampleContext(), first).generateForWorkspace(
        budget,
        NOW,
      );
      const sample = ruleSampleContext();
      const rescoring: ActionContext = {
        ...sample,
        apps: sample.apps.map((app) => ({
          ...app,
          trackedKeywords: app.trackedKeywords.map((keyword) => ({
            ...keyword,
            scoreOutdated: true,
          })),
        })),
      };

      for (const status of ['OPEN', 'DONE'] as const) {
        const prisma = buildPrisma(
          storedRow(first.created[0].fingerprint, { status }),
        );
        const result = await generatorFor(
          rescoring,
          prisma,
        ).generateForWorkspace(budget, NOW);

        expect(result).toMatchObject({ resolved: 0, verified: 0, opened: 0 });
        expect(prisma.updated.map(({ data }) => data)).toEqual(
          status === 'DONE' ? [{ lastSeenAt: NOW }] : [],
        );
      }
    });

    it('keeps an open push action open once its results turn volatile', async () => {
      const push = realDetectors.filter(
        (detector) => detector.rule === 'keyword.push_to_top10',
      );
      mockDetectors.splice(0, mockDetectors.length, ...push);
      const first = buildPrisma();
      await generatorFor(ruleSampleContext(), first).generateForWorkspace(
        budget,
        NOW,
      );
      const sample = ruleSampleContext();
      const volatile: ActionContext = {
        ...sample,
        apps: sample.apps.map((app) => ({
          ...app,
          volatilityByKeyword: new Map([['kw_push', 60]]),
        })),
      };
      const prisma = buildPrisma(
        storedRow(first.created[0].fingerprint, {
          rule: 'keyword.push_to_top10',
        }),
      );

      const result = await generatorFor(volatile, prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(result).toMatchObject({ opened: 0, resolved: 0, refreshed: 0 });
      expect(prisma.updated).toHaveLength(1);
      expect(prisma.updated[0].where).toMatchObject({
        id: 'act_1',
        status: 'OPEN',
      });
      expect(prisma.updated[0].data.evidence).toMatchObject({
        heldBy: 'serp.hold_volatile',
      });
    });
  });

  describe('an action a person changed while the run was reading', () => {
    const DAYS_AGO = (days: number): Date =>
      new Date(NOW.getTime() - days * DAY_MS);

    it('does not resolve, count or record an open row that was closed meanwhile', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma(
        storedRow('abc', { lastSeenAt: DAYS_AGO(1) }),
        ['act_1'],
      );

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(0);
      expect(prisma.events).toEqual([]);
      expect(prisma.updated).toEqual([]);
    });

    it('does not verify a done row that was reopened meanwhile', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma(
        storedRow('abc', {
          status: 'DONE',
          closedAt: DAYS_AGO(2),
          lastSeenAt: DAYS_AGO(1),
        }),
        ['act_1'],
      );

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.verified).toBe(0);
      expect(prisma.events).toEqual([]);
    });

    it('does not reopen, count or announce a done row a person touched meanwhile', async () => {
      const fingerprint = await fingerprintOf();
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'DONE',
          verifiedAt: DAYS_AGO(3),
          closedAt: DAYS_AGO(4),
        }),
        ['act_1'],
      );

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.reopened).toBe(0);
      expect(result.openedActions).toEqual([]);
      expect(prisma.events).toEqual([]);
    });

    it('does not wake a snooze a person extended meanwhile', async () => {
      const fingerprint = await fingerprintOf();
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'SNOOZED',
          snoozedUntil: DAYS_AGO(1),
        }),
        ['act_1'],
      );

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.refreshed).toBe(0);
      expect(prisma.events).toEqual([]);
    });

    it('writes a row only while it still matches what the run read', async () => {
      const fingerprint = await fingerprintOf();
      const closedAt = DAYS_AGO(20);
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          status: 'DONE',
          closedAt,
          reopenCount: 2,
        }),
      );

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.actionItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'act_1',
            status: 'DONE',
            reopenCount: 2,
            snoozedUntil: null,
            closedAt,
            verifiedAt: null,
            missedSince: null,
          },
        }),
      );
    });
  });

  it('locks the actions it will change in one statement before it writes them', async () => {
    const fingerprint = await fingerprintOf();
    const prisma = buildPrisma([
      ...storedRow(fingerprint, { id: 'act_2' }),
      ...storedRow('gone', { id: 'act_1' }),
    ]);

    await generatorFor(appContext(), prisma).generateForWorkspace(budget, NOW);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ids] = prisma.$queryRaw.mock.calls[0];
    expect(strings.join('')).toContain('FOR UPDATE');
    expect([...(ids as string[])].sort()).toEqual(['act_1', 'act_2']);
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.actionItem.updateMany.mock.invocationCallOrder[0],
    );
  });

  describe('a store search change', () => {
    const CHANGED = new Date(NOW.getTime() - DAY_MS);
    const searchContext = (changedAt: Date): ActionContext =>
      actionContext([contextApp()], {
        workspaceId: 'ws_default',
        searchRevisionChanges: new Map([['APP_STORE', [changedAt]]]),
      });
    const defendDetector = (fires: boolean) =>
      useDetectors([
        {
          rule: 'keyword.defend',
          detect: () => (fires ? [detectedAction('keyword.defend')] : []),
        },
      ]);
    const silentRow = (rule: ActionRule, overrides: Partial<Row> = {}) =>
      storedRow('abc', { rule, missedSince: MISSED_YESTERDAY, ...overrides });

    it('holds a defend detection instead of opening it', async () => {
      defendDetector(true);
      const prisma = buildPrisma();

      const result = await generatorFor(
        searchContext(CHANGED),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.opened).toBe(0);
      expect(prisma.created).toEqual([]);
    });

    it('keeps an open defend action when its rule stops firing', async () => {
      defendDetector(false);
      const prisma = buildPrisma(silentRow('keyword.defend'));

      const result = await generatorFor(
        searchContext(CHANGED),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(0);
      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { missedSince: null },
      ]);
    });

    it('confirms nothing for a done overtake action', async () => {
      useDetectors([
        { rule: 'competitor.investigate_overtake', detect: () => [] },
      ]);

      const result = await generatorFor(
        searchContext(CHANGED),
        buildPrisma(
          silentRow('competitor.investigate_overtake', { status: 'DONE' }),
        ),
      ).generateForWorkspace(budget, NOW);

      expect(result.verified).toBe(0);
    });

    it('resolves again once the change is older than the window', async () => {
      const outside = new Date(
        `${dateDaysAgo(NOW, DEFEND_WINDOW_DAYS)}T00:00:00Z`,
      );
      defendDetector(false);
      const silent = await generatorFor(
        searchContext(outside),
        buildPrisma(silentRow('keyword.defend')),
      ).generateForWorkspace(budget, NOW);
      defendDetector(true);
      const firing = await generatorFor(
        searchContext(outside),
        buildPrisma(),
      ).generateForWorkspace(budget, NOW);

      expect(silent.resolved).toBe(1);
      expect(firing.opened).toBe(1);
    });

    it('resolves an open defend action of a keyword no longer tracked', async () => {
      defendDetector(false);

      const result = await generatorFor(
        searchContext(CHANGED),
        buildPrisma(silentRow('keyword.defend', { keywordId: 'kw_gone' })),
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(1);
    });

    it('resolves an open overtake action whose competitor is gone', async () => {
      useDetectors([
        { rule: 'competitor.investigate_overtake', detect: () => [] },
      ]);

      const result = await generatorFor(
        searchContext(CHANGED),
        buildPrisma(
          silentRow('competitor.investigate_overtake', {
            evidence: { competitorAppId: 'comp_gone' },
          }),
        ),
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(1);
    });

    it('never holds an add action', async () => {
      const result = await generatorFor(
        searchContext(CHANGED),
        buildPrisma(),
      ).generateForWorkspace(budget, NOW);

      expect(result.opened).toBe(1);
    });
  });

  describe('one transaction per app', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    const twoAppContext = (): ActionContext =>
      actionContext(
        [contextApp({ id: 'app_1' }), contextApp({ id: 'app_2' })],
        {
          workspaceId: 'ws_default',
        },
      );
    const detectionFor = (appId: string, keywordId: string) =>
      detectedAction('keyword.add_uncovered', { appId, keywordId });
    const onePerApp = (): void =>
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => [
            detectionFor('app_1', 'kw_1'),
            detectionFor('app_2', 'kw_2'),
          ],
        },
      ]);
    const goneRow = (id: string, appId: string): Row[] =>
      storedRow(`gone-${id}`, { id, appId, missedSince: MISSED_YESTERDAY });

    it('commits the apps that can be saved when one app fails', async () => {
      onePerApp();
      const prisma = buildPrisma([], [], ['app_2']);
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const result = await generatorFor(
        twoAppContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.opened).toBe(1);
      expect(prisma.created.map((row) => row.appId)).toEqual(['app_1']);
      expect(result.openedActions.map((action) => action.appId)).toEqual([
        'app_1',
      ]);
      expect(prisma.withTransaction).toHaveBeenCalledTimes(2);
    });

    it('saves the other apps when waking one app fails', async () => {
      onePerApp();
      const prisma = buildPrisma();
      prisma.snoozedRows.push({
        id: 'act_woken',
        workspaceId: 'ws_default',
        appId: 'app_2',
        priority: 'high',
        impact: 70,
        snoozedUntil: new Date(NOW.getTime() - DAY_MS),
      });
      prisma.actionItem.updateMany.mockImplementationOnce(() =>
        Promise.reject(new Error('lock timeout')),
      );
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const result = await generatorFor(
        twoAppContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.opened).toBe(2);
      expect(result.touched).toBe(0);
    });

    const dueSnooze = (appId: string) => ({
      id: `act_woken_${appId}`,
      workspaceId: 'ws_default',
      appId,
      priority: 'high' as const,
      impact: 70,
      snoozedUntil: new Date(NOW.getTime() - DAY_MS),
    });

    it('fails the run when its only write, a wake, fails', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma();
      prisma.snoozedRows.push(dueSnooze('app_1'));
      prisma.actionItem.updateMany.mockImplementationOnce(() =>
        Promise.reject(new Error('lock timeout')),
      );
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      await expect(
        generatorFor(twoAppContext(), prisma).generateForWorkspace(budget, NOW),
      ).rejects.toThrow('lock timeout');
    });

    it('completes the run when a wake saved and every later app failed', async () => {
      onePerApp();
      const prisma = buildPrisma([], [], ['app_1', 'app_2']);
      prisma.snoozedRows.push(dueSnooze('app_1'));
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const result = await generatorFor(
        twoAppContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.touched).toBe(1);
      expect(result.opened).toBe(0);
    });

    it('announces the opened actions of the apps whose read succeeded', async () => {
      onePerApp();
      const prisma = buildPrisma();
      const fingerprintsOf = (args: { where?: Record<string, unknown> }) =>
        (args.where?.fingerprint as { in?: string[] } | undefined)?.in ?? [];
      const read = prisma.actionItem.findMany.getMockImplementation()!;
      prisma.actionItem.findMany.mockImplementation(((
        args: Parameters<typeof read>[0],
      ) => {
        const app2 = prisma.created.find((row) => row.appId === 'app_2');
        return args.select?.firstSeenAt &&
          app2 &&
          fingerprintsOf(args).includes(app2.fingerprint)
          ? Promise.reject(new Error('read failed'))
          : read(args);
      }) as typeof read);
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const result = await generatorFor(
        twoAppContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.openedActions.map((action) => action.appId)).toEqual([
        'app_1',
      ]);
      expect(result.opened).toBe(1);
    });

    it('logs the app that could not be saved by its id', async () => {
      onePerApp();
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await generatorFor(
        twoAppContext(),
        buildPrisma([], [], ['app_2']),
      ).generateForWorkspace(budget, NOW);

      expect(error).toHaveBeenCalledTimes(1);
      const [message] = error.mock.calls[0] as [string];
      expect(message).toContain('app_2');
      expect(message).not.toContain('app_1');
    });

    it('locks the actions of each app inside its own transaction', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma([
        ...goneRow('act_1', 'app_1'),
        ...goneRow('act_2', 'app_2'),
      ]);

      await generatorFor(twoAppContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.withTransaction).toHaveBeenCalledTimes(2);
      expect(prisma.$queryRaw.mock.calls.map(([, ids]) => ids)).toEqual([
        ['act_1'],
        ['act_2'],
      ]);
    });

    it('records the events of each app with its own transaction', async () => {
      onePerApp();
      const prisma = buildPrisma([], [], ['app_2']);
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      await generatorFor(twoAppContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.events.map((event) => event.appId)).toEqual(['app_1']);
    });

    it('still fails the run when every app fails', async () => {
      onePerApp();
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      await expect(
        generatorFor(
          twoAppContext(),
          buildPrisma([], [], ['app_1', 'app_2']),
        ).generateForWorkspace(budget, NOW),
      ).rejects.toThrow('duplicate fingerprint');
    });

    it('does not count what a failed app never saved', async () => {
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => [detectionFor('app_2', 'kw_2')],
        },
      ]);
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const result = await generatorFor(
        twoAppContext(),
        buildPrisma(goneRow('act_1', 'app_1'), [], ['app_2']),
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(1);
      expect(result.opened).toBe(0);
    });
  });

  it('records how long the run took', async () => {
    useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);

    const result = await generatorFor(
      appContext(),
      buildPrisma(),
    ).generateForWorkspace(budget, NOW);

    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });
  describe('one detection per fingerprint', () => {
    const twins = (): DetectedAction[] => [
      detectedAction('keyword.add_uncovered', {
        terms: { reach: 0.4, severity: 0.4, confidence: 0.4 },
      }),
      detectedAction('keyword.add_uncovered'),
    ];
    const twinFingerprint = actionFingerprint({
      rule: 'keyword.add_uncovered',
      appId: 'app_1',
      store: 'APP_STORE',
      country: 'us',
      keywordId: 'kw_1',
      discriminator: null,
    });

    beforeEach(() => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: twins }]);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('creates one action when two detections share a fingerprint', async () => {
      const prisma = buildPrisma();

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.opened).toBe(1);
      expect(prisma.created).toHaveLength(1);
      expect(prisma.created[0]).toMatchObject({ impact: 80 });
    });

    it('warns with the number of detections it dropped', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await expect(
        generatorFor(appContext(), buildPrisma()).generateForWorkspace(
          budget,
          NOW,
        ),
      ).resolves.toBeDefined();

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('dropped 1 duplicate detection'),
      );
    });

    it('refreshes the stored row once', async () => {
      const prisma = buildPrisma(storedRow(twinFingerprint, {}));

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(prisma.updated).toHaveLength(1);
      expect(result.refreshed).toBe(1);
    });
  });
  describe('an expired snooze', () => {
    const DUE = new Date(NOW.getTime() - DAY_MS);
    const expired = (overrides: Partial<SnoozedRow> = {}): SnoozedRow => ({
      id: 'act_1',
      workspaceId: 'ws_default',
      appId: 'app_1',
      priority: 'high',
      impact: 70,
      snoozedUntil: DUE,
      ...overrides,
    });
    const VOLATILE_HOLD: Record<string, unknown> = {
      heldBy: 'serp.hold_volatile',
    };
    const snoozed = (fingerprint: string, appId = 'app_1') =>
      storedRow(fingerprint, { status: 'SNOOZED', snoozedUntil: DUE, appId });
    const held = (): DetectedAction => {
      const base = detectedAction('keyword.add_uncovered', { withheld: true });
      return {
        ...base,
        evidence: { ...base.evidence, ...VOLATILE_HOLD },
      };
    };

    it('wakes a snooze while its rule is held', async () => {
      const fingerprint = await fingerprintOf();
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [held()] }]);
      const prisma = buildPrisma(snoozed(fingerprint));
      prisma.snoozedRows.push(expired());

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.updated[0]).toEqual({
        where: { id: 'act_1', status: 'SNOOZED', snoozedUntil: DUE },
        data: { status: 'OPEN', snoozedUntil: null, missedSince: null },
      });
      expect(prisma.events).toEqual([
        expect.objectContaining({
          actionId: 'act_1',
          type: 'woke',
          status: 'OPEN',
          actor: 'system',
          userId: null,
        }),
      ]);
    });

    it('forgets a miss when a snooze wakes', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma();
      prisma.snoozedRows.push(expired());

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.updated[0].data).toEqual({
        status: 'OPEN',
        snoozedUntil: null,
        missedSince: null,
      });
    });

    it('wakes a snooze of an app the run did not load', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma(snoozed('abc', 'app_skipped'));
      prisma.snoozedRows.push(expired({ appId: 'app_skipped' }));

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { status: 'OPEN', snoozedUntil: null, missedSince: null },
      ]);
    });

    it('wakes a snooze whose rule threw', async () => {
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => {
            throw new Error('broken rule');
          },
        },
      ]);
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const prisma = buildPrisma(snoozed('abc'));
      prisma.snoozedRows.push(expired());

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { status: 'OPEN', snoozedUntil: null, missedSince: null },
      ]);
      jest.restoreAllMocks();
    });

    it('wakes a snooze before the context loads, and when it fails to load', async () => {
      const prisma = buildPrisma();
      prisma.snoozedRows.push(expired());
      const load = jest.fn(() => Promise.reject(new Error('down')));
      const generator = new ActionsGenerator(
        prisma as unknown as PrismaService,
        buildConfig(20),
        { load } as unknown as ActionContextLoader,
        new ActionEventRecorder(),
      );

      await expect(generator.generateForWorkspace(budget, NOW)).rejects.toThrow(
        'down',
      );

      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { status: 'OPEN', snoozedUntil: null, missedSince: null },
      ]);
      expect(load.mock.invocationCallOrder[0]).toBeGreaterThan(
        prisma.actionItem.updateMany.mock.invocationCallOrder[0],
      );
    });

    it('asks for every snooze that is due, the wake day included', async () => {
      const prisma = buildPrisma();

      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );

      expect(prisma.actionItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'SNOOZED', snoozedUntil: { lte: NOW } },
        }),
      );
    });

    it('leaves a snooze a person changed meanwhile', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma([], ['act_1']);
      prisma.snoozedRows.push(expired());

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(prisma.events).toEqual([]);
      expect(result.touched).toBe(0);
    });

    it('counts the woken rows as touched and announces none', async () => {
      useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [] }]);
      const prisma = buildPrisma();
      prisma.snoozedRows.push(expired(), expired({ id: 'act_2' }));

      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.touched).toBe(2);
      expect(result.openedActions).toEqual([]);
    });
  });
  describe('two days to close', () => {
    const rule = 'serp.hold_volatile' as const;
    const silent = () => useDetectors([{ rule, detect: () => [] }]);
    const run = async (rows: Row[], changedIds: string[] = []) => {
      const prisma = buildPrisma(rows, changedIds);
      const result = await generatorFor(
        appContext(),
        prisma,
      ).generateForWorkspace(budget, NOW);
      return { prisma, result };
    };

    it.each([
      ['an open row', { status: 'OPEN' }],
      ['a snoozed row', { status: 'SNOOZED', snoozedUntil: daysBeforeNow(-5) }],
      [
        'an unverified done row',
        { status: 'DONE', closedAt: daysBeforeNow(2) },
      ],
    ])('only marks %s on the first silent day', async (_name, overrides) => {
      silent();
      const { prisma, result } = await run(
        storedRow('fp', { rule, ...overrides }),
      );

      expect(result).toMatchObject({ resolved: 0, verified: 0, touched: 1 });
      expect(prisma.updated).toHaveLength(1);
      expect(prisma.updated[0].data).toEqual({ missedSince: NOW });
      expect(prisma.updated[0].where).toMatchObject({ missedSince: null });
      expect(prisma.events).toEqual([]);
    });

    it.each([
      ['the day before', MISSED_YESTERDAY],
      ['a day with no run between', daysBeforeNow(3)],
    ])('resolves an open row missed %s', async (_name, missedSince) => {
      silent();
      const { prisma, result } = await run(
        storedRow('fp', { rule, missedSince }),
      );

      expect(result.resolved).toBe(1);
      expect(prisma.updated[0].data).toEqual({
        status: 'RESOLVED',
        resolvedAt: NOW,
        snoozedUntil: null,
        missedSince: null,
      });
      expect(prisma.events).toEqual([
        expect.objectContaining({ type: 'resolved' }),
      ]);
    });

    it('resolves a snoozed row on the second silent day', async () => {
      silent();
      const { result } = await run(
        storedRow('fp', {
          rule,
          status: 'SNOOZED',
          snoozedUntil: daysBeforeNow(-5),
          missedSince: MISSED_YESTERDAY,
        }),
      );

      expect(result.resolved).toBe(1);
    });

    it('verifies an unverified done row on the second silent day', async () => {
      silent();
      const { prisma, result } = await run(
        storedRow('fp', {
          rule,
          status: 'DONE',
          closedAt: daysBeforeNow(2),
          missedSince: MISSED_YESTERDAY,
        }),
      );

      expect(result.verified).toBe(1);
      expect(prisma.updated[0].data).toEqual({
        verifiedAt: NOW,
        missedSince: null,
      });
    });

    it.each([
      ['an open row', { status: 'OPEN' }],
      ['a snoozed row', { status: 'SNOOZED', snoozedUntil: daysBeforeNow(-5) }],
      [
        'an unverified done row',
        { status: 'DONE', closedAt: daysBeforeNow(2) },
      ],
    ])(
      'leaves %s missed earlier the same UTC day',
      async (_name, overrides) => {
        silent();
        const { prisma, result } = await run(
          storedRow('fp', {
            rule,
            ...overrides,
            missedSince: new Date('2026-07-30T02:00:00.000Z'),
          }),
        );

        expect(result).toMatchObject({ resolved: 0, verified: 0, touched: 0 });
        expect(prisma.updated).toEqual([]);
      },
    );

    it('clears the mark when the rule fires again', async () => {
      const fingerprint = await fingerprintOf();
      const { prisma } = await run(
        storedRow(fingerprint, { missedSince: MISSED_YESTERDAY }),
      );

      expect(prisma.updated[0].data).toMatchObject({
        lastSeenAt: NOW,
        missedSince: null,
      });
    });

    it('clears the mark of an unverified done row the rule fires for', async () => {
      const fingerprint = await fingerprintOf();
      const { prisma } = await run(
        storedRow(fingerprint, {
          status: 'DONE',
          closedAt: daysBeforeNow(2),
          missedSince: MISSED_YESTERDAY,
        }),
      );

      expect(prisma.updated.map(({ data }) => data)).toEqual([
        { lastSeenAt: NOW, missedSince: null },
      ]);
    });

    it.each([
      ['a reason to wait', { blockedBy: ['policy-term'] }, true],
      ['no reason to wait', {}, false],
    ])(
      'clears the mark when a held detection carries %s',
      async (_name, reason, withEvidence) => {
        const fingerprint = await fingerprintOf();
        const base = detectedAction('keyword.add_uncovered', {
          withheld: true,
        });
        const held = { ...base, evidence: { ...base.evidence, ...reason } };
        useDetectors([{ rule: 'keyword.add_uncovered', detect: () => [held] }]);
        const { prisma } = await run(
          storedRow(fingerprint, { missedSince: MISSED_YESTERDAY }),
        );

        expect(prisma.updated.map(({ data }) => data)).toEqual([
          withEvidence
            ? {
                evidence: held.evidence,
                ...CLEARED_EXPLANATION,
                missedSince: null,
              }
            : { missedSince: null },
        ]);
      },
    );

    it('leaves the mark of a row the run could not judge', async () => {
      useDetectors([
        {
          rule: 'keyword.add_uncovered',
          detect: () => {
            throw new Error('broken rule');
          },
        },
      ]);
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const thrown = await run(
        storedRow('fp', { missedSince: MISSED_YESTERDAY }),
      );
      silent();
      const skipped = await run(
        storedRow('fp', {
          appId: 'app_skipped',
          missedSince: MISSED_YESTERDAY,
        }),
      );

      expect(thrown.prisma.updated).toEqual([]);
      expect(skipped.prisma.updated).toEqual([]);
      jest.restoreAllMocks();
    });

    it("resolves the other app's row when a rule throws for one app", async () => {
      const rule = 'serp.hold_volatile';
      useDetectors([
        {
          rule,
          detect: (context) => {
            if (context.apps.some((app) => app.id === 'app_2')) {
              throw new Error('broken rule');
            }
            return [];
          },
        },
      ]);
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const prisma = buildPrisma([
        ...storedRow('fp_1', { rule, missedSince: MISSED_YESTERDAY }),
        ...storedRow('fp_2', {
          id: 'act_2',
          appId: 'app_2',
          rule,
          missedSince: MISSED_YESTERDAY,
        }),
      ]);

      const result = await generatorFor(
        actionContext([contextApp(), contextApp({ id: 'app_2' })], {
          workspaceId: 'ws_default',
        }),
        prisma,
      ).generateForWorkspace(budget, NOW);

      expect(result.resolved).toBe(1);
      expect(prisma.updated.map(({ where }) => where.id)).toEqual(['act_1']);
      jest.restoreAllMocks();
    });

    it('loses the first mark to a person who changed the row', async () => {
      silent();
      const { result } = await run(storedRow('fp', {}), ['act_1']);

      expect(result.touched).toBe(0);
    });
  });

  it('opens nothing for an action another run already created', async () => {
    useDetectors([
      {
        rule: 'keyword.add_uncovered',
        detect: () => [detectedAction('keyword.add_uncovered')],
      },
      { rule: 'serp.hold_volatile', detect: () => [] },
    ]);
    const fingerprint = await fingerprintOf();
    const prisma = buildPrisma(
      storedRow('fp_gone', {
        rule: 'serp.hold_volatile',
        missedSince: MISSED_YESTERDAY,
      }),
      [],
      [],
      [fingerprint],
    );

    const result = await generatorFor(
      appContext(),
      prisma,
    ).generateForWorkspace(budget, NOW);

    expect(result).toMatchObject({ opened: 0, resolved: 1, openedActions: [] });
    expect(prisma.events.map(({ type }) => type)).toEqual(['resolved']);
  });

  describe('two days to return', () => {
    const run = async (rows: Row[], cap = 20) => {
      const prisma = buildPrisma(rows);
      const result = await generatorFor(
        appContext(),
        prisma,
        cap,
      ).generateForWorkspace(budget, NOW);
      return { prisma, result };
    };
    const closes = [
      ['a resolved row', { status: 'RESOLVED', resolvedAt: daysBeforeNow(3) }],
      [
        'a verified done row',
        {
          status: 'DONE',
          closedAt: daysBeforeNow(5),
          verifiedAt: daysBeforeNow(3),
        },
      ],
    ] as const;

    it.each(closes)(
      'only touches %s on its first day back',
      async (_name, closed) => {
        const fingerprint = await fingerprintOf();
        const { prisma, result } = await run(
          storedRow(fingerprint, { ...closed, lastSeenAt: daysBeforeNow(4) }),
        );

        expect(result).toMatchObject({ reopened: 0, touched: 1 });
        expect(prisma.updated.map(({ data }) => data)).toEqual([
          { lastSeenAt: NOW },
        ]);
        expect(prisma.events).toEqual([]);
        expect(result.openedActions).toEqual([]);
      },
    );

    it.each(closes)(
      'reopens %s on its second day back',
      async (_name, closed) => {
        const fingerprint = await fingerprintOf();
        const { prisma, result } = await run(
          storedRow(fingerprint, { ...closed, lastSeenAt: MISSED_YESTERDAY }),
        );

        expect(result.reopened).toBe(1);
        expect(prisma.updated[0].data).toMatchObject({
          status: 'OPEN',
          reopenCount: 1,
          aiExplanation: null,
        });
        expect(prisma.updated[0].data).not.toHaveProperty('missedSince');
        expect(prisma.events).toEqual([
          expect.objectContaining({ type: 'reopened' }),
        ]);
        expect(result.openedActions).toEqual([
          expect.objectContaining({ reopened: true }),
        ]);
      },
    );

    it.each([
      ['after a gap', daysBeforeNow(2)],
      ['earlier the same day', new Date('2026-07-30T02:00:00.000Z')],
    ])('only touches a resolved row seen %s', async (_name, lastSeenAt) => {
      const fingerprint = await fingerprintOf();
      const { result } = await run(
        storedRow(fingerprint, {
          status: 'RESOLVED',
          resolvedAt: daysBeforeNow(3),
          lastSeenAt,
        }),
      );

      expect(result).toMatchObject({ reopened: 0, touched: 1 });
    });

    const ranked = (keywordId: string, reach: number) =>
      detectedAction('keyword.add_uncovered', {
        keywordId,
        terms: { reach, severity: 0.5, confidence: 0.5 },
      });
    const fingerprintFor = async (detection: DetectedAction) => {
      useDetectors([
        { rule: 'keyword.add_uncovered', detect: () => [detection] },
      ]);
      const prisma = buildPrisma();
      await generatorFor(appContext(), prisma).generateForWorkspace(
        budget,
        NOW,
      );
      return prisma.created[0].fingerprint;
    };

    it.each([
      ['the new action outranks it', 1, 0.2, { opened: 1, reopened: 0 }],
      ['it outranks the new action', 0.2, 1, { opened: 0, reopened: 1 }],
    ])(
      'counts a reopen against the cap when %s',
      async (_name, freshReach, returningReach, counts) => {
        const fresh = ranked('kw_new', freshReach);
        const returning = ranked('kw_old', returningReach);
        const fingerprint = await fingerprintFor(returning);
        useDetectors([
          { rule: 'keyword.add_uncovered', detect: () => [fresh, returning] },
        ]);

        const { result } = await run(
          storedRow(fingerprint, {
            status: 'RESOLVED',
            resolvedAt: daysBeforeNow(3),
            lastSeenAt: MISSED_YESTERDAY,
          }),
          1,
        );

        expect(result).toMatchObject({ ...counts, suppressedByCap: 1 });
      },
    );

    it('never confirms a done row whose reopen the cap held back', async () => {
      const fresh = ranked('kw_new', 1);
      const returning = ranked('kw_old', 0.2);
      const fingerprint = await fingerprintFor(returning);
      useDetectors([
        { rule: 'keyword.add_uncovered', detect: () => [fresh, returning] },
      ]);

      const { prisma, result } = await run(
        storedRow(fingerprint, {
          status: 'DONE',
          closedAt: daysBeforeNow(20),
          lastSeenAt: MISSED_YESTERDAY,
          missedSince: MISSED_YESTERDAY,
        }),
        1,
      );

      expect(result).toMatchObject({
        opened: 1,
        verified: 0,
        reopened: 0,
        suppressedByCap: 1,
      });
      expect(
        prisma.updated.filter(({ where }) => where.id === 'act_1'),
      ).toEqual([
        expect.objectContaining({
          data: { lastSeenAt: NOW, missedSince: null },
        }),
      ]);
    });

    it('leaves a damped touch out of the cap', async () => {
      const fresh = ranked('kw_new', 0.2);
      const returning = ranked('kw_old', 1);
      const fingerprint = await fingerprintFor(returning);
      useDetectors([
        { rule: 'keyword.add_uncovered', detect: () => [fresh, returning] },
      ]);

      const { result } = await run(
        storedRow(fingerprint, {
          status: 'RESOLVED',
          resolvedAt: daysBeforeNow(3),
          lastSeenAt: daysBeforeNow(4),
        }),
        1,
      );

      expect(result).toMatchObject({
        opened: 1,
        touched: 1,
        suppressedByCap: 0,
      });
    });
  });
  describe('what the run cannot judge', () => {
    const judged = (overrides: Partial<ActionContextApp> = {}) =>
      actionContext([contextApp(overrides)], { workspaceId: 'ws_default' });
    const paused = { trackedKeywords: [trackedKeyword({ active: false })] };
    const silent = (rule: ActionRule) =>
      useDetectors([{ rule, detect: () => [] }]);
    const run = async (
      context: ActionContext,
      rule: ActionRule,
      overrides: Partial<Row> = {},
      evidence?: unknown,
    ) => {
      silent(rule);
      const prisma = buildPrisma(
        storedRow('fp', {
          rule,
          keywordId: 'kw_1',
          missedSince: MISSED_YESTERDAY,
          ...overrides,
        }),
      );
      if (evidence !== undefined) {
        prisma.evidenceRows.push({ fingerprint: 'fp', evidence });
      }
      const result = await generatorFor(context, prisma).generateForWorkspace(
        budget,
        NOW,
      );
      return { prisma, result };
    };

    it.each([
      ['an open defend', 'keyword.defend', {}],
      ['a done push', 'keyword.push_to_top10', { status: 'DONE' }],
      ['an open uncovered', 'keyword.add_uncovered', {}],
    ] as const)(
      'keeps %s action of a paused keyword',
      async (_name, rule, overrides) => {
        const { prisma, result } = await run(judged(paused), rule, {
          missedSince: null,
          ...overrides,
        });

        expect(result).toMatchObject({ resolved: 0, verified: 0 });
        expect(prisma.updated).toEqual([]);
      },
    );

    const expectClearedMark = (
      updated: Array<{ where: object; data: Record<string, unknown> }>,
    ) => {
      expect(updated.map(({ data }) => data)).toEqual([{ missedSince: null }]);
      expect(updated[0].where).toMatchObject({ missedSince: MISSED_YESTERDAY });
    };

    it("forgets an earlier miss of a paused keyword's action", async () => {
      const { prisma, result } = await run(judged(paused), 'keyword.defend');

      expectClearedMark(prisma.updated);
      expect(result).toMatchObject({ touched: 1, resolved: 0 });
      expect(prisma.events).toEqual([]);
    });

    it('forgets an earlier miss of an action held by a search change', async () => {
      const { prisma, result } = await run(
        actionContext([contextApp({ trackedKeywords: [trackedKeyword()] })], {
          workspaceId: 'ws_default',
          searchRevisionChanges: new Map([
            ['APP_STORE', [new Date(NOW.getTime() - DAY_MS)]],
          ]),
        }),
        'keyword.defend',
      );

      expectClearedMark(prisma.updated);
      expect(result.resolved).toBe(0);
    });

    it('writes nothing for an unjudged row with no mark', async () => {
      const { prisma } = await run(judged(paused), 'keyword.defend', {
        missedSince: null,
      });

      expect(prisma.updated).toEqual([]);
    });

    it('closes on two fresh days after the hold ends', async () => {
      const resumed = judged({ trackedKeywords: [trackedKeyword()] });
      const held = await run(judged(paused), 'keyword.defend');
      const firstDay = await run(resumed, 'keyword.defend', {
        missedSince: null,
      });
      const secondDay = await run(resumed, 'keyword.defend');

      expect(held.result.resolved).toBe(0);
      expect(firstDay.prisma.updated.map(({ data }) => data)).toEqual([
        { missedSince: NOW },
      ]);
      expect(firstDay.result.resolved).toBe(0);
      expect(secondDay.result.resolved).toBe(1);
    });

    it('resolves a prune action of a paused keyword', async () => {
      const { result } = await run(judged(paused), 'keyword.prune');

      expect(result.resolved).toBe(1);
    });

    it('verifies a done prune action of a removed keyword', async () => {
      const { result } = await run(judged(), 'keyword.prune', {
        status: 'DONE',
      });

      expect(result.verified).toBe(1);
    });

    it('resolves an open action of a deleted keyword once it has been missed two days', async () => {
      const second = await run(judged(), 'keyword.defend');
      const first = await run(judged(), 'keyword.defend', {
        missedSince: null,
      });

      expect(second.result.resolved).toBe(1);
      expect(first.result.resolved).toBe(0);
      expect(first.prisma.updated.map(({ data }) => data)).toEqual([
        { missedSince: NOW },
      ]);
    });

    it('resolves a lint action of a market no longer tracked on the second day', async () => {
      const lintOfDe = { country: 'de', keywordId: null };
      const second = await run(judged(), 'metadata.fix_lint', lintOfDe);
      const first = await run(judged(), 'metadata.fix_lint', {
        ...lintOfDe,
        missedSince: null,
      });

      expect(second.result.resolved).toBe(1);
      expect(first.result.resolved).toBe(0);
      expect(first.prisma.updated.map(({ data }) => data)).toEqual([
        { missedSince: NOW },
      ]);
    });

    it('never confirms a done lint action of a market no longer tracked', async () => {
      const { prisma, result } = await run(judged(), 'metadata.fix_lint', {
        country: 'de',
        keywordId: null,
        status: 'DONE',
      });

      expect(result.verified).toBe(0);
      expectClearedMark(prisma.updated);
    });

    it('resolves an action of a deleted keyword in a market no longer read', async () => {
      const { result } = await run(judged(), 'keyword.add_uncovered', {
        country: 'de',
      });

      expect(result.resolved).toBe(1);
    });

    it('never confirms a done action of a deleted keyword and forgets its miss', async () => {
      const { prisma, result } = await run(judged(), 'keyword.defend', {
        status: 'DONE',
      });

      expect(result.verified).toBe(0);
      expectClearedMark(prisma.updated);
    });

    it.each([
      'keyword.add_uncovered',
      'keyword.push_to_top10',
      'metadata.fix_lint',
    ] as const)(
      'keeps %s of a market the run could not audit and forgets its miss',
      async (rule) => {
        const tracked = {
          trackedKeywords: [trackedKeyword({ country: 'de' })],
        };
        const unaudited = await run(judged(tracked), rule, { country: 'de' });
        const audited = await run(
          judged({ ...tracked, marketMetadata: [marketEntry('de')] }),
          rule,
          { country: 'de' },
        );

        expectClearedMark(unaudited.prisma.updated);
        expect(audited.result.resolved).toBe(1);
      },
    );

    it('resolves the overtake action of a competitor that is no longer tracked', async () => {
      const rule = 'competitor.investigate_overtake';
      const evidence = { competitorAppId: 'cmp_1' };
      const removed = await run(judged(), rule, { keywordId: null }, evidence);
      const done = await run(
        judged(),
        rule,
        { keywordId: null, status: 'DONE' },
        evidence,
      );
      const tracked = await run(
        judged({ competitors: [{ id: 'cmp_1', name: null }] }),
        rule,
        { keywordId: null, status: 'DONE' },
        evidence,
      );

      expect(removed.result.resolved).toBe(1);
      expect(done.result.verified).toBe(0);
      expectClearedMark(done.prisma.updated);
      expect(tracked.result.verified).toBe(1);
    });

    it('reads the stored evidence of the waiting rows and the done rows that keep facts, and no other', async () => {
      const evidenceCalls = (prisma: { actionItem: { findMany: jest.Mock } }) =>
        (
          prisma.actionItem.findMany.mock.calls as Array<
            [{ select?: Record<string, boolean>; where?: unknown }]
          >
        )
          .map(([args]) => args)
          .filter((args) => args.select?.evidence);
      const done = await run(
        judged(),
        'competitor.investigate_overtake',
        { keywordId: null, status: 'DONE' },
        { competitorAppId: 'cmp_1' },
      );
      const open = await run(judged(), 'competitor.investigate_overtake', {
        keywordId: null,
      });
      const dismissed = await run(judged(), 'competitor.investigate_overtake', {
        keywordId: null,
        status: 'DISMISSED',
      });

      expect(evidenceCalls(done.prisma).map((args) => args.where)).toEqual([
        { id: { in: ['act_1'] } },
      ]);
      expect(evidenceCalls(open.prisma).map((args) => args.where)).toEqual([
        { id: { in: ['act_1'] } },
      ]);
      expect(evidenceCalls(dismissed.prisma)).toEqual([]);
    });

    it('reads no stored evidence for a rule whose facts are not kept', async () => {
      const { prisma } = await run(judged(), 'keyword.prune', {
        status: 'DONE',
      });
      const calls = prisma.actionItem.findMany.mock.calls.map(([args]) => args);

      expect(calls.filter((args) => args.select?.evidence)).toEqual([]);
      expect(
        calls.some(
          (args) =>
            args.select?.fingerprint &&
            !args.select?.evidence &&
            args.select?.missedSince,
        ),
      ).toBe(true);
    });
  });
  describe('an event that aged out', () => {
    const run = async (
      rule: ActionRule,
      evidence: unknown,
      overrides: Partial<Row> = {},
      app: Partial<ActionContextApp> = {},
    ) => {
      useDetectors([{ rule, detect: () => [] }]);
      const prisma = buildPrisma(
        storedRow('fp', {
          rule,
          status: 'DONE',
          closedAt: daysBeforeNow(20),
          missedSince: MISSED_YESTERDAY,
          ...overrides,
        }),
      );
      prisma.evidenceRows.push({ fingerprint: 'fp', evidence });
      const result = await generatorFor(
        actionContext([contextApp(app)], { workspaceId: 'ws_default' }),
        prisma,
      ).generateForWorkspace(budget, NOW);
      return { prisma, result };
    };
    const tracked = { competitors: [{ id: 'cmp_1', name: null }] };

    it.each([
      ['rank.investigate_drop', {}, {}, REGRESSION_WINDOW_DAYS],
      [
        'competitor.investigate_overtake',
        { competitorAppId: 'cmp_1' },
        tracked,
        OVERTAKE_WINDOW_DAYS,
      ],
    ] as const)(
      'confirms %s only while its change is inside the window',
      async (rule, extra, app, windowDays) => {
        const aged = await run(
          rule,
          { ...extra, changedAt: dateDaysAgo(NOW, windowDays) },
          {},
          app,
        );
        const inside = await run(
          rule,
          { ...extra, changedAt: dateDaysAgo(NOW, windowDays - 1) },
          {},
          app,
        );

        expect(aged.result.verified).toBe(0);
        expect(aged.prisma.updated.map(({ data }) => data)).toEqual([
          { missedSince: null },
        ]);
        expect(inside.result.verified).toBe(1);
        expect(inside.prisma.updated[0].data).toEqual({
          verifiedAt: NOW,
          missedSince: null,
        });
      },
    );

    it('never confirms a theme, because its reviews only went quiet', async () => {
      const rule = 'reviews.investigate_theme';
      const moved = await run(
        rule,
        { version: '2.0' },
        {},
        { latestVersion: '2.1' },
      );
      const same = await run(
        rule,
        { version: '2.0' },
        {},
        { latestVersion: '2.0' },
      );

      expect(moved.result.verified).toBe(0);
      expect(same.result.verified).toBe(0);
    });

    it('still resolves an open row whose event aged out', async () => {
      const { result } = await run(
        'rank.investigate_drop',
        { changedAt: '2026-07-01' },
        { status: 'OPEN', closedAt: null },
      );

      expect(result.resolved).toBe(1);
    });

    it('writes nothing for the aged out row, not even the first miss', async () => {
      const evidence = { changedAt: '2026-07-01' };
      const done = await run('rank.investigate_drop', evidence, {
        missedSince: null,
      });
      const open = await run('rank.investigate_drop', evidence, {
        status: 'OPEN',
        closedAt: null,
        missedSince: null,
      });

      expect(done.prisma.updated).toEqual([]);
      expect(open.prisma.updated.map(({ data }) => data)).toEqual([
        { missedSince: NOW },
      ]);
    });

    it('leaves a row with unreadable evidence on the old path', async () => {
      const { result } = await run('rank.investigate_drop', {});

      expect(result.verified).toBe(1);
    });
  });

  describe('a drop that lasts', () => {
    const subject = {
      rule: 'rank.investigate_unexplained_drop' as const,
      appId: 'app_1',
      store: 'APP_STORE' as const,
      country: 'us',
      keywordId: null,
      discriminator: null,
    };
    const fingerprint = actionFingerprint(subject);
    const drop: DetectedAction = {
      ...subject,
      terms: { reach: 1, severity: 1, confidence: 0.9 },
      evidence: {
        rule: 'rank.investigate_unexplained_drop',
        country: 'us',
        visibilityBefore: 63.1,
        visibilityAfter: 20.2,
        visibilityDelta: 42.9,
        windowDays: 14,
        trackedKeywords: 5,
        droppedKeywords: [],
        meanVolatility: null,
        lastOwnChangeAt: null,
        since: '2026-07-10',
      },
    };
    const run = async (
      row: Partial<Row>,
      detections: DetectedAction[],
      app: Partial<ActionContextApp> = {},
    ) => {
      useDetectors([
        { rule: 'rank.investigate_unexplained_drop', detect: () => detections },
      ]);
      const prisma = buildPrisma(
        storedRow(fingerprint, {
          rule: 'rank.investigate_unexplained_drop',
          lastSeenAt: daysBeforeNow(1),
          ...row,
        }),
      );
      const result = await generatorFor(
        actionContext([contextApp(app)], { workspaceId: 'ws_default' }),
        prisma,
      ).generateForWorkspace(budget, NOW);
      return { prisma, result };
    };

    it('keeps an open drop open while its rule still fires from the anchor', async () => {
      const { prisma, result } = await run({ missedSince: MISSED_YESTERDAY }, [
        drop,
      ]);

      expect(result).toMatchObject({ resolved: 0, refreshed: 1 });
      expect(prisma.updated[0].data).toMatchObject({
        evidence: drop.evidence,
        missedSince: null,
      });
    });

    it('never confirms a done drop that still fires', async () => {
      const recent = await run({ status: 'DONE', closedAt: daysBeforeNow(3) }, [
        drop,
      ]);
      const old = await run(
        {
          status: 'DONE',
          closedAt: daysBeforeNow(ACTION_REOPEN_AFTER_DAYS),
        },
        [drop],
      );

      expect(recent.result).toMatchObject({ touched: 1, verified: 0 });
      expect(old.result).toMatchObject({ reopened: 1, verified: 0 });
    });

    it('never confirms a done drop whose anchor ran out while it was down', async () => {
      const anchoredSince = (days: number) => ({
        anchors: new Map([
          [
            fingerprint,
            { since: dateDaysAgo(NOW, days), evidence: drop.evidence },
          ],
        ]),
      });
      const done = {
        status: 'DONE',
        closedAt: daysBeforeNow(20),
        missedSince: MISSED_YESTERDAY,
      };

      const expired = await run(done, [], anchoredSince(28));
      const held = await run(done, [], anchoredSince(10));

      expect(expired.result.verified).toBe(0);
      expect(expired.prisma.updated.map(({ data }) => data)).toEqual([
        { missedSince: null },
      ]);
      expect(held.result.verified).toBe(1);
    });
  });
});
