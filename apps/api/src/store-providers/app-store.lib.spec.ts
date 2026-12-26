import * as appStore from '@perttu/app-store-scraper';
import type { Dispatcher } from 'undici';
import { egressFetch, proxyDispatcher } from './egress/egress';
import { appStoreLib, createAppStoreLib } from './app-store.lib';
import { AppStoreProvider } from './app-store.provider';
import {
  AppStoreLookupResult,
  lookupBody,
  procreateLookup,
  unpricedLookup,
} from './app-store-scraped.fixture';

jest.mock('./egress/egress', () => ({
  egressFetch: jest.fn(),
  proxyDispatcher: jest.fn(),
}));
jest.mock('@perttu/app-store-scraper', () => ({
  app: jest.fn(),
  search: jest.fn(),
}));

const fetchMock = jest.mocked(egressFetch);
const proxyMock = jest.mocked(proxyDispatcher);

function answer(status: number, body: string, url?: string): void {
  const response = new Response(body, { status });
  if (url !== undefined) {
    Object.defineProperty(response, 'url', { value: url });
  }
  fetchMock.mockResolvedValueOnce(response);
}

const EMPTY_FEED = JSON.stringify({ feed: { author: {} } });

describe('appStoreLib.reviews', () => {
  beforeEach(() => fetchMock.mockReset());

  it('asks the origin past the edge cache with a fresh nonce each time', async () => {
    answer(200, EMPTY_FEED);
    answer(200, EMPTY_FEED);

    await appStoreLib.reviews({ id: 288429040, country: 'us', page: 1 });
    await appStoreLib.reviews({ id: 288429040, country: 'us', page: 1 });

    const [first, second] = fetchMock.mock.calls.map(([url]) => url as string);
    expect(first).toMatch(
      /^https:\/\/itunes\.apple\.com\/us\/rss\/customerreviews\/page=1\/id=288429040\/sortby=mostrecent\/json\?nonce=[0-9a-f-]{36}$/,
    );
    expect(second).not.toBe(first);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      headers: { 'User-Agent': 'iTunes/12.11 (Macintosh; OS X 10.15.7)' },
    });
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('refuses a refused request', async () => {
    answer(503, 'unavailable');

    await expect(
      appStoreLib.reviews({ id: 1, country: 'us', page: 1 }),
    ).rejects.toThrow('Request failed with status 503');
  });

  it('refuses an answer that is not json', async () => {
    answer(200, '<html></html>');

    await expect(
      appStoreLib.reviews({ id: 1, country: 'us', page: 1 }),
    ).rejects.toThrow(SyntaxError);
  });
});

describe('appStoreLib edge cache', () => {
  const SEARCH_URL =
    'https://itunes.apple.com/search?term=explorer&country=us&media=software&entity=software&limit=200';

  beforeEach(() => {
    fetchMock.mockReset();
    jest.mocked(appStore.search).mockReset().mockResolvedValue([]);
  });

  async function requestedThroughScraper(url: string): Promise<string> {
    await appStoreLib.search({ term: 'explorer', country: 'us', num: 200 });
    const [options] = jest.mocked(appStore.search).mock.lastCall ?? [];
    await options?.requestOptions?.fetch?.(url, { method: 'GET' });
    const [requested, init] = fetchMock.mock.lastCall ?? [];
    expect(init).toEqual({ method: 'GET' });
    return new URL(requested as URL | string).href;
  }

  it('asks the itunes origin past the edge cache with a fresh nonce each time', async () => {
    const first = new URL(await requestedThroughScraper(SEARCH_URL));
    const second = new URL(await requestedThroughScraper(SEARCH_URL));

    expect(first.searchParams.get('nonce')).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.searchParams.get('nonce')).not.toBe(
      first.searchParams.get('nonce'),
    );
    first.searchParams.delete('nonce');
    expect(first.href).toBe(SEARCH_URL);
  });

  it('lets a search that may answer from the edge cache ask without a nonce', async () => {
    await appStoreLib.search({
      term: 'explorer',
      country: 'us',
      num: 200,
      fromEdgeCache: true,
    });
    const [options] = jest.mocked(appStore.search).mock.lastCall ?? [];
    await options?.requestOptions?.fetch?.(SEARCH_URL, { method: 'GET' });
    const [requested] = fetchMock.mock.lastCall ?? [];

    expect(new URL(requested as URL | string).href).toBe(SEARCH_URL);
    expect(options).not.toHaveProperty('fromEdgeCache');
  });

  it('leaves the product page and the search hints as they are', async () => {
    const page = 'https://apps.apple.com/us/app/id1475326567';
    const hints =
      'https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?clientApplication=Software&term=explorer';

    expect(await requestedThroughScraper(page)).toBe(page);
    expect(await requestedThroughScraper(hints)).toBe(hints);
  });
});

describe('appStoreLib.page', () => {
  const PAGE_URL = 'https://apps.apple.com/pl/app/id1';

  beforeEach(() => fetchMock.mockReset());

  it('asks for the default localization without a language', async () => {
    answer(200, '<h1>App</h1>', PAGE_URL);

    await appStoreLib.page({ id: 1, country: 'pl' });

    expect(fetchMock.mock.calls[0][0]).toBe(PAGE_URL);
  });

  it('asks for a localization with the page language', async () => {
    answer(200, '<h1>App</h1>', 'https://apps.apple.com/pl/app/id1?l=pl');
    answer(200, '<h1>App</h1>', 'https://apps.apple.com/sg/app/id1?l=zh-Hans');

    await appStoreLib.page({ id: 1, country: 'pl', language: 'pl' });
    await appStoreLib.page({ id: 1, country: 'sg', language: 'zh-Hans' });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://apps.apple.com/pl/app/id1?l=pl',
      'https://apps.apple.com/sg/app/id1?l=zh-Hans',
    ]);
  });

  it('refuses a product page that redirected away from the app', async () => {
    const today = 'https://apps.apple.com/cn/iphone/today';
    answer(200, '<h1>Today</h1>', today);

    await expect(appStoreLib.page({ id: 1, country: 'us' })).rejects.toThrow(
      `App Store page redirected to ${today}`,
    );
  });

  it('refuses a product page that redirected to another country', async () => {
    const otherCountry = 'https://apps.apple.com/cn/app/id1';
    answer(200, '<h1>App</h1>', otherCountry);

    await expect(appStoreLib.page({ id: 1, country: 'us' })).rejects.toThrow(
      `App Store page redirected to ${otherCountry}`,
    );
  });

  it('refuses a product page that redirected to another app', async () => {
    const otherApp = 'https://apps.apple.com/us/app/id2';
    answer(200, '<h1>App</h1>', otherApp);

    await expect(appStoreLib.page({ id: 1, country: 'us' })).rejects.toThrow(
      `App Store page redirected to ${otherApp}`,
    );
  });

  it('cancels the unused body of a redirected product page', async () => {
    const today = 'https://apps.apple.com/cn/iphone/today';
    const response = new Response('<h1>Today</h1>', { status: 200 });
    const cancel = jest.spyOn(response.body!, 'cancel');
    Object.defineProperty(response, 'url', { value: today });
    fetchMock.mockResolvedValueOnce(response);

    await expect(appStoreLib.page({ id: 1, country: 'us' })).rejects.toThrow(
      `App Store page redirected to ${today}`,
    );
    expect(cancel).toHaveBeenCalled();
  });

  it('accepts a product page that redirected to the app slug', async () => {
    const final =
      'https://apps.apple.com/us/app/markermate-lab-tracker/id6758697856';
    answer(200, '<h1>App</h1>', final);

    await expect(
      appStoreLib.page({ id: 6758697856, country: 'us' }),
    ).resolves.toBe('<h1>App</h1>');
  });
});

describe('createAppStoreLib page proxy', () => {
  const dispatcher = { name: 'page-proxy' } as unknown as Dispatcher;

  beforeEach(() => {
    fetchMock.mockReset();
    proxyMock.mockReset();
  });

  it('sends only the product page through the configured proxy', async () => {
    proxyMock.mockReturnValue(dispatcher);
    answer(200, '<h1>App</h1>', 'https://apps.apple.com/us/app/id1');
    answer(200, EMPTY_FEED);
    const lib = createAppStoreLib('http://proxy.example:8080');

    await lib.page({ id: 1, country: 'us' });
    await lib.reviews({ id: 1, country: 'us', page: 1 });

    expect(proxyMock).toHaveBeenCalledWith('http://proxy.example:8080');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ dispatcher });
    expect(fetchMock.mock.calls[1][1]).not.toHaveProperty('dispatcher');
  });

  it('passes credentials to the proxy dispatcher', () => {
    const address = 'http://user:secret@proxy.example:8080';
    createAppStoreLib(address);

    expect(proxyMock).toHaveBeenCalledWith(address);
  });

  it('keeps the product page direct when no proxy is configured', async () => {
    answer(200, '<h1>App</h1>', 'https://apps.apple.com/us/app/id1');

    await appStoreLib.page({ id: 1, country: 'us' });

    expect(proxyMock).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty('dispatcher');
  });
});

describe('appStoreLib deadline', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    jest.mocked(appStore.app).mockReset();
  });

  it('ends the lookup at the on demand deadline', async () => {
    const deadline = new AbortController();

    await appStoreLib.app({
      id: 1475326567,
      country: 'us',
      ratings: true,
      signal: deadline.signal,
    });
    deadline.abort();

    const [options] = jest.mocked(appStore.app).mock.calls[0];
    expect(options).toMatchObject({ id: 1475326567, country: 'us' });
    expect(options.requestOptions?.signal?.aborted).toBe(true);
  });

  it('ends the product page and the reviews feed at the on demand deadline', async () => {
    const deadline = new AbortController();
    answer(200, '<h1>App</h1>', 'https://apps.apple.com/us/app/id1');
    answer(200, EMPTY_FEED);

    await appStoreLib.page({ id: 1, country: 'us', signal: deadline.signal });
    await appStoreLib.reviews({
      id: 1,
      country: 'us',
      page: 1,
      signal: deadline.signal,
    });
    deadline.abort();

    expect(
      fetchMock.mock.calls.map(([, init]) => init?.signal?.aborted),
    ).toEqual([true, true]);
  });
});

describe('appStoreLib attempt timeout', () => {
  const ATTEMPT_TIMEOUT_MS = 15_000;

  beforeEach(() => {
    fetchMock.mockReset();
    jest.mocked(appStore.app).mockReset();
  });

  afterEach(() => jest.restoreAllMocks());

  it('gives up on a product page that stops answering', async () => {
    const stalled = new AbortController();
    const timeout = jest
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(stalled.signal);
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('The operation timed out.')),
          );
        }),
    );

    const page = appStoreLib.page({ id: 922103212, country: 'us' });
    stalled.abort();

    await expect(page).rejects.toThrow('The operation timed out.');
    expect(timeout).toHaveBeenCalledWith(ATTEMPT_TIMEOUT_MS);
  });

  it('gives up on a lookup that stops answering', async () => {
    const stalled = new AbortController();
    jest.spyOn(AbortSignal, 'timeout').mockReturnValue(stalled.signal);

    await appStoreLib.app({ id: 922103212, country: 'us', ratings: true });
    stalled.abort();

    const [options] = jest.mocked(appStore.app).mock.calls[0];
    expect(options.requestOptions?.signal?.aborted).toBe(true);
  });

  it('never trusts a lookup the scraper finished after its requests were cut short', async () => {
    const stalled = new AbortController();
    jest.spyOn(AbortSignal, 'timeout').mockReturnValue(stalled.signal);
    jest.mocked(appStore.app).mockImplementation(() => {
      stalled.abort();
      return Promise.resolve({
        id: 922103212,
        title: "McDonald's",
        screenshots: [],
      } as unknown as Awaited<ReturnType<typeof appStore.app>>);
    });

    await expect(
      appStoreLib.app({ id: 922103212, country: 'us', ratings: true }),
    ).rejects.toThrow('This operation was aborted');
  });
});

describe('appStoreLib.app through the scraper', () => {
  const scraper = jest.requireActual<typeof appStore>(
    '@perttu/app-store-scraper',
  );

  beforeEach(() => {
    fetchMock.mockReset();
    jest.mocked(appStore.app).mockReset().mockImplementation(scraper.app);
  });

  const answersLookup = (body: string): void => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(
        new URL(input instanceof Request ? input.url : input).pathname ===
          '/lookup'
          ? new Response(body, { status: 200 })
          : new Response('', { status: 404 }),
      ),
    );
  };

  const lookupAnswers = (result: AppStoreLookupResult): void =>
    answersLookup(lookupBody(result));

  const looksUp = () =>
    appStoreLib.app({ id: 425073498, country: 'us', ratings: true });

  const providerReads = () =>
    new AppStoreProvider({
      ...appStoreLib,
      page: () => Promise.resolve('<h1>Procreate</h1>'),
    }).getApp('425073498', 'us');

  it('gives the provider no average for an app nobody has rated', async () => {
    lookupAnswers(
      procreateLookup({ averageUserRating: 0, userRatingCount: 0 }),
    );

    const app = await providerReads();

    expect(app.ratingAvg).toBeUndefined();
    expect(app.ratingCount).toBe(0);
  });

  it('gives the provider the average of a rated app', async () => {
    lookupAnswers(procreateLookup());

    const app = await providerReads();

    expect(app.ratingAvg).toBe(4.7);
    expect(app.ratingCount).toBe(12000);
  });

  it('lists no price for a game the store sells only with a subscription', async () => {
    lookupAnswers(unpricedLookup());

    const app = await looksUp();

    expect(app).not.toHaveProperty('price');
    expect(app).not.toHaveProperty('free');
    expect(
      fetchMock.mock.calls.map(([input]) => new URL(input as string).pathname),
    ).toEqual(['/lookup', '/us/customer-reviews/id425073498']);
  });

  it.each([
    [0, true],
    [4.99, false],
  ])('keeps a listed price of %s', async (price, free) => {
    lookupAnswers(procreateLookup({ price }));

    expect(await looksUp()).toMatchObject({ price, free });
  });

  it('stores no price for the provider when the store lists none', async () => {
    lookupAnswers(unpricedLookup());

    expect((await providerReads()).price).toBeUndefined();
  });

  it('keeps the price of a later lookup apart from an unpriced one', async () => {
    lookupAnswers(unpricedLookup());
    await looksUp();
    lookupAnswers(procreateLookup({ price: 4.99 }));

    expect(await looksUp()).toMatchObject({ price: 4.99, free: false });
  });

  it('reports an app the store does not list as missing', async () => {
    answersLookup(JSON.stringify({ resultCount: 0, results: [] }));

    await expect(looksUp()).rejects.toThrow('App not found: 425073498');
  });

  it('lets the scraper refuse a lookup that is not json', async () => {
    answersLookup('<html></html>');

    await expect(looksUp()).rejects.toThrow(SyntaxError);
  });
});
