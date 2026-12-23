import { Logger } from '@nestjs/common';
import { Prisma, Store } from '@prisma/client';
import type { ChangesService } from '../changes/changes.service';
import type { KeywordsService } from '../keywords/keywords.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ScreenshotQueue } from '../screenshots/screenshot-queue';
import type { ScreenshotRecorder } from '../screenshots/screenshot-recorder';
import type { ProxyEgress } from '../store-providers/egress/proxy-egress.service';
import { StoreAppNotFoundError } from '../store-providers/errors';
import type { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import type { ListingAlerts } from './listing-alerts.service';
import { ListingCaptureService } from './listing-capture.service';
import { LocalizedCaptureSettlement } from './localized-capture-settlement';
import type { LocalizationDetection } from './localization-detection.service';
import type { LocalizedListingCapture } from './localized-listing-capture.service';
import type { MarketLocalizationRecorder } from './market-localization-recorder';
import type { DefaultLocalizationRecorder } from './default-localization-recorder';
import type { StoreReportQueue } from '../store-connect/store-report-queue';

const APP = {
  id: 'app_1',
  workspaceId: 'ws_1',
  store: Store.APP_STORE,
  storeAppId: '1234567890',
  country: 'us',
  defaultLocalization: null,
  iconUrl: null,
  isCompetitor: false,
  unlistedMarkets: [] as string[],
};

const SNAPSHOT = {
  id: 'snap_2',
  appId: APP.id,
  title: 'Fixture',
  subtitle: null,
  summary: null,
  description: 'An app',
  version: '1.0',
  price: 0,
  raw: {},
  capturedAt: new Date('2026-10-08T03:00:00.000Z'),
};

const REORDERED = {
  field: 'screenshotImages',
  before: '3 screenshots',
  after: '3 screenshots, reordered',
  detail: {
    kind: 'images',
    before: [],
    after: [],
    added: [],
    removed: [],
    reordered: true,
  },
};

const captured = (changes: unknown[]) => ({
  changes,
  listings: [],
  failed: [],
  complete: true,
});

const notCapturedSince = (country: string | null) => ({
  snapshots: {
    none: {
      country,
      localization: null,
      capturedAt: { gte: expect.any(Date) as Date },
    },
  },
});

type RawCall = [TemplateStringsArray, ...unknown[]];

const statementOf = ([sql]: RawCall) => sql.join('?');

const marketWrites = (tx: { $executeRaw: jest.Mock }) =>
  (tx.$executeRaw.mock.calls as RawCall[]).filter((call) =>
    statementOf(call).includes('unlistedMarkets'),
  );

const lockCalls = (tx: { $executeRaw: jest.Mock }) =>
  (tx.$executeRaw.mock.calls as RawCall[])
    .map((call, index) => ({ call, index }))
    .filter(({ call }) => statementOf(call).includes('pg_advisory_xact_lock'));

const build = (overrides: {
  syncFromLaterSnapshot?: jest.Mock;
  recordRefresh?: jest.Mock;
  recordMarketRefresh?: jest.Mock;
  recordExtractChanges?: jest.Mock;
  localized?: unknown[];
  app?: typeof APP | null;
  previous?: typeof SNAPSHOT | null;
  baseline?: typeof SNAPSHOT | null;
  detect?: jest.Mock;
  recordDefault?: jest.Mock;
  recordHomeDefault?: jest.Mock;
  raw?: Record<string, unknown>;
  getApp?: jest.Mock;
  fieldSyncRow?: unknown;
}) => {
  const updateMany = jest.fn().mockResolvedValue({ count: 1 });
  const tx = {
    appSnapshot: {
      create: jest
        .fn()
        .mockResolvedValue({ ...SNAPSHOT, raw: overrides.raw ?? SNAPSHOT.raw }),
      findFirst: jest.fn().mockResolvedValue(overrides.baseline ?? null),
    },
    app: { update: jest.fn().mockResolvedValue(APP), updateMany },
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  const withTransaction = jest.fn(
    (work: (client: typeof tx) => unknown): unknown => work(tx),
  );
  const prisma = {
    app: {
      findFirst: jest
        .fn()
        .mockResolvedValue(overrides.app === undefined ? APP : overrides.app),
    },
    appSnapshot: {
      findFirst: jest.fn().mockResolvedValue(overrides.previous ?? null),
    },
    trackedKeyword: { count: jest.fn().mockResolvedValue(1) },
    keywordFieldSync: {
      findFirst: jest.fn().mockResolvedValue(overrides.fieldSyncRow ?? null),
    },
    withTransaction,
  } as unknown as PrismaService;
  const registry = {
    get: () => ({
      getApp:
        overrides.getApp ??
        jest.fn().mockResolvedValue({
          store: Store.APP_STORE,
          storeAppId: APP.storeAppId,
          title: 'Fixture',
          description: 'An app',
          raw: {},
          searchable: true,
          subtitleUnavailable: false,
        }),
    }),
  } as unknown as StoreProviderRegistry;
  const egress = {
    through: (_store: Store, _country: string, work: () => unknown) => work(),
  } as unknown as ProxyEgress;
  const keywords = {
    syncFromLaterSnapshot:
      overrides.syncFromLaterSnapshot ?? jest.fn().mockResolvedValue(undefined),
  } as unknown as KeywordsService;
  const changes = {
    recordRefresh: overrides.recordRefresh ?? jest.fn().mockResolvedValue([]),
    recordMarketRefresh:
      overrides.recordMarketRefresh ?? jest.fn().mockResolvedValue([]),
    recordExtractChanges:
      overrides.recordExtractChanges ?? jest.fn().mockResolvedValue(undefined),
  } as unknown as ChangesService;
  const record = jest.fn().mockResolvedValue(2);
  const screenshots = { record } as unknown as ScreenshotRecorder;
  const request = jest.fn().mockResolvedValue(undefined);
  const capture = jest
    .fn()
    .mockResolvedValue(captured(overrides.localized ?? []));
  const detect =
    overrides.detect ??
    jest.fn().mockResolvedValue({ queued: 0, candidates: [] });
  const recordDefault =
    overrides.recordDefault ?? jest.fn().mockResolvedValue(undefined);
  const recordHomeDefault =
    overrides.recordHomeDefault ?? jest.fn().mockResolvedValue(null);
  const storeReports = { enqueue: jest.fn().mockResolvedValue({}) };
  const recordRatingDrop = jest.fn().mockResolvedValue(undefined);
  const recordRatingSpike = jest.fn().mockResolvedValue(undefined);
  const recordLoss = jest.fn().mockResolvedValue(undefined);
  const recordShelf = jest.fn().mockResolvedValue(null);
  const settlement = new LocalizedCaptureSettlement(
    prisma,
    keywords,
    { record: recordDefault } as unknown as MarketLocalizationRecorder,
    { record: recordHomeDefault } as unknown as DefaultLocalizationRecorder,
    storeReports as unknown as StoreReportQueue,
  );
  const service = new ListingCaptureService(
    prisma,
    registry,
    egress,
    changes,
    screenshots,
    { request } as unknown as ScreenshotQueue,
    { capture } as unknown as LocalizedListingCapture,
    { request: detect } as unknown as LocalizationDetection,
    settlement,
    {
      recordRatingDrop,
      recordRatingSpike,
      recordLoss,
    } as unknown as ListingAlerts,
    { record: recordShelf },
  );
  return {
    service,
    request,
    record,
    capture,
    detect,
    recordDefault,
    recordHomeDefault,
    storeReports,
    recordRatingDrop,
    recordRatingSpike,
    recordLoss,
    recordShelf,
    tx,
    updateMany,
    withTransaction,
    findFirst: prisma.appSnapshot.findFirst,
    txFindFirst: tx.appSnapshot.findFirst,
  };
};

describe('ListingCaptureService.refresh', () => {
  it('queues the screenshot read of the new snapshot', async () => {
    const { service, request } = build({});

    await service.refresh(APP.id);

    expect(request).toHaveBeenCalledWith(APP.id, SNAPSHOT.id);
  });

  it('enqueues the store sync when the home capture sees a new release of a following app', async () => {
    const { service, storeReports } = build({
      recordRefresh: jest
        .fn()
        .mockResolvedValue([{ field: 'version', before: '1.0', after: '2.0' }]),
      fieldSyncRow: { syncedAt: new Date() },
    });

    await service.refresh(APP.id);

    expect(storeReports.enqueue).toHaveBeenCalledWith('ws_1', Store.APP_STORE);
  });

  it('enqueues the store sync once when the home capture changes the home localization of a following app', async () => {
    const { service, storeReports } = build({
      recordHomeDefault: jest.fn().mockResolvedValue('en-US'),
      recordRefresh: jest
        .fn()
        .mockResolvedValue([{ field: 'version', before: '1.0', after: '2.0' }]),
      fieldSyncRow: { syncedAt: new Date() },
    });

    await service.refresh(APP.id);

    expect(storeReports.enqueue).toHaveBeenCalledTimes(1);
    expect(storeReports.enqueue).toHaveBeenCalledWith('ws_1', Store.APP_STORE);
  });

  it('enqueues the store sync when only the home localization changed', async () => {
    const { service, storeReports } = build({
      recordHomeDefault: jest.fn().mockResolvedValue('en-US'),
      fieldSyncRow: { syncedAt: new Date() },
    });

    await service.refresh(APP.id);

    expect(storeReports.enqueue).toHaveBeenCalledWith('ws_1', Store.APP_STORE);
  });

  it('enqueues nothing when the home localization changed for an app without an import mark', async () => {
    const { service, storeReports } = build({
      recordHomeDefault: jest.fn().mockResolvedValue('en-US'),
    });

    await service.refresh(APP.id);

    expect(storeReports.enqueue).not.toHaveBeenCalled();
  });

  it('enqueues nothing for a home capture without an import mark', async () => {
    const { service, storeReports } = build({});

    await service.refresh(APP.id);

    expect(storeReports.enqueue).not.toHaveBeenCalled();
  });

  it('leaves the store sync alone when no release was recorded', async () => {
    const { service, storeReports } = build({
      fieldSyncRow: { syncedAt: new Date() },
    });

    await service.refresh(APP.id);

    expect(storeReports.enqueue).not.toHaveBeenCalled();
  });

  it('queues the screenshot read even when the keyword sync fails', async () => {
    const { service, request } = build({
      syncFromLaterSnapshot: jest
        .fn()
        .mockRejectedValue(new Error('sync failed')),
    });

    await expect(service.refresh(APP.id)).rejects.toThrow('sync failed');

    expect(request).toHaveBeenCalledWith(APP.id, SNAPSHOT.id);
  });

  it('queues the screenshot read even when recording the changes fails', async () => {
    const { service, request } = build({
      recordRefresh: jest.fn().mockRejectedValue(new Error('changes failed')),
    });

    await expect(service.refresh(APP.id)).rejects.toThrow('changes failed');

    expect(request).toHaveBeenCalledWith(APP.id, SNAPSHOT.id);
  });
});

describe('ListingCaptureService.refreshListing', () => {
  it('captures the home listing when no market is named', async () => {
    const { service, record } = build({});

    await service.refreshListing(APP.id);

    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      { store: Store.APP_STORE, country: APP.country },
      SNAPSHOT,
    );
  });

  it('captures nothing once the app was deleted', async () => {
    const syncFromLaterSnapshot = jest.fn();
    const { service, record } = build({ app: null, syncFromLaterSnapshot });

    await expect(service.refreshListing(APP.id)).resolves.toBeNull();
    await expect(service.refreshListing(APP.id, 'de')).resolves.toBeNull();
    expect(record).not.toHaveBeenCalled();
    expect(syncFromLaterSnapshot).not.toHaveBeenCalled();
  });
});

describe('ListingCaptureService delisted apps', () => {
  const missing = () =>
    jest
      .fn()
      .mockRejectedValue(
        new StoreAppNotFoundError(Store.APP_STORE, APP.storeAppId),
      );

  it('records when the store stopped listing the app in its home market', async () => {
    const { service, updateMany, record } = build({ getApp: missing() });

    await expect(service.refreshListing(APP.id)).resolves.toBeNull();

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: APP.id,
        delistedAt: null,
        ...notCapturedSince(null),
      },
      data: { delistedAt: expect.any(Date) as Date },
    });
    expect(record).not.toHaveBeenCalled();
  });

  it('records it on an on demand refresh and still answers the store error', async () => {
    const { service, updateMany } = build({ getApp: missing() });

    await expect(service.refresh(APP.id)).rejects.toThrow(
      StoreAppNotFoundError,
    );

    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it('records the market, not the app, when only a market does not list it', async () => {
    const { service, updateMany } = build({ getApp: missing() });

    await expect(service.refreshListing(APP.id, 'cn')).resolves.toBeNull();

    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: APP.id,
        NOT: { unlistedMarkets: { has: 'cn' } },
        ...notCapturedSince('cn'),
      },
      data: { unlistedMarkets: { push: 'cn' } },
    });
  });

  it('records the market on an on demand market refresh and still answers the store error', async () => {
    const { service, updateMany } = build({ getApp: missing() });

    await expect(service.refresh(APP.id, 'cn')).rejects.toThrow(
      StoreAppNotFoundError,
    );

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { unlistedMarkets: { push: 'cn' } },
      }),
    );
  });

  it('records nothing when the store fails for another reason', async () => {
    const { service, updateMany } = build({
      getApp: jest.fn().mockRejectedValue(new Error('timeout')),
    });

    await expect(service.refreshListing(APP.id)).rejects.toThrow('timeout');

    expect(updateMany).not.toHaveBeenCalled();
  });

  it('clears the record on the next home capture', async () => {
    const { service, tx } = build({});

    await service.refreshListing(APP.id);

    expect(tx.app.update).toHaveBeenCalledWith({
      where: { id: APP.id },
      data: expect.objectContaining({ delistedAt: null }) as object,
    });
  });

  it('leaves the record alone on a market capture', async () => {
    const { service, tx } = build({});

    await service.refreshListing(APP.id, 'de');

    expect(tx.app.update).not.toHaveBeenCalled();
  });

  it('clears a market on its next capture', async () => {
    const { service, tx } = build({
      app: { ...APP, unlistedMarkets: ['cn', 'ru'] },
    });

    await service.refreshListing(APP.id, 'cn');

    const writes = marketWrites(tx);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual(expect.arrayContaining(['cn', APP.id]));
  });

  it('touches no market on a home capture', async () => {
    const { service, tx } = build({ app: { ...APP, unlistedMarkets: ['ru'] } });

    await service.refreshListing(APP.id);

    expect(marketWrites(tx)).toEqual([]);
  });
});

describe('ListingCaptureService refresh answer', () => {
  it('names the currency of the stored listing', async () => {
    const { service } = build({ raw: { currency: 'JPY' } });

    await expect(service.refresh(APP.id)).resolves.toMatchObject({
      currency: 'JPY',
    });
  });

  it('answers a null currency when the stored listing names none', async () => {
    const { service } = build({});

    await expect(service.refresh(APP.id)).resolves.toMatchObject({
      currency: null,
    });
  });

  it('answers with the screenshot change the home refresh recorded', async () => {
    const { service } = build({
      recordRefresh: jest.fn().mockResolvedValue([REORDERED]),
    });

    await expect(service.refresh(APP.id)).resolves.toEqual({
      snapshotId: SNAPSHOT.id,
      changes: [REORDERED],
      country: 'us',
      currency: null,
    });
  });

  it('answers with the screenshot change a market refresh recorded', async () => {
    const { service } = build({
      recordMarketRefresh: jest.fn().mockResolvedValue([REORDERED]),
    });

    await expect(service.refreshListing(APP.id, 'de')).resolves.toMatchObject({
      changes: [
        {
          field: 'screenshotImages',
          before: '3 screenshots',
          after: '3 screenshots, reordered',
        },
      ],
      country: 'de',
    });
  });
});

describe('ListingCaptureService localized listings', () => {
  it('appends the changes of the localized listings to the refresh answer', async () => {
    const titled = {
      field: 'title',
      before: 29,
      after: 31,
      localization: 'pl',
    };
    const { service } = build({ localized: [titled] });

    const answer = await service.refresh(APP.id);

    expect(answer.changes).toEqual([titled]);
  });

  it('captures the localizations after the default listing and compares them with it', async () => {
    const { service, capture } = build({});

    await service.refresh(APP.id);

    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ id: APP.id }),
      'us',
      { ...SNAPSHOT, subtitleUnavailable: false },
    );
  });

  it('captures the localizations before the keyword sync reads them', async () => {
    const order: string[] = [];
    const { service, capture } = build({
      syncFromLaterSnapshot: jest.fn(() => {
        order.push('sync');
        return Promise.resolve();
      }),
    });
    capture.mockImplementation(() => {
      order.push('localizations');
      return Promise.resolve(captured([]));
    });

    await service.refresh(APP.id);

    expect(order).toEqual(['localizations', 'sync']);
  });

  it('records the changes of the default listing before it asks for a localization', async () => {
    const order: string[] = [];
    const { service, capture } = build({
      recordRefresh: jest.fn(() => {
        order.push('record');
        return Promise.resolve([]);
      }),
    });
    capture.mockImplementation(() => {
      order.push('localizations');
      return Promise.resolve(captured([]));
    });

    await service.refresh(APP.id);

    expect(order).toEqual(['record', 'localizations']);
  });

  it('records the changes of a market listing before it asks for a localization', async () => {
    const order: string[] = [];
    const { service, capture } = build({
      recordMarketRefresh: jest.fn(() => {
        order.push('record');
        return Promise.resolve([]);
      }),
    });
    capture.mockImplementation(() => {
      order.push('localizations');
      return Promise.resolve(captured([]));
    });

    await service.refreshListing(APP.id, 'pl');

    expect(order).toEqual(['record', 'localizations']);
  });
});

describe('ListingCaptureService extract changes', () => {
  const extractOf = (eventIds: string[]): Record<string, unknown> => ({
    pageExtract: {
      previewVideoUrls: null,
      appEvents: eventIds.map((appEventId) => ({
        appEventId,
        title: `Event ${appEventId}`,
        kind: 'APP_STORE_EVENT',
        badge: 'AVAILABLE',
        startsAt: '2026-11-20T00:00:00.000Z',
        endsAt: '2026-11-27T00:00:00.000Z',
      })),
      featuredStories: [],
      editorsChoice: null,
      accessibilityStatement: null,
    },
  });

  const addedEvent = (appEventId: string) => ({
    field: 'inAppEvents',
    before: null,
    after: null,
    detail: {
      kind: 'events',
      added: [
        {
          appEventId,
          title: `Event ${appEventId}`,
          kind: 'APP_STORE_EVENT',
          badge: 'AVAILABLE',
          startsAt: '2026-11-20T00:00:00.000Z',
          endsAt: '2026-11-27T00:00:00.000Z',
        },
      ],
      removed: [],
    },
  });

  it('records the extract changes of a home capture', async () => {
    const recordExtractChanges = jest.fn().mockResolvedValue(undefined);
    const { service, tx } = build({
      previous: { ...SNAPSHOT, raw: extractOf(['e1']) },
      raw: extractOf(['e1', 'e2']),
      recordExtractChanges,
    });

    await service.refresh(APP.id);

    expect(recordExtractChanges).toHaveBeenCalledWith(
      tx,
      APP.id,
      { home: APP.country, market: APP.country },
      [addedEvent('e2')],
    );
  });

  it('records the extract changes of a market capture in that market', async () => {
    const recordExtractChanges = jest.fn().mockResolvedValue(undefined);
    const { service, tx } = build({
      previous: { ...SNAPSHOT, raw: extractOf([]) },
      raw: extractOf(['e1']),
      recordExtractChanges,
    });

    await service.refreshListing(APP.id, 'de');

    expect(recordExtractChanges).toHaveBeenCalledWith(
      tx,
      APP.id,
      { home: APP.country, market: 'de' },
      [addedEvent('e1')],
    );
  });

  it('records nothing when neither raw carries a readable extract', async () => {
    const recordExtractChanges = jest.fn().mockResolvedValue(undefined);
    const { service, tx } = build({
      previous: SNAPSHOT,
      raw: {},
      recordExtractChanges,
    });

    await service.refresh(APP.id);

    expect(recordExtractChanges).toHaveBeenCalledWith(
      tx,
      APP.id,
      { home: APP.country, market: APP.country },
      [],
    );
  });

  it('records nothing when no earlier snapshot read an extract', async () => {
    const recordExtractChanges = jest.fn().mockResolvedValue(undefined);
    const { service, tx } = build({
      previous: { ...SNAPSHOT, raw: {} },
      raw: extractOf(['e1']),
      recordExtractChanges,
    });

    await service.refresh(APP.id);

    expect(recordExtractChanges).toHaveBeenCalledWith(
      tx,
      APP.id,
      { home: APP.country, market: APP.country },
      [],
    );
  });

  it('records the extract changes inside the snapshot transaction', async () => {
    const recordExtractChanges = jest
      .fn()
      .mockRejectedValue(new Error('extract write failed'));
    const { service, tx } = build({
      previous: { ...SNAPSHOT, raw: extractOf(['e1']) },
      raw: extractOf(['e1', 'e2']),
      recordExtractChanges,
    });

    await expect(service.refresh(APP.id)).rejects.toThrow(
      'extract write failed',
    );

    expect(recordExtractChanges).toHaveBeenCalledWith(
      tx,
      APP.id,
      { home: APP.country, market: APP.country },
      [addedEvent('e2')],
    );
    expect(tx.appSnapshot.create.mock.invocationCallOrder[0]).toBeLessThan(
      recordExtractChanges.mock.invocationCallOrder[0],
    );
  });

  it('diffs across a failed read against the newest earlier extract', async () => {
    const recordExtractChanges = jest.fn().mockResolvedValue(undefined);
    const { service, txFindFirst } = build({
      previous: { ...SNAPSHOT, raw: {} },
      baseline: { ...SNAPSHOT, id: 'snap_1', raw: extractOf(['e1']) },
      raw: extractOf(['e1', 'e2']),
      recordExtractChanges,
    });

    await service.refresh(APP.id);

    expect(recordExtractChanges).toHaveBeenCalledWith(
      expect.anything(),
      APP.id,
      { home: APP.country, market: APP.country },
      [addedEvent('e2')],
    );
    expect(txFindFirst).toHaveBeenCalledWith({
      where: {
        appId: APP.id,
        country: null,
        localization: null,
        capturedAt: { lt: SNAPSHOT.capturedAt },
        raw: { path: ['pageExtract'], not: Prisma.AnyNull },
      },
      orderBy: { capturedAt: 'desc' },
    });
  });

  it('never diffs the fallback against a snapshot the current one follows', async () => {
    const recordExtractChanges = jest.fn().mockResolvedValue(undefined);
    const { service, txFindFirst } = build({
      previous: { ...SNAPSHOT, raw: {} },
      baseline: { ...SNAPSHOT, id: 'snap_1', raw: extractOf(['e1']) },
      raw: extractOf(['e1', 'e2']),
      recordExtractChanges,
    });

    await service.refresh(APP.id);

    const [call] = txFindFirst.mock.calls[0] as [
      { where: { capturedAt: { lt: Date } } },
    ];
    expect(call.where.capturedAt).toEqual({ lt: SNAPSHOT.capturedAt });
  });

  it('diffs a market capture against the newest earlier market extract', async () => {
    const recordExtractChanges = jest.fn().mockResolvedValue(undefined);
    const { service, tx } = build({
      previous: { ...SNAPSHOT, raw: {} },
      baseline: { ...SNAPSHOT, id: 'snap_1', raw: extractOf(['e1']) },
      raw: extractOf(['e1', 'e2']),
      recordExtractChanges,
    });

    await service.refreshListing(APP.id, 'de');

    expect(recordExtractChanges).toHaveBeenCalledWith(
      tx,
      APP.id,
      { home: APP.country, market: 'de' },
      [addedEvent('e2')],
    );
  });

  it('records the extract changes with the snapshot before the metadata changes', async () => {
    const order: string[] = [];
    const { service } = build({
      recordRefresh: jest.fn(() => {
        order.push('metadata');
        return Promise.resolve([]);
      }),
      recordExtractChanges: jest.fn(() => {
        order.push('extract');
        return Promise.resolve(undefined);
      }),
      previous: { ...SNAPSHOT, raw: extractOf([]) },
      raw: extractOf(['e1']),
    });

    await service.refresh(APP.id);

    expect(order).toEqual(['extract', 'metadata']);
  });

  it('answers with the extract change the refresh recorded', async () => {
    const { service } = build({
      previous: { ...SNAPSHOT, raw: extractOf(['e1']) },
      raw: extractOf(['e1', 'e2']),
    });

    await expect(service.refresh(APP.id)).resolves.toMatchObject({
      changes: [{ field: 'inAppEvents', before: null, after: null }],
    });
  });
});

describe('ListingCaptureService screenshots', () => {
  it('records the home screenshots with the home storefront', async () => {
    const { service, record } = build({});

    await service.refresh(APP.id);

    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      { store: Store.APP_STORE, country: 'us' },
      SNAPSHOT,
    );
  });

  it('records the screenshots of a market listing with that storefront and queues their read', async () => {
    const { service, record, request } = build({});

    await service.refreshListing(APP.id, 'de');

    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      { store: Store.APP_STORE, country: 'de' },
      SNAPSHOT,
    );
    expect(request).toHaveBeenCalledWith(APP.id, SNAPSHOT.id);
  });
});

describe('ListingCaptureService localization detection', () => {
  it('asks for the localizations of a market after its first capture', async () => {
    const { service, detect } = build({});

    await service.refreshListing(APP.id, 'de');

    expect(detect).toHaveBeenCalledTimes(1);
    expect(detect).toHaveBeenCalledWith(APP.id, expect.any(Function), 'de');
    const [[, spend]] = detect.mock.calls as [[string, () => Promise<void>]];
    await expect(spend()).resolves.toBeUndefined();
  });

  it('asks nothing on a later capture of the same market', async () => {
    const { service, detect } = build({ previous: SNAPSHOT });

    await service.refreshListing(APP.id, 'de');

    expect(detect).not.toHaveBeenCalled();
  });

  it('asks nothing for the home market or a competitor', async () => {
    const home = build({});
    await home.service.refreshListing(APP.id, 'us');
    expect(home.detect).not.toHaveBeenCalled();

    const rival = build({ app: { ...APP, isCompetitor: true } });
    await rival.service.refreshListing(APP.id, 'de');
    expect(rival.detect).not.toHaveBeenCalled();
  });

  it('asks nothing for a google play market', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { service, detect } = build({
      app: { ...APP, store: Store.GOOGLE_PLAY },
    });

    try {
      await service.refreshListing(APP.id, 'de');

      expect(detect).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('keeps the capture when the detection request fails', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { service } = build({
      detect: jest.fn().mockRejectedValue(new Error('redis is down')),
    });

    try {
      await expect(service.refreshListing(APP.id, 'de')).resolves.toMatchObject(
        { snapshotId: SNAPSHOT.id, country: 'de' },
      );
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('localization probes of app_1'),
        expect.objectContaining({ message: 'redis is down' }),
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe('ListingCaptureService market default localization', () => {
  it('records the default localization of a market after the localized captures', async () => {
    const order: string[] = [];
    const read = {
      changes: [],
      listings: [SNAPSHOT],
      failed: [],
      complete: true,
    };
    const { service, capture, recordDefault } = build({
      recordDefault: jest.fn(() => {
        order.push('default');
        return Promise.resolve();
      }),
    });
    capture.mockImplementation(() => {
      order.push('localizations');
      return Promise.resolve(read);
    });

    await service.refreshListing(APP.id, 'de');

    expect(order).toEqual(['localizations', 'default']);
    expect(recordDefault).toHaveBeenCalledWith(
      expect.objectContaining({ id: APP.id }),
      'de',
      { ...SNAPSHOT, subtitleUnavailable: false },
      read,
    );
  });

  it('asks on every capture of a market, not only the first', async () => {
    const { service, recordDefault } = build({ previous: SNAPSHOT });

    await service.refreshListing(APP.id, 'de');

    expect(recordDefault).toHaveBeenCalledTimes(1);
  });
});

describe('ListingCaptureService home default localization', () => {
  it('records the default localization after the localized capture', async () => {
    const order: string[] = [];
    const read = {
      changes: [],
      listings: [],
      probes: [{ localization: 'pl', echoed: true }],
      failed: [],
      complete: true,
    };
    const { service, capture, recordDefault, recordHomeDefault } = build({
      recordDefault: jest.fn(() => {
        order.push('market');
        return Promise.resolve();
      }),
      recordHomeDefault: jest.fn(() => {
        order.push('home');
        return Promise.resolve();
      }),
    });
    capture.mockResolvedValue(read);

    await service.refreshListing(APP.id);

    expect(order).toEqual(['market', 'home']);
    expect(recordDefault).toHaveBeenCalledTimes(1);
    expect(recordHomeDefault).toHaveBeenCalledTimes(1);
    expect(recordHomeDefault).toHaveBeenCalledWith(
      expect.objectContaining({ id: APP.id }),
      APP.country,
      { ...SNAPSHOT, subtitleUnavailable: false },
      read,
    );
  });
});

describe('ListingCaptureService rating drop alerts', () => {
  it('judges the rating of a home capture once, before the changes', async () => {
    const recordRefresh = jest.fn().mockResolvedValue([]);
    const { service, recordRatingDrop, tx } = build({ recordRefresh });

    await service.refreshListing(APP.id);

    expect(recordRatingDrop).toHaveBeenCalledTimes(1);
    expect(recordRatingDrop).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: APP.id }),
      SNAPSHOT.capturedAt,
    );
    expect(recordRatingDrop.mock.invocationCallOrder[0]).toBeLessThan(
      recordRefresh.mock.invocationCallOrder[0],
    );
  });

  it('judges the rating inside the snapshot transaction, before it resolves', async () => {
    const { service, recordRatingDrop, withTransaction, tx } = build({});
    let settled = false;
    withTransaction.mockImplementation(
      async (work: (client: typeof tx) => unknown) => {
        const created = await work(tx);
        settled = true;
        return created;
      },
    );
    recordRatingDrop.mockImplementation(() => {
      expect(settled).toBe(false);
      return Promise.resolve();
    });

    await service.refreshListing(APP.id);

    expect(recordRatingDrop).toHaveBeenCalledTimes(1);
  });

  it('judges no market capture and no competitor', async () => {
    const market = build({});
    await market.service.refreshListing(APP.id, 'de');
    expect(market.recordRatingDrop).not.toHaveBeenCalled();

    const rival = build({ app: { ...APP, isCompetitor: true } });
    await rival.service.refreshListing(APP.id);
    expect(rival.recordRatingDrop).not.toHaveBeenCalled();
  });

  it('judges nothing when the capture fails', async () => {
    const { service, recordRatingDrop } = build({
      getApp: jest.fn().mockRejectedValue(new Error('timeout')),
    });

    await expect(service.refreshListing(APP.id)).rejects.toThrow('timeout');
    expect(recordRatingDrop).not.toHaveBeenCalled();
  });
});

describe('ListingCaptureService rating jump alerts', () => {
  const RIVAL = { ...APP, isCompetitor: true };

  it('judges the home capture of a competitor once, in the snapshot transaction', async () => {
    const { service, recordRatingSpike, tx } = build({ app: RIVAL });

    await service.refreshListing(APP.id);

    expect(recordRatingSpike).toHaveBeenCalledTimes(1);
    expect(recordRatingSpike).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: APP.id }),
      SNAPSHOT.capturedAt,
    );
  });

  it('judges no own app and no market capture', async () => {
    const own = build({});
    await own.service.refreshListing(APP.id);
    expect(own.recordRatingSpike).not.toHaveBeenCalled();

    const market = build({ app: RIVAL });
    await market.service.refreshListing(APP.id, 'de');
    expect(market.recordRatingSpike).not.toHaveBeenCalled();
  });

  it('judges nothing when the store no longer lists the competitor', async () => {
    const { service, recordRatingSpike } = build({
      app: RIVAL,
      getApp: jest
        .fn()
        .mockRejectedValue(
          new StoreAppNotFoundError(Store.APP_STORE, APP.storeAppId),
        ),
    });

    await service.refreshListing(APP.id);

    expect(recordRatingSpike).not.toHaveBeenCalled();
  });
});

describe('ListingCaptureService listing loss alerts', () => {
  const missing = () =>
    jest
      .fn()
      .mockRejectedValue(
        new StoreAppNotFoundError(Store.APP_STORE, APP.storeAppId),
      );

  it.each([
    [undefined, 'us'],
    ['de', 'de'],
  ])(
    'alerts once when the market %p just lost the listing',
    async (country, market) => {
      const { service, recordLoss, tx } = build({ getApp: missing() });

      await expect(service.refreshListing(APP.id, country)).resolves.toBeNull();

      expect(recordLoss).toHaveBeenCalledTimes(1);
      expect(recordLoss).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ id: APP.id }),
        market,
        expect.any(Date),
      );
    },
  );

  it('dates the alert with the moment it records the loss', async () => {
    const { service, recordLoss, updateMany, tx } = build({
      getApp: missing(),
    });

    await service.refreshListing(APP.id);

    const [{ data }] = updateMany.mock.calls[0] as [
      { data: { delistedAt: Date } },
    ];
    expect(recordLoss).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: APP.id }),
      'us',
      data.delistedAt,
    );
  });

  it('alerts nothing when the loss was already recorded', async () => {
    const { service, recordLoss, updateMany } = build({ getApp: missing() });
    updateMany.mockResolvedValue({ count: 0 });

    await expect(service.refreshListing(APP.id)).resolves.toBeNull();
    await expect(service.refreshListing(APP.id, 'de')).resolves.toBeNull();

    expect(recordLoss).not.toHaveBeenCalled();
  });

  it('still answers the store error when the loss was already recorded', async () => {
    const { service, recordLoss, updateMany } = build({ getApp: missing() });
    updateMany.mockResolvedValue({ count: 0 });

    await expect(service.refresh(APP.id)).rejects.toThrow(
      StoreAppNotFoundError,
    );
    expect(recordLoss).not.toHaveBeenCalled();
  });

  it('still answers the store error on an on demand refresh', async () => {
    const { service, recordLoss } = build({ getApp: missing() });

    await expect(service.refresh(APP.id)).rejects.toThrow(
      StoreAppNotFoundError,
    );
    expect(recordLoss).toHaveBeenCalledTimes(1);
  });

  it('alerts nothing for a capture that succeeds', async () => {
    const { service, recordLoss } = build({});

    await service.refreshListing(APP.id);

    expect(recordLoss).not.toHaveBeenCalled();
  });
});

describe('ListingCaptureService rating drop timing', () => {
  it('judges the rating with the captured title before the changes are recorded', async () => {
    const recordRefresh = jest
      .fn()
      .mockRejectedValue(new Error('changes down'));
    const { service, recordRatingDrop } = build({ recordRefresh });

    await expect(service.refreshListing(APP.id)).rejects.toThrow(
      'changes down',
    );

    expect(recordRatingDrop).toHaveBeenCalledWith(
      expect.anything(),
      {
        id: APP.id,
        name: 'Fixture',
        country: APP.country,
        store: APP.store,
        iconUrl: APP.iconUrl,
      },
      SNAPSHOT.capturedAt,
    );
  });
});

describe('ListingCaptureService shelf entries', () => {
  it('records the shelf of a home capture inside the transaction', async () => {
    const { service, recordShelf, tx, withTransaction } = build({});
    let settled = false;
    withTransaction.mockImplementation(
      async (work: (client: typeof tx) => unknown) => {
        const created = await work(tx);
        settled = true;
        return created;
      },
    );
    recordShelf.mockImplementation(() => {
      expect(settled).toBe(false);
      return Promise.resolve(3);
    });

    await service.refreshListing(APP.id);

    expect(recordShelf).toHaveBeenCalledTimes(1);
    expect(recordShelf).toHaveBeenCalledWith(
      tx,
      {
        store: Store.APP_STORE,
        storeAppId: APP.storeAppId,
        country: APP.country,
      },
      SNAPSHOT.capturedAt,
      undefined,
    );
    expect(tx.appSnapshot.create.mock.invocationCallOrder[0]).toBeLessThan(
      recordShelf.mock.invocationCallOrder[0],
    );
  });

  it('records no shelf for a market capture', async () => {
    const { service, recordShelf } = build({});

    await service.refreshListing(APP.id, 'de');

    expect(recordShelf).not.toHaveBeenCalled();
  });

  it('passes a google play capture to the shelf recorder', async () => {
    const { service, recordShelf, tx } = build({
      app: { ...APP, store: Store.GOOGLE_PLAY },
    });

    await service.refreshListing(APP.id);

    expect(recordShelf).toHaveBeenCalledTimes(1);
    expect(recordShelf).toHaveBeenCalledWith(
      tx,
      {
        store: Store.GOOGLE_PLAY,
        storeAppId: APP.storeAppId,
        country: APP.country,
      },
      SNAPSHOT.capturedAt,
      undefined,
    );
  });
});

describe('ListingCaptureService listing order', () => {
  const missing = () =>
    jest
      .fn()
      .mockRejectedValue(
        new StoreAppNotFoundError(Store.APP_STORE, APP.storeAppId),
      );

  afterEach(() => {
    jest.useRealTimers();
  });

  it('takes the listing lock before the snapshot is written', async () => {
    const { service, tx } = build({});

    await service.refreshListing(APP.id, 'cn');

    const [lock] = lockCalls(tx);
    expect(lock.call).toContain(`${APP.id}~cn`);
    expect(tx.$executeRaw.mock.invocationCallOrder[lock.index]).toBeLessThan(
      tx.appSnapshot.create.mock.invocationCallOrder[0],
    );
  });

  it('takes the listing lock before a loss is written', async () => {
    const { service, tx, updateMany } = build({ getApp: missing() });

    await service.refreshListing(APP.id);

    const [lock] = lockCalls(tx);
    expect(lock.call).toContain(`${APP.id}~us`);
    expect(tx.$executeRaw.mock.invocationCallOrder[lock.index]).toBeLessThan(
      updateMany.mock.invocationCallOrder[0],
    );
  });

  it('compares the loss against the time the read started', async () => {
    const started = new Date('2026-11-06T10:00:00.000Z');
    const answered = new Date('2026-11-06T10:00:07.000Z');
    jest.useFakeTimers({ now: started });
    const getApp = jest.fn(() => {
      jest.setSystemTime(answered);
      return Promise.reject(
        new StoreAppNotFoundError(Store.APP_STORE, APP.storeAppId),
      );
    });
    const { service, updateMany } = build({ getApp });

    await service.refreshListing(APP.id);

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: APP.id,
        delistedAt: null,
        snapshots: {
          none: {
            country: null,
            localization: null,
            capturedAt: { gte: started },
          },
        },
      },
      data: { delistedAt: answered },
    });
  });
});
