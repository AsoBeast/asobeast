import { ConflictException } from '@nestjs/common';
import { Store } from '@prisma/client';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { DEFAULT_WORKSPACE_ID } from '../common/tenancy/default-workspace';
import { PrismaService } from '../prisma/prisma.service';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { ProxyEgress } from '../store-providers/egress/proxy-egress.service';
import { NormalizedApp } from '../store-providers/types';
import { ScreenshotQueue } from '../screenshots/screenshot-queue';
import { ScreenshotRecorder } from '../screenshots/screenshot-recorder';
import { SubtitleBackfill } from './subtitle-backfill.service';
import { AppCaptureService } from './app-capture.service';

const passThroughEgress = {
  through: <T>(_store: unknown, _country: unknown, work: () => Promise<T>) =>
    work(),
} as unknown as ProxyEgress;

const CAPTURED_AT = new Date('2026-11-06T10:20:30.000Z');

const NORMALIZED: NormalizedApp = {
  store: Store.APP_STORE,
  storeAppId: '1094591345',
  title: 'Pokémon GO',
  description: 'An app',
  similarShelf: {
    items: [{ storeAppId: '284882215' }],
  },
  raw: {},
  searchable: true,
};

const APP = {
  id: 'app_1',
  workspaceId: DEFAULT_WORKSPACE_ID,
  store: Store.APP_STORE,
  storeAppId: '1094591345',
  country: 'us',
  name: 'Pokémon GO',
  iconUrl: null,
  isCompetitor: false,
  primaryAppId: null,
};

const SNAPSHOT = {
  id: 'snap_1',
  appId: APP.id,
  title: 'Pokémon GO',
  subtitle: null,
  summary: null,
  ratingAvg: null,
  ratingCount: null,
  installs: null,
  price: null,
  version: null,
  capturedAt: CAPTURED_AT,
};

describe('AppCaptureService.capture', () => {
  const build = (
    tracked: null | {
      id: string;
      isCompetitor: boolean;
      primaryAppId?: string;
    } = null,
    newest: unknown[] = [],
  ) => {
    const upsert = jest.fn().mockResolvedValue(APP);
    const findUnique = jest.fn().mockResolvedValue(tracked);
    const tx = {
      app: { upsert, findUnique },
      appSnapshot: { create: jest.fn().mockResolvedValue(SNAPSHOT) },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue(newest),
    };
    const prisma = {
      ...tx,
      withTransaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;
    const getApp = jest.fn().mockResolvedValue(NORMALIZED);
    const registry = {
      get: () => ({ getApp }),
    } as unknown as StoreProviderRegistry;
    const workspace = new WorkspaceContext();
    const recordShelf = jest.fn().mockResolvedValue(1);
    const service = new AppCaptureService(
      prisma,
      registry,
      workspace,
      passThroughEgress,
      { request: jest.fn() } as unknown as SubtitleBackfill,
      {
        record: jest.fn().mockResolvedValue(0),
      } as unknown as ScreenshotRecorder,
      { request: jest.fn() } as unknown as ScreenshotQueue,
      { record: recordShelf },
    );
    return { service, workspace, recordShelf, tx, getApp };
  };

  it.each([
    {
      claim: 'an app tracked as a competitor',
      tracked: { id: 'app_2', isCompetitor: true, primaryAppId: 'app_9' },
      primaryAppId: undefined,
    },
    {
      claim: 'a competitor tracked as an app',
      tracked: { id: 'app_2', isCompetitor: false },
      primaryAppId: 'app_1',
    },
    {
      claim: 'a competitor of another app',
      tracked: { id: 'app_2', isCompetitor: true, primaryAppId: 'app_9' },
      primaryAppId: 'app_1',
    },
  ])(
    'refuses $claim before it spends or asks the store',
    async ({ tracked, primaryAppId }) => {
      const { service, workspace, getApp } = build(tracked);
      const spend = jest.fn().mockResolvedValue(undefined);

      await expect(
        workspace.run(DEFAULT_WORKSPACE_ID, () =>
          service.capture(Store.APP_STORE, '1094591345', 'us', {
            primaryAppId,
            spend,
          }),
        ),
      ).rejects.toThrow(ConflictException);

      expect(spend).not.toHaveBeenCalled();
      expect(getApp).not.toHaveBeenCalled();
    },
  );

  it('spends once, before it asks the store', async () => {
    const { service, workspace, getApp } = build();
    const spend = jest.fn().mockResolvedValue(undefined);

    await workspace.run(DEFAULT_WORKSPACE_ID, () =>
      service.capture(Store.APP_STORE, '1094591345', 'us', { spend }),
    );

    expect(spend).toHaveBeenCalledTimes(1);
    expect(spend.mock.invocationCallOrder[0]).toBeLessThan(
      getApp.mock.invocationCallOrder[0],
    );
  });

  it('asks the store nothing when the allowance is spent', async () => {
    const { service, workspace, getApp } = build();
    const refusal = new Error('limit reached');

    await expect(
      workspace.run(DEFAULT_WORKSPACE_ID, () =>
        service.capture(Store.APP_STORE, '1094591345', 'us', {
          spend: () => Promise.reject(refusal),
        }),
      ),
    ).rejects.toBe(refusal);

    expect(getApp).not.toHaveBeenCalled();
  });

  it('records the shelf of a newly imported app inside the transaction', async () => {
    const { service, workspace, recordShelf, tx } = build();

    await workspace.run(DEFAULT_WORKSPACE_ID, () =>
      service.capture(Store.APP_STORE, '1094591345', 'us'),
    );

    expect(recordShelf).toHaveBeenCalledTimes(1);
    expect(recordShelf).toHaveBeenCalledWith(
      tx,
      { store: Store.APP_STORE, storeAppId: '1094591345', country: 'us' },
      CAPTURED_AT,
      NORMALIZED.similarShelf,
    );
  });

  it('records the shelf of a newly added competitor', async () => {
    const { service, workspace, recordShelf } = build();

    await workspace.run(DEFAULT_WORKSPACE_ID, () =>
      service.capture(Store.APP_STORE, '1094591345', 'us', {
        primaryAppId: 'primary_1',
      }),
    );

    expect(recordShelf).toHaveBeenCalledTimes(1);
  });

  it('records nothing for an app that is already tracked', async () => {
    const { service, workspace, recordShelf, tx } = build(
      { id: APP.id, isCompetitor: false },
      [SNAPSHOT],
    );

    const captured = await workspace.run(DEFAULT_WORKSPACE_ID, () =>
      service.capture(Store.APP_STORE, '1094591345', 'us'),
    );

    expect(captured.snapshot.id).toBe(SNAPSHOT.id);
    expect(recordShelf).not.toHaveBeenCalled();
    expect(tx.appSnapshot.create).not.toHaveBeenCalled();
  });

  it('captures a tracked app that holds no listing yet', async () => {
    const { service, workspace, tx } = build({
      id: APP.id,
      isCompetitor: false,
    });

    await workspace.run(DEFAULT_WORKSPACE_ID, () =>
      service.capture(Store.APP_STORE, '1094591345', 'us'),
    );

    expect(tx.appSnapshot.create).toHaveBeenCalledTimes(1);
  });
});
