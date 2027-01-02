import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SERP_DEPTH } from '@asobeast/shared';
import { ListingTextBackfillService } from '../changes/listing-text-backfill.service';
import { Env } from '../config/env';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import { RetentionService } from './retention.service';
import { RETENTION_CHUNK_ROWS } from './retention/delete-in-chunks';
import { pruneRankings, pruneSnapshots } from './retention/history-retention';

jest.mock('./retention/history-retention');

const rankings = jest.mocked(pruneRankings);
const snapshots = jest.mocked(pruneSnapshots);

type Days = Partial<Record<keyof Env, number>>;

const buildConfig = (days: Days): ConfigService<Env, true> => {
  const values: Days = {
    RETENTION_RANKINGS_DAYS: 365,
    RETENTION_SERP_DAYS: 90,
    RETENTION_SERP_DEEP_DAYS: 30,
    RETENTION_SHELF_DAYS: 365,
    RETENTION_SNAPSHOTS_DAYS: 180,
    RETENTION_CATEGORY_RANKS_DAYS: 365,
    RETENTION_CHARTS_DAYS: 365,
    RETENTION_CHANGE_EVENTS_DAYS: 0,
    RETENTION_DELIVERIES_DAYS: 30,
    RETENTION_AUDIT_SCORES_DAYS: 0,
    RETENTION_ALERT_EVENTS_DAYS: 30,
    RETENTION_ACTIONS_DAYS: 180,
    RETENTION_BILLING_EVENTS_DAYS: 90,
    RETENTION_KEYWORD_INSPECTIONS_DAYS: 180,
    RETENTION_AI_CALLS_DAYS: 400,
    RETENTION_STORE_REPORTS_DAYS: 35,
    ...days,
  };
  return {
    get: jest.fn((key: keyof Env) => values[key]),
  } as unknown as ConfigService<Env, true>;
};

const buildPrisma = () => ({
  dailyRun: {
    findFirst: jest.fn().mockResolvedValue(null),
    deleteMany: jest.fn().mockResolvedValue({ count: 21 }),
  },
  $queryRaw: jest.fn().mockResolvedValue([{ oldest: null }]),
  $executeRaw: jest.fn().mockResolvedValue(2),
  playShortDescription: {
    deleteMany: jest.fn().mockResolvedValue({ count: 20 }),
  },
  shelfEntry: { deleteMany: jest.fn().mockResolvedValue({ count: 19 }) },
  shelfRead: { deleteMany: jest.fn().mockResolvedValue({ count: 4 }) },
  categoryRank: { deleteMany: jest.fn().mockResolvedValue({ count: 3 }) },
  changeEvent: { deleteMany: jest.fn().mockResolvedValue({ count: 4 }) },
  alertDelivery: { deleteMany: jest.fn().mockResolvedValue({ count: 6 }) },
  alertEvent: { deleteMany: jest.fn().mockResolvedValue({ count: 9 }) },
  billingEvent: { deleteMany: jest.fn().mockResolvedValue({ count: 11 }) },
  keywordInspection: {
    deleteMany: jest.fn().mockResolvedValue({ count: 18 }),
  },
  suggestProbe: { deleteMany: jest.fn().mockResolvedValue({ count: 7 }) },
  keywordDiscovery: {
    deleteMany: jest.fn().mockResolvedValue({ count: 17 }),
  },
  auditScore: { deleteMany: jest.fn().mockResolvedValue({ count: 8 }) },
  actionItem: { deleteMany: jest.fn().mockResolvedValue({ count: 10 }) },
  aiCall: {
    deleteMany: jest.fn().mockResolvedValue({ count: 12 }),
    updateMany: jest.fn().mockResolvedValue({ count: 13 }),
  },
  screenshotText: { deleteMany: jest.fn().mockResolvedValue({ count: 14 }) },
  chartCapture: { deleteMany: jest.fn().mockResolvedValue({ count: 15 }) },
  storeReportInstance: {
    deleteMany: jest.fn().mockResolvedValue({ count: 16 }),
  },
  session: { deleteMany: jest.fn().mockResolvedValue({ count: 16 }) },
});

const crossTenant = new CrossTenantAccess(new WorkspaceContext());
const backfill = {
  backfill: jest.fn<Promise<{ count: number; complete: boolean }>, [Date?]>(),
};

beforeEach(() => {
  rankings.mockReset().mockResolvedValue(1);
  snapshots.mockReset().mockResolvedValue(5);
  backfill.backfill.mockReset().mockResolvedValue({ count: 0, complete: true });
});

describe('RetentionService', () => {
  it('issues no delete for a disabled rule', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_RANKINGS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(rankings).not.toHaveBeenCalled();
    expect(deleted.keywordRanking).toBe(0);
  });

  it('computes the cutoff at UTC midnight minus the retention window', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_RANKINGS_DAYS: 10 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    await service.prune();

    expect(rankings).toHaveBeenCalledWith(
      prisma,
      new Date('2026-07-03T00:00:00.000Z'),
    );
    jest.useRealTimers();
  });

  it('prunes daily runs with the rankings window', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_RANKINGS_DAYS: 10 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.dailyRun.deleteMany).toHaveBeenCalledWith({
      where: { date: { lt: new Date('2026-07-03T00:00:00.000Z') } },
    });
    expect(deleted.dailyRun).toBe(21);
    jest.useRealTimers();
  });

  it('keeps the newest finished daily run past the window, so health still sees it', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    prisma.dailyRun.findFirst.mockResolvedValue({
      date: new Date('2026-06-20T00:00:00.000Z'),
    });
    const service = new RetentionService(
      buildConfig({ RETENTION_RANKINGS_DAYS: 10 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    await service.prune();

    expect(prisma.dailyRun.deleteMany).toHaveBeenCalledWith({
      where: { date: { lt: new Date('2026-06-20T00:00:00.000Z') } },
    });
    jest.useRealTimers();
  });

  it('keeps the run that finished last, the one health reports, whatever its day', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_RANKINGS_DAYS: 10 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    await service.prune();

    expect(prisma.dailyRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { completedAt: { not: null } },
        orderBy: { completedAt: 'desc' },
      }),
    );
  });

  it('keeps every daily run when rankings are kept forever', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_RANKINGS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.dailyRun.deleteMany).not.toHaveBeenCalled();
    expect(deleted.dailyRun).toBe(0);
  });

  it('prunes kept short descriptions once no kept search day can read them', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_SERP_DAYS: 90 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.playShortDescription.deleteMany).toHaveBeenCalledWith({
      where: { day: { lt: new Date('2026-08-18T00:00:00.000Z') } },
    });
    expect(deleted.playShortDescription).toBe(20);
    jest.useRealTimers();
  });

  it('keeps short descriptions forever when the search days are kept forever', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_SERP_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.playShortDescription.deleteMany).not.toHaveBeenCalled();
    expect(deleted.playShortDescription).toBe(0);
  });

  it('prunes snapshots with their own window and keeps them all at 0 days', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const serviceWith = (days: number) =>
      new RetentionService(
        buildConfig({ RETENTION_SNAPSHOTS_DAYS: days }),
        prisma as unknown as PrismaService,
        crossTenant,
        backfill as unknown as ListingTextBackfillService,
      );

    expect((await serviceWith(0).prune()).appSnapshot).toBe(0);
    expect(snapshots).not.toHaveBeenCalled();

    expect((await serviceWith(10).prune()).appSnapshot).toBe(5);
    expect(snapshots).toHaveBeenCalledWith(
      prisma,
      new Date('2026-07-03T00:00:00.000Z'),
    );
    jest.useRealTimers();
  });

  it('prunes store report instances older than the configured days', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_STORE_REPORTS_DAYS: 35 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.storeReportInstance).toBe(16);
    expect(prisma.storeReportInstance.deleteMany).toHaveBeenCalledWith({
      where: { fetchedAt: { lt: new Date('2026-06-08T00:00:00.000Z') } },
    });
    jest.useRealTimers();
  });

  it('keeps every store report instance at zero', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_STORE_REPORTS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.storeReportInstance.deleteMany).not.toHaveBeenCalled();
    expect(deleted.storeReportInstance).toBe(0);
  });

  it('prunes the alert delivery log with its own knob', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_DELIVERIES_DAYS: 30 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.alertDelivery).toBe(6);
    const [{ where }] = prisma.alertDelivery.deleteMany.mock.calls[0] as [
      { where: { createdAt: { lt: Date } } },
    ];
    expect(where.createdAt.lt).toEqual(new Date('2026-06-13T00:00:00.000Z'));
    jest.useRealTimers();
  });

  it('keeps deliveries forever when the knob is zero', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_DELIVERIES_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.alertDelivery.deleteMany).not.toHaveBeenCalled();
    expect(deleted.alertDelivery).toBe(0);
  });

  it('prunes only flushed alert events by their own knob', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_ALERT_EVENTS_DAYS: 30 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.alertEvent).toBe(9);
    const [{ where }] = prisma.alertEvent.deleteMany.mock.calls[0] as [
      { where: { flushedAt: { not: null; lt: Date } } },
    ];
    expect(where.flushedAt.lt).toEqual(new Date('2026-06-13T00:00:00.000Z'));
    expect(where.flushedAt.not).toBeNull();
    jest.useRealTimers();
  });

  it('prunes the shelf reads before the shelf rows by their own knob and reports the sum', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_SHELF_DAYS: 365 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.shelfEntry).toBe(23);
    const [readCall] = prisma.shelfRead.deleteMany.mock.calls as [
      { where: { date: { lt: Date } } }[],
    ];
    expect(readCall[0].where.date.lt).toEqual(
      new Date('2025-07-13T00:00:00.000Z'),
    );
    const [entryCall] = prisma.shelfEntry.deleteMany.mock.calls as [
      { where: { date: { lt: Date } } }[],
    ];
    expect(entryCall[0].where.date.lt).toEqual(
      new Date('2025-07-13T00:00:00.000Z'),
    );
    expect(
      prisma.shelfRead.deleteMany.mock.invocationCallOrder[0],
    ).toBeLessThan(prisma.shelfEntry.deleteMany.mock.invocationCallOrder[0]);
    jest.useRealTimers();
  });

  it('keeps the shelf reads and rows forever when the knob is zero', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_SHELF_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.shelfEntry.deleteMany).not.toHaveBeenCalled();
    expect(prisma.shelfRead.deleteMany).not.toHaveBeenCalled();
    expect(deleted.shelfEntry).toBe(0);
  });

  it('prunes audit scores by their own knob', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_AUDIT_SCORES_DAYS: 365 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.auditScore).toBe(8);
    const [{ where }] = prisma.auditScore.deleteMany.mock.calls[0] as [
      { where: { date: { lt: Date } } },
    ];
    expect(where.date.lt).toEqual(new Date('2025-07-13T00:00:00.000Z'));
    jest.useRealTimers();
  });

  it('keeps audit scores forever when the knob is zero', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_AUDIT_SCORES_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.auditScore.deleteMany).not.toHaveBeenCalled();
    expect(deleted.auditScore).toBe(0);
  });

  it('prunes stored stripe payloads by their own knob', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_BILLING_EVENTS_DAYS: 90 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.billingEvent).toBe(11);
    const [{ where }] = prisma.billingEvent.deleteMany.mock.calls[0] as [
      { where: { receivedAt: { lt: Date } } },
    ];
    expect(where.receivedAt.lt).toEqual(new Date('2026-04-14T00:00:00.000Z'));
    jest.useRealTimers();
  });

  it('keeps stored stripe payloads forever when the knob is zero', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_BILLING_EVENTS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.billingEvent.deleteMany).not.toHaveBeenCalled();
    expect(deleted.billingEvent).toBe(0);
  });

  it('prunes keyword inspections by their own knob', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_KEYWORD_INSPECTIONS_DAYS: 180 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.keywordInspection).toBe(18);
    const [{ where }] = prisma.keywordInspection.deleteMany.mock.calls[0] as [
      { where: { requestedAt: { lt: Date } } },
    ];
    expect(where.requestedAt.lt).toEqual(new Date('2026-01-14T00:00:00.000Z'));
    jest.useRealTimers();
  });

  it('keeps keyword inspections forever when the knob is zero', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_KEYWORD_INSPECTIONS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.keywordInspection.deleteMany).not.toHaveBeenCalled();
    expect(deleted.keywordInspection).toBe(0);
  });

  it('runs one rule at a time, so a slow table takes one connection', async () => {
    const prisma = buildPrisma();
    let finishSlow: (result: { count: number }) => void = () => undefined;
    prisma.shelfRead.deleteMany.mockReturnValue(
      new Promise((resolve) => {
        finishSlow = resolve;
      }),
    );
    const service = new RetentionService(
      buildConfig({}),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const pruning = service.prune();
    await new Promise((resolve) => setImmediate(resolve));

    expect(prisma.shelfRead.deleteMany).toHaveBeenCalled();
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();

    finishSlow({ count: 4 });
    await pruning;
    expect(prisma.session.deleteMany).toHaveBeenCalled();
  });

  it('runs remaining pruners when one fails', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    rankings.mockRejectedValue(new Error('boom'));
    prisma.$queryRaw.mockResolvedValue([
      { oldest: new Date('2026-06-12T00:00:00.000Z') },
    ]);
    const service = new RetentionService(
      buildConfig({}),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.keywordRanking).toBeUndefined();
    expect(deleted.serpEntry).toBe(2);
    jest.useRealTimers();
  });

  describe('search results', () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const pruneSerp = async (days: Days, oldest: string) => {
      const prisma = buildPrisma();
      prisma.$queryRaw.mockResolvedValue([
        { oldest: new Date(`${oldest}T00:00:00.000Z`) },
      ]);
      const service = new RetentionService(
        buildConfig(days),
        prisma as unknown as PrismaService,
        crossTenant,
        backfill as unknown as ListingTextBackfillService,
      );
      const deleted = await service.prune();
      const calls = prisma.$executeRaw.mock.calls as [
        TemplateStringsArray,
        ...unknown[],
      ][];
      return { deleted, walked: calls.map(([, ...values]) => values) };
    };

    it('prunes every old day and the rows below the top 10 sooner, reporting the sum', async () => {
      const { deleted, walked } = await pruneSerp(
        { RETENTION_SERP_DAYS: 31, RETENTION_SERP_DEEP_DAYS: 30 },
        '2026-06-11',
      );

      expect(walked).toEqual([
        ['2026-06-11', 0, RETENTION_CHUNK_ROWS],
        ['2026-06-12', SERP_DEPTH, RETENTION_CHUNK_ROWS],
      ]);
      expect(deleted.serpEntry).toBe(4);
    });

    it('keeps the rows below the top 10 as long as the top 10 at 0', async () => {
      const { walked } = await pruneSerp(
        { RETENTION_SERP_DAYS: 90, RETENTION_SERP_DEEP_DAYS: 0 },
        '2026-04-13',
      );

      expect(walked).toEqual([['2026-04-13', 0, RETENTION_CHUNK_ROWS]]);
    });

    it('still prunes the rows below the top 10 when the top 10 is kept forever', async () => {
      const { walked } = await pruneSerp(
        { RETENTION_SERP_DAYS: 0, RETENTION_SERP_DEEP_DAYS: 30 },
        '2026-06-12',
      );

      expect(walked).toEqual([
        ['2026-06-12', SERP_DEPTH, RETENTION_CHUNK_ROWS],
      ]);
    });

    it('deletes no search result when both windows are 0', async () => {
      const { deleted, walked } = await pruneSerp(
        { RETENTION_SERP_DAYS: 0, RETENTION_SERP_DEEP_DAYS: 0 },
        '2026-04-13',
      );

      expect(walked).toEqual([]);
      expect(deleted.serpEntry).toBe(0);
    });
  });

  it('rethrows when every pruner fails', async () => {
    const prisma = buildPrisma();
    const boom = () => Promise.reject(new Error('boom'));
    rankings.mockImplementation(boom);
    backfill.backfill.mockImplementation(boom);
    prisma.dailyRun.deleteMany.mockImplementation(boom);
    prisma.$queryRaw.mockImplementation(boom);
    prisma.playShortDescription.deleteMany.mockImplementation(boom);
    prisma.shelfEntry.deleteMany.mockImplementation(boom);
    prisma.shelfRead.deleteMany.mockImplementation(boom);
    prisma.categoryRank.deleteMany.mockImplementation(boom);
    prisma.changeEvent.deleteMany.mockImplementation(boom);
    prisma.alertDelivery.deleteMany.mockImplementation(boom);
    prisma.alertEvent.deleteMany.mockImplementation(boom);
    prisma.suggestProbe.deleteMany.mockImplementation(boom);
    prisma.keywordDiscovery.deleteMany.mockImplementation(boom);
    snapshots.mockImplementation(boom);
    prisma.auditScore.deleteMany.mockImplementation(boom);
    prisma.actionItem.deleteMany.mockImplementation(boom);
    prisma.billingEvent.deleteMany.mockImplementation(boom);
    prisma.keywordInspection.deleteMany.mockImplementation(boom);
    prisma.aiCall.deleteMany.mockImplementation(boom);
    prisma.aiCall.updateMany.mockImplementation(boom);
    prisma.screenshotText.deleteMany.mockImplementation(boom);
    prisma.chartCapture.deleteMany.mockImplementation(boom);
    prisma.storeReportInstance.deleteMany.mockImplementation(boom);
    prisma.session.deleteMany.mockImplementation(boom);
    const service = new RetentionService(
      buildConfig({
        RETENTION_CHANGE_EVENTS_DAYS: 30,
        RETENTION_AUDIT_SCORES_DAYS: 365,
      }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const error = jest.spyOn(Logger.prototype, 'error').mockReturnValue();

    await expect(service.prune()).rejects.toThrow(
      'data retention failed for every table',
    );
    expect(error).toHaveBeenCalledWith(
      'retention keywordRanking failed',
      expect.objectContaining({ message: 'boom' }),
    );
  });
});

describe('RetentionService action pruning', () => {
  it('prunes only closed actions that stopped firing before the cutoff, by closedAt or resolvedAt', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-13T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_ACTIONS_DAYS: 180 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.actionItem).toBe(10);
    const [{ where }] = prisma.actionItem.deleteMany.mock.calls[0] as [
      {
        where: {
          status: { in: string[] };
          lastSeenAt: unknown;
          OR: Array<Record<string, unknown>>;
        };
      },
    ];
    const cutoff = new Date('2026-01-14T00:00:00.000Z');
    expect(where.status.in).toEqual(['DONE', 'DISMISSED', 'RESOLVED']);
    expect(where.lastSeenAt).toEqual({ lt: cutoff });
    expect(where.OR).toEqual([
      { closedAt: { lt: cutoff } },
      { closedAt: null, resolvedAt: { lt: cutoff } },
    ]);
    jest.useRealTimers();
  });

  it('never prunes open or snoozed actions by age', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_ACTIONS_DAYS: 1 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    await service.prune();

    const [{ where }] = prisma.actionItem.deleteMany.mock.calls[0] as [
      { where: { status: { in: string[] } } },
    ];
    expect(where.status.in).not.toContain('OPEN');
    expect(where.status.in).not.toContain('SNOOZED');
  });

  it('keeps actions forever when the knob is zero', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_ACTIONS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.actionItem.deleteMany).not.toHaveBeenCalled();
    expect(deleted.actionItem).toBe(0);
  });

  it('deletes nothing when every window is set to retain forever', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({
        RETENTION_RANKINGS_DAYS: 0,
        RETENTION_SERP_DAYS: 0,
        RETENTION_SERP_DEEP_DAYS: 0,
        RETENTION_SHELF_DAYS: 0,
        RETENTION_SNAPSHOTS_DAYS: 0,
        RETENTION_CATEGORY_RANKS_DAYS: 0,
        RETENTION_CHARTS_DAYS: 0,
        RETENTION_CHANGE_EVENTS_DAYS: 0,
        RETENTION_DELIVERIES_DAYS: 0,
        RETENTION_AUDIT_SCORES_DAYS: 0,
        RETENTION_ALERT_EVENTS_DAYS: 0,
        RETENTION_ACTIONS_DAYS: 0,
        RETENTION_BILLING_EVENTS_DAYS: 0,
        RETENTION_KEYWORD_INSPECTIONS_DAYS: 0,
        RETENTION_AI_CALLS_DAYS: 0,
        RETENTION_STORE_REPORTS_DAYS: 0,
      }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    const {
      listingText,
      suggestProbe,
      keywordDiscovery,
      aiCallReservation,
      screenshotText,
      session,
      ...configurable
    } = deleted;
    expect(Object.values(configurable).every((count) => count === 0)).toBe(
      true,
    );
    expect(listingText).toBeGreaterThanOrEqual(0);
    expect(backfill.backfill).toHaveBeenCalledTimes(1);
    expect(suggestProbe).toBeGreaterThanOrEqual(0);
    expect(keywordDiscovery).toBeGreaterThanOrEqual(0);
    expect(aiCallReservation).toBeGreaterThanOrEqual(0);
    expect(screenshotText).toBeGreaterThanOrEqual(0);
    expect(session).toBeGreaterThanOrEqual(0);
    for (const table of [
      prisma.shelfEntry,
      prisma.shelfRead,
      prisma.categoryRank,
      prisma.changeEvent,
      prisma.alertDelivery,
      prisma.alertEvent,
      prisma.auditScore,
      prisma.actionItem,
      prisma.billingEvent,
      prisma.keywordInspection,
      prisma.chartCapture,
    ]) {
      expect(table.deleteMany).not.toHaveBeenCalled();
    }
    expect(rankings).not.toHaveBeenCalled();
    expect(snapshots).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });
});

describe('RetentionService keyword discoveries', () => {
  afterEach(() => jest.useRealTimers());

  it('prunes discoveries not proposed for sixty days and keeps every dismissed one and every one queued this week', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-05T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({}),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.keywordDiscovery).toBe(17);
    expect(prisma.keywordDiscovery.deleteMany).toHaveBeenCalledWith({
      where: {
        seenAt: { lt: new Date('2026-09-06T00:00:00.000Z') },
        dismissedAt: null,
        OR: [
          { queuedAt: null },
          { queuedAt: { lt: new Date('2026-11-02T00:00:00.000Z') } },
        ],
      },
    });
  });

  it('keeps the other rules running when the discovery prune fails', async () => {
    const prisma = buildPrisma();
    prisma.keywordDiscovery.deleteMany.mockRejectedValue(new Error('boom'));
    const service = new RetentionService(
      buildConfig({}),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.keywordDiscovery).toBeUndefined();
    expect(deleted.suggestProbe).toBe(7);
  });
});

describe('RetentionService screenshot text cache', () => {
  it('prunes cached screenshot text not used for ninety days', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-07T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({}),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.screenshotText).toBe(14);
    const [{ where }] = prisma.screenshotText.deleteMany.mock.calls[0] as [
      { where: { usedAt: { lt: Date } } },
    ];
    expect(where.usedAt.lt).toEqual(new Date('2026-07-09T00:00:00.000Z'));
    jest.useRealTimers();
  });

  it('keeps pruning the cache when the snapshot window is disabled', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_SNAPSHOTS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    await service.prune();

    expect(prisma.screenshotText.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('survives a failing cache prune and still reports the other tables', async () => {
    const prisma = buildPrisma();
    prisma.screenshotText.deleteMany.mockRejectedValue(new Error('locked'));
    const service = new RetentionService(
      buildConfig({}),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.screenshotText).toBeUndefined();
    expect(deleted.keywordRanking).toBe(1);
  });
});

describe('RetentionService ai call ledger', () => {
  const NOW = new Date('2026-10-17T09:30:00.000Z');

  const pruneAt = async (days: number) => {
    jest.useFakeTimers().setSystemTime(NOW);
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_AI_CALLS_DAYS: days }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );
    const deleted = await service.prune();
    jest.useRealTimers();
    return { prisma, deleted };
  };

  const prunedBefore = (prisma: ReturnType<typeof buildPrisma>): Date => {
    const [{ where }] = prisma.aiCall.deleteMany.mock.calls[0] as [
      { where: { createdAt: { lt: Date } } },
    ];
    return where.createdAt.lt;
  };

  it('prunes ai calls older than the retention', async () => {
    const { prisma, deleted } = await pruneAt(400);

    expect(prunedBefore(prisma)).toEqual(new Date('2025-09-12T00:00:00.000Z'));
    expect(deleted.aiCall).toBe(12);
  });

  it('keeps the current month whatever the retention', async () => {
    const { prisma } = await pruneAt(1);

    expect(prunedBefore(prisma)).toEqual(new Date('2026-10-01T00:00:00.000Z'));
  });

  it('releases reservations older than an hour', async () => {
    const { prisma, deleted } = await pruneAt(400);

    expect(prisma.aiCall.updateMany).toHaveBeenCalledWith({
      where: {
        status: 'reserved',
        createdAt: { lt: new Date('2026-10-17T08:30:00.000Z') },
      },
      data: { status: 'released', settledAt: NOW },
    });
    expect(deleted.aiCallReservation).toBe(13);
  });

  it('keeps ai calls forever at 0 and still releases abandoned reservations', async () => {
    const { prisma, deleted } = await pruneAt(0);

    expect(prisma.aiCall.deleteMany).not.toHaveBeenCalled();
    expect(deleted.aiCall).toBe(0);
    expect(prisma.aiCall.updateMany).toHaveBeenCalledTimes(1);
  });
});

describe('RetentionService top charts', () => {
  afterEach(() => jest.useRealTimers());

  it('prunes chart captures older than the window', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-15T09:30:00.000Z'));
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_CHARTS_DAYS: 30 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.chartCapture.deleteMany).toHaveBeenCalledWith({
      where: { date: { lt: new Date('2026-09-15T00:00:00.000Z') } },
    });
    expect(deleted.chartCapture).toBe(15);
  });

  it('keeps chart captures forever at 0', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_CHARTS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(prisma.chartCapture.deleteMany).not.toHaveBeenCalled();
    expect(deleted.chartCapture).toBe(0);
  });
});

describe('RetentionService session pruning', () => {
  it('prunes every session that has expired and none that is still live', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({}),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const before = Date.now();
    const deleted = await service.prune();

    expect(deleted.session).toBe(16);
    const [{ where }] = prisma.session.deleteMany.mock.calls[0] as [
      { where: { expiresAt: { lt: Date } } },
    ];
    expect(where.expiresAt.lt.getTime()).toBeGreaterThanOrEqual(before);
    expect(where.expiresAt.lt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('prunes sessions even when every configurable window retains forever', async () => {
    const prisma = buildPrisma();
    const service = new RetentionService(
      buildConfig({ RETENTION_RANKINGS_DAYS: 0 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    await service.prune();

    expect(prisma.session.deleteMany).toHaveBeenCalledTimes(1);
  });
});

describe('RetentionService listing text backfill', () => {
  it('runs the listing text backfill before pruning change events and snapshots', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const prisma = buildPrisma();
    backfill.backfill.mockResolvedValue({ count: 3, complete: true });
    const service = new RetentionService(
      buildConfig({ RETENTION_CHANGE_EVENTS_DAYS: 30 }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.listingText).toBe(3);
    expect(deleted.changeEvent).toBe(4);
    expect(deleted.appSnapshot).toBe(5);
    expect(warnSpy).not.toHaveBeenCalled();
    expect(backfill.backfill.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.changeEvent.deleteMany.mock.invocationCallOrder[0],
    );
    expect(backfill.backfill.mock.invocationCallOrder[0]).toBeLessThan(
      snapshots.mock.invocationCallOrder[0],
    );
    warnSpy.mockRestore();
  });

  it('skips pruning change events and snapshots when the backfill does not finish while still running other rules', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const prisma = buildPrisma();
    backfill.backfill.mockResolvedValue({ count: 2, complete: false });
    const service = new RetentionService(
      buildConfig({
        RETENTION_CHANGE_EVENTS_DAYS: 30,
        RETENTION_SNAPSHOTS_DAYS: 180,
      }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.listingText).toBe(2);
    expect(deleted.changeEvent).toBeUndefined();
    expect(deleted.appSnapshot).toBeUndefined();
    expect(prisma.changeEvent.deleteMany).not.toHaveBeenCalled();
    expect(snapshots).not.toHaveBeenCalled();
    expect(deleted.session).toBe(16);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      'retention skipped changeEvent and appSnapshot because the listing text backfill did not finish',
    );
    warnSpy.mockRestore();
  });

  it('skips pruning change events and snapshots when the backfill throws while still running other rules', async () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const prisma = buildPrisma();
    const failure = new Error('backfill failed');
    backfill.backfill.mockRejectedValue(failure);
    const service = new RetentionService(
      buildConfig({
        RETENTION_CHANGE_EVENTS_DAYS: 30,
        RETENTION_SNAPSHOTS_DAYS: 180,
      }),
      prisma as unknown as PrismaService,
      crossTenant,
      backfill as unknown as ListingTextBackfillService,
    );

    const deleted = await service.prune();

    expect(deleted.listingText).toBeUndefined();
    expect(deleted.changeEvent).toBeUndefined();
    expect(deleted.appSnapshot).toBeUndefined();
    expect(prisma.changeEvent.deleteMany).not.toHaveBeenCalled();
    expect(snapshots).not.toHaveBeenCalled();
    expect(deleted.session).toBe(16);
    expect(errorSpy).toHaveBeenCalledWith(
      'retention listingText failed',
      failure,
    );
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      'retention skipped changeEvent and appSnapshot because the listing text backfill failed',
    );
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
