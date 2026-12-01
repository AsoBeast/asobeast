import { Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import { KeywordScope, RANK_DEPTH, SERP_CAPTURE_DEPTH } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ImplausibleResultError } from '../store-providers/errors';
import { EMPTY_ANSWER_RETRIES } from '../store-providers/result-plausibility';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { SearchItem } from '../store-providers/types';
import {
  missingFrom,
  positionsByStoreAppId,
  reachedDepth,
  RECHECK_MAX_POSITION,
  recheckCandidates,
  SerpCapture,
  serpEntryRows,
} from './serp-capture';

const FROZEN_NOW = new Date('2026-07-18T09:30:00.000Z');
const TODAY = new Date('2026-07-18T00:00:00.000Z');
const THREE_DAYS_AGO = new Date('2026-07-15T00:00:00.000Z');
const EIGHT_DAYS_AGO = new Date('2026-07-10T00:00:00.000Z');

const keyword = (store: Store = Store.APP_STORE): KeywordScope => ({
  id: 'kw1',
  text: 'habit tracker',
  store,
  country: 'us',
});

const items = (count: number): SearchItem[] =>
  Array.from({ length: count }, (_, index) => ({
    storeAppId: `app-${index + 1}`,
    title: `App ${index + 1}`,
  }));

const setup = (lastRanked: Date | null = null) => {
  const search = jest.fn<Promise<SearchItem[]>, [string, string, number]>();
  const findFirst = jest
    .fn()
    .mockResolvedValue(lastRanked ? { date: lastRanked } : null);
  const calls: string[] = [];
  const deleteMany = jest.fn((args: unknown) => {
    calls.push('delete');
    return Promise.resolve(args);
  });
  const createMany = jest.fn((args: unknown) => {
    calls.push('create');
    return Promise.resolve(args);
  });
  const withTransaction = jest.fn(
    (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ serpEntry: { deleteMany, createMany } }),
  );
  const prisma = { serpEntry: { findFirst }, withTransaction };
  const registry = { get: () => ({ search }) };
  const capture = new SerpCapture(
    prisma as unknown as PrismaService,
    registry as unknown as StoreProviderRegistry,
  );
  return {
    capture,
    search,
    findFirst,
    deleteMany,
    createMany,
    withTransaction,
    calls,
  };
};

const settled = async (work: Promise<unknown>): Promise<unknown> => {
  const outcome = work.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await jest.runAllTimersAsync();
  return outcome;
};

describe('positionsByStoreAppId', () => {
  it('keeps the first, best position of a repeated store id', () => {
    const positions = positionsByStoreAppId([
      { storeAppId: 'a', title: 'A' },
      { storeAppId: 'b', title: 'B' },
      { storeAppId: 'a', title: 'A again' },
    ]);

    expect([...positions]).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('answers an empty map for no results', () => {
    expect(positionsByStoreAppId([]).size).toBe(0);
  });
});

describe('reachedDepth', () => {
  it('reaches as deep as the store listed', () => {
    expect(reachedDepth(items(30))).toBe(30);
    expect(reachedDepth(items(1))).toBe(1);
  });

  it('never reaches past the rank depth', () => {
    expect(reachedDepth(items(RANK_DEPTH + 5))).toBe(RANK_DEPTH);
  });

  it('keeps the rank depth for a store that listed no apps at all', () => {
    expect(reachedDepth([])).toBe(RANK_DEPTH);
  });
});

describe('serpEntryRows', () => {
  it('keeps the top of the capture depth with absent details as null', () => {
    const rows = serpEntryRows('kw1', TODAY, [
      {
        storeAppId: 'first',
        title: 'First',
        developer: 'Dev',
        iconUrl: 'https://icon',
        ratingAvg: 4.5,
        ratingCount: 120,
      },
      ...items(119),
    ]);

    expect(rows).toHaveLength(SERP_CAPTURE_DEPTH);
    expect(rows.map((row) => row.position)).toEqual(
      Array.from({ length: SERP_CAPTURE_DEPTH }, (_, index) => index + 1),
    );
    expect(rows[0]).toEqual({
      keywordId: 'kw1',
      date: TODAY,
      position: 1,
      storeAppId: 'first',
      title: 'First',
      developer: 'Dev',
      iconUrl: 'https://icon',
      ratingAvg: 4.5,
      ratingCount: 120,
    });
    expect(rows[1]).toEqual({
      keywordId: 'kw1',
      date: TODAY,
      position: 2,
      storeAppId: 'app-1',
      title: 'App 1',
      developer: null,
      iconUrl: null,
      ratingAvg: null,
      ratingCount: null,
    });
  });

  it('stores no text a google play search shows beside a title', () => {
    const [row] = serpEntryRows('kw1', TODAY, [
      {
        storeAppId: 'a',
        title: 'Word Puzzle',
        listingText: 'Take your mind on an exotic journey ...',
      },
    ]);

    expect(row).not.toHaveProperty('shortDescription');
    expect(JSON.stringify(row)).not.toContain('exotic journey');
  });
});

describe('SerpCapture', () => {
  beforeEach(() => {
    jest
      .useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
      .setSystemTime(FROZEN_NOW);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('search', () => {
    it('returns the results unchanged without reading earlier captures', async () => {
      const { capture, search, findFirst } = setup();
      const results = items(3);
      search.mockResolvedValue(results);

      expect(await capture.search(keyword(), false)).toEqual({
        results,
        resultCount: 3,
      });
      expect(search).toHaveBeenCalledWith('habit tracker', 'us', 200);
      expect(findFirst).not.toHaveBeenCalled();
    });

    it('confirms a first empty answer by asking again before it settles for zero', async () => {
      const { capture, search } = setup();
      search.mockResolvedValue([]);

      expect(await settled(capture.search(keyword(), false))).toEqual({
        value: { results: [], resultCount: 0 },
      });
      expect(search).toHaveBeenCalledTimes(2);
    });

    it('answers a phrase never captured before with the retried results', async () => {
      const { capture, search } = setup();
      const results = items(5);
      search.mockResolvedValueOnce([]).mockResolvedValueOnce(results);

      expect(await settled(capture.search(keyword(), false))).toEqual({
        value: { results, resultCount: 5 },
      });
    });

    it('settles for zero when a retry answers empty after a failed one', async () => {
      const { capture, search } = setup();
      search.mockResolvedValue([]);
      search
        .mockResolvedValueOnce([])
        .mockRejectedValueOnce(new Error('store refused'))
        .mockResolvedValueOnce([]);

      expect(await settled(capture.search(keyword(), false))).toEqual({
        value: { results: [], resultCount: 0 },
      });
      expect(search).toHaveBeenCalledTimes(3);
    });

    it('keeps the count unknown when every retry of a first empty answer fails', async () => {
      const { capture, search } = setup();
      search.mockResolvedValueOnce([]);
      for (
        let attempt = 0;
        attempt < EMPTY_ANSWER_RETRIES.APP_STORE;
        attempt += 1
      ) {
        search.mockRejectedValueOnce(new Error('store refused'));
      }

      expect(await settled(capture.search(keyword(), false))).toEqual({
        value: { results: [], resultCount: null },
      });
    });

    it('confirms a first empty google play answer with one more ask', async () => {
      const { capture, search } = setup();
      search.mockResolvedValue([]);

      expect(
        await settled(capture.search(keyword(Store.GOOGLE_PLAY), false)),
      ).toEqual({
        value: { results: [], resultCount: 0 },
      });
      expect(search).toHaveBeenCalledTimes(2);
    });

    it('keeps the count unknown when the google play confirmation fails', async () => {
      const { capture, search } = setup();
      search
        .mockResolvedValueOnce([])
        .mockRejectedValueOnce(new Error('socket hang up'));

      expect(
        await settled(capture.search(keyword(Store.GOOGLE_PLAY), false)),
      ).toEqual({
        value: { results: [], resultCount: null },
      });
      expect(search).toHaveBeenCalledTimes(2);
    });

    it('answers the results of a google play confirmation that lists apps', async () => {
      const { capture, search } = setup();
      const results = items(3);
      search.mockResolvedValueOnce([]).mockResolvedValueOnce(results);

      expect(
        await settled(capture.search(keyword(Store.GOOGLE_PLAY), false)),
      ).toEqual({
        value: { results, resultCount: 3 },
      });
    });

    it('asks again and leaves an answer that stays empty to the queue', async () => {
      const { capture, search } = setup(THREE_DAYS_AGO);
      search.mockResolvedValue([]);

      expect(await settled(capture.search(keyword(), false))).toEqual({
        error: expect.objectContaining({
          constructor: ImplausibleResultError,
          retryable: true,
        }) as unknown,
      });
      expect(search).toHaveBeenCalledTimes(1 + EMPTY_ANSWER_RETRIES.APP_STORE);
    });

    it('answers the first non empty answer of a retry', async () => {
      const { capture, search } = setup(THREE_DAYS_AGO);
      const results = items(2);
      search.mockResolvedValueOnce([]).mockResolvedValueOnce(results);

      expect(await settled(capture.search(keyword(), false))).toEqual({
        value: { results, resultCount: 2 },
      });
    });

    it('settles an answer still empty on the last attempt as null', async () => {
      const { capture, search } = setup(THREE_DAYS_AGO);
      search.mockResolvedValue([]);

      expect(await settled(capture.search(keyword(), true))).toEqual({
        value: null,
      });
    });

    it('refuses an empty google play answer even on the last attempt', async () => {
      const { capture, search } = setup(THREE_DAYS_AGO);
      search.mockResolvedValue([]);

      expect(
        await settled(capture.search(keyword(Store.GOOGLE_PLAY), true)),
      ).toEqual({
        error: expect.objectContaining({
          constructor: ImplausibleResultError,
          retryable: false,
        }) as unknown,
      });
      expect(search).toHaveBeenCalledTimes(1);
    });

    it('confirms a stale empty answer with one more ask before it records zero', async () => {
      const { capture, search } = setup(EIGHT_DAYS_AGO);
      search.mockResolvedValue([]);

      expect(await settled(capture.search(keyword(), false))).toEqual({
        value: { results: [], resultCount: 0 },
      });
      expect(search).toHaveBeenCalledTimes(2);
    });

    it('answers a stale empty answer with the results of its retry', async () => {
      const { capture, search } = setup(EIGHT_DAYS_AGO);
      const results = items(4);
      search.mockResolvedValueOnce([]).mockResolvedValueOnce(results);

      expect(await settled(capture.search(keyword(), false))).toEqual({
        value: { results, resultCount: 4 },
      });
    });

    it('keeps the count unknown when every retry of a stale empty answer fails', async () => {
      const { capture, search } = setup(EIGHT_DAYS_AGO);
      search.mockResolvedValueOnce([]);
      for (
        let attempt = 0;
        attempt < EMPTY_ANSWER_RETRIES.APP_STORE;
        attempt += 1
      ) {
        search.mockRejectedValueOnce(new Error('store refused'));
      }

      expect(await settled(capture.search(keyword(), false))).toEqual({
        value: { results: [], resultCount: null },
      });
    });
  });

  describe('store', () => {
    it('replaces the day in one transaction and returns the rows', async () => {
      const { capture, deleteMany, createMany, withTransaction, calls } =
        setup();

      const rows = await capture.store('kw1', TODAY, items(60));

      expect(withTransaction).toHaveBeenCalledTimes(1);
      expect(calls).toEqual(['delete', 'create']);
      expect(deleteMany).toHaveBeenCalledWith({
        where: { keywordId: 'kw1', date: TODAY },
      });
      expect(createMany).toHaveBeenCalledWith({ data: rows });
      expect(rows).toEqual(serpEntryRows('kw1', TODAY, items(60)));
    });

    it('clears the day for a search that answered nothing', async () => {
      const { capture, deleteMany, createMany, calls } = setup();

      await expect(capture.store('kw1', TODAY, [])).resolves.toEqual([]);

      expect(calls).toEqual(['delete', 'create']);
      expect(deleteMany).toHaveBeenCalledWith({
        where: { keywordId: 'kw1', date: TODAY },
      });
      expect(createMany).toHaveBeenCalledWith({ data: [] });
    });
  });
});

const listOf = (...storeAppIds: string[]): SearchItem[] =>
  storeAppIds.map((storeAppId) => ({ storeAppId, title: storeAppId }));

describe('missingFrom', () => {
  it('names the expected apps a list leaves out, in their order', () => {
    expect(missingFrom(listOf('a', 'b'), ['x', 'b', 'y'])).toEqual(['x', 'y']);
  });

  it('names nothing when every expected app is listed', () => {
    expect(missingFrom(listOf('a', 'x'), ['x'])).toEqual([]);
  });

  it('names nothing when nothing is expected', () => {
    expect(missingFrom(listOf('a'), [])).toEqual([]);
  });
});

describe('recheckCandidates', () => {
  it('expects the apps found within the recheck bound on their previous check', () => {
    expect(
      recheckCandidates([
        { storeAppId: 'top', previousPosition: 1 },
        { storeAppId: 'edge', previousPosition: RECHECK_MAX_POSITION },
        { storeAppId: 'deep', previousPosition: RECHECK_MAX_POSITION + 1 },
        { storeAppId: 'tail', previousPosition: 160 },
        { storeAppId: 'missing', previousPosition: null },
      ]),
    ).toEqual(new Set(['top', 'edge']));
  });

  it('bounds the recheck at half the rank depth', () => {
    expect(RECHECK_MAX_POSITION).toBe(RANK_DEPTH / 2);
  });
});

describe('SerpCapture.search for a found app missing from one answer', () => {
  it('keeps the second answer when it lists the missing app', async () => {
    const { capture, search } = setup();
    search
      .mockResolvedValueOnce(listOf('a', 'b', 'c'))
      .mockResolvedValueOnce(listOf('a', 'x', 'b'));

    const answer = await capture.search(keyword(), false, new Set(['x']));

    expect(answer?.results).toEqual(listOf('a', 'x', 'b'));
    expect(answer?.resultCount).toBe(3);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('keeps the first answer when the second leaves the app out too', async () => {
    const { capture, search } = setup();
    search
      .mockResolvedValueOnce(listOf('a', 'b', 'c'))
      .mockResolvedValueOnce(listOf('a', 'b', 'd'));

    const answer = await capture.search(keyword(), false, new Set(['x']));

    expect(answer?.results).toEqual(listOf('a', 'b', 'c'));
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('keeps the first answer when the second leaves out another expected app', async () => {
    const { capture, search } = setup();
    search
      .mockResolvedValueOnce(listOf('a', 'y', 'c'))
      .mockResolvedValueOnce(listOf('a', 'x', 'c'));

    const answer = await capture.search(keyword(), false, new Set(['x', 'y']));

    expect(answer?.results).toEqual(listOf('a', 'y', 'c'));
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('keeps the first answer when the second comes back empty', async () => {
    const { capture, search } = setup();
    search
      .mockResolvedValueOnce(listOf('a', 'b', 'c'))
      .mockResolvedValueOnce([]);

    const answer = await capture.search(keyword(), false, new Set(['x']));

    expect(answer?.results).toEqual(listOf('a', 'b', 'c'));
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('keeps the first answer when the second search fails', async () => {
    const { capture, search } = setup();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    search
      .mockResolvedValueOnce(listOf('a', 'b', 'c'))
      .mockRejectedValueOnce(new Error('fetch failed'));

    const answer = await capture.search(keyword(), false, new Set(['x']));

    expect(answer?.results).toEqual(listOf('a', 'b', 'c'));
    expect(search).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('asks only once more when several expected apps are missing', async () => {
    const { capture, search } = setup();
    search
      .mockResolvedValueOnce(listOf('a', 'b', 'c'))
      .mockResolvedValueOnce(listOf('x', 'b', 'c'))
      .mockResolvedValueOnce(listOf('x', 'y', 'c'));

    const answer = await capture.search(keyword(), false, new Set(['x', 'y']));

    expect(answer?.results).toEqual(listOf('x', 'b', 'c'));
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('asks nothing more on Google Play', async () => {
    const { capture, search } = setup();
    search.mockResolvedValueOnce(listOf('a', 'b', 'c'));

    const answer = await capture.search(
      keyword(Store.GOOGLE_PLAY),
      false,
      new Set(['x']),
    );

    expect(answer?.results).toEqual(listOf('a', 'b', 'c'));
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('asks nothing more when the expected app is listed', async () => {
    const { capture, search } = setup();
    search.mockResolvedValueOnce(listOf('a', 'x', 'b'));

    await capture.search(keyword(), false, new Set(['x']));

    expect(search).toHaveBeenCalledTimes(1);
  });

  it('asks nothing more when no app is expected', async () => {
    const { capture, search } = setup();
    search.mockResolvedValueOnce(listOf('a', 'b', 'c'));

    await capture.search(keyword(), false);

    expect(search).toHaveBeenCalledTimes(1);
  });
});
