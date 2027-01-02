import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ChangeTimelineFilter, UnknownStorefrontError } from '@asobeast/shared';
import { AlertsDispatcher } from '../alerts/alerts.dispatcher';
import { PrismaService } from '../prisma/prisma.service';
import { IconImageSource } from '../store-providers/icon-image.source';
import { DiffableChangeSnapshot } from './change-detector';
import { ChangesService } from './changes.service';
import { textHash } from './listing-texts';

function makeSnapshot(
  overrides: Partial<DiffableChangeSnapshot> = {},
): DiffableChangeSnapshot {
  return {
    title: 'My App',
    subtitle: 'A subtitle',
    summary: 'A summary',
    description: 'A description',
    version: '1.0.0',
    price: 0,
    screenshotsCount: 5,
    iconUrl: 'https://cdn/icon-1.png',
    releaseNotes: 'Initial release.',
    ...overrides,
  };
}

const keyed = (...keys: string[]) =>
  keys.map((key) => ({ key, url: `${key}/392x696bb.jpg` }));

describe('ChangesService', () => {
  let service: ChangesService;
  const createMany = jest.fn();
  const listingTextUpsert = jest.fn();
  const withTransaction = jest.fn((run: (tx: unknown) => Promise<unknown>) =>
    run({
      listingText: { upsert: listingTextUpsert },
      changeEvent: { createMany },
    }),
  );
  const changeEventFindFirst = jest.fn();
  const findMany = jest.fn<Promise<unknown>, [Record<string, unknown>]>();
  const findFirst = jest.fn();
  const findUnique = jest.fn();
  const appFindMany = jest.fn();
  const snapshotFindFirst = jest.fn();
  const dispatch = jest.fn();
  const compare = jest.fn<
    Promise<boolean | null>,
    [string | null, string | null]
  >();

  beforeEach(async () => {
    createMany.mockReset();
    listingTextUpsert.mockReset();
    withTransaction.mockClear();
    changeEventFindFirst.mockReset().mockResolvedValue(null);
    findMany.mockReset();
    findFirst.mockReset();
    findUnique.mockReset();
    appFindMany.mockReset();
    snapshotFindFirst.mockReset();
    dispatch.mockReset();
    compare.mockReset().mockResolvedValue(null);
    findUnique.mockResolvedValue({ name: 'Mine', isCompetitor: false });
    const moduleRef = await Test.createTestingModule({
      providers: [
        ChangesService,
        {
          provide: PrismaService,
          useValue: {
            withTransaction,
            changeEvent: {
              createMany,
              findMany,
              findFirst: changeEventFindFirst,
            },
            listingText: { upsert: listingTextUpsert },
            appSnapshot: { findFirst: snapshotFindFirst },
            app: { findFirst, findUnique, findMany: appFindMany },
          },
        },
        { provide: AlertsDispatcher, useValue: { dispatch } },
        { provide: IconImageSource, useValue: { compare } },
      ],
    }).compile();
    service = moduleRef.get(ChangesService);
  });

  it('persists a row per detected change and returns them', async () => {
    const prev = makeSnapshot({ title: 'Old' });
    const next = makeSnapshot({ title: 'New', version: '1.1.0' });

    const changes = await service.recordRefresh('app_1', prev, next);

    expect(changes).toEqual([
      { field: 'title', before: 'Old', after: 'New' },
      { field: 'version', before: '1.0.0', after: '1.1.0' },
    ]);
    expect(createMany).toHaveBeenCalledWith({
      data: [
        { appId: 'app_1', field: 'title', before: 'Old', after: 'New' },
        { appId: 'app_1', field: 'version', before: '1.0.0', after: '1.1.0' },
      ],
    });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'metadata.changed',
        app: { id: 'app_1', name: 'Mine', isCompetitor: false },
        changes,
      }),
    );
  });

  it('writes nothing and dispatches nothing when there are no changes', async () => {
    const changes = await service.recordRefresh(
      'app_1',
      makeSnapshot(),
      makeSnapshot(),
    );

    expect(changes).toEqual([]);
    expect(createMany).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('writes nothing for the first snapshot', async () => {
    const changes = await service.recordRefresh('app_1', null, makeSnapshot());

    expect(changes).toEqual([]);
    expect(createMany).not.toHaveBeenCalled();
  });

  describe('recordMarketRefresh', () => {
    it('persists each change with its market and dispatches no alert', async () => {
      const changes = await service.recordMarketRefresh(
        'app_1',
        { home: 'us', market: 'de' },
        makeSnapshot({ title: 'Alt' }),
        makeSnapshot({ title: 'Neu' }),
      );

      expect(changes).toEqual([
        { field: 'title', before: 'Alt', after: 'Neu' },
      ]);
      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            country: 'de',
            localization: null,
            field: 'title',
            before: 'Alt',
            after: 'Neu',
          },
        ],
      });
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('files a change of the home market under the home timeline', async () => {
      await service.recordMarketRefresh(
        'app_1',
        { home: 'us', market: 'us' },
        makeSnapshot({ title: 'Alt' }),
        makeSnapshot({ title: 'Neu' }),
      );

      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            country: null,
            localization: null,
            field: 'title',
            before: 'Alt',
            after: 'Neu',
          },
        ],
      });
    });

    it('writes nothing for the first listing of a market', async () => {
      const changes = await service.recordMarketRefresh(
        'app_1',
        { home: 'us', market: 'de' },
        null,
        makeSnapshot(),
      );

      expect(changes).toEqual([]);
      expect(createMany).not.toHaveBeenCalled();
    });
  });

  describe('an icon change', () => {
    const iconA =
      'https://is1-ssl.mzstatic.com/image/thumb/a/v4/1/AppIcon.png/512x512bb.jpg';
    const iconB =
      'https://is1-ssl.mzstatic.com/image/thumb/b/v4/2/AppIcon.png/512x512bb.jpg';

    it('drops the event when both addresses draw the same picture', async () => {
      compare.mockResolvedValue(true);
      const prev = makeSnapshot({ title: 'Old', iconUrl: iconA });
      const next = makeSnapshot({ title: 'New', iconUrl: iconB });

      const changes = await service.recordRefresh('app_1', prev, next);

      expect(changes).toEqual([
        { field: 'title', before: 'Old', after: 'New' },
      ]);
      expect(createMany).toHaveBeenCalledWith({
        data: [{ appId: 'app_1', field: 'title', before: 'Old', after: 'New' }],
      });
      const [payload] = dispatch.mock.calls[0] as [
        { changes: Array<Record<string, unknown>> },
      ];
      expect(payload.changes).toEqual([
        { field: 'title', before: 'Old', after: 'New' },
      ]);
    });

    it('keeps the event when the pictures differ', async () => {
      compare.mockResolvedValue(false);
      const prev = makeSnapshot({ iconUrl: iconA });
      const next = makeSnapshot({ iconUrl: iconB });

      const changes = await service.recordRefresh('app_1', prev, next);

      expect(changes).toEqual([{ field: 'icon', before: iconA, after: iconB }]);
      expect(createMany).toHaveBeenCalledWith({
        data: [{ appId: 'app_1', field: 'icon', before: iconA, after: iconB }],
      });
    });

    it('persists every change of the refresh when the pixels could not be compared', async () => {
      const prev = makeSnapshot({ title: 'Old', iconUrl: iconA });
      const next = makeSnapshot({ title: 'New', iconUrl: iconB });

      const changes = await service.recordRefresh('app_1', prev, next);

      expect(changes).toEqual([
        { field: 'title', before: 'Old', after: 'New' },
        { field: 'icon', before: iconA, after: iconB },
      ]);
      expect(createMany).toHaveBeenCalledWith({
        data: [
          { appId: 'app_1', field: 'title', before: 'Old', after: 'New' },
          { appId: 'app_1', field: 'icon', before: iconA, after: iconB },
        ],
      });
    });

    it('compares the icons of a market refresh too', async () => {
      compare.mockResolvedValue(true);
      const prev = makeSnapshot({ iconUrl: iconA });
      const next = makeSnapshot({ iconUrl: iconB });

      const changes = await service.recordMarketRefresh(
        'app_1',
        { home: 'us', market: 'de', localization: 'de' },
        prev,
        next,
      );

      expect(changes).toEqual([]);
      expect(createMany).not.toHaveBeenCalled();
      expect(compare).toHaveBeenCalledWith(iconA, iconB);
    });

    it('compares nothing when the icon address is unchanged', async () => {
      const prev = makeSnapshot({ title: 'Old' });
      const next = makeSnapshot({ title: 'New' });

      await service.recordRefresh('app_1', prev, next);

      expect(compare).not.toHaveBeenCalled();
    });
  });

  describe('timeline', () => {
    const primary = {
      id: 'app_1',
      country: 'us',
      store: 'APP_STORE',
      competitors: [{ id: 'comp_1' }],
    };

    const eventRow = (country: string | null) => ({
      id: 'ev_1',
      appId: 'app_1',
      country,
      field: 'title',
      before: 'A',
      after: 'B',
      capturedAt: new Date('2026-07-09T00:00:00Z'),
      app: { name: 'Mine', isCompetitor: false, country: 'us' },
    });

    it('filters the timeline to the market it is asked for', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([]);

      await service.timeline('app_1', 90, 'de');

      const args = findMany.mock.calls[0][0] as {
        where: { country: string | null };
      };
      expect(args.where.country).toBe('de');
    });

    it('filters the timeline to the home listing when no market is named', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([]);

      await service.timeline('app_1', 90);

      const args = findMany.mock.calls[0][0] as {
        where: { country: string | null };
      };
      expect(args.where.country).toBeNull();
    });

    const timelineWhere = async (filter?: ChangeTimelineFilter) => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([]);

      await service.timeline('app_1', 90, undefined, filter);

      return (findMany.mock.calls[0][0] as { where: Record<string, unknown> })
        .where;
    };

    it('reads only the own listing for owner yours', async () => {
      const where = await timelineWhere({ owner: 'yours' });

      expect(where.appId).toEqual({ in: ['app_1'] });
    });

    it('reads only the competitors for owner competitors', async () => {
      const where = await timelineWhere({ owner: 'competitors' });

      expect(where.appId).toEqual({ in: ['comp_1'] });
    });

    it('reads only the fields asked for', async () => {
      const where = await timelineWhere({ fields: ['version'] });

      expect(where.field).toEqual({ in: ['version'] });
    });

    it('reads every app and field without a filter', async () => {
      const where = await timelineWhere();

      expect(where.appId).toEqual({ in: ['app_1', 'comp_1'] });
      expect(where).not.toHaveProperty('field');
    });

    it('reads every field for an empty list of fields', async () => {
      const where = await timelineWhere({ fields: [] });

      expect(where).not.toHaveProperty('field');
    });

    it('names the market of each event', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([eventRow(null), eventRow('de')]);

      const result = await service.timeline('app_1', 90, 'de');

      expect(result.events.map((event) => event.country)).toEqual(['us', 'de']);
    });

    it('refuses a market that is not a storefront of the store', async () => {
      findFirst.mockResolvedValue(primary);

      await expect(service.timeline('app_1', 90, 'zz')).rejects.toBeInstanceOf(
        UnknownStorefrontError,
      );
    });

    it('throws for an unknown app', async () => {
      findFirst.mockResolvedValue(null);
      await expect(service.timeline('missing', 90)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('queries own and competitor events and maps them', async () => {
      findFirst.mockResolvedValue({
        id: 'app_1',
        competitors: [{ id: 'comp_1' }],
      });
      findMany.mockResolvedValue([
        {
          id: 'ev_2',
          appId: 'comp_1',
          field: 'subtitle',
          before: 'Old',
          after: 'New',
          capturedAt: new Date('2026-07-10T00:00:00Z'),
          app: { name: 'Rival', isCompetitor: true },
        },
        {
          id: 'ev_1',
          appId: 'app_1',
          field: 'title',
          before: 'A',
          after: 'B',
          capturedAt: new Date('2026-07-09T00:00:00Z'),
          app: { name: 'Mine', isCompetitor: false },
        },
      ]);

      const result = await service.timeline('app_1', 90);

      const args = findMany.mock.calls[0][0] as {
        where: { appId: { in: string[] } };
        orderBy: unknown;
        take: number;
      };
      expect(args.where.appId.in).toEqual(['app_1', 'comp_1']);
      expect(args.orderBy).toEqual({ capturedAt: 'desc' });
      expect(args.take).toBe(200);
      expect(result.events).toEqual([
        {
          id: 'ev_2',
          appId: 'comp_1',
          appName: 'Rival',
          isCompetitor: true,
          field: 'subtitle',
          before: 'Old',
          after: 'New',
          capturedAt: '2026-07-10T00:00:00.000Z',
        },
        {
          id: 'ev_1',
          appId: 'app_1',
          appName: 'Mine',
          isCompetitor: false,
          field: 'title',
          before: 'A',
          after: 'B',
          capturedAt: '2026-07-09T00:00:00.000Z',
        },
      ]);
    });
  });

  describe('between', () => {
    const primary = {
      id: 'app_1',
      country: 'us',
      store: 'APP_STORE',
      competitors: [{ id: 'comp_1' }],
    };
    const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

    it('reads the own app only, in the market, from the start of the first day to the end of the last', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([]);

      await service.between(
        'app_1',
        day('2026-11-01'),
        day('2026-11-30'),
        'de',
      );

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            appId: 'app_1',
            country: 'de',
            capturedAt: {
              gte: new Date('2026-11-01T00:00:00.000Z'),
              lt: new Date('2026-12-01T00:00:00.000Z'),
            },
          },
          orderBy: { capturedAt: 'desc' },
          take: 200,
        }),
      );
      expect(JSON.stringify(findMany.mock.calls[0][0])).not.toContain('comp_1');
    });

    it('reads the home listing without a country', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([]);

      await service.between('app_1', day('2026-11-01'), day('2026-11-30'));

      const args = findMany.mock.calls[0][0] as {
        where: { country: string | null };
      };
      expect(args.where.country).toBeNull();
    });

    it('refuses a storefront the store does not have', async () => {
      findFirst.mockResolvedValue(primary);

      await expect(
        service.between('app_1', day('2026-11-01'), day('2026-11-30'), 'zz'),
      ).rejects.toBeInstanceOf(UnknownStorefrontError);
    });

    it('answers 404 for an app outside the workspace', async () => {
      findFirst.mockResolvedValue(null);

      await expect(
        service.between('missing', day('2026-11-01'), day('2026-11-30')),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('names the currency of a price change', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([
        {
          id: 'ev_1',
          appId: 'app_1',
          country: null,
          localization: null,
          field: 'price',
          before: '0',
          after: '500',
          capturedAt: new Date('2026-11-09T00:00:00Z'),
          app: { name: 'Mine', isCompetitor: false, country: 'us' },
        },
      ]);
      snapshotFindFirst.mockResolvedValue({ raw: { currency: 'JPY' } });

      const events = await service.between(
        'app_1',
        day('2026-11-01'),
        day('2026-11-30'),
      );

      expect(events.map((event) => event.currency)).toEqual(['JPY']);
    });
  });

  describe('recent', () => {
    it('lists recent changes from the home listing only', async () => {
      appFindMany.mockResolvedValue([{ id: 'app_1' }]);
      findMany.mockResolvedValue([]);

      await service.recent(20);

      const args = findMany.mock.calls[0][0] as {
        where: { country: string | null };
      };
      expect(args.where.country).toBeNull();
    });

    it('queries workspace events newest first with the given limit', async () => {
      appFindMany.mockResolvedValue([{ id: 'app_1' }, { id: 'comp_1' }]);
      findMany.mockResolvedValue([
        {
          id: 'ev_1',
          appId: 'comp_1',
          field: 'title',
          before: 'A',
          after: 'B',
          capturedAt: new Date('2026-07-11T00:00:00Z'),
          app: { name: 'Rival', isCompetitor: true },
        },
      ]);

      const result = await service.recent(20);

      const args = findMany.mock.calls[0][0] as {
        where: { appId: { in: string[] } };
        orderBy: unknown;
        take: number;
      };
      expect(args.where.appId.in).toEqual(['app_1', 'comp_1']);
      expect(args.orderBy).toEqual({ capturedAt: 'desc' });
      expect(args.take).toBe(20);
      expect(result.events).toEqual([
        {
          id: 'ev_1',
          appId: 'comp_1',
          appName: 'Rival',
          isCompetitor: true,
          field: 'title',
          before: 'A',
          after: 'B',
          capturedAt: '2026-07-11T00:00:00.000Z',
        },
      ]);
    });
  });

  describe('the currency of a price change', () => {
    const primary = {
      id: 'app_1',
      country: 'us',
      store: 'APP_STORE',
      competitors: [{ id: 'comp_1' }],
    };

    const row = (
      id: string,
      appId: string,
      field: string,
      country: string | null,
      appCountry = 'us',
    ) => ({
      id,
      appId,
      country,
      localization: null,
      field,
      before: '0',
      after: '500',
      capturedAt: new Date('2026-07-09T00:00:00Z'),
      app: {
        name: 'App',
        isCompetitor: appId !== 'app_1',
        country: appCountry,
      },
    });

    it('reads the currency from the newest default listing of the event market', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([row('ev_1', 'app_1', 'price', null)]);
      snapshotFindFirst.mockResolvedValue({ raw: { currency: 'JPY' } });

      const result = await service.timeline('app_1', 90);

      expect(result.events[0].currency).toBe('JPY');
      expect(snapshotFindFirst).toHaveBeenCalledTimes(1);
      const [query] = snapshotFindFirst.mock.calls[0] as [unknown];
      expect(query).toMatchObject({
        where: { appId: 'app_1', country: null, localization: null },
        orderBy: { capturedAt: 'desc' },
      });
    });

    it('asks once for each app and market and reads a market listing for a market event', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([
        row('ev_1', 'app_1', 'price', null),
        row('ev_2', 'app_1', 'price', null),
        row('ev_3', 'app_1', 'price', 'de'),
        row('ev_4', 'comp_1', 'price', null, 'pl'),
      ]);
      snapshotFindFirst.mockImplementation(
        ({ where }: { where: { appId: string; country: string | null } }) =>
          Promise.resolve({
            raw: {
              currency:
                where.appId === 'comp_1'
                  ? 'PLN'
                  : where.country === 'de'
                    ? 'EUR'
                    : 'USD',
            },
          }),
      );

      const result = await service.timeline('app_1', 90, 'de');

      expect(snapshotFindFirst).toHaveBeenCalledTimes(3);
      expect(result.events.map((event) => event.currency)).toEqual([
        'USD',
        'USD',
        'EUR',
        'PLN',
      ]);
    });

    it('reads each price change in the currency of the listing it was captured from', async () => {
      const switched = new Date('2026-07-05T00:00:00Z');
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([
        row('ev_new', 'app_1', 'price', null),
        {
          ...row('ev_old', 'app_1', 'price', null),
          capturedAt: new Date('2026-07-01T00:00:00Z'),
        },
      ]);
      snapshotFindFirst.mockImplementation(
        ({ where }: { where: { capturedAt?: { lte: Date } } }) =>
          Promise.resolve({
            raw: {
              currency:
                where.capturedAt && where.capturedAt.lte < switched
                  ? 'USD'
                  : 'EUR',
            },
          }),
      );

      const result = await service.timeline('app_1', 90);

      expect(result.events.map((event) => event.currency)).toEqual([
        'EUR',
        'USD',
      ]);
    });

    it('reads the earliest later listing when retention removed the ones before', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([row('ev_1', 'app_1', 'price', null)]);
      snapshotFindFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ raw: { currency: 'GBP' } });

      const result = await service.timeline('app_1', 90);

      expect(result.events[0].currency).toBe('GBP');
      const [, [later]] = snapshotFindFirst.mock.calls as [unknown, [unknown]];
      expect(later).toMatchObject({
        where: { capturedAt: { gt: new Date('2026-07-09T00:00:00Z') } },
        orderBy: { capturedAt: 'asc' },
      });
    });

    it('answers a null currency when there is no listing or it names none', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([
        row('ev_1', 'app_1', 'price', null),
        row('ev_2', 'comp_1', 'price', null),
      ]);
      snapshotFindFirst.mockImplementation(
        ({ where }: { where: { appId: string } }) =>
          Promise.resolve(where.appId === 'app_1' ? null : { raw: {} }),
      );

      const result = await service.timeline('app_1', 90);

      expect(result.events.map((event) => event.currency)).toEqual([
        null,
        null,
      ]);
    });

    it('leaves every other field without a currency and reads no listing for them', async () => {
      findFirst.mockResolvedValue(primary);
      findMany.mockResolvedValue([row('ev_1', 'app_1', 'title', null)]);

      const result = await service.timeline('app_1', 90);

      expect(result.events[0]).not.toHaveProperty('currency');
      expect(snapshotFindFirst).not.toHaveBeenCalled();
    });

    it('names the currency of a recent price change too', async () => {
      appFindMany.mockResolvedValue([{ id: 'app_1' }]);
      findMany.mockResolvedValue([row('ev_1', 'app_1', 'price', null)]);
      snapshotFindFirst.mockResolvedValue({ raw: { currency: 'EUR' } });

      const result = await service.recent(20);

      expect(result.events[0].currency).toBe('EUR');
    });
  });

  describe('screenshot changes', () => {
    it('persists the detail of a change next to its field', async () => {
      const prev = makeSnapshot({
        screenshotsCount: 3,
        screenshots: keyed('a', 'b', 'c'),
      });
      const next = makeSnapshot({
        screenshotsCount: 3,
        screenshots: keyed('a', 'x', 'c'),
        title: 'New title',
      });

      await service.recordRefresh('app_1', prev, next);

      const [{ data }] = createMany.mock.calls[0] as [
        { data: Array<Record<string, unknown>> },
      ];
      expect(data).toHaveLength(2);
      const title = data.find((row) => row.field === 'title');
      const images = data.find((row) => row.field === 'screenshotImages');
      expect(title && 'detail' in title).toBe(false);
      expect(images).toMatchObject({
        appId: 'app_1',
        before: '3 screenshots',
        after: '3 screenshots, 1 replaced',
        detail: {
          kind: 'images',
          added: [2],
          removed: [2],
        },
      });
    });

    it('sends alerts the field and the two readable values only', async () => {
      const prev = makeSnapshot({
        screenshotsCount: 3,
        screenshots: keyed('a', 'b', 'c'),
      });
      const next = makeSnapshot({
        screenshotsCount: 3,
        screenshots: keyed('a', 'x', 'c'),
      });

      await service.recordRefresh('app_1', prev, next);

      const [payload] = dispatch.mock.calls[0] as [
        { changes: Array<Record<string, unknown>> },
      ];
      expect(payload.changes).toEqual([
        {
          field: 'screenshotImages',
          before: '3 screenshots',
          after: '3 screenshots, 1 replaced',
        },
      ]);
    });

    it('returns the detail on a timeline item and leaves it out when there is none', async () => {
      findFirst.mockResolvedValue({ id: 'app_1', competitors: [] });
      const detail = { kind: 'captions', added: ['B'], removed: ['A'] };
      findMany.mockResolvedValue([
        {
          id: 'ev_2',
          appId: 'app_1',
          field: 'screenshotCaptions',
          before: 'A',
          after: 'B',
          detail,
          capturedAt: new Date('2026-07-10T00:00:00Z'),
          app: { name: 'Mine', isCompetitor: false },
        },
        {
          id: 'ev_1',
          appId: 'app_1',
          field: 'title',
          before: 'A',
          after: 'B',
          detail: null,
          capturedAt: new Date('2026-07-09T00:00:00Z'),
          app: { name: 'Mine', isCompetitor: false },
        },
      ]);

      const { events } = await service.timeline('app_1', 90);

      expect(events[0].detail).toEqual(detail);
      expect('detail' in events[1]).toBe(false);
    });

    const captionChange = {
      appId: 'app_1',
      listing: { home: 'us', market: 'us', localization: null },
      since: new Date('2026-10-07T03:00:00.000Z'),
      before: ['A', 'B'],
      after: ['A', 'C'],
      added: ['C'],
      removed: ['B'],
    };

    it('records a caption change with the captions as readable text', async () => {
      await service.recordCaptionChange(captionChange);

      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            field: 'screenshotCaptions',
            before: 'A | B',
            after: 'A | C',
            detail: { kind: 'captions', added: ['C'], removed: ['B'] },
            capturedAt: captionChange.since,
          },
        ],
      });
      const [payload] = dispatch.mock.calls[0] as [
        { changes: Array<Record<string, unknown>> },
      ];
      expect(payload.changes).toEqual([
        { field: 'screenshotCaptions', before: 'A | B', after: 'A | C' },
      ]);
    });

    it('truncates long caption text like every other long value and keeps the captions whole in the detail', async () => {
      const long = (letter: string) => letter.repeat(200);
      await service.recordCaptionChange({
        ...captionChange,
        before: [long('a'), long('b')],
        after: [long('a'), long('c')],
        added: [long('c')],
        removed: [long('b')],
      });

      const [{ data }] = createMany.mock.calls[0] as [
        {
          data: Array<{
            before: string;
            after: string;
            detail: { added: string[]; removed: string[] };
          }>;
        },
      ];
      expect(data[0].before).toBe(`${long('a')} | ${'b'.repeat(97)}…`);
      expect(data[0].after).toBe(`${long('a')} | ${'c'.repeat(97)}…`);
      expect(data[0].detail).toMatchObject({
        added: [long('c')],
        removed: [long('b')],
      });
      const [payload] = dispatch.mock.calls[0] as [
        { changes: Array<{ before: string; after: string }> },
      ];
      expect(payload.changes[0].after).toBe(data[0].after);
    });

    it('writes a null side when every caption is gone', async () => {
      await service.recordCaptionChange({
        ...captionChange,
        before: ['A'],
        after: [],
        added: [],
        removed: ['A'],
      });

      const [{ data }] = createMany.mock.calls[0] as [
        { data: Array<{ before: string | null; after: string | null }> },
      ];
      expect(data[0]).toMatchObject({ before: 'A', after: null });
    });

    it('records a caption change once per snapshot', async () => {
      changeEventFindFirst.mockResolvedValue({ id: 'ev_1' });

      await service.recordCaptionChange(captionChange);

      expect(changeEventFindFirst).toHaveBeenCalledWith({
        where: {
          appId: 'app_1',
          country: null,
          localization: null,
          field: 'screenshotCaptions',
          capturedAt: captionChange.since,
        },
        select: { id: true },
      });
      expect(createMany).not.toHaveBeenCalled();
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('records a market caption change in that market and sends no alert', async () => {
      await service.recordCaptionChange({
        ...captionChange,
        listing: { home: 'us', market: 'de', localization: null },
      });

      expect(changeEventFindFirst).toHaveBeenCalledWith({
        where: {
          appId: 'app_1',
          country: 'de',
          localization: null,
          field: 'screenshotCaptions',
          capturedAt: captionChange.since,
        },
        select: { id: true },
      });
      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            country: 'de',
            localization: null,
            field: 'screenshotCaptions',
            before: 'A | B',
            after: 'A | C',
            detail: { kind: 'captions', added: ['C'], removed: ['B'] },
            capturedAt: captionChange.since,
          },
        ],
      });
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('records a caption change of a localized listing in that localization and sends no alert', async () => {
      await service.recordCaptionChange({
        ...captionChange,
        listing: { home: 'pl', market: 'pl', localization: 'pl' },
      });

      expect(changeEventFindFirst).toHaveBeenCalledWith({
        where: {
          appId: 'app_1',
          country: null,
          localization: 'pl',
          field: 'screenshotCaptions',
          capturedAt: captionChange.since,
        },
        select: { id: true },
      });
      expect(createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            country: null,
            localization: 'pl',
            field: 'screenshotCaptions',
          }),
        ],
      });
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('records a market screenshot change with its detail in that market', async () => {
      await service.recordMarketRefresh(
        'app_1',
        { home: 'us', market: 'de' },
        makeSnapshot({
          screenshotsCount: 3,
          screenshots: keyed('a', 'b', 'c'),
        }),
        makeSnapshot({
          screenshotsCount: 3,
          screenshots: keyed('a', 'x', 'c'),
        }),
      );

      const [{ data }] = createMany.mock.calls[0] as [
        { data: Array<Record<string, unknown>> },
      ];
      expect(data).toEqual([
        {
          appId: 'app_1',
          country: 'de',
          localization: null,
          field: 'screenshotImages',
          before: '3 screenshots',
          after: '3 screenshots, 1 replaced',
          detail: expect.objectContaining({
            kind: 'images',
            added: [2],
            removed: [2],
          }) as unknown,
        },
      ]);
      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe('recordExtractChanges', () => {
    const tx = {
      changeEvent: { createMany },
    } as unknown as Prisma.TransactionClient;
    const extractChanges = [
      {
        field: 'inAppEvents' as const,
        before: null,
        after: null,
        detail: {
          kind: 'events' as const,
          added: [
            {
              appEventId: 'e1',
              title: 'Spring sale',
              kind: 'APP_STORE_EVENT',
              badge: 'AVAILABLE',
              startsAt: '2026-11-20T00:00:00.000Z',
              endsAt: '2026-11-27T00:00:00.000Z',
            },
          ],
          removed: [],
        },
      },
      {
        field: 'editorsChoice' as const,
        before: null,
        after: null,
        detail: {
          kind: 'editorsChoice' as const,
          showsBadge: true,
          notes: null,
        },
      },
    ];

    it('persists the extract rows of a home capture and sends no alert', async () => {
      await service.recordExtractChanges(
        tx,
        'app_1',
        { home: 'us', market: 'us' },
        extractChanges,
      );

      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            country: null,
            localization: null,
            field: 'inAppEvents',
            before: null,
            after: null,
            detail: {
              kind: 'events',
              added: [
                {
                  appEventId: 'e1',
                  title: 'Spring sale',
                  kind: 'APP_STORE_EVENT',
                  badge: 'AVAILABLE',
                  startsAt: '2026-11-20T00:00:00.000Z',
                  endsAt: '2026-11-27T00:00:00.000Z',
                },
              ],
              removed: [],
            },
          },
          {
            appId: 'app_1',
            country: null,
            localization: null,
            field: 'editorsChoice',
            before: null,
            after: null,
            detail: { kind: 'editorsChoice', showsBadge: true, notes: null },
          },
        ],
      });
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('persists the extract rows of a market capture in that market', async () => {
      await service.recordExtractChanges(
        tx,
        'app_1',
        { home: 'us', market: 'de' },
        extractChanges,
      );

      const [{ data }] = createMany.mock.calls[0] as [
        { data: Array<Record<string, unknown>> },
      ];
      expect(data.map((row) => row.country)).toEqual(['de', 'de']);
      expect(data.map((row) => row.localization)).toEqual([null, null]);
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('writes nothing when the capture read no extract change', async () => {
      await service.recordExtractChanges(
        tx,
        'app_1',
        { home: 'us', market: 'us' },
        [],
      );

      expect(createMany).not.toHaveBeenCalled();
      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe('listing texts', () => {
    it('stores full before and after texts with pointers when summary or description changes', async () => {
      listingTextUpsert
        .mockResolvedValueOnce({ id: 'lt_desc_old' })
        .mockResolvedValueOnce({ id: 'lt_desc_new' });
      const prev = makeSnapshot({ description: 'Old body' });
      const next = makeSnapshot({ description: 'New longer body' });

      const changes = await service.recordRefresh('app_1', prev, next);

      expect(changes).toEqual([
        { field: 'description', before: '8', after: '15' },
      ]);
      expect(withTransaction).toHaveBeenCalledTimes(1);
      expect(listingTextUpsert).toHaveBeenNthCalledWith(1, {
        where: {
          appId_field_hash: {
            appId: 'app_1',
            field: 'description',
            hash: textHash('Old body'),
          },
        },
        create: {
          appId: 'app_1',
          field: 'description',
          text: 'Old body',
          hash: textHash('Old body'),
        },
        update: {},
        select: { id: true },
      });
      expect(listingTextUpsert).toHaveBeenNthCalledWith(2, {
        where: {
          appId_field_hash: {
            appId: 'app_1',
            field: 'description',
            hash: textHash('New longer body'),
          },
        },
        create: {
          appId: 'app_1',
          field: 'description',
          text: 'New longer body',
          hash: textHash('New longer body'),
        },
        update: {},
        select: { id: true },
      });
      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            field: 'description',
            before: '8',
            after: '15',
            beforeTextId: 'lt_desc_old',
            afterTextId: 'lt_desc_new',
          },
        ],
      });
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: [{ field: 'description', before: '8', after: '15' }],
        }),
      );
      expect(withTransaction.mock.invocationCallOrder[0]).toBeLessThan(
        dispatch.mock.invocationCallOrder[0],
      );
    });

    it('leaves beforeTextId unset when the before text is null', async () => {
      listingTextUpsert.mockResolvedValueOnce({ id: 'lt_summary_new' });
      const prev = makeSnapshot({ summary: null });
      const next = makeSnapshot({ summary: 'First short' });

      await service.recordRefresh('app_1', prev, next);

      expect(listingTextUpsert).toHaveBeenCalledTimes(1);
      expect(listingTextUpsert).toHaveBeenCalledWith({
        where: {
          appId_field_hash: {
            appId: 'app_1',
            field: 'summary',
            hash: textHash('First short'),
          },
        },
        create: {
          appId: 'app_1',
          field: 'summary',
          text: 'First short',
          hash: textHash('First short'),
        },
        update: {},
        select: { id: true },
      });
      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            field: 'summary',
            before: null,
            after: '11',
            afterTextId: 'lt_summary_new',
          },
        ],
      });
    });

    it('reuses an existing text row by hash across refreshes', async () => {
      const known = new Map<string, string>([
        [`description:${textHash('Version A')}`, 'lt_a'],
        [`description:${textHash('Version B')}`, 'lt_b'],
      ]);
      listingTextUpsert.mockImplementation(
        ({
          where,
        }: {
          where: { appId_field_hash: { field: string; hash: string } };
        }) => {
          const key = `${where.appId_field_hash.field}:${where.appId_field_hash.hash}`;
          const id = known.get(key) ?? 'lt_created';
          known.set(key, id);
          return Promise.resolve({ id });
        },
      );

      await service.recordRefresh(
        'app_1',
        makeSnapshot({ description: 'Version A' }),
        makeSnapshot({ description: 'Version B' }),
      );
      await service.recordRefresh(
        'app_1',
        makeSnapshot({ description: 'Version B' }),
        makeSnapshot({ description: 'Version A' }),
      );

      const calls = createMany.mock.calls as Array<
        [
          {
            data: Array<{
              field: string;
              beforeTextId?: string;
              afterTextId?: string;
            }>;
          },
        ]
      >;
      expect(calls[0][0].data[0]).toMatchObject({
        field: 'description',
        beforeTextId: 'lt_a',
        afterTextId: 'lt_b',
      });
      expect(calls[1][0].data[0]).toMatchObject({
        field: 'description',
        beforeTextId: 'lt_b',
        afterTextId: 'lt_a',
      });
      expect(listingTextUpsert).toHaveBeenCalledTimes(4);
    });

    it('stores texts and pointers inside the transaction on market refreshes', async () => {
      listingTextUpsert
        .mockResolvedValueOnce({ id: 'lt_m_before' })
        .mockResolvedValueOnce({ id: 'lt_m_after' });

      await service.recordMarketRefresh(
        'app_1',
        { home: 'us', market: 'de', localization: 'de' },
        makeSnapshot({ description: 'Alt' }),
        makeSnapshot({ description: 'Neu' }),
      );

      expect(withTransaction).toHaveBeenCalledTimes(1);
      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            country: 'de',
            localization: 'de',
            field: 'description',
            before: '3',
            after: '3',
            beforeTextId: 'lt_m_before',
            afterTextId: 'lt_m_after',
          },
        ],
      });
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('writes no pointers and skips text upserts for non-text fields', async () => {
      await service.recordRefresh(
        'app_1',
        makeSnapshot({ title: 'Old', version: '1.0' }),
        makeSnapshot({ title: 'New', version: '1.1' }),
      );

      expect(listingTextUpsert).not.toHaveBeenCalled();
      expect(createMany).toHaveBeenCalledWith({
        data: [
          { appId: 'app_1', field: 'title', before: 'Old', after: 'New' },
          { appId: 'app_1', field: 'version', before: '1.0', after: '1.1' },
        ],
      });
    });

    it('adds storedText on timeline items only when a text field carries pointers', async () => {
      findFirst.mockResolvedValue({
        id: 'app_1',
        country: 'us',
        store: 'APP_STORE',
        competitors: [],
      });
      findMany.mockResolvedValue([
        {
          id: 'ev_both',
          appId: 'app_1',
          country: null,
          localization: null,
          field: 'description',
          before: '10',
          after: '10',
          beforeTextId: 'lt_1',
          afterTextId: 'lt_2',
          detail: null,
          capturedAt: new Date('2026-07-12T00:00:00Z'),
          app: {
            name: 'Mine',
            iconUrl: null,
            isCompetitor: false,
            country: 'us',
          },
        },
        {
          id: 'ev_after',
          appId: 'app_1',
          country: null,
          localization: null,
          field: 'summary',
          before: null,
          after: '5',
          beforeTextId: null,
          afterTextId: 'lt_3',
          detail: null,
          capturedAt: new Date('2026-07-11T00:00:00Z'),
          app: {
            name: 'Mine',
            iconUrl: null,
            isCompetitor: false,
            country: 'us',
          },
        },
        {
          id: 'ev_unlinked',
          appId: 'app_1',
          country: null,
          localization: null,
          field: 'description',
          before: '5',
          after: '6',
          beforeTextId: null,
          afterTextId: null,
          detail: null,
          capturedAt: new Date('2026-07-10T00:00:00Z'),
          app: {
            name: 'Mine',
            iconUrl: null,
            isCompetitor: false,
            country: 'us',
          },
        },
        {
          id: 'ev_non_text',
          appId: 'app_1',
          country: null,
          localization: null,
          field: 'title',
          before: 'A',
          after: 'B',
          beforeTextId: 'lt_1',
          afterTextId: 'lt_2',
          detail: null,
          capturedAt: new Date('2026-07-09T00:00:00Z'),
          app: {
            name: 'Mine',
            iconUrl: null,
            isCompetitor: false,
            country: 'us',
          },
        },
      ]);

      const { events } = await service.timeline('app_1', 90);

      expect(events[0].storedText).toBe('both');
      expect(events[1].storedText).toBe('after');
      expect('storedText' in events[2]).toBe(false);
      expect('storedText' in events[3]).toBe(false);
    });
  });

  describe('text', () => {
    const primary = {
      id: 'app_1',
      country: 'us',
      store: 'APP_STORE',
      competitors: [{ id: 'comp_1' }],
    };

    it('loads the stored before and after text for an event of the app or its competitors', async () => {
      findFirst.mockResolvedValue(primary);
      changeEventFindFirst.mockResolvedValue({
        id: 'ev_1',
        field: 'description',
        beforeText: { text: 'Old body' },
        afterText: { text: 'New body' },
      });

      const result = await service.text('app_1', 'ev_1');

      expect(result).toEqual({
        eventId: 'ev_1',
        field: 'description',
        before: 'Old body',
        after: 'New body',
      });
      expect(changeEventFindFirst).toHaveBeenCalledWith({
        where: {
          id: 'ev_1',
          appId: { in: ['app_1', 'comp_1'] },
        },
        select: {
          id: true,
          field: true,
          beforeText: { select: { text: true } },
          afterText: { select: { text: true } },
        },
      });
    });

    it('returns null before text when only afterText is linked', async () => {
      findFirst.mockResolvedValue(primary);
      changeEventFindFirst.mockResolvedValue({
        id: 'ev_2',
        field: 'summary',
        beforeText: null,
        afterText: { text: 'Short text' },
      });

      await expect(service.text('app_1', 'ev_2')).resolves.toEqual({
        eventId: 'ev_2',
        field: 'summary',
        before: null,
        after: 'Short text',
      });
    });

    it('throws NotFoundException when the app is unknown', async () => {
      findFirst.mockResolvedValue(null);

      await expect(service.text('missing', 'ev_1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(changeEventFindFirst).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the event does not belong to the app or its competitors', async () => {
      findFirst.mockResolvedValue(primary);
      changeEventFindFirst.mockResolvedValue(null);

      await expect(service.text('app_1', 'ev_other')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('throws NotFoundException for a non-text field or an event without after text', async () => {
      findFirst.mockResolvedValue(primary);
      changeEventFindFirst.mockResolvedValueOnce({
        id: 'ev_title',
        field: 'title',
        beforeText: null,
        afterText: null,
      });
      await expect(service.text('app_1', 'ev_title')).rejects.toBeInstanceOf(
        NotFoundException,
      );

      changeEventFindFirst.mockResolvedValueOnce({
        id: 'ev_unlinked',
        field: 'description',
        beforeText: { text: 'Old' },
        afterText: null,
      });
      await expect(service.text('app_1', 'ev_unlinked')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
