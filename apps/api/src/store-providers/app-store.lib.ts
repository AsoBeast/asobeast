import { randomUUID } from 'node:crypto';
import * as appStore from '@perttu/app-store-scraper';
import { Dispatcher } from 'undici';
import { parseReviewsFeed, reviewsFeedUrl } from './app-store-reviews-feed';
import { egressFetch, proxyDispatcher } from './egress/egress';
import { Abortable } from './store-deadline';

const MISSING_APP_PATTERN = /^app not found/i;

export function isMissingApp(error: unknown): boolean {
  return MISSING_APP_PATTERN.test(
    error instanceof Error ? error.message : String(error),
  );
}

export interface AppStoreAppResult {
  id?: number | string;
  trackId?: number | string;
  title: string;
  subtitle?: string;
  description: string;
  icon?: string;
  score?: number;
  reviews?: number;
  currentVersionReviews?: number;
  price?: number;
  free?: boolean;
  version?: string;
  released?: string;
  updated?: string;
  supportedDevices?: string[];
}

export interface AppStoreSearchResult {
  id?: number | string;
  trackId?: number | string;
  title: string;
  developer?: string;
  icon?: string;
  score?: number;
  reviews?: number;
  currentVersionReviews?: number;
  primaryGenreId?: number | string;
  released?: string;
  updated?: string;
}

export interface AppStoreSuggestResult {
  term: string;
  priority?: number;
}

export interface AppStoreListResult {
  id: number | string;
  appId?: string;
  title: string;
  icon?: string;
  developer?: string;
  genreId?: string;
  free?: boolean;
}

export interface AppStoreListOptions extends Abortable {
  collection: string;
  category?: number;
  num: number;
  country: string;
  fullDetail: false;
}

export interface AppStoreReviewResult {
  id: string;
  userName?: string;
  version?: string;
  score: number;
  title?: string;
  text: string;
  updated?: string;
}

export interface AppStoreLib {
  app(
    options: {
      id: number;
      country: string;
      ratings: boolean;
      lang?: string;
    } & Abortable,
  ): Promise<AppStoreAppResult>;
  page(
    options: {
      id: number;
      country: string;
      language?: string;
    } & Abortable,
  ): Promise<string>;
  search(
    options: {
      term: string;
      country: string;
      num: number;
      fromEdgeCache?: boolean;
    } & Abortable,
  ): Promise<AppStoreSearchResult[]>;
  suggest(
    options: {
      term: string;
      country: string;
    } & Abortable,
  ): Promise<AppStoreSuggestResult[]>;
  list(options: AppStoreListOptions): Promise<AppStoreListResult[]>;
  reviews(
    options: {
      id: number;
      country: string;
      page: number;
    } & Abortable,
  ): Promise<AppStoreReviewResult[]>;
  developer(
    options: {
      devId: number;
      country: string;
    } & Abortable,
  ): Promise<AppStoreSearchResult[]>;
}

export const APP_STORE_LIB = Symbol('APP_STORE_LIB');

const PAGE_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

const REVIEWS_USER_AGENT = 'iTunes/12.11 (Macintosh; OS X 10.15.7)';

const ATTEMPT_TIMEOUT_MS = 15_000;

const attemptSignal = (deadline?: AbortSignal): AbortSignal => {
  const timeout = AbortSignal.timeout(ATTEMPT_TIMEOUT_MS);
  return deadline ? AbortSignal.any([deadline, timeout]) : timeout;
};

const requestFailed = (status: number): Error =>
  new Error(`Request failed with status ${status}`);

export class AppStorePageRedirectError extends Error {
  constructor(url: string) {
    super(`App Store page redirected to ${url}`);
    this.name = 'AppStorePageRedirectError';
  }
}

interface TextOptions {
  dispatcher?: Dispatcher;
  productPage?: boolean;
}

const isProductPage = (url: string): boolean => {
  const final = new URL(url);
  return (
    final.hostname === 'apps.apple.com' && final.pathname.includes('/app/')
  );
};

async function fetchText(
  url: string,
  userAgent: string,
  signal?: AbortSignal,
  options: TextOptions = {},
): Promise<string> {
  const response = await egressFetch(url, {
    headers: { 'User-Agent': userAgent },
    signal: attemptSignal(signal),
    ...(options.dispatcher ? { dispatcher: options.dispatcher } : {}),
  });
  if (!response.ok) {
    throw requestFailed(response.status);
  }
  if (options.productPage && !isProductPage(response.url)) {
    if (response.body) {
      await response.body.cancel().catch(() => undefined);
    }
    throw new AppStorePageRedirectError(response.url);
  }
  return response.text();
}

const pageProxy = (address: string): Dispatcher => {
  const url = new URL(address);
  const credentials =
    url.username === '' && url.password === ''
      ? undefined
      : {
          username: decodeURIComponent(url.username),
          password: decodeURIComponent(url.password),
        };
  return proxyDispatcher(`${url.protocol}//${url.host}`, credentials);
};

const EDGE_CACHED_HOST = 'itunes.apple.com';

const pastEdgeCache: typeof fetch = (input, init) => {
  if (input instanceof Request) return egressFetch(input, init);
  const url = new URL(input);
  if (url.hostname === EDGE_CACHED_HOST) {
    url.searchParams.set('nonce', randomUUID());
  }
  return egressFetch(url, init);
};

const LOOKUP_PATH = '/lookup';

const isLookup = (input: Parameters<typeof fetch>[0]): boolean => {
  const url = new URL(input instanceof Request ? input.url : input);
  return url.hostname === EDGE_CACHED_HOST && url.pathname === LOOKUP_PATH;
};

async function listsPrice(response: Response): Promise<boolean> {
  try {
    const { results } = (await response.clone().json()) as {
      results?: unknown[];
    };
    const [result] = results ?? [];
    return typeof result !== 'object' || result === null || 'price' in result;
  } catch {
    return true;
  }
}

interface PriceWatch {
  fetch: typeof fetch;
  listed: () => boolean;
}

function watchListedPrice(fetchImpl: typeof fetch): PriceWatch {
  let listed = true;
  return {
    fetch: async (input, init) => {
      const response = await fetchImpl(input, init);
      if (isLookup(input)) listed = await listsPrice(response);
      return response;
    },
    listed: () => listed,
  };
}

function withoutPrice(result: AppStoreAppResult): AppStoreAppResult {
  const unpriced = { ...result };
  delete unpriced.price;
  delete unpriced.free;
  return unpriced;
}

const pageUrl = (id: number, country: string, language?: string): string => {
  const url = new URL(`https://apps.apple.com/${country}/app/id${id}`);
  if (language !== undefined) url.searchParams.set('l', language);
  return url.toString();
};

async function scrape<O extends Abortable, T>(
  { signal, ...options }: O,
  call: (
    options: Omit<O, 'signal'> & {
      requestOptions: { signal: AbortSignal; fetch: typeof fetch };
    },
  ) => Promise<T>,
  fetchImpl: typeof fetch = pastEdgeCache,
): Promise<T> {
  const attempt = attemptSignal(signal);
  const result = await call({
    ...options,
    requestOptions: { signal: attempt, fetch: fetchImpl },
  });
  attempt.throwIfAborted();
  return result;
}

export function createAppStoreLib(address?: string): AppStoreLib {
  const pageDispatcher = address === undefined ? undefined : pageProxy(address);
  return {
    app: async (options) => {
      const price = watchListedPrice(pastEdgeCache);
      const result = await scrape(options, appStore.app, price.fetch);
      return price.listed() ? result : withoutPrice(result);
    },
    page: ({ id, country, language, signal }) =>
      fetchText(pageUrl(id, country, language), PAGE_USER_AGENT, signal, {
        dispatcher: pageDispatcher,
        productPage: true,
      }),
    search: ({ fromEdgeCache, ...options }) =>
      scrape(
        options,
        appStore.search,
        fromEdgeCache ? egressFetch : pastEdgeCache,
      ) as Promise<AppStoreSearchResult[]>,
    suggest: (options) => scrape(options, appStore.suggest),
    list: (options) =>
      scrape(options, (listOptions) =>
        appStore.list(listOptions as Parameters<typeof appStore.list>[0]),
      ),
    reviews: async ({ id, country, page, signal }) =>
      parseReviewsFeed(
        JSON.parse(
          await fetchText(
            reviewsFeedUrl(id, country, page, randomUUID()),
            REVIEWS_USER_AGENT,
            signal,
          ),
        ),
      ),
    developer: (options) => scrape(options, appStore.developer),
  };
}

export const appStoreLib = createAppStoreLib();
