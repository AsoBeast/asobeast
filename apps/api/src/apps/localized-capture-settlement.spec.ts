import { Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import type { KeywordsService } from '../keywords/keywords.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { StoreReportQueue } from '../store-connect/store-report-queue';
import type { DefaultLocalizationRecorder } from './default-localization-recorder';
import {
  LocalizedCaptureSettlement,
  LocalizedSettlement,
} from './localized-capture-settlement';
import type { MarketLocalizationRecorder } from './market-localization-recorder';

const APP = {
  id: 'app_1',
  workspaceId: 'ws_1',
  store: Store.APP_STORE,
  storeAppId: '1234567890',
  country: 'us',
  defaultLocalization: null,
  isCompetitor: false,
};

const LISTING = {
  title: 'Fixture',
  description: 'An app',
  version: '1.0',
  raw: {},
};

const LOCALIZED = {
  changes: [],
  listings: [],
  probes: [{ localization: 'es-MX' as const, echoed: false }],
  failed: [],
  complete: true,
};

const build = (
  overrides: {
    proven?: string | null;
    synced?: unknown;
    enqueue?: jest.Mock;
  } = {},
) => {
  const order: string[] = [];
  const recordMarket = jest.fn(() => {
    order.push('market');
    return Promise.resolve();
  });
  const recordHome = jest.fn(() => {
    order.push('home');
    return Promise.resolve(overrides.proven ?? null);
  });
  const syncFromLaterSnapshot = jest.fn(() => {
    order.push('keywords');
    return Promise.resolve();
  });
  const enqueue = overrides.enqueue ?? jest.fn().mockResolvedValue({});
  const prisma = {
    keywordFieldSync: {
      findFirst: jest.fn().mockResolvedValue(overrides.synced ?? null),
    },
  } as unknown as PrismaService;
  const settlement = new LocalizedCaptureSettlement(
    prisma,
    { syncFromLaterSnapshot } as unknown as KeywordsService,
    { record: recordMarket } as unknown as MarketLocalizationRecorder,
    { record: recordHome } as unknown as DefaultLocalizationRecorder,
    { enqueue } as unknown as StoreReportQueue,
  );
  return {
    settlement,
    order,
    recordMarket,
    recordHome,
    syncFromLaterSnapshot,
    enqueue,
  };
};

const settlementOf = (
  overrides: Partial<LocalizedSettlement> = {},
): LocalizedSettlement => ({
  app: APP,
  market: APP.country,
  listing: LISTING,
  localized: LOCALIZED,
  released: false,
  ...overrides,
});

describe('LocalizedCaptureSettlement', () => {
  it('records the market default, then the home default, then syncs the keywords', async () => {
    const { settlement, order, recordMarket, recordHome } = build();

    await settlement.settle(settlementOf());

    expect(order).toEqual(['market', 'home', 'keywords']);
    expect(recordMarket).toHaveBeenCalledWith(
      APP,
      APP.country,
      LISTING,
      LOCALIZED,
    );
    expect(recordHome).toHaveBeenCalledWith(
      APP,
      APP.country,
      LISTING,
      LOCALIZED,
    );
  });

  it('syncs no keywords and imports nothing for a market other than home', async () => {
    const { settlement, syncFromLaterSnapshot, enqueue } = build({
      proven: 'es-MX',
      synced: { appId: APP.id },
    });

    await settlement.settle(settlementOf({ market: 'mx', released: true }));

    expect(syncFromLaterSnapshot).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('imports the keyword fields of a following app after a release', async () => {
    const { settlement, enqueue } = build({ synced: { appId: APP.id } });

    await settlement.settle(settlementOf({ released: true }));

    expect(enqueue).toHaveBeenCalledWith('ws_1', Store.APP_STORE);
  });

  it('imports the keyword fields of a following app whose home tag changed', async () => {
    const { settlement, enqueue } = build({
      proven: 'es-MX',
      synced: { appId: APP.id },
    });

    await settlement.settle(settlementOf());

    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('imports nothing when neither the release nor the home tag changed', async () => {
    const { settlement, enqueue } = build({ synced: { appId: APP.id } });

    await settlement.settle(settlementOf());

    expect(enqueue).not.toHaveBeenCalled();
  });

  it('imports nothing for an app that never imported its keyword fields', async () => {
    const { settlement, enqueue } = build({ proven: 'es-MX' });

    await settlement.settle(settlementOf({ released: true }));

    expect(enqueue).not.toHaveBeenCalled();
  });

  it('imports nothing for a competitor', async () => {
    const { settlement, enqueue } = build({
      proven: 'es-MX',
      synced: { appId: APP.id },
    });

    await settlement.settle(
      settlementOf({ app: { ...APP, isCompetitor: true }, released: true }),
    );

    expect(enqueue).not.toHaveBeenCalled();
  });

  it('keeps the settlement when the import cannot be queued', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { settlement } = build({
      synced: { appId: APP.id },
      enqueue: jest.fn().mockRejectedValue(new Error('redis down')),
    });

    try {
      await expect(
        settlement.settle(settlementOf({ released: true })),
      ).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        'the keyword field import of app app_1 waits for the next sync',
        expect.objectContaining({ message: 'redis down' }),
      );
    } finally {
      warn.mockRestore();
    }
  });
});
