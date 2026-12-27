import { Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import {
  AppStoreAppResult,
  AppStoreLib,
  AppStorePageRedirectError,
} from './app-store.lib';
import { AppStoreProvider } from './app-store.provider';
import {
  SIMILAR_PAGE_HTML,
  SIMILAR_SHELF_ADAM_IDS,
  SIMILAR_SHELF_LOCKUPS,
} from './app-store-similar.fixture';
import { StoreRequestError } from './errors';
import { storeDeadline, withinStoreDeadline } from './store-deadline';

const makeLib = (overrides: Partial<AppStoreLib> = {}): AppStoreLib => ({
  app: jest.fn(),
  page: jest.fn().mockResolvedValue('<h1>App</h1>'),
  search: jest.fn(),
  suggest: jest.fn(),
  list: jest.fn(),
  reviews: jest.fn(),
  developer: jest.fn(),
  ...overrides,
});

const TRAILER_URL =
  'https://apptrailers.itunes.apple.com/itunes-assets/PurpleVideo211/v4/P1497996222_default.m3u8';

const SERVER_DATA_PAGE = `<h1>Pokémon GO</h1><p class="subtitle svelte-abc123">Discover Pokémon Worldwide</p><script type="application/json" id="serialized-server-data">${JSON.stringify(
  {
    data: [
      {
        data: {
          shelfMapping: {
            product_media_phone_: {
              items: [
                { video: { videoUrl: TRAILER_URL } },
                { screenshot: { template: 'https://shot/{w}x{h}' } },
              ],
            },
            appEvents: {
              items: [
                {
                  appEventId: '6822418007',
                  title: 'Pokémon GO Wild Area: Global',
                  kind: 'SPECIAL EVENT',
                  appEventBadgeKind: 'happening',
                  startDate: '2026-11-14T15:00:00.000Z',
                  endDate: '2026-11-16T04:00:00.000Z',
                },
              ],
            },
          },
        },
      },
    ],
  },
)}</script>`;

const SERVER_DATA_EXTRACT = {
  previewVideoUrls: [TRAILER_URL],
  appEvents: [
    {
      appEventId: '6822418007',
      title: 'Pokémon GO Wild Area: Global',
      kind: 'SPECIAL EVENT',
      badge: 'happening',
      startsAt: '2026-11-14T15:00:00.000Z',
      endsAt: '2026-11-16T04:00:00.000Z',
    },
  ],
  featuredStories: [],
  editorsChoice: null,
  accessibilityStatement: null,
};

const MALFORMED_SHELF_PAGE_HTML = `<h1>App</h1><script type="application/json" id="serialized-server-data">${JSON.stringify(
  { data: [{ data: { shelfMapping: { similarItems: 'closed' } } }] },
)}</script>`;

describe('AppStoreProvider', () => {
  it('maps app fields and stringifies numeric ids', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 553834731,
      title: 'Candy Crush',
      description: 'A game',
      icon: 'https://icon',
      score: 4.5,
      reviews: 1000,
      price: 0,
      version: '1.2.3',
      released: '2010-01-01T00:00:00Z',
      updated: '2024-06-01T00:00:00Z',
    });
    const provider = new AppStoreProvider(makeLib({ app }));

    const result = await provider.getApp('553834731', 'us');

    expect(result.storeAppId).toBe('553834731');
    expect(typeof result.storeAppId).toBe('string');
    expect(result.store).toBe(Store.APP_STORE);
    expect(result.subtitle).toBeUndefined();
    expect(result.ratingAvg).toBe(4.5);
    expect(result.ratingCount).toBe(1000);
    expect(result.iconUrl).toBe('https://icon');
    expect(result.releasedAt).toEqual(new Date('2010-01-01T00:00:00Z'));
    expect(result.storeUpdatedAt).toEqual(new Date('2024-06-01T00:00:00Z'));
    expect(result.raw).toBeDefined();
    expect(app).toHaveBeenCalledWith({
      id: 553834731,
      country: 'us',
      ratings: true,
    });
  });

  const IPAD_ONLY_DEVICES = [
    'iPadAir-iPadAir',
    'iPadProCellular-iPadProCellular',
    'iPadPro13M4-iPadPro13M4',
  ];

  it.each([
    ['a Mac only app such as Xcode', [], false],
    ['an Apple TV only app', ['AppleTV4-AppleTV4'], false],
    ['a universal app', ['iPhone15-iPhone15', 'iPadAir5-iPadAir5'], true],
    [
      'an iPhone only app that lists the iPads it runs on',
      ['iPhone5s-iPhone5s', 'iPadAir-iPadAir'],
      true,
    ],
    ['an iPad only app such as Procreate', IPAD_ONLY_DEVICES, false],
    [
      'an iPad only app that also runs on the Mac',
      [...IPAD_ONLY_DEVICES, 'MacDesktop-MacDesktop'],
      false,
    ],
    ['an iPod touch app', ['iPodTouchSeventhGen-iPodTouchSeventhGen'], true],
    ['a listing that reports no devices at all', undefined, true],
  ])(
    'knows whether %s is listed in the iPhone search it reads',
    async (_, supportedDevices, searchable) => {
      const app = jest.fn().mockResolvedValue({
        id: 497799835,
        title: 'Xcode',
        subtitle: 'Build apps',
        description: 'desc',
        supportedDevices,
      });
      const provider = new AppStoreProvider(makeLib({ app }));

      const result = await provider.getApp('497799835', 'us');

      expect(result.searchable).toBe(searchable);
    },
  );

  it('maps subtitle when present on the lookup payload', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      subtitle: 'The best app',
      description: 'desc',
    });
    const page = jest.fn();
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us');

    expect(result.subtitle).toBe('The best app');
    expect(page).not.toHaveBeenCalled();
    expect(result.raw).not.toHaveProperty('pageExtract');
    expect(result.pageExtractUnavailable).toBe(false);
  });

  it('scrapes subtitle from the product page when the lookup omits it', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<h1>App</h1><p class="subtitle svelte-abc123">Crossword Puzzles Brain Games</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us');

    expect(result.subtitle).toBe('Crossword Puzzles Brain Games');
    expect(page).toHaveBeenCalledWith({ id: 1, country: 'us' });
  });

  it('attaches the page extract from the same page read as the subtitle', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1094591345,
      title: 'Pokémon GO',
      description: 'desc',
    });
    const page = jest.fn().mockResolvedValue(SERVER_DATA_PAGE);
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1094591345', 'us');

    expect(result.subtitle).toBe('Discover Pokémon Worldwide');
    expect(result.raw).toEqual({
      id: 1094591345,
      title: 'Pokémon GO',
      description: 'desc',
      pageExtract: SERVER_DATA_EXTRACT,
    });
    expect(result.pageExtractUnavailable).toBe(false);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('marks the extract unavailable when the page embeds no server data', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<h1>App</h1><p class="subtitle svelte-abc123">Real words</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us');

    expect(result.subtitle).toBe('Real words');
    expect(result.subtitleUnavailable).toBe(false);
    expect(result.raw).not.toHaveProperty('pageExtract');
    expect(result.pageExtractUnavailable).toBe(true);
  });

  it('carries the similar shelf of the page it already read', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 284882215,
      title: 'Spotify',
      description: 'desc',
    });
    const page = jest.fn().mockResolvedValue(SIMILAR_PAGE_HTML);
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('284882215', 'us');

    expect(result.similarShelf).toEqual({
      items: SIMILAR_SHELF_LOCKUPS.map((lockup) => ({
        storeAppId: lockup.adamId,
      })),
    });
    expect(result.similarShelf?.items[0]).toMatchObject({
      storeAppId: '912390687',
    });
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('leaves the similar shelf undefined when the page stays throttled', async () => {
    jest.useFakeTimers();
    const app = jest.fn().mockResolvedValue({
      id: 6473753684,
      title: 'Claude',
      description: 'desc',
    });
    const page = jest
      .fn()
      .mockRejectedValue(new Error('Request failed with status 429'));
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const promise = provider.getApp('6473753684', 'pl');
    await jest.runAllTimersAsync();
    const result = await promise;

    expect(result.similarShelf).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(true);
    expect(result.pageUnavailable).toBe(true);
    expect(page).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('does not retry a product page redirect', async () => {
    jest.useFakeTimers();
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest
      .fn()
      .mockRejectedValue(
        new AppStorePageRedirectError('https://apps.apple.com/cn/iphone/today'),
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const promise = provider.getApp('1', 'us');
    await jest.runAllTimersAsync();
    const result = await promise;

    expect(result.subtitleUnavailable).toBe(true);
    expect(result.pageUnavailable).toBe(true);
    expect(page).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('logs the shelf warning and leaves it undefined when the embedded data cannot be parsed', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<h1>App</h1><script type="application/json" id="serialized-server-data">{"data":[</script>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    try {
      const result = await provider.getApp('1', 'us');

      expect(result.similarShelf).toBeUndefined();
      expect(result.pageExtractUnavailable).toBe(true);
      expect(result.subtitleUnavailable).toBe(false);
      expect(warn).toHaveBeenCalledWith(
        'similar shelf unavailable for 1',
        expect.objectContaining({
          message: 'serialized server data is not valid JSON',
        }),
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('logs the shelf warning and leaves it undefined when the shelf carries no item array', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest.fn().mockResolvedValue(MALFORMED_SHELF_PAGE_HTML);
    const provider = new AppStoreProvider(makeLib({ app, page }));

    try {
      const result = await provider.getApp('1', 'us');

      expect(result.similarShelf).toBeUndefined();
      expect(result.pageExtractUnavailable).toBe(false);
      expect(warn).toHaveBeenCalledWith(
        'similar shelf unavailable for 1',
        expect.objectContaining({
          message: 'similar shelf carries no item array',
        }),
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('logs the shelf warning and leaves it undefined when the page carries no shelf key', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        `<h1>App</h1><script type="application/json" id="serialized-server-data">${JSON.stringify(
          { data: [{ data: { shelfMapping: {} } }] },
        )}</script>`,
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    try {
      const result = await provider.getApp('1', 'us');

      expect(result.similarShelf).toBeUndefined();
      expect(result.pageExtractUnavailable).toBe(false);
      expect(warn).toHaveBeenCalledWith(
        'similar shelf unavailable for 1: page carries no similar shelf',
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('answers a defined empty shelf when the similar shelf holds an empty item array', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest.fn().mockResolvedValue(
      `<h1>App</h1><script type="application/json" id="serialized-server-data">${JSON.stringify(
        {
          data: [{ data: { shelfMapping: { similarItems: { items: [] } } } }],
        },
      )}</script>`,
    );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us');

    expect(result.similarShelf).toEqual({ items: [] });
  });

  it('extracts the server data of a page that renders no listing', async () => {
    jest.useFakeTimers();
    const app = jest
      .fn()
      .mockResolvedValue({ id: 1, title: 'App', description: 'desc' });
    const page = jest
      .fn()
      .mockResolvedValue(
        `<div class="body-container"></div><script type="application/json" id="serialized-server-data">${JSON.stringify(
          { data: [{ data: { shelfMapping: {} } }] },
        )}</script>`,
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const promise = provider.getApp('1', 'us');
    await jest.runAllTimersAsync();
    const result = await promise;

    expect(result.subtitleUnavailable).toBe(true);
    expect(result.pageUnavailable).toBe(false);
    expect(result.raw).toHaveProperty('pageExtract', {
      previewVideoUrls: null,
      appEvents: [],
      featuredStories: [],
      editorsChoice: null,
      accessibilityStatement: null,
    });
    expect(result.pageExtractUnavailable).toBe(false);
    expect(page).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('answers an empty preview video list when the shelf mapping reads screenshots only', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest.fn().mockResolvedValue(
      `<h1>App</h1><script type="application/json" id="serialized-server-data">${JSON.stringify(
        {
          data: [
            {
              data: {
                shelfMapping: {
                  product_media_phone_: {
                    items: [
                      { screenshot: { template: 'https://shot/{w}x{h}' } },
                    ],
                  },
                },
              },
            },
          ],
        },
      )}</script>`,
    );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us');

    expect(result.raw).toHaveProperty('pageExtract', {
      previewVideoUrls: [],
      appEvents: [],
      featuredStories: [],
      editorsChoice: null,
      accessibilityStatement: null,
    });
    expect(result.pageExtractUnavailable).toBe(false);
  });

  it('reads no subtitle when the product page renders the primary category in its place', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 984380185,
      title: 'Vipps',
      description: 'desc',
      genres: ['Finance', 'Utilities'],
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<h1>Vipps</h1><p class="subtitle svelte-kps97o">Finance</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('984380185', 'no');

    expect(result.subtitle).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(false);
  });

  it('reads no subtitle when a game page prints its subgenre in the subtitle slot', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 549027629,
      title: 'Super Hexagon',
      description: 'desc',
      genres: ['Games', 'Action', 'Casual'],
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<h1>Super Hexagon</h1><p class="subtitle svelte-kps97o">Action</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('549027629', 'us');

    expect(result.subtitle).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(false);
  });

  it('keeps the real subtitle of a game', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 728293409,
      title: 'Monument Valley',
      description: 'desc',
      genres: ['Games', 'Puzzle', 'Entertainment', 'Adventure'],
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<h1>Monument Valley</h1><p class="subtitle svelte-kps97o">A Quest for Forgiveness</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('728293409', 'us');

    expect(result.subtitle).toBe('A Quest for Forgiveness');
  });

  it('leaves subtitle undefined when the product page has none', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
    });
    const page = jest.fn().mockResolvedValue('<h1>App</h1>');
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us');

    expect(result.subtitle).toBeUndefined();
  });

  it('marks the subtitle unavailable when the product page stays throttled', async () => {
    jest.useFakeTimers();
    const app = jest.fn().mockResolvedValue({
      id: 6473753684,
      title: 'Claude',
      description: 'desc',
    });
    const page = jest
      .fn()
      .mockRejectedValue(new Error('Request failed with status 429'));
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const promise = provider.getApp('6473753684', 'pl');
    await jest.runAllTimersAsync();
    const result = await promise;

    expect(result.subtitle).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(true);
    expect(result.pageUnavailable).toBe(true);
    expect(result.raw).not.toHaveProperty('pageExtract');
    expect(result.pageExtractUnavailable).toBe(true);
    expect(page).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('marks the subtitle unavailable when the product page keeps rendering no listing', async () => {
    jest.useFakeTimers();
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const app = jest
      .fn()
      .mockResolvedValue({ id: 1, title: 'App', description: 'desc' });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<!DOCTYPE html><html><body><div class="body-container"></div></body></html>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const promise = provider.getApp('1', 'us');
    await jest.runAllTimersAsync();
    const result = await promise;

    expect(result.subtitleUnavailable).toBe(true);
    expect(result.pageUnavailable).toBe(false);
    expect(result.raw).not.toHaveProperty('pageExtract');
    expect(result.pageExtractUnavailable).toBe(true);
    expect(page).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledWith(
      'subtitle scrape failed for 1',
      expect.objectContaining({ message: 'product page rendered no listing' }),
    );
    jest.useRealTimers();
    warn.mockRestore();
  });

  it('reads the subtitle once a shell product page answers', async () => {
    jest.useFakeTimers();
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const app = jest
      .fn()
      .mockResolvedValue({ id: 1, title: 'App', description: 'desc' });
    const page = jest
      .fn()
      .mockResolvedValueOnce(
        '<!DOCTYPE html><html><body><div class="body-container"></div></body></html>',
      )
      .mockResolvedValue(
        '<h1>App</h1><p class="subtitle svelte-kps97o">AI assistant for life and work</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const promise = provider.getApp('1', 'pl');
    await jest.runAllTimersAsync();
    const result = await promise;

    expect(result.subtitle).toBe('AI assistant for life and work');
    expect(result.subtitleUnavailable).toBe(false);
    expect(result.pageUnavailable).toBe(false);
    expect(page).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalledWith(
      'subtitle scrape failed for 1: product page rendered no listing',
    );
    jest.useRealTimers();
    warn.mockRestore();
  });

  it('reads the subtitle once a throttled product page answers', async () => {
    jest.useFakeTimers();
    const app = jest
      .fn()
      .mockResolvedValue({ id: 1, title: 'App', description: 'desc' });
    const page = jest
      .fn()
      .mockRejectedValueOnce(new Error('Request failed with status 429'))
      .mockResolvedValue(
        '<h1>App</h1><p class="subtitle svelte-kps97o">AI assistant for life and work</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const promise = provider.getApp('1', 'pl');
    await jest.runAllTimersAsync();
    const result = await promise;

    expect(result.subtitle).toBe('AI assistant for life and work');
    expect(result.subtitleUnavailable).toBe(false);
    jest.useRealTimers();
  });

  it('confirms a rendered listing that has no subtitle', async () => {
    const app = jest
      .fn()
      .mockResolvedValue({ id: 1, title: 'App', description: 'desc' });
    const page = jest.fn().mockResolvedValue('<h1>App</h1>');
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us');

    expect(result.subtitle).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(false);
  });

  it('falls back to currentVersionReviews for the rating count', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'App',
      description: 'desc',
      currentVersionReviews: 42,
    });
    const provider = new AppStoreProvider(makeLib({ app }));

    const result = await provider.getApp('1', 'us');

    expect(result.ratingCount).toBe(42);
  });

  const listing = { id: 1, title: 'App', description: 'desc' };

  it('reads no average for an app nobody has rated', async () => {
    const app = jest
      .fn()
      .mockResolvedValue({ ...listing, score: 0, reviews: 0 });
    const provider = new AppStoreProvider(makeLib({ app }));

    const result = await provider.getApp('1', 'us');

    expect(result.ratingAvg).toBeUndefined();
    expect(result.ratingCount).toBe(0);
  });

  it('keeps the average of a rated app', async () => {
    const app = jest
      .fn()
      .mockResolvedValue({ ...listing, score: 4.5, reviews: 12 });
    const provider = new AppStoreProvider(makeLib({ app }));

    const result = await provider.getApp('1', 'us');

    expect(result.ratingAvg).toBe(4.5);
    expect(result.ratingCount).toBe(12);
  });

  it('reads no average for an unrated search result', async () => {
    const search = jest.fn().mockResolvedValue([
      { ...listing, score: 0, reviews: 0 },
      { ...listing, id: 2, score: 4.5, reviews: 12 },
    ]);
    const provider = new AppStoreProvider(makeLib({ search }));

    const [unrated, rated] = await provider.search('puzzle', 'us', 2);

    expect(unrated.ratingAvg).toBeUndefined();
    expect(unrated.ratingCount).toBe(0);
    expect(rated.ratingAvg).toBe(4.5);
    expect(rated.ratingCount).toBe(12);
  });

  it('asks past the edge cache unless the caller lets the search answer from it', async () => {
    const search = jest.fn().mockResolvedValue([]);
    const provider = new AppStoreProvider(makeLib({ search }));

    await provider.search('puzzle', 'us', 200);
    await provider.search('puzzle', 'us', 200, { fromEdgeCache: true });

    const [past, cached] = search.mock.calls.map(
      ([options]) => options as Record<string, unknown>,
    );
    expect(past).not.toHaveProperty('fromEdgeCache');
    expect(cached).toMatchObject({ num: 200, fromEdgeCache: true });
  });

  it('maps search items including updatedAt', async () => {
    const search = jest.fn().mockResolvedValue([
      {
        id: 42,
        title: 'Result',
        developer: 'Dev Co',
        score: 4,
        reviews: 10,
        updated: '2024-05-01T00:00:00Z',
      },
    ]);
    const provider = new AppStoreProvider(makeLib({ search }));

    const items = await provider.search('puzzle', 'us', 5);

    expect(items[0]).toEqual({
      storeAppId: '42',
      title: 'Result',
      developer: 'Dev Co',
      ratingAvg: 4,
      ratingCount: 10,
      updatedAt: new Date('2024-05-01T00:00:00Z'),
    });
    expect(search).toHaveBeenCalledWith({
      term: 'puzzle',
      country: 'us',
      num: 5,
    });
  });

  it('keeps the website of the developer in a search item', async () => {
    const search = jest.fn().mockResolvedValue([
      {
        id: 282935706,
        title: 'Bible',
        developer: 'Life.Church',
        developerWebsite: 'http://www.youversion.com/about',
      },
      { id: 42, title: 'Result', developer: 'Dev Co' },
    ]);
    const provider = new AppStoreProvider(makeLib({ search }));

    const [bible, unsited] = await provider.search('youversion', 'ng', 5);

    expect(bible.website).toBe('http://www.youversion.com/about');
    expect(unsited).not.toHaveProperty('website');
  });

  it('never carries a short description in a search item', async () => {
    const search = jest.fn().mockResolvedValue([
      {
        id: 42,
        title: 'Result',
        developer: 'Dev Co',
        score: 4,
        reviews: 10,
        updated: '2024-05-01T00:00:00Z',
      },
    ]);
    const provider = new AppStoreProvider(makeLib({ search }));

    const items = await provider.search('puzzle', 'us', 5);

    expect(items[0]).not.toHaveProperty('listingText');
  });

  it('preserves suggest priority untouched', async () => {
    const suggest = jest
      .fn()
      .mockResolvedValue([
        { term: 'minecraft', priority: 8000 },
        { term: 'mine' },
      ]);
    const provider = new AppStoreProvider(makeLib({ suggest }));

    const suggestions = await provider.suggest('min', 'us');

    expect(suggestions).toEqual([
      { term: 'minecraft', priority: 8000 },
      { term: 'mine', priority: undefined },
    ]);
  });

  it('reads similar apps from the page shelf instead of the developer siblings', async () => {
    const page = jest.fn().mockResolvedValue(SIMILAR_PAGE_HTML);
    const app = jest.fn();
    const provider = new AppStoreProvider(makeLib({ page, app }));

    const items = await provider.similar('324684580', 'us');

    expect(items.map((item) => item.storeAppId)).toEqual(
      SIMILAR_SHELF_ADAM_IDS,
    );
    expect(page).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledWith({ id: 324684580, country: 'us' });
    expect(app).not.toHaveBeenCalled();
  });

  it('maps the shelf fields of a similar app onto a search item', async () => {
    const page = jest.fn().mockResolvedValue(SIMILAR_PAGE_HTML);
    const provider = new AppStoreProvider(makeLib({ page }));

    const [first] = await provider.similar('324684580', 'us');

    expect(first).toEqual({
      storeAppId: '912390687',
      title: 'TREBEL Music - Download Songs',
      developer: 'M&M Media, Inc.',
      listingText: 'Offline Music & AI Playlists',
      iconUrl:
        'https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/45/8f/b0/458fb0c1-ee2e-4a36-1cc2-f6fe8b86735b/Placeholder.mill/300x300bb.jpg',
      ratingAvg: 4.7,
    });
  });

  it('leaves out the shelf fields a similar app does not carry', async () => {
    const page = jest.fn().mockResolvedValue(
      `<h1>App</h1><script type="application/json" id="serialized-server-data">${JSON.stringify(
        {
          data: [
            {
              data: {
                shelfMapping: {
                  similarItems: { items: [{ adamId: '7', title: 'Similar' }] },
                },
              },
            },
          ],
        },
      )}</script>`,
    );
    const provider = new AppStoreProvider(makeLib({ page }));

    const items = await provider.similar('1', 'us');

    expect(items).toEqual([{ storeAppId: '7', title: 'Similar' }]);
  });

  it('answers no similar apps when the server data carries no shelf', async () => {
    const page = jest
      .fn()
      .mockResolvedValue(
        `<h1>App</h1><script type="application/json" id="serialized-server-data">${JSON.stringify(
          { data: [{ data: { shelfMapping: {} } }] },
        )}</script>`,
      );
    const provider = new AppStoreProvider(makeLib({ page }));

    await expect(provider.similar('1', 'us')).resolves.toEqual([]);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('wraps a similar page without server data in StoreRequestError', async () => {
    jest.useFakeTimers();
    try {
      const page = jest.fn().mockResolvedValue('<h1>App</h1>');
      const provider = new AppStoreProvider(makeLib({ page }));

      const promise = provider.similar('1', 'us');
      const assertion =
        expect(promise).rejects.toBeInstanceOf(StoreRequestError);
      await jest.runAllTimersAsync();
      await assertion;

      expect(page).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it('reads the similar shelf once a page without server data answers again', async () => {
    jest.useFakeTimers();
    try {
      const page = jest
        .fn()
        .mockResolvedValueOnce('<h1>App</h1>')
        .mockResolvedValue(SIMILAR_PAGE_HTML);
      const provider = new AppStoreProvider(makeLib({ page }));

      const promise = provider.similar('324684580', 'us');
      await jest.runAllTimersAsync();
      const items = await promise;

      expect(items.map((item) => item.storeAppId)).toEqual(
        SIMILAR_SHELF_ADAM_IDS,
      );
      expect(page).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('answers no similar apps for a malformed shelf', async () => {
    const page = jest.fn().mockResolvedValue(MALFORMED_SHELF_PAGE_HTML);
    const provider = new AppStoreProvider(makeLib({ page }));

    await expect(provider.similar('1', 'us')).resolves.toEqual([]);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('wraps a failed similar page fetch in StoreRequestError', async () => {
    jest.useFakeTimers();
    try {
      const page = jest.fn().mockRejectedValue(new Error('boom'));
      const provider = new AppStoreProvider(makeLib({ page }));

      const promise = provider.similar('1', 'us');
      const assertion =
        expect(promise).rejects.toBeInstanceOf(StoreRequestError);
      await jest.runAllTimersAsync();
      await assertion;

      expect(page).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the icon of a search result when the store sends one', async () => {
    const icon = 'https://is1-ssl.mzstatic.com/image/thumb/a/512x512bb.jpg';
    const search = jest.fn().mockResolvedValue([
      { id: 1, title: 'With icon', icon },
      { id: 2, title: 'Without icon' },
    ]);
    const provider = new AppStoreProvider(makeLib({ search }));

    const [withIcon, withoutIcon] = await provider.search('focus', 'us', 2);

    expect(withIcon.iconUrl).toBe(icon);
    expect(withoutIcon.iconUrl).toBeUndefined();
  });

  it('maps the collection union, passes the genre, and preserves order', async () => {
    const list = jest.fn().mockResolvedValue([
      { id: 111, appId: 'com.a', title: 'First' },
      { id: 222, appId: 'com.b', title: 'Second' },
    ]);
    const provider = new AppStoreProvider(makeLib({ list }));

    const items = await provider.topCharts('paid', '6007', 100, 'us');

    expect(items).toEqual([
      { storeAppId: '111', title: 'First' },
      { storeAppId: '222', title: 'Second' },
    ]);
    expect(list).toHaveBeenCalledWith({
      collection: 'toppaidapplications',
      category: 6007,
      num: 100,
      country: 'us',
      fullDetail: false,
    });
  });

  it('maps a chart row with its listing fields', async () => {
    const icon = 'https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.png';
    const list = jest.fn().mockResolvedValue([
      {
        id: 111,
        appId: 'com.a',
        title: 'First',
        icon,
        developer: 'Acme',
        genreId: '6007',
        free: true,
      },
      { id: 222, title: 'Second' },
    ]);
    const provider = new AppStoreProvider(makeLib({ list }));

    const items = await provider.topCharts('free', '6007', 100, 'us');

    expect(items).toStrictEqual([
      {
        storeAppId: '111',
        title: 'First',
        developer: 'Acme',
        iconUrl: icon,
        genreId: '6007',
        free: true,
      },
      { storeAppId: '222', title: 'Second' },
    ]);
  });

  it('leaves out a listing field the feed answered empty', async () => {
    const list = jest
      .fn()
      .mockResolvedValue([
        { id: 111, title: 'First', icon: '', developer: '', genreId: '' },
      ]);
    const provider = new AppStoreProvider(makeLib({ list }));

    await expect(
      provider.topCharts('free', '6007', 100, 'us'),
    ).resolves.toStrictEqual([{ storeAppId: '111', title: 'First' }]);
  });

  it('caps num at 100 and asks for the feed rows only', async () => {
    const list = jest.fn().mockResolvedValue([]);
    const provider = new AppStoreProvider(makeLib({ list }));

    await provider.topCharts('free', 'overall', 200, 'us');

    expect(list).toHaveBeenCalledWith({
      collection: 'topfreeapplications',
      num: 100,
      country: 'us',
      fullDetail: false,
    });
  });

  it('maps review fields and the updated date', async () => {
    const reviews = jest.fn().mockResolvedValue([
      {
        id: 'r1',
        userName: 'Alice',
        version: '2.0.0',
        score: 5,
        title: 'Great',
        text: 'Love it',
        updated: '2024-05-01T00:00:00Z',
      },
    ]);
    const provider = new AppStoreProvider(makeLib({ reviews }));

    const items = await provider.reviews('1', 'us', 1);

    expect(items[0]).toEqual({
      reviewId: 'r1',
      userName: 'Alice',
      score: 5,
      title: 'Great',
      text: 'Love it',
      version: '2.0.0',
      updatedAt: new Date('2024-05-01T00:00:00Z'),
    });
  });

  it('asks every feed page in turn and answers their rows', async () => {
    const row = (id: string) => ({
      id,
      userName: 'Alice',
      version: '2.0.0',
      score: 5,
      title: 'Great',
      text: 'Love it',
      updated: '2024-05-01T00:00:00Z',
    });
    const reviews = jest
      .fn()
      .mockResolvedValueOnce([row('r1')])
      .mockResolvedValueOnce([row('r2')]);
    const provider = new AppStoreProvider(makeLib({ reviews }));

    const items = await provider.reviews('1', 'us', 2);

    expect(reviews.mock.calls).toEqual([
      [{ id: 1, country: 'us', page: 1 }],
      [{ id: 1, country: 'us', page: 2 }],
    ]);
    expect(items.map((item) => item.reviewId)).toEqual(['r1', 'r2']);
  });

  it('stops at the first empty feed page so the sync can ask again', async () => {
    const reviews = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValue([
        {
          id: 'r2',
          userName: 'Bob',
          score: 4,
          text: 'Fine',
          updated: '2024-05-01T00:00:00Z',
        },
      ]);
    const provider = new AppStoreProvider(makeLib({ reviews }));

    const items = await provider.reviews('1', 'us', 3);

    expect(reviews.mock.calls).toEqual([[{ id: 1, country: 'us', page: 1 }]]);
    expect(items).toEqual([]);
  });

  it('clamps the review pages to the 1-10 range', async () => {
    const reviews = jest.fn().mockResolvedValue([
      {
        id: 'r1',
        userName: 'Alice',
        score: 5,
        text: 'Love it',
        updated: '2024-05-01T00:00:00Z',
      },
    ]);
    const provider = new AppStoreProvider(makeLib({ reviews }));

    await provider.reviews('1', 'us', 0);
    expect(reviews.mock.calls).toEqual([[{ id: 1, country: 'us', page: 1 }]]);

    reviews.mockClear();
    await provider.reviews('1', 'us', 25);
    expect(reviews).toHaveBeenCalledTimes(10);
    expect(reviews).toHaveBeenLastCalledWith({
      id: 1,
      country: 'us',
      page: 10,
    });
  });

  it('wraps review failures in StoreRequestError', async () => {
    jest.useFakeTimers();
    const reviews = jest.fn().mockRejectedValue(new Error('boom'));
    const provider = new AppStoreProvider(makeLib({ reviews }));

    const promise = provider.reviews('1', 'us', 1);
    const assertion = expect(promise).rejects.toBeInstanceOf(StoreRequestError);
    await jest.runAllTimersAsync();
    await assertion;

    expect(reviews).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('wraps top chart failures in StoreRequestError', async () => {
    jest.useFakeTimers();
    const list = jest.fn().mockRejectedValue(new Error('boom'));
    const provider = new AppStoreProvider(makeLib({ list }));

    const promise = provider.topCharts('grossing', 'overall', 200, 'us');
    const assertion = expect(promise).rejects.toBeInstanceOf(StoreRequestError);
    await jest.runAllTimersAsync();
    await assertion;

    expect(list).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('retries transient failures then succeeds', async () => {
    jest.useFakeTimers();
    const app = jest
      .fn()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValue({ id: 5, title: 'App', description: 'desc' });
    const provider = new AppStoreProvider(makeLib({ app }));

    const promise = provider.getApp('5', 'us');
    await jest.runAllTimersAsync();
    const result = await promise;

    expect(result.storeAppId).toBe('5');
    expect(app).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it('wraps exhausted retries in StoreRequestError', async () => {
    jest.useFakeTimers();
    const app = jest.fn().mockRejectedValue(new Error('boom'));
    const provider = new AppStoreProvider(makeLib({ app }));

    const promise = provider.getApp('1', 'us');
    const assertion = expect(promise).rejects.toBeInstanceOf(StoreRequestError);
    await jest.runAllTimersAsync();
    await assertion;

    expect(app).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('probes availability with one lookup per country', async () => {
    const app = jest
      .fn()
      .mockResolvedValueOnce({ id: 1, title: 'App', description: 'desc' })
      .mockRejectedValueOnce(new Error('App not found (404)'))
      .mockRejectedValueOnce(new Error('socket hang up'));
    const provider = new AppStoreProvider(makeLib({ app }));

    const result = await provider.availability('1', ['us', 'de', 'jp']);

    expect(result).toEqual([
      { country: 'us', status: 'available' },
      { country: 'de', status: 'unavailable' },
      { country: 'jp', status: 'unknown' },
    ]);
    expect(app).toHaveBeenCalledTimes(3);
    expect(app).toHaveBeenNthCalledWith(1, {
      id: 1,
      country: 'us',
      ratings: false,
    });
  });

  it('maps developer apps to search items', async () => {
    const developer = jest
      .fn()
      .mockResolvedValue([
        { trackId: 42, title: 'Sibling App', developer: 'Acme', score: 4.1 },
      ]);
    const provider = new AppStoreProvider(makeLib({ developer }));

    const result = await provider.developerApps('284882218', 'us');

    expect(developer).toHaveBeenCalledWith({ devId: 284882218, country: 'us' });
    expect(result).toEqual([
      {
        storeAppId: '42',
        title: 'Sibling App',
        developer: 'Acme',
        ratingAvg: 4.1,
        ratingCount: undefined,
        updatedAt: undefined,
      },
    ]);
  });
});

describe('AppStoreProvider localized listings', () => {
  const listing = {
    id: 1,
    title: 'Where Am I? Quiz Geograficzny',
    description: 'Odkrywaj świat',
  };

  it('asks the lookup and the page for the requested localization', async () => {
    const app = jest.fn().mockResolvedValue(listing);
    const page = jest
      .fn()
      .mockResolvedValue(
        '<h1>Where Am I?</h1><p class="subtitle">Mapa Świata: Zgadnij Kraj</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'pl', 'pl');

    expect(app).toHaveBeenCalledWith({
      id: 1,
      country: 'pl',
      ratings: true,
      lang: 'pl',
    });
    expect(page).toHaveBeenCalledWith({ id: 1, country: 'pl', language: 'pl' });
    expect(result.title).toBe('Where Am I? Quiz Geograficzny');
    expect(result.subtitle).toBe('Mapa Świata: Zgadnij Kraj');
  });

  it('asks for norwegian and simplified chinese in the formats the store accepts', async () => {
    const app = jest.fn().mockResolvedValue(listing);
    const page = jest.fn().mockResolvedValue('<h1>App</h1>');
    const provider = new AppStoreProvider(makeLib({ app, page }));

    await provider.getApp('1', 'no', 'no');
    await provider.getApp('1', 'sg', 'zh-Hans');

    expect(
      app.mock.calls.map(([options]: [{ lang?: string }]) => options.lang),
    ).toEqual(['nb', 'zh_cn']);
    expect(
      page.mock.calls.map(
        ([options]: [{ language?: string }]) => options.language,
      ),
    ).toEqual(['nb', 'zh-Hans']);
  });

  it('reads no subtitle from a page that answers in another localization', async () => {
    const app = jest.fn().mockResolvedValue({
      id: 1,
      title: 'Photo Diary',
      description: 'A photo a day',
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<html lang="en-AU"><body><h1>Photo Diary</h1><p class="subtitle">Daily Journal &amp; Memories</p></body></html>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'au', 'en-GB');

    expect(page).toHaveBeenCalledWith({
      id: 1,
      country: 'au',
      language: 'en-GB',
    });
    expect(result.title).toBe('Photo Diary');
    expect(result.subtitle).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(false);
    expect(result.subtitleForeign).toBe(true);
  });

  it('asks the page for traditional chinese in the form it answers in', async () => {
    const app = jest.fn().mockResolvedValue(listing);
    const page = jest
      .fn()
      .mockResolvedValue(
        '<html lang="zh-Hant-TW"><body><h1>照片日記</h1><p class="subtitle">每天一張照片的日記</p></body></html>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us', 'zh-Hant');

    expect(page).toHaveBeenCalledWith({
      id: 1,
      country: 'us',
      language: 'zh-Hant-TW',
    });
    expect(result.subtitle).toBe('每天一張照片的日記');
  });

  it('reads no traditional chinese subtitle from a page that answers in simplified chinese', async () => {
    const app = jest.fn().mockResolvedValue(listing);
    const page = jest
      .fn()
      .mockResolvedValue(
        '<html lang="zh-Hans-CN"><body><h1>照片日记</h1><p class="subtitle">每天一张照片的日记</p></body></html>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us', 'zh-Hant');

    expect(result.subtitle).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(false);
    expect(result.subtitleForeign).toBe(true);
  });

  it('reads the subtitle of a page that answers in a regional form of the localization', async () => {
    const app = jest.fn().mockResolvedValue(listing);
    const page = jest
      .fn()
      .mockResolvedValue(
        '<html lang="fr-FR"><body><h1>Journal photo</h1><p class="subtitle">Une photo par jour</p></body></html>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'us', 'fr');

    expect(result.subtitle).toBe('Une photo par jour');
  });

  it('reads the subtitle of the default listing in whatever language the storefront answers in', async () => {
    const app = jest.fn().mockResolvedValue(listing);
    const page = jest
      .fn()
      .mockResolvedValue(
        '<html lang="en-AU"><body><h1>Photo Diary</h1><p class="subtitle">Daily Journal &amp; Memories</p></body></html>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'au');

    expect(result.subtitle).toBe('Daily Journal & Memories');
    expect(result.subtitleForeign).toBeUndefined();
  });

  it('reads no subtitle when a localized page renders the localized primary category', async () => {
    const app = jest.fn().mockResolvedValue({
      ...listing,
      genres: ['Finans', 'Verktøy'],
    });
    const page = jest
      .fn()
      .mockResolvedValue('<h1>Vipps</h1><p class="subtitle">Finans</p>');
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'no', 'no');

    expect(result.subtitle).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(false);
  });

  it('reads no subtitle when a localized game page prints a localized subgenre', async () => {
    const app = jest.fn().mockResolvedValue({
      ...listing,
      genres: ['Oyunlar', 'Aksiyon', 'Gündelik'],
    });
    const page = jest
      .fn()
      .mockResolvedValue(
        '<h1>Super Hexagon</h1><p class="subtitle">Aksiyon</p>',
      );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'tr', 'tr');

    expect(result.subtitle).toBeUndefined();
    expect(result.subtitleUnavailable).toBe(false);
  });

  it('asks for the default localization exactly as before', async () => {
    const app = jest.fn().mockResolvedValue(listing);
    const page = jest.fn().mockResolvedValue('<h1>App</h1>');
    const provider = new AppStoreProvider(makeLib({ app, page }));

    await provider.getApp('1', 'pl');

    expect(app.mock.calls[0]).toStrictEqual([
      { id: 1, country: 'pl', ratings: true },
    ]);
    expect(page.mock.calls[0]).toStrictEqual([{ id: 1, country: 'pl' }]);
  });

  it('carries the page extract of a localized page read', async () => {
    const app = jest.fn().mockResolvedValue(listing);
    const page = jest.fn().mockResolvedValue(SERVER_DATA_PAGE);
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await provider.getApp('1', 'pl', 'pl');

    expect(page).toHaveBeenCalledWith({ id: 1, country: 'pl', language: 'pl' });
    expect(result.raw).toEqual({
      ...listing,
      pageExtract: SERVER_DATA_EXTRACT,
    });
    expect(result.pageExtractUnavailable).toBe(false);
  });
});

describe('AppStoreProvider on demand deadline', () => {
  const DEADLINE_MS = 50;

  const hangsUntilAborted = () =>
    jest.fn(
      (options: { signal?: AbortSignal }) =>
        new Promise<never>((_, reject) => {
          options.signal?.addEventListener('abort', () =>
            reject(new Error('This operation was aborted')),
          );
        }),
    );

  it('answers a store error at the deadline instead of retrying a store that does not answer', async () => {
    const app = hangsUntilAborted();
    const provider = new AppStoreProvider(makeLib({ app }));
    const started = Date.now();

    const failure = await withinStoreDeadline(
      () =>
        provider.getApp('1475326567', 'us').catch((error: unknown) => error),
      DEADLINE_MS,
    );

    expect(failure).toBeInstanceOf(StoreRequestError);
    expect((failure as StoreRequestError).userMessage).toBe(
      'The App Store took longer than 20 seconds to answer. Try again in a few minutes.',
    );
    expect(app).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('cuts a retry pause short when the deadline passes during it', async () => {
    const search = jest.fn().mockRejectedValue(new Error('fetch failed'));
    const provider = new AppStoreProvider(makeLib({ search }));
    const started = Date.now();

    const failure = await withinStoreDeadline(
      () => provider.search('habit', 'us', 10).catch((error: unknown) => error),
      DEADLINE_MS,
    );

    expect(failure).toBeInstanceOf(StoreRequestError);
    expect(search).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('hands the deadline to the lookup and the product page', async () => {
    const app = jest
      .fn()
      .mockResolvedValue({ id: 1, title: 'App', description: 'desc' });
    const page = jest.fn().mockResolvedValue('<h1>App</h1>');
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const signal = await withinStoreDeadline(async () => {
      await provider.getApp('1', 'us');
      return storeDeadline().signal;
    });

    expect(app).toHaveBeenCalledWith(expect.objectContaining({ signal }));
    expect(page).toHaveBeenCalledWith(expect.objectContaining({ signal }));
  });

  it('reports an availability probe cut by the deadline as unknown', async () => {
    const app = hangsUntilAborted();
    const provider = new AppStoreProvider(makeLib({ app }));

    const result = await withinStoreDeadline(
      () => provider.availability('1', ['de']),
      DEADLINE_MS,
    );

    expect(result).toEqual([{ country: 'de', status: 'unknown' }]);
  });

  it('never keeps a listing that arrived after the deadline', async () => {
    const app = jest.fn(
      () =>
        new Promise<AppStoreAppResult>((resolve) =>
          setTimeout(
            () => resolve({ id: 1, title: 'App', description: 'desc' }),
            DEADLINE_MS + 30,
          ),
        ),
    );
    const page = jest.fn().mockResolvedValue('<h1>App</h1>');
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const failure = await withinStoreDeadline(
      () => provider.getApp('1', 'us').catch((error: unknown) => error),
      DEADLINE_MS,
    );

    expect(failure).toBeInstanceOf(StoreRequestError);
    expect(page).not.toHaveBeenCalled();
  });

  it('never extracts a page body that arrived after the deadline', async () => {
    const app = jest
      .fn()
      .mockResolvedValue({ id: 1, title: 'App', description: 'desc' });
    const page = jest.fn(
      () =>
        new Promise<string>((resolve) =>
          setTimeout(() => resolve(SERVER_DATA_PAGE), DEADLINE_MS + 30),
        ),
    );
    const provider = new AppStoreProvider(makeLib({ app, page }));

    const result = await withinStoreDeadline(
      () => provider.getApp('1', 'us'),
      DEADLINE_MS,
    );

    expect(result.subtitleUnavailable).toBe(true);
    expect(result.pageUnavailable).toBe(true);
    expect(result.raw).not.toHaveProperty('pageExtract');
    expect(result.pageExtractUnavailable).toBe(true);
  });

  it('starts no store call once the deadline has passed', async () => {
    const search = jest.fn().mockResolvedValue([]);
    const provider = new AppStoreProvider(makeLib({ search }));

    const failure = await withinStoreDeadline(async () => {
      await new Promise((resolve) => setTimeout(resolve, DEADLINE_MS + 20));
      return provider
        .search('habit', 'us', 10)
        .catch((error: unknown) => error);
    }, DEADLINE_MS);

    expect(failure).toBeInstanceOf(StoreRequestError);
    expect(search).not.toHaveBeenCalled();
  });
});
