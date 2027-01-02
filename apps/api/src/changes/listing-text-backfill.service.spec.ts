import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import {
  BACKFILL_BUDGET_MS,
  ListingTextBackfillService,
} from './listing-text-backfill.service';
import { textHash } from './listing-texts';

interface MockPrisma {
  $queryRaw: jest.Mock;
  listingText: {
    createMany: jest.Mock;
    findMany: jest.Mock;
    upsert: jest.Mock;
  };
  changeEvent: {
    findFirst: jest.Mock;
    updateMany: jest.Mock;
  };
}

function buildService(retentionDays = 180) {
  const prisma: MockPrisma = {
    $queryRaw: jest.fn(),
    listingText: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(),
    },
    changeEvent: {
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const config = {
    get: jest.fn((key: keyof Env) =>
      key === 'RETENTION_SNAPSHOTS_DAYS' ? retentionDays : undefined,
    ),
  } as unknown as ConfigService<Env, true>;
  const crossTenant = new CrossTenantAccess(new WorkspaceContext());
  const service = new ListingTextBackfillService(
    prisma as unknown as PrismaService,
    config,
    crossTenant,
  );
  return { service, prisma, config };
}

describe('ListingTextBackfillService', () => {
  const NOW = new Date('2026-12-20T03:00:00.000Z');
  const T1 = new Date('2026-12-10T00:00:00.000Z');
  const T2 = new Date('2026-12-12T00:00:00.000Z');
  const T3 = new Date('2026-12-15T00:00:00.000Z');

  it('skips an app without snapshots', async () => {
    const { service, prisma } = buildService();
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'app_empty' }])
      .mockResolvedValueOnce([{ latestSnapshotAt: null }]);

    const result = await service.backfill(NOW);

    expect(result).toEqual({ count: 0, complete: true });
    expect(prisma.listingText.createMany).not.toHaveBeenCalled();
    expect(prisma.changeEvent.findFirst).not.toHaveBeenCalled();
    expect(prisma.changeEvent.updateMany).not.toHaveBeenCalled();
  });

  it('skips an app whose texts are up to date and has no unlinked text events in the window', async () => {
    const { service, prisma } = buildService(30);
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'app_done' }])
      .mockResolvedValueOnce([{ latestSnapshotAt: T1 }])
      .mockResolvedValueOnce([{ latestTextAt: T2 }]);
    prisma.changeEvent.findFirst.mockResolvedValue(null);

    const result = await service.backfill(NOW);

    expect(result).toEqual({ count: 0, complete: true });
    expect(prisma.changeEvent.findFirst).toHaveBeenCalledWith({
      where: {
        appId: 'app_done',
        field: { in: ['summary', 'description'] },
        afterTextId: null,
        capturedAt: {
          gte: new Date(NOW.getTime() - 32 * 24 * 60 * 60 * 1000),
        },
      },
      select: { id: true },
    });
    expect(prisma.listingText.createMany).not.toHaveBeenCalled();
    expect(prisma.changeEvent.updateMany).not.toHaveBeenCalled();
  });

  it('runs the app when stored texts are up to date but an unlinked event exists in the window', async () => {
    const { service, prisma } = buildService(0);
    const afterText = 'Updated body';
    const afterHash = textHash(afterText);
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'app_1' }])
      .mockResolvedValueOnce([{ latestSnapshotAt: T1 }])
      .mockResolvedValueOnce([{ latestTextAt: T2 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'ev_1',
          country: null,
          localization: null,
          field: 'description',
          before: null,
          after: String(afterText.length),
          capturedAt: T2,
        },
      ])
      .mockResolvedValueOnce([
        { id: 'snap_2', capturedAt: T2, text: afterText },
      ]);
    prisma.changeEvent.findFirst.mockResolvedValue({ id: 'ev_1' });
    prisma.listingText.findMany.mockResolvedValue([
      { id: 'lt_2', hash: afterHash },
    ]);

    const result = await service.backfill(NOW);

    expect(result).toEqual({ count: 1, complete: true });
    expect(prisma.changeEvent.findFirst).toHaveBeenCalledWith({
      where: {
        appId: 'app_1',
        field: { in: ['summary', 'description'] },
        afterTextId: null,
      },
      select: { id: true },
    });
    expect(prisma.changeEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 'ev_1', afterTextId: null },
      data: { afterTextId: 'lt_2' },
    });
  });

  it('stores missing snapshot texts in bulk and links matching events', async () => {
    const { service, prisma } = buildService(180);
    const beforeText = 'Old description';
    const afterText = 'Привет 🚀';
    const beforeHash = textHash(beforeText);
    const afterHash = textHash(afterText);

    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'app_1' }])
      .mockResolvedValueOnce([{ latestSnapshotAt: T2 }])
      .mockResolvedValueOnce([{ latestTextAt: null }])
      .mockResolvedValueOnce([
        { field: 'description', text: beforeText, hash: beforeHash },
        { field: 'description', text: afterText, hash: afterHash },
      ])
      .mockResolvedValueOnce([
        { field: 'summary', text: 'Short', hash: textHash('Short') },
      ])
      .mockResolvedValueOnce([
        {
          id: 'ev_1',
          country: 'de',
          localization: 'de',
          field: 'description',
          before: String(beforeText.length),
          after: String(afterText.length),
          capturedAt: T2,
        },
      ])
      .mockResolvedValueOnce([{ id: 's2', capturedAt: T2, text: afterText }])
      .mockResolvedValueOnce([{ id: 's1', capturedAt: T1, text: beforeText }]);
    prisma.listingText.createMany.mockResolvedValue({ count: 3 });
    prisma.listingText.findMany.mockResolvedValue([
      { id: 'lt_old', hash: beforeHash },
      { id: 'lt_new', hash: afterHash },
    ]);

    const result = await service.backfill(NOW);

    expect(result).toEqual({ count: 4, complete: true });
    expect(prisma.listingText.createMany).toHaveBeenCalledWith({
      data: [
        {
          appId: 'app_1',
          field: 'description',
          text: beforeText,
          hash: beforeHash,
        },
        {
          appId: 'app_1',
          field: 'description',
          text: afterText,
          hash: afterHash,
        },
        {
          appId: 'app_1',
          field: 'summary',
          text: 'Short',
          hash: textHash('Short'),
        },
      ],
      skipDuplicates: true,
    });
    expect(prisma.changeEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 'ev_1', afterTextId: null },
      data: { beforeTextId: 'lt_old', afterTextId: 'lt_new' },
    });
  });

  it('links only the after side when the before snapshot is missing and skips events whose after length mismatches', async () => {
    const { service, prisma } = buildService(180);
    const afterText = 'Latest body';
    const afterHash = textHash(afterText);

    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'app_1' }])
      .mockResolvedValueOnce([{ latestSnapshotAt: T2 }])
      .mockResolvedValueOnce([{ latestTextAt: null }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'ev_mismatch',
          country: null,
          localization: null,
          field: 'description',
          before: '5',
          after: '999',
          capturedAt: T2,
        },
        {
          id: 'ev_after_only',
          country: null,
          localization: null,
          field: 'description',
          before: '50',
          after: String(afterText.length),
          capturedAt: T3,
        },
      ])
      .mockResolvedValueOnce([{ id: 's2', capturedAt: T2, text: 'Other' }])
      .mockResolvedValueOnce([{ id: 's3', capturedAt: T3, text: afterText }])
      .mockResolvedValueOnce([]);
    prisma.listingText.findMany.mockResolvedValue([
      { id: 'lt_latest', hash: afterHash },
    ]);

    const result = await service.backfill(NOW);

    expect(result).toEqual({ count: 1, complete: true });
    expect(prisma.changeEvent.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.changeEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 'ev_after_only', afterTextId: null },
      data: { afterTextId: 'lt_latest' },
    });
  });

  it('upserts a text on demand if a concurrent capture added a snapshot after step b', async () => {
    const { service, prisma } = buildService(180);
    const freshText = 'Fresh concurrent text';
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'app_1' }])
      .mockResolvedValueOnce([{ latestSnapshotAt: T2 }])
      .mockResolvedValueOnce([{ latestTextAt: null }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'ev_1',
          country: null,
          localization: null,
          field: 'description',
          before: null,
          after: String(freshText.length),
          capturedAt: T2,
        },
      ])
      .mockResolvedValueOnce([{ id: 's2', capturedAt: T2, text: freshText }]);
    prisma.listingText.findMany.mockResolvedValue([]);
    prisma.listingText.upsert.mockResolvedValue({ id: 'lt_fresh' });

    const result = await service.backfill(NOW);

    expect(result).toEqual({ count: 1, complete: true });
    expect(prisma.listingText.upsert).toHaveBeenCalledWith({
      where: {
        appId_field_hash: {
          appId: 'app_1',
          field: 'description',
          hash: textHash(freshText),
        },
      },
      create: {
        appId: 'app_1',
        field: 'description',
        text: freshText,
        hash: textHash(freshText),
      },
      update: {},
      select: { id: true },
    });
    expect(prisma.changeEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 'ev_1', afterTextId: null },
      data: { afterTextId: 'lt_fresh' },
    });
  });

  it('stops once the time budget elapses between apps and logs a warning', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const { service, prisma } = buildService();
    let clockMs = 1_000;
    const clock = jest.fn(() => clockMs);

    prisma.$queryRaw
      .mockResolvedValueOnce([
        { id: 'app_1' },
        { id: 'app_2' },
        { id: 'app_3' },
      ])
      .mockResolvedValueOnce([{ latestSnapshotAt: null }])
      .mockImplementationOnce(() => {
        clockMs += BACKFILL_BUDGET_MS;
        return Promise.resolve([{ latestSnapshotAt: null }]);
      });

    const result = await service.backfill(NOW, { clock });

    expect(result).toEqual({ count: 0, complete: false });
    expect(warn).toHaveBeenCalledWith(
      'listing text backfill stopped at its time budget and will continue on the next run',
    );
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it('stops inside snapshot text storage when the time budget elapses', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const { service, prisma } = buildService();
    let clockMs = 0;
    const clock = jest.fn(() => clockMs);

    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'app_1' }, { id: 'app_2' }])
      .mockResolvedValueOnce([{ latestSnapshotAt: T2 }])
      .mockResolvedValueOnce([{ latestTextAt: null }])
      .mockImplementationOnce(() => {
        clockMs += BACKFILL_BUDGET_MS;
        return Promise.resolve([
          { field: 'description', text: 'Body', hash: textHash('Body') },
        ]);
      });
    prisma.listingText.createMany.mockResolvedValue({ count: 1 });

    const result = await service.backfill(NOW, { clock });

    expect(result).toEqual({ count: 1, complete: false });
    expect(prisma.listingText.createMany).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'listing text backfill stopped at its time budget and will continue on the next run',
    );
    warn.mockRestore();
  });

  it('stops inside the event loop when the time budget elapses and keeps completed links', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    const { service, prisma } = buildService();
    let clockMs = 0;
    const clock = jest.fn(() => clockMs);

    const textA = 'First body';
    const textB = 'Second body';
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'app_1' }, { id: 'app_2' }])
      .mockResolvedValueOnce([{ latestSnapshotAt: T2 }])
      .mockResolvedValueOnce([{ latestTextAt: null }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'ev_1',
          country: null,
          localization: null,
          field: 'description',
          before: null,
          after: String(textA.length),
          capturedAt: T2,
        },
        {
          id: 'ev_2',
          country: null,
          localization: null,
          field: 'description',
          before: null,
          after: String(textB.length),
          capturedAt: T1,
        },
      ])
      .mockResolvedValueOnce([{ id: 's1', capturedAt: T2, text: textA }]);
    prisma.listingText.findMany.mockResolvedValue([
      { id: 'lt_a', hash: textHash(textA) },
    ]);
    prisma.changeEvent.updateMany.mockImplementation(() => {
      clockMs += BACKFILL_BUDGET_MS;
      return Promise.resolve({ count: 1 });
    });

    const result = await service.backfill(NOW, { clock });

    expect(result).toEqual({ count: 1, complete: false });
    expect(prisma.changeEvent.updateMany).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'listing text backfill stopped at its time budget and will continue on the next run',
    );
    warn.mockRestore();
  });

  it('propagates database errors so retention skips pruning history', async () => {
    const { service, prisma } = buildService();
    const failure = new Error('connection lost');
    prisma.$queryRaw.mockRejectedValue(failure);

    await expect(service.backfill(NOW)).rejects.toBe(failure);
  });

  it('uses a ten minute default time budget', () => {
    expect(BACKFILL_BUDGET_MS).toBe(10 * 60 * 1000);
  });
});
