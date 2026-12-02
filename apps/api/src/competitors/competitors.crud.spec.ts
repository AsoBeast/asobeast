import { BadRequestException } from '@nestjs/common';
import { Store } from '@prisma/client';
import { PLAN_LIMITS } from '@asobeast/shared';
import { AppCaptureService } from '../apps/app-capture.service';
import { SubtitleBackfill } from '../apps/subtitle-backfill.service';
import { KeywordsService } from '../keywords/keywords.service';
import { ConfigService } from '@nestjs/config';
import { QuotaService } from '../auth/quota.service';
import { QuotaExceededError } from '../auth/quota.errors';
import { Env } from '../config/env';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { DEFAULT_WORKSPACE_ID } from '../common/tenancy/default-workspace';
import { PrismaService } from '../prisma/prisma.service';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { ProxyEgress } from '../store-providers/egress/proxy-egress.service';
import { CompetitorsService } from './competitors.service';
import { ScreenshotQueue } from '../screenshots/screenshot-queue';
import { ScreenshotRecorder } from '../screenshots/screenshot-recorder';

const passThroughEgress = {
  through: <T>(_store: unknown, _country: unknown, work: () => Promise<T>) =>
    work(),
} as unknown as ProxyEgress;

describe('CompetitorsService.add', () => {
  const buildDeps = (competitorCount: number, billingEnabled = false) => {
    const getApp = jest.fn().mockResolvedValue({
      title: 'Rival',
      iconUrl: 'https://icon',
      subtitle: null,
      summary: null,
      description: 'd',
      ratingAvg: null,
      ratingCount: null,
      installs: null,
      price: null,
      version: null,
      releasedAt: null,
      storeUpdatedAt: null,
      raw: {},
      searchable: true,
    });
    const created = {
      id: 'comp1',
      store: Store.APP_STORE,
      name: 'Rival',
      iconUrl: 'https://icon',
      isCompetitor: true,
      primaryAppId: 'primary',
    };
    const snapshot = {
      id: 'snap1',
      title: 'Rival',
      subtitle: null,
      summary: null,
      ratingAvg: null,
      ratingCount: null,
      installs: null,
      price: null,
      version: null,
      capturedAt: new Date('2026-07-05T00:00:00Z'),
    };
    const upsert = jest
      .fn<
        Promise<typeof created>,
        [
          {
            create: {
              isCompetitor: boolean;
              primaryAppId?: string;
              country: string;
            };
          },
        ]
      >()
      .mockImplementation(() => {
        competitors += 1;
        return Promise.resolve(created);
      });
    let competitors = competitorCount;
    const findFirst = jest.fn(({ where }: { where: { id?: string } }) =>
      Promise.resolve(
        where.id === 'primary'
          ? {
              id: 'primary',
              store: Store.APP_STORE,
              storeAppId: '1234567890',
              country: 'us',
            }
          : null,
      ),
    );
    const findUnique = jest.fn().mockResolvedValue(null);
    const tx = {
      app: {
        upsert,
        findFirst,
        findUnique,
        count: jest.fn(() => Promise.resolve(competitors)),
      },
      appSnapshot: { create: jest.fn().mockResolvedValue(snapshot) },
      workspace: {
        findFirst: jest.fn().mockResolvedValue({
          plan: 'indie',
          trialEndsAt: null,
          planExpiresAt: null,
        }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma = {
      ...tx,
      app: {
        findFirst,
        findUnique,
        count: jest.fn(() => Promise.resolve(competitors)),
      },
      withTransaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const registry = { get: () => ({ getApp }) };
    const keywords = { trackFromSnapshot: jest.fn() };
    const workspace = new WorkspaceContext();
    const capture = new AppCaptureService(
      prisma as unknown as PrismaService,
      registry as unknown as StoreProviderRegistry,
      workspace,
      passThroughEgress,
      { request: jest.fn() } as unknown as SubtitleBackfill,
      {
        record: jest.fn().mockResolvedValue(0),
      } as unknown as ScreenshotRecorder,
      { request: jest.fn() } as unknown as ScreenshotQueue,
      { record: jest.fn().mockResolvedValue(null) },
    );
    const service = new CompetitorsService(
      prisma as unknown as PrismaService,
      keywords as unknown as KeywordsService,
      capture,
      new QuotaService(prisma as unknown as PrismaService, workspace, {
        get: (key: string) =>
          key === 'BILLING_ENABLED' ? billingEnabled : null,
      } as unknown as ConfigService<Env, true>),
    );
    return { service, prisma, upsert, keywords, getApp, workspace };
  };

  it('creates a competitor row and skips keyword sync', async () => {
    const { service, upsert, keywords, workspace } = buildDeps(0);

    await workspace.run(DEFAULT_WORKSPACE_ID, async () => {
      await service.add('primary', 'https://apps.apple.com/us/app/rival/id999');
    });

    const createArg = upsert.mock.calls[0][0].create;
    expect(createArg.isCompetitor).toBe(true);
    expect(createArg.primaryAppId).toBe('primary');
    expect(createArg.country).toBe('us');
    expect(keywords.trackFromSnapshot).not.toHaveBeenCalled();
  });

  it('rejects a competitor on a different store', async () => {
    const { service } = buildDeps(0);

    await expect(
      service.add(
        'primary',
        'https://play.google.com/store/apps/details?id=com.rival.app',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses the primary app as its own competitor before the quota', async () => {
    const { service, workspace, getApp } = buildDeps(10, true);

    await expect(
      workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.add(
          'primary',
          'https://apps.apple.com/gb/app/self/id1234567890',
        ),
      ),
    ).rejects.toThrow(/cannot be its own competitor/);
    expect(getApp).not.toHaveBeenCalled();
  });

  it('rejects once the competitor cap is reached', async () => {
    const { service, workspace } = buildDeps(10, true);

    await expect(
      workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.add('primary', 'https://apps.apple.com/us/app/rival/id999'),
      ),
    ).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it('adds a competitor past the hosted cap on a self hosted instance', async () => {
    const { service, upsert, workspace } = buildDeps(
      PLAN_LIMITS.indie.competitorsPerApp as number,
    );

    await workspace.run(DEFAULT_WORKSPACE_ID, () =>
      service.add('primary', 'https://apps.apple.com/us/app/rival/id999'),
    );

    expect(upsert).toHaveBeenCalledTimes(1);
  });
});
