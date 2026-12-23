import { Logger } from '@nestjs/common';
import { AppSnapshot, Store } from '@prisma/client';
import type { ChangesService } from '../changes/changes.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ScreenshotQueue } from '../screenshots/screenshot-queue';
import type { ScreenshotRecorder } from '../screenshots/screenshot-recorder';
import type { ProxyEgress } from '../store-providers/egress/proxy-egress.service';
import { StoreRequestError } from '../store-providers/errors';
import type { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { withinStoreDeadline } from '../store-providers/store-deadline';
import type { LocalizationBackfillQueue } from './localization-backfill.queue';
import { LocalizedListingCapture } from './localized-listing-capture.service';

const shot = (n: number) =>
  `https://is1-ssl.mzstatic.com/image/thumb/a/b/${n}/shot.jpg/392x696bb.jpg`;

const ENGLISH = {
  title: 'Where Am I? GeoGuess Map Quiz',
  subtitle: 'World Geography Trivia Game',
  description: 'Discover the world',
  raw: { screenshots: [shot(1), shot(2)] },
};

const POLISH = {
  title: 'Where Am I? Quiz Geograficzny',
  subtitle: 'Mapa Świata: Zgadnij Kraj',
  description: 'Odkrywaj świat',
  raw: { screenshots: [shot(3), shot(4)] },
};

const DUTCH = {
  title: 'Waar ben ik? Geo Quiz',
  subtitle: 'Wereldkaart: raad het land',
  description: 'Ontdek de wereld',
  raw: { screenshots: [shot(9), shot(10)] },
};

const byLocalization =
  (pages: Record<string, typeof ENGLISH>) =>
  (_id: string, _country: string, localization: string) =>
    Promise.resolve(normalized(pages[localization]));

const APP = {
  id: 'app_1',
  workspaceId: 'ws_a',
  store: Store.APP_STORE,
  storeAppId: '6657987209',
  country: 'pl',
  defaultLocalization: null,
  isCompetitor: false,
};

const row = (
  listing: typeof ENGLISH,
  localization: string | null,
  id = 'snap_pl',
): AppSnapshot => ({
  id,
  appId: APP.id,
  country: null,
  localization,
  summary: null,
  ratingAvg: null,
  ratingCount: null,
  installs: null,
  price: 0,
  version: '4.0',
  releasedAt: null,
  storeUpdatedAt: null,
  capturedAt: new Date('2026-10-08T03:00:00.000Z'),
  subtitleUnread: false,
  ratingHistogram: null,
  ...listing,
});

const normalized = (listing: typeof ENGLISH) => ({
  store: Store.APP_STORE,
  storeAppId: APP.storeAppId,
  version: '4.0',
  price: 0,
  searchable: true,
  ...listing,
});

const build = (options: {
  getApp: jest.Mock;
  previous?: AppSnapshot | null;
  storedMeanwhile?: AppSnapshot | null;
  created?: AppSnapshot;
  shipped?: string[];
  borrowed?: AppSnapshot | null;
}) => {
  const create = jest
    .fn()
    .mockResolvedValue(options.created ?? row(POLISH, 'pl'));
  const createMany = jest.fn().mockResolvedValue({ count: 1 });
  const $executeRaw = jest.fn().mockResolvedValue(1);
  const tx = {
    $executeRaw,
    appSnapshot: {
      create,
      findFirst: jest.fn().mockResolvedValue(options.storedMeanwhile ?? null),
    },
    appLocalization: { createMany },
  };
  const findFirst = jest.fn((query: { where: { capturedAt?: unknown } }) =>
    Promise.resolve(
      query.where.capturedAt === undefined
        ? (options.previous ?? null)
        : (options.borrowed ?? null),
    ),
  );
  const shipsLocalization = jest.fn(
    (query: { where: { localization: string } }) =>
      Promise.resolve(
        (options.shipped ?? []).includes(query.where.localization)
          ? { localization: query.where.localization }
          : null,
      ),
  );
  const withTransaction = jest.fn((work: (client: typeof tx) => unknown) =>
    work(tx),
  );
  const shippedRows = jest
    .fn()
    .mockResolvedValue(
      (options.shipped ?? []).map((localization) => ({ localization })),
    );
  const prisma = {
    appSnapshot: { findFirst },
    appLocalization: { findMany: shippedRows, findFirst: shipsLocalization },
    withTransaction,
  } as unknown as PrismaService;
  const registry = {
    get: () => ({ getApp: options.getApp }),
  } as unknown as StoreProviderRegistry;
  const egress = {
    through: (_store: Store, _country: string, work: () => unknown) => work(),
  } as unknown as ProxyEgress;
  const recordMarketRefresh = jest.fn().mockResolvedValue([]);
  const record = jest.fn().mockResolvedValue(2);
  const request = jest.fn().mockResolvedValue(undefined);
  const backfill = jest.fn().mockResolvedValue(undefined);
  const capture = new LocalizedListingCapture(
    prisma,
    registry,
    egress,
    { recordMarketRefresh } as unknown as ChangesService,
    { record } as unknown as ScreenshotRecorder,
    { request } as unknown as ScreenshotQueue,
    { request: backfill } as unknown as LocalizationBackfillQueue,
  );
  return {
    $executeRaw,
    backfill,
    capture,
    create,
    createMany,
    findFirst,
    recordMarketRefresh,
    record,
    request,
    shippedRows,
    withTransaction,
  };
};

describe('LocalizedListingCapture', () => {
  const fallback = row(ENGLISH, null, 'snap_default');

  it('stores the polish listing of a pl market and queues its screenshot read', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(POLISH));
    const { capture, create, request, record } = build({ getApp });

    await expect(capture.capture(APP, 'pl', fallback)).resolves.toMatchObject({
      changes: [],
    });

    expect(getApp).toHaveBeenCalledWith('6657987209', 'pl', 'pl');
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        country: null,
        localization: 'pl',
        title: POLISH.title,
      }) as unknown,
    });
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      { store: Store.APP_STORE, country: 'pl', localization: 'pl' },
      expect.objectContaining({ id: 'snap_pl' }),
    );
    expect(request).toHaveBeenCalledWith(APP.id, 'snap_pl');
  });

  it('stores nothing and waits for the next refresh when the localized page did not answer', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const getApp = jest.fn().mockResolvedValue({
      ...normalized(ENGLISH),
      subtitle: undefined,
      subtitleUnavailable: true,
    });
    const { capture, create, recordMarketRefresh } = build({ getApp });

    await expect(capture.capture(APP, 'pl', fallback)).resolves.toMatchObject({
      changes: [],
    });

    expect(create).not.toHaveBeenCalled();
    expect(recordMarketRefresh).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('pl'),
      expect.any(Error),
    );
    warn.mockRestore();
  });

  it('keeps the known subtitle of a stored localization when its page did not answer', async () => {
    const getApp = jest.fn().mockResolvedValue({
      ...normalized(POLISH),
      subtitle: undefined,
      subtitleUnavailable: true,
    });
    const { capture, create } = build({
      getApp,
      previous: row(POLISH, 'pl', 'snap_pl_old'),
    });

    await capture.capture(APP, 'pl', fallback);

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ subtitle: POLISH.subtitle }) as unknown,
    });
  });

  it('stores nothing when the store echoes the default listing', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
    const { capture, create, recordMarketRefresh } = build({ getApp });

    await expect(capture.capture(APP, 'pl', fallback)).resolves.toMatchObject({
      changes: [],
    });

    expect(create).not.toHaveBeenCalled();
    expect(recordMarketRefresh).not.toHaveBeenCalled();
  });

  it('stores nothing when the localized page only drops the default subtitle', async () => {
    const getApp = jest.fn().mockResolvedValue({
      ...normalized(ENGLISH),
      subtitle: undefined,
      subtitleUnavailable: false,
    });
    const { capture, create, recordMarketRefresh } = build({ getApp });

    await expect(capture.capture(APP, 'pl', fallback)).resolves.toMatchObject({
      changes: [],
    });

    expect(create).not.toHaveBeenCalled();
    expect(recordMarketRefresh).not.toHaveBeenCalled();
  });

  it('stores a served localization without a subtitle of its own', async () => {
    const getApp = jest.fn().mockResolvedValue({
      ...normalized(POLISH),
      subtitle: undefined,
      subtitleUnavailable: false,
    });
    const { capture, create } = build({ getApp });

    await capture.capture(APP, 'pl', fallback);

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        localization: 'pl',
        title: POLISH.title,
        subtitle: undefined,
      }) as unknown,
    });
  });

  it('keeps capturing a stored localization whose page now drops the default subtitle', async () => {
    const getApp = jest.fn().mockResolvedValue({
      ...normalized(ENGLISH),
      subtitle: undefined,
      subtitleUnavailable: false,
    });
    const { capture, create } = build({
      getApp,
      previous: row(POLISH, 'pl', 'snap_pl_old'),
      created: row(ENGLISH, 'pl'),
    });

    await capture.capture(APP, 'pl', fallback);

    expect(create).toHaveBeenCalledTimes(1);
  });

  it('keeps capturing a localization it captured before even when it now echoes the default', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
    const { capture, create, recordMarketRefresh } = build({
      getApp,
      previous: row(POLISH, 'pl', 'snap_pl_old'),
      created: row(ENGLISH, 'pl'),
    });

    const { changes } = await capture.capture(APP, 'pl', fallback);

    expect(create).toHaveBeenCalledTimes(1);
    expect(recordMarketRefresh).toHaveBeenCalledWith(
      APP.id,
      { home: 'pl', market: 'pl', localization: 'pl' },
      expect.objectContaining({ title: POLISH.title }),
      expect.objectContaining({ title: ENGLISH.title }),
    );
    expect(changes).toContainEqual({
      field: 'title',
      before: 29,
      after: 29,
      localization: 'pl',
    });
  });

  it('tags every recorded change with its localization', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(POLISH));
    const { capture, recordMarketRefresh } = build({
      getApp,
      previous: row(POLISH, 'pl', 'snap_pl_old'),
    });
    recordMarketRefresh.mockResolvedValue([
      { field: 'whatsNew', before: 'Stare', after: 'Nowe' },
    ]);

    await expect(capture.capture(APP, 'pl', fallback)).resolves.toMatchObject({
      changes: [
        {
          field: 'whatsNew',
          before: 'Stare',
          after: 'Nowe',
          localization: 'pl',
        },
      ],
    });
  });

  it('answers every listing it read, echoed or served', async () => {
    const getApp = jest
      .fn()
      .mockResolvedValueOnce(normalized(ENGLISH))
      .mockResolvedValueOnce(normalized(POLISH));
    const { capture } = build({ getApp });

    await expect(
      capture.capture({ ...APP, country: 'us' }, 'be', fallback),
    ).resolves.toMatchObject({
      listings: [
        expect.objectContaining({ title: ENGLISH.title }),
        expect.objectContaining({ title: POLISH.title }),
      ],
      complete: true,
    });
  });

  it('answers incomplete when a localization it asks for fails', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const getApp = jest
      .fn()
      .mockRejectedValueOnce(
        new StoreRequestError(Store.APP_STORE, 'getApp', 'HTTP 429'),
      )
      .mockResolvedValueOnce(normalized(POLISH));
    const { capture } = build({ getApp });

    try {
      await expect(
        capture.capture({ ...APP, country: 'us' }, 'be', fallback),
      ).resolves.toMatchObject({
        listings: [expect.objectContaining({ title: POLISH.title })],
        complete: false,
      });
    } finally {
      warn.mockRestore();
    }
  });

  describe('reporting the probes', () => {
    it('reports whether each probed localization echoed the default', async () => {
      const echo = build({
        getApp: jest.fn().mockResolvedValue(normalized(ENGLISH)),
      });
      const served = build({
        getApp: jest.fn().mockResolvedValue(normalized(POLISH)),
      });

      await expect(
        echo.capture.capture(APP, 'pl', fallback),
      ).resolves.toMatchObject({
        probes: [{ localization: 'pl', echoed: true }],
      });
      await expect(
        served.capture.capture(APP, 'pl', fallback),
      ).resolves.toMatchObject({
        probes: [{ localization: 'pl', echoed: false }],
      });
    });

    it('reports an echo even when a localized snapshot was stored before', async () => {
      const { capture, create } = build({
        getApp: jest.fn().mockResolvedValue(normalized(ENGLISH)),
        previous: row(POLISH, 'pl', 'snap_pl_old'),
        created: row(ENGLISH, 'pl'),
      });

      await expect(capture.capture(APP, 'pl', fallback)).resolves.toMatchObject(
        {
          probes: [{ localization: 'pl', echoed: true }],
        },
      );
      expect(create).toHaveBeenCalledTimes(1);
    });

    it('reports no probe for a failed lookup', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const { capture } = build({
        getApp: jest
          .fn()
          .mockRejectedValue(
            new StoreRequestError(Store.APP_STORE, 'getApp', 'HTTP 429'),
          ),
      });

      try {
        await expect(
          capture.capture(APP, 'pl', fallback),
        ).resolves.toMatchObject({
          probes: [],
          complete: false,
        });
      } finally {
        warn.mockRestore();
      }
    });
  });

  it('asks for every native localization of a storefront in order', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
    const { capture } = build({ getApp });

    await capture.capture({ ...APP, country: 'us' }, 'be', fallback);

    expect(getApp.mock.calls).toEqual([
      ['6657987209', 'be', 'nl'],
      ['6657987209', 'be', 'fr'],
    ]);
  });

  it('skips a localization that fails and captures the next', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const getApp = jest
      .fn()
      .mockRejectedValueOnce(
        new StoreRequestError(Store.APP_STORE, 'getApp', 'HTTP 429'),
      )
      .mockResolvedValueOnce(normalized(POLISH));
    const { capture, create } = build({ getApp });

    await expect(
      capture.capture({ ...APP, country: 'us' }, 'be', {
        ...fallback,
        raw: { ...ENGLISH.raw, languages: ['NL', 'FR'] },
      }),
    ).resolves.toMatchObject({ changes: [] });

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ localization: 'fr' }) as unknown,
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('nl'),
      expect.any(Error),
    );
    warn.mockRestore();
  });

  it('does nothing for google play or a storefront without a native localization', async () => {
    const getApp = jest.fn();
    const { capture } = build({ getApp });

    await capture.capture({ ...APP, store: Store.GOOGLE_PLAY }, 'pl', fallback);
    await capture.capture({ ...APP, country: 'de' }, 'de', fallback);

    expect(getApp).not.toHaveBeenCalled();
  });

  it('captures a shipped localization the market reads beside its default', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
    const { capture, shippedRows } = build({
      getApp,
      shipped: ['fr', 'de', 'ja'],
    });

    await capture.capture({ ...APP, country: 'us' }, 'ch', fallback);

    expect(getApp.mock.calls).toEqual([['6657987209', 'ch', 'fr']]);
    expect(shippedRows).toHaveBeenCalledWith({
      where: { appId: APP.id },
      select: { localization: true },
    });
  });

  it('captures the home localization where another market reads it beside its default', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
    const { capture } = build({ getApp });

    await capture.capture({ ...APP, country: 'mx' }, 'us', fallback);

    expect(getApp.mock.calls).toEqual([['6657987209', 'us', 'es-MX']]);
  });

  it('reads no shipped localization for a storefront that reads only its default', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
    const { capture, shippedRows } = build({ getApp, shipped: ['fr'] });

    await capture.capture({ ...APP, country: 'us' }, 'za', fallback);

    expect(shippedRows).not.toHaveBeenCalled();
    expect(getApp).not.toHaveBeenCalled();
  });

  it('captures no shipped localization for a competitor', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
    const { capture, shippedRows } = build({ getApp, shipped: ['fr'] });

    await capture.capture(
      { ...APP, country: 'us', isCompetitor: true },
      'ch',
      fallback,
    );

    expect(getApp).not.toHaveBeenCalled();
    expect(shippedRows).not.toHaveBeenCalled();
  });

  describe('recording the localization the store proves', () => {
    it('records the localization as detected when it stores the first native snapshot', async () => {
      const getApp = jest.fn().mockResolvedValue(normalized(POLISH));
      const { capture, createMany } = build({ getApp });

      await capture.capture(APP, 'pl', fallback);

      expect(createMany).toHaveBeenCalledTimes(1);
      expect(createMany).toHaveBeenCalledWith({
        data: [
          {
            appId: 'app_1',
            workspaceId: 'ws_a',
            localization: 'pl',
            origin: 'detected',
          },
        ],
        skipDuplicates: true,
      });
    });

    it('records nothing when a snapshot of the localization is stored already', async () => {
      const getApp = jest.fn().mockResolvedValue(normalized(POLISH));
      const { capture, create, createMany } = build({
        getApp,
        previous: row(POLISH, 'pl', 'snap_pl_old'),
      });

      await capture.capture(APP, 'pl', fallback);

      expect(create).toHaveBeenCalled();
      expect(createMany).not.toHaveBeenCalled();
    });

    it('records nothing when the store echoes the default listing', async () => {
      const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
      const { capture, create, createMany } = build({ getApp });

      await capture.capture(APP, 'pl', fallback);

      expect(create).not.toHaveBeenCalled();
      expect(createMany).not.toHaveBeenCalled();
    });

    it('records nothing for a competitor', async () => {
      const getApp = jest.fn().mockResolvedValue(normalized(POLISH));
      const { capture, create, createMany } = build({ getApp });

      await capture.capture({ ...APP, isCompetitor: true }, 'pl', fallback);

      expect(create).toHaveBeenCalled();
      expect(createMany).not.toHaveBeenCalled();
    });

    it('writes the localization in the transaction that stores the snapshot', async () => {
      const getApp = jest.fn().mockResolvedValue(normalized(POLISH));
      const { capture, create, createMany, withTransaction } = build({
        getApp,
      });

      await capture.capture(APP, 'pl', fallback);

      expect(withTransaction).toHaveBeenCalledTimes(1);
      expect(createMany.mock.invocationCallOrder[0]).toBeGreaterThan(
        create.mock.invocationCallOrder[0],
      );
    });

    it('records each native localization of a storefront on its own first snapshot', async () => {
      const getApp = jest
        .fn()
        .mockImplementation(byLocalization({ nl: DUTCH, fr: POLISH }));
      const { capture, createMany } = build({ getApp });

      await capture.capture({ ...APP, country: 'us' }, 'be', fallback);

      expect(
        createMany.mock.calls.map(
          ([args]) =>
            (args as { data: { localization: string }[] }).data[0].localization,
        ),
      ).toEqual(['nl', 'fr']);
    });

    it('never records the home localization of the app', async () => {
      const getApp = jest
        .fn()
        .mockImplementation(byLocalization({ nl: DUTCH, fr: POLISH }));
      const { capture, create, createMany } = build({ getApp });

      await capture.capture({ ...APP, country: 'fr' }, 'be', fallback);

      expect(create).toHaveBeenCalledTimes(2);
      expect(
        createMany.mock.calls.map(
          ([args]) =>
            (args as { data: { localization: string }[] }).data[0].localization,
        ),
      ).toEqual(['nl']);
    });
  });

  describe('a native page that repeats another page of its capture', () => {
    const UKRAINIAN = {
      title: 'Укрзалізниця',
      subtitle: 'Квитки на потяги',
      description: 'Купуйте квитки на потяги онлайн',
      raw: { screenshots: [shot(5), shot(6)], genres: ['Подорожі'] },
    };
    const RUSSIAN_REPEAT = {
      ...UKRAINIAN,
      subtitle: 'Путешествия',
      raw: { ...UKRAINIAN.raw, genres: ['Путешествия'] },
    };
    const RUSSIAN = {
      title: 'Укрзализныця',
      subtitle: 'Билеты на поезда',
      description: 'Покупайте билеты на поезда онлайн',
      raw: { screenshots: [shot(7), shot(8)], genres: ['Путешествия'] },
    };
    const declaring = (languages: string[]) => ({
      ...fallback,
      raw: { ...ENGLISH.raw, languages },
    });
    const UA_APP = { ...APP, country: 'us' };
    const pages =
      (answers: Record<string, typeof ENGLISH | Error>) =>
      (_id: string, _country: string, localization: string) => {
        const answer = answers[localization];
        return answer instanceof Error
          ? Promise.reject(answer)
          : Promise.resolve(normalized(answer));
      };
    const storedLocalizations = (create: jest.Mock) =>
      (create.mock.calls as [{ data: { localization: string } }][]).map(
        ([{ data }]) => data.localization,
      );

    it('stores the ukrainian page and not the russian one that repeats it', async () => {
      const getApp = jest
        .fn()
        .mockImplementation(pages({ ru: RUSSIAN_REPEAT, uk: UKRAINIAN }));
      const { capture, create } = build({ getApp });

      const captured = await capture.capture(
        UA_APP,
        'ua',
        declaring(['UK', 'EN']),
      );

      expect(storedLocalizations(create)).toEqual(['uk']);
      expect(captured.probes).toEqual([
        { localization: 'uk', echoed: false },
        { localization: 'ru', echoed: false },
      ]);
    });

    it('keeps the first page in read order when the app declares both', async () => {
      const getApp = jest
        .fn()
        .mockImplementation(pages({ ru: RUSSIAN_REPEAT, uk: UKRAINIAN }));
      const { capture, create } = build({ getApp });

      await capture.capture(UA_APP, 'ua', declaring(['UK', 'RU', 'EN']));

      expect(storedLocalizations(create)).toEqual(['ru']);
    });

    it('stores two pages that differ', async () => {
      const getApp = jest
        .fn()
        .mockImplementation(pages({ ru: RUSSIAN, uk: UKRAINIAN }));
      const { capture, create } = build({ getApp });

      await capture.capture(UA_APP, 'ua', declaring(['UK', 'EN']));

      expect(storedLocalizations(create)).toEqual(['uk', 'ru']);
    });

    it('keeps capturing a russian page it stored before', async () => {
      const getApp = jest
        .fn()
        .mockImplementation(pages({ ru: RUSSIAN_REPEAT, uk: UKRAINIAN }));
      const { capture, create, findFirst } = build({ getApp });
      findFirst.mockImplementation(
        ({ where }: { where: { localization: string } }) =>
          Promise.resolve(
            where.localization === 'ru'
              ? row(RUSSIAN_REPEAT, 'ru', 'snap_ru')
              : null,
          ),
      );

      await capture.capture(UA_APP, 'ua', declaring(['UK', 'EN']));

      expect(storedLocalizations(create)).toEqual(['uk', 'ru']);
    });

    it('withholds a first page in an undeclared language while another read failed', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const getApp = jest.fn().mockImplementation(
        pages({
          ru: RUSSIAN_REPEAT,
          uk: new StoreRequestError(Store.APP_STORE, 'getApp', 'HTTP 429'),
        }),
      );
      const { capture, create, backfill } = build({ getApp });

      try {
        const captured = await withinStoreDeadline(() =>
          capture.capture(UA_APP, 'ua', declaring(['UK', 'EN'])),
        );

        expect(create).not.toHaveBeenCalled();
        expect(
          captured.failed.map(({ localization }) => localization).sort(),
        ).toEqual(['ru', 'uk']);
        expect(backfill).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('the store deadline budget', () => {
    const INDIA = [
      'bn',
      'gu',
      'hi',
      'kn',
      'ml',
      'mr',
      'or',
      'pa',
      'ta',
      'te',
      'ur',
    ];
    let clock: number;
    let now: jest.SpyInstance<number, []>;

    beforeEach(() => {
      clock = Date.parse('2026-11-28T16:11:00.000Z');
      now = jest.spyOn(Date, 'now').mockImplementation(() => clock);
    });

    afterEach(() => {
      now.mockRestore();
    });

    const slowRead = () =>
      jest.fn(() => {
        clock += 4_000;
        return Promise.resolve(normalized(ENGLISH));
      });

    const asked = (getApp: jest.Mock) =>
      (getApp.mock.calls as [string, string, string][]).map(
        ([, , localization]) => localization,
      );

    it('stops asking the store once another read would not fit before the deadline', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const getApp = slowRead();
      const { capture, backfill } = build({ getApp });

      try {
        const captured = await withinStoreDeadline(() =>
          capture.capture({ ...APP, country: 'us' }, 'in', fallback),
        );

        expect(asked(getApp)).toEqual(['bn', 'gu']);
        expect(captured.failed.map(({ localization }) => localization)).toEqual(
          INDIA.slice(2),
        );
        expect(String(captured.failed[0].error)).toContain(
          'before the store deadline',
        );
        expect(backfill).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
    });

    it('asks for every localization without a deadline', async () => {
      const getApp = slowRead();
      const { capture } = build({ getApp });

      await capture.capture({ ...APP, country: 'us' }, 'in', fallback);

      expect(asked(getApp)).toEqual(INDIA);
    });

    it('reads the languages the app declares first', async () => {
      const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
      const { capture } = build({ getApp });

      await capture.capture({ ...APP, country: 'us' }, 'in', {
        ...fallback,
        raw: { ...ENGLISH.raw, languages: ['HI', 'EN'] },
      });

      expect(asked(getApp)[0]).toBe('hi');
    });
  });

  describe('a read that fails under a store deadline', () => {
    const failingPolish = () =>
      jest
        .fn()
        .mockRejectedValue(
          new StoreRequestError(Store.APP_STORE, 'getApp', 'HTTP 429'),
        );

    it('names the localization it could not read with its error', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const { capture } = build({ getApp: failingPolish() });

      try {
        await expect(
          capture.capture(APP, 'pl', fallback),
        ).resolves.toMatchObject({
          failed: [
            {
              localization: 'pl',
              error: expect.objectContaining({
                message: expect.stringContaining('HTTP 429') as unknown,
              }) as unknown,
            },
          ],
          complete: false,
        });
      } finally {
        warn.mockRestore();
      }
    });

    it('queues the background read of the app and market once', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const { capture, backfill } = build({ getApp: failingPolish() });

      try {
        await withinStoreDeadline(() => capture.capture(APP, 'pl', fallback));

        expect(backfill).toHaveBeenCalledTimes(1);
        expect(backfill).toHaveBeenCalledWith(APP.id, 'pl');
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('so it is read again in the background'),
          expect.any(Error),
        );
      } finally {
        warn.mockRestore();
      }
    });

    it('queues nothing outside a store deadline', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const { capture, backfill } = build({ getApp: failingPolish() });

      try {
        await capture.capture(APP, 'pl', fallback);

        expect(backfill).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('so it waits for the next refresh'),
          expect.any(Error),
        );
      } finally {
        warn.mockRestore();
      }
    });

    it('queues nothing when every read answers', async () => {
      const { capture, backfill } = build({
        getApp: jest.fn().mockResolvedValue(normalized(POLISH)),
      });

      await withinStoreDeadline(() => capture.capture(APP, 'pl', fallback));

      expect(backfill).not.toHaveBeenCalled();
    });

    it('reads only the localizations it is given', async () => {
      const getApp = jest.fn().mockResolvedValue(normalized(ENGLISH));
      const { capture } = build({ getApp });

      await capture.capture({ ...APP, country: 'us' }, 'be', fallback, {
        reads: ['fr'],
        stored: [],
      });

      expect(getApp.mock.calls).toEqual([['6657987209', 'be', 'fr']]);
    });
  });

  describe('a localization that cannot be stored', () => {
    it('keeps the capture and names it among the failed reads', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const getApp = jest
        .fn()
        .mockImplementation(byLocalization({ nl: DUTCH, fr: POLISH }));
      const { capture, create, recordMarketRefresh, backfill } = build({
        getApp,
      });
      const error = new Error('database unavailable');
      recordMarketRefresh.mockRejectedValueOnce(error);

      try {
        const captured = await withinStoreDeadline(() =>
          capture.capture({ ...APP, country: 'us' }, 'be', fallback),
        );

        expect(create).toHaveBeenCalledTimes(2);
        expect(captured.failed).toEqual([{ localization: 'nl', error }]);
        expect(captured.complete).toBe(false);
        expect(backfill).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('could not store the nl listing'),
          expect.any(Error),
        );
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('the first snapshot of a localization', () => {
    it('takes the listing lock before it writes', async () => {
      const { capture, $executeRaw, create } = build({
        getApp: jest.fn().mockResolvedValue(normalized(POLISH)),
      });

      await capture.capture(APP, 'pl', fallback);

      expect($executeRaw).toHaveBeenCalledTimes(1);
      expect(
        ($executeRaw.mock.calls[0] as [TemplateStringsArray])[0].join('?'),
      ).toContain('pg_advisory_xact_lock');
      expect($executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
        create.mock.invocationCallOrder[0],
      );
    });

    it('records no second detected row when another capture stored it meanwhile', async () => {
      const { capture, create, createMany } = build({
        getApp: jest.fn().mockResolvedValue(normalized(POLISH)),
        storedMeanwhile: row(POLISH, 'pl', 'snap_pl_other'),
      });

      await capture.capture(APP, 'pl', fallback);

      expect(create).toHaveBeenCalledTimes(1);
      expect(createMany).not.toHaveBeenCalled();
    });

    it('records the detected row when nothing was stored before', async () => {
      const { capture, createMany } = build({
        getApp: jest.fn().mockResolvedValue(normalized(POLISH)),
      });

      await capture.capture(APP, 'pl', fallback);

      expect(createMany).toHaveBeenCalledTimes(1);
    });
  });
});

describe('the suspect of a home listing', () => {
  const englishDefault = {
    ...ENGLISH,
    description:
      'The diary is an app for students and their parents. Check your grades, attendance and timetable in one place. Get a notice about new grades and about messages from your teachers. The app works with the school register and is open to every school that uses the system.',
    raw: { screenshots: [shot(1), shot(2)], languages: ['EN'] },
  };
  const germanDefault = {
    ...ENGLISH,
    description:
      'Das Tagebuch ist eine App für Schüler und ihre Eltern. Sieh dir deine Noten, die Anwesenheit und den Stundenplan an einem Ort an. Die App arbeitet mit dem Klassenbuch der Schule und ist für jede Schule offen, die das System nutzt.',
    raw: { screenshots: [shot(1), shot(2)], languages: ['DE', 'EN'] },
  };
  const german = { ...APP, country: 'de' };
  const localizedCalls = (getApp: jest.Mock) =>
    (getApp.mock.calls as unknown[][]).filter((call) => call[2] !== undefined);

  it('probes english (u.k.) at home in germany when the default reads english', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(englishDefault));
    const { capture } = build({ getApp });

    const captured = await capture.capture(german, 'de', englishDefault);

    expect(getApp.mock.calls).toEqual([['6657987209', 'de', 'en-GB']]);
    expect(captured.probes).toEqual([{ localization: 'en-GB', echoed: true }]);
  });

  it('probes nothing more when the default reads as the storefront language', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(germanDefault));
    const { capture } = build({ getApp });

    await capture.capture(german, 'de', germanDefault);

    expect(localizedCalls(getApp)).toEqual([]);
  });

  it('probes no suspect in a market capture', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(englishDefault));
    const { capture } = build({ getApp });

    await capture.capture({ ...APP, country: 'fr' }, 'de', englishDefault);

    expect(localizedCalls(getApp)).toEqual([]);
  });

  it('probes no suspect for a competitor', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(englishDefault));
    const { capture } = build({ getApp });

    await capture.capture(
      { ...german, isCompetitor: true },
      'de',
      englishDefault,
    );

    expect(getApp).not.toHaveBeenCalled();
  });

  it('probes nothing for a google play app', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(englishDefault));
    const { capture } = build({ getApp });

    await capture.capture(
      { ...german, store: Store.GOOGLE_PLAY },
      'de',
      englishDefault,
    );

    expect(getApp).not.toHaveBeenCalled();
  });

  it('reports an echo when only the page asked for shows the subtitle the default page leaves out', async () => {
    const getApp = jest
      .fn()
      .mockResolvedValue(
        normalized({ ...englishDefault, subtitle: 'Podcast player' }),
      );
    const { capture } = build({ getApp });

    const captured = await capture.capture(
      { ...german, defaultLocalization: 'en-GB' },
      'de',
      { ...englishDefault, subtitle: null, subtitleUnavailable: false },
    );

    expect(captured.probes).toEqual([{ localization: 'en-GB', echoed: true }]);
  });

  it('probes a recorded default once', async () => {
    const getApp = jest.fn().mockResolvedValue(normalized(englishDefault));
    const { capture } = build({ getApp });

    await capture.capture(
      { ...german, defaultLocalization: 'en-GB' },
      'de',
      englishDefault,
    );

    expect(getApp.mock.calls).toEqual([['6657987209', 'de', 'en-GB']]);
  });
});

describe('a page that answered in another localization', () => {
  const AUSTRALIAN = {
    title: 'Headspace: Meditation & Sleep',
    subtitle: 'Balance, Breathe, Focus, Relax',
    description: 'Meditate every day',
    raw: { screenshots: [shot(11), shot(12)] },
  };
  const BRITISH_SUBTITLE = 'Mental Health, Stress, Anxiety';
  const australianDefault = row(AUSTRALIAN, null, 'snap_au');
  const foreignPage = () =>
    jest.fn().mockResolvedValue({
      ...normalized(AUSTRALIAN),
      subtitle: undefined,
      subtitleUnavailable: false,
      subtitleForeign: true,
    });
  const britishListing = (subtitle: string | null, subtitleUnread = false) => ({
    ...row(AUSTRALIAN, null, 'snap_gb'),
    subtitle,
    subtitleUnread,
    capturedAt: new Date(),
  });
  const fromBritain = { ...APP, country: 'gb' };
  const fromAmerica = { ...APP, country: 'us' };

  it('keeps the stored United Kingdom subtitle on the English (U.K.) listing in Australia', async () => {
    const getApp = foreignPage();
    const { capture, create, findFirst } = build({
      getApp,
      previous: row(AUSTRALIAN, 'en-GB', 'snap_au_gb'),
      borrowed: britishListing(BRITISH_SUBTITLE),
    });

    const { changes } = await capture.capture(
      fromBritain,
      'au',
      australianDefault,
    );

    expect(getApp.mock.calls).toEqual([['6657987209', 'au', 'en-GB']]);
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        country: 'au',
        localization: 'en-GB',
        subtitle: BRITISH_SUBTITLE,
        raw: AUSTRALIAN.raw,
      }) as unknown,
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          appId: APP.id,
          OR: expect.arrayContaining([
            { country: null, localization: null },
          ]) as unknown,
        }) as unknown,
      }),
    );
    expect(changes).toContainEqual(
      expect.objectContaining({ field: 'subtitle', localization: 'en-GB' }),
    );
  });

  it('stores the English (U.K.) listing of an app that ships it and differs only in the subtitle', async () => {
    const { capture, create } = build({
      getApp: foreignPage(),
      shipped: ['en-GB'],
      borrowed: britishListing(BRITISH_SUBTITLE),
    });

    await capture.capture(fromAmerica, 'au', australianDefault);

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        localization: 'en-GB',
        subtitle: BRITISH_SUBTITLE,
      }) as unknown,
    });
  });

  it('stores no English (U.K.) listing because of a copied subtitle when the app may not ship it', async () => {
    const { capture, create } = build({
      getApp: foreignPage(),
      borrowed: britishListing(BRITISH_SUBTITLE),
    });

    await capture.capture(fromBritain, 'au', australianDefault);

    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['no United Kingdom listing is stored recently', null],
    ['the United Kingdom subtitle was never read', britishListing(null, true)],
  ])(
    'stores the subtitle as unknown without a change when %s',
    async (_case, borrowed) => {
      const { capture, create } = build({
        getApp: foreignPage(),
        previous: row(AUSTRALIAN, 'en-GB', 'snap_au_gb'),
        borrowed,
        created: {
          ...row(AUSTRALIAN, 'en-GB'),
          subtitle: null,
          subtitleUnread: true,
        },
      });

      const { changes } = await capture.capture(
        fromBritain,
        'au',
        australianDefault,
      );

      expect(create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          subtitle: undefined,
          subtitleUnread: true,
          raw: AUSTRALIAN.raw,
        }) as unknown,
      });
      expect(changes).not.toContainEqual(
        expect.objectContaining({ field: 'subtitle' }),
      );
    },
  );

  it('completes a first capture whose subtitle stays unknown', async () => {
    const { capture } = build({ getApp: foreignPage(), shipped: ['en-GB'] });

    await expect(
      capture.capture(fromAmerica, 'au', australianDefault),
    ).resolves.toMatchObject({ failed: [], complete: true });
  });
});
