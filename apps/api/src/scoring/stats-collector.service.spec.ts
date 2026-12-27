import { Store } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StoreRequestError } from '../store-providers/errors';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { SearchItem, SuggestItem } from '../store-providers/types';
import { OfficialPopularityLookup } from './official-popularity';
import { StatsCollectorService } from './stats-collector.service';

const noOfficial = {
  for: jest.fn().mockResolvedValue(undefined),
} as unknown as OfficialPopularityLookup;

const keepShortDescriptions = jest.fn();

const daysAgo = (days: number): Date =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000);

function buildSearch(): SearchItem[] {
  return Array.from({ length: 40 }, (_, index) => ({
    storeAppId: `app${index}`,
    title: index < 12 ? `Puzzle Game ${index}` : `Other App ${index}`,
    ratingCount: 1000 + index,
    ratingAvg: 4.5,
    genreId: '6014',
    releasedAt: daysAgo(730),
    updatedAt: daysAgo(10),
  }));
}

function buildProviderWith(suggestFn: jest.Mock) {
  const search = jest.fn().mockResolvedValue(buildSearch());
  const registry = {
    get: jest.fn().mockReturnValue({ search, suggest: suggestFn }),
  } as unknown as StoreProviderRegistry;
  return { registry, search, suggestFn };
}

const buildProvider = (suggest: SuggestItem[]) =>
  buildProviderWith(jest.fn().mockResolvedValue(suggest));

function buildPrisma() {
  return {
    keyword: {
      findUnique: jest.fn().mockResolvedValue({
        text: 'puzzle game',
        store: Store.APP_STORE,
        country: 'us',
      }),
    },
    playShortDescription: { createMany: keepShortDescriptions },
  } as unknown as PrismaService;
}

function buildApp(overrides: Record<string, unknown> = {}) {
  return {
    store: Store.GOOGLE_PLAY,
    storeAppId: 'app0',
    title: 'Puzzle Game',
    description: '',
    ratingCount: 5000,
    ratingAvg: 4.3,
    installs: 1_000_000n,
    storeUpdatedAt: daysAgo(20),
    raw: {},
    ...overrides,
  };
}

function buildGplayProvider(
  overrides: {
    getApp?: jest.Mock;
    suggest?: jest.Mock;
    search?: jest.Mock;
  } = {},
) {
  const search = overrides.search ?? jest.fn().mockResolvedValue(buildSearch());
  const getApp = overrides.getApp ?? jest.fn().mockResolvedValue(buildApp());
  const suggest = overrides.suggest ?? jest.fn().mockResolvedValue([]);
  const registry = {
    get: jest.fn().mockReturnValue({ search, getApp, suggest }),
  } as unknown as StoreProviderRegistry;
  return { registry, search, getApp, suggest };
}

function buildGplayPrisma() {
  return {
    keyword: {
      findUnique: jest.fn().mockResolvedValue({
        text: 'puzzle game',
        store: Store.GOOGLE_PLAY,
        country: 'us',
      }),
    },
    playShortDescription: { createMany: keepShortDescriptions },
  } as unknown as PrismaService;
}

describe('StatsCollectorService', () => {
  beforeEach(() => {
    keepShortDescriptions.mockReset().mockResolvedValue({ count: 0 });
  });

  it('assembles stats from one search and the suggest probe', async () => {
    const { registry, search, suggestFn } = buildProvider([
      { term: 'puzzle game', priority: 7000 },
      { term: 'puzzle game free', priority: 9000 },
    ]);
    const service = new StatsCollectorService(
      buildPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(search).toHaveBeenCalledWith('puzzle game', 'us', 100);
    expect(suggestFn).toHaveBeenNthCalledWith(1, 'puzzle game', 'us');
    expect(suggestFn).toHaveBeenNthCalledWith(2, 'p', 'us');
    expect(suggestFn).toHaveBeenNthCalledWith(3, 'puzzle game ', 'us');
    expect(search).toHaveBeenCalledTimes(1);
    expect(suggestFn).toHaveBeenCalledTimes(3);

    expect(collected?.stats.keywordText).toBe('puzzle game');
    expect(collected?.stats.top10).toHaveLength(10);
    expect(collected?.stats.top10[0].ratingCount).toBe(1000);
    expect(collected?.stats.top10[0].daysSinceUpdate).toBe(10);
    expect(collected?.stats.competitors).toHaveLength(25);
    expect(collected?.stats.competitors?.[0].daysSinceRelease).toBe(730);
    expect(collected?.stats.top30TitleMatchCount).toBe(12);
    expect(collected?.stats.suggest).toEqual({
      status: 'hit',
      prefixLength: 1,
      position: 1,
    });
    expect(collected?.stats.continuations).toBe(2);
    expect(collected?.evidence).toEqual({
      searchResultCount: 40,
      suggestCompleted: true,
      suggestRequests: 3,
      detailTargetCount: 10,
      detailSuccessCount: 10,
      officialPopularityUsed: false,
    });
  });

  it('probes suggest reach on the app store', async () => {
    const suggestFn = jest.fn((term: string) =>
      Promise.resolve(
        term === 'puzzle game' || term === 'puz'
          ? [{ term: 'puzzle game' }]
          : [],
      ),
    );
    const { registry } = buildProviderWith(suggestFn);
    const service = new StatsCollectorService(
      buildPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(collected?.stats.suggest).toEqual({
      status: 'hit',
      prefixLength: 3,
      position: 1,
    });
    expect(collected?.stats.resultCount).toBe(40);
    expect(collected?.stats.top10[0]).toMatchObject({ storeAppId: 'app0' });
    expect(collected?.stats.continuations).toBe(1);
    expect(collected?.evidence).toMatchObject({
      suggestCompleted: true,
      suggestRequests: 5,
    });
  });

  it('keeps the website of the App Store top 10 only', async () => {
    const [first, ...rest] = buildSearch();
    const { registry, search } = buildProvider([]);
    search.mockResolvedValue([
      {
        ...first,
        website: 'https://www.First.example:8080/about?ref=store#team',
      },
      ...rest,
    ]);

    const { stats } = await new StatsCollectorService(
      buildPrisma(),
      registry,
      noOfficial,
    ).collectFor({
      text: 'puzzle game',
      store: Store.APP_STORE,
      country: 'us',
    });

    expect(stats.top10[0].website).toBe('www.first.example');
    expect(stats.top10[1]).not.toHaveProperty('website');
    expect(stats.competitors?.[0]).not.toHaveProperty('website');
  });

  it('returns null when the keyword no longer exists', async () => {
    const { registry, search, suggestFn } = buildProvider([]);
    const prisma = {
      keyword: { findUnique: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new StatsCollectorService(prisma, registry, noOfficial);

    expect(await service.collect('gone')).toBeNull();
    expect(search).not.toHaveBeenCalled();
    expect(suggestFn).not.toHaveBeenCalled();
  });

  it('scores without suggestions when the suggest request fails', async () => {
    const search = jest.fn().mockResolvedValue(buildSearch());
    const suggestFn = jest
      .fn()
      .mockRejectedValue(new Error('Suggest API response validation failed'));
    const registry = {
      get: jest.fn().mockReturnValue({ search, suggest: suggestFn }),
    } as unknown as StoreProviderRegistry;
    const service = new StatsCollectorService(
      buildPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(collected).not.toBeNull();
    expect(collected?.stats.suggest).toEqual({ status: 'unavailable' });
    expect(collected?.stats).not.toHaveProperty('continuations');
    expect(collected?.stats.top30TitleMatchCount).toBe(12);
    expect(collected?.evidence).toMatchObject({
      suggestCompleted: false,
      suggestRequests: 1,
    });
  });

  it('enriches the google play top10 via sequential getApp', async () => {
    const suggest = jest.fn().mockResolvedValue([{ term: 'puzzle game' }]);
    const { registry, search, getApp } = buildGplayProvider({ suggest });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(search).toHaveBeenCalledWith('puzzle game', 'us', 100);
    expect(getApp).toHaveBeenCalledTimes(10);
    expect(collected?.stats.store).toBe('GOOGLE_PLAY');
    expect(collected?.stats.top10).toHaveLength(10);
    expect(collected?.stats.top10[0]).toEqual({
      storeAppId: 'app0',
      title: 'Puzzle Game',
      ratingCount: 5000,
      ratingAvg: 4.3,
      daysSinceUpdate: 20,
      installs: 1_000_000,
    });
    expect(collected?.stats.top30TitleMatchCount).toBe(12);
    expect(collected?.evidence).toEqual({
      searchResultCount: 40,
      suggestCompleted: true,
      suggestRequests: 2,
      detailTargetCount: 10,
      detailSuccessCount: 10,
      officialPopularityUsed: false,
    });
  });

  it('keeps a google play entry in place when its detail lookup fails', async () => {
    const getApp = jest
      .fn()
      .mockResolvedValue(buildApp())
      .mockRejectedValueOnce(new Error('detail failed'));
    const { registry } = buildGplayProvider({ getApp });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(getApp).toHaveBeenCalledTimes(10);
    expect(collected?.stats.top10).toHaveLength(10);
    expect(collected?.stats.top10[0]).toMatchObject({
      storeAppId: 'app0',
      title: 'Puzzle Game 0',
    });
    expect(collected?.evidence.detailTargetCount).toBe(10);
    expect(collected?.evidence.detailSuccessCount).toBe(9);
  });

  const PLAY_KEYWORD = {
    text: 'puzzle game',
    store: Store.GOOGLE_PLAY,
    country: 'us',
  };

  const playSearch = (): SearchItem[] =>
    Array.from({ length: 40 }, (_, index) => ({
      storeAppId: `app${index}`,
      title: index < 12 ? `Puzzle Game ${index}` : `Other App ${index}`,
      developer: `Studio ${index}`,
      ratingAvg: 4.1,
    }));

  const DETAIL_RELEASED = daysAgo(400);
  const DETAIL_UPDATED = daysAgo(5);

  const playDetail = (storeAppId: string) =>
    buildApp({
      storeAppId,
      title: `Detail Title ${storeAppId}`,
      ratingCount: 7000,
      ratingAvg: 4.6,
      releasedAt: DETAIL_RELEASED,
      storeUpdatedAt: DETAIL_UPDATED,
    });

  const collectPlay = (getApp: jest.Mock) => {
    const search = jest.fn().mockResolvedValue(playSearch());
    const { registry } = buildGplayProvider({ getApp, search });
    return new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    ).collectFor(PLAY_KEYWORD);
  };

  it('keeps the detail of each of the top 10 on the inspected Play results', async () => {
    const getApp = jest.fn((storeAppId: string) =>
      Promise.resolve(playDetail(storeAppId)),
    );

    const collected = await collectPlay(getApp);

    const search = playSearch();
    collected.results.slice(0, 10).forEach((result, index) => {
      expect(result).toEqual({
        ...search[index],
        ratingCount: 7000,
        ratingAvg: 4.6,
        releasedAt: DETAIL_RELEASED,
        updatedAt: DETAIL_UPDATED,
      });
    });
    expect(collected.results.slice(10)).toEqual(search.slice(10));
  });

  it('keeps the search result of a Play app whose detail lookup failed', async () => {
    const getApp = jest.fn((storeAppId: string) =>
      storeAppId === 'app3'
        ? Promise.reject(new Error('detail failed'))
        : Promise.resolve(playDetail(storeAppId)),
    );

    const collected = await collectPlay(getApp);

    expect(collected.results[3]).toEqual(playSearch()[3]);
    expect(collected.results[2]).toMatchObject({ ratingCount: 7000 });
    expect(collected.results[4]).toMatchObject({ ratingCount: 7000 });
  });

  it('scores a Play keyword the same as before', async () => {
    const getApp = jest.fn((storeAppId: string) =>
      Promise.resolve(playDetail(storeAppId)),
    );

    const collected = await collectPlay(getApp);

    expect(collected.stats).toEqual({
      store: Store.GOOGLE_PLAY,
      keywordText: 'puzzle game',
      resultCount: 40,
      top10: playSearch()
        .slice(0, 10)
        .map(({ storeAppId, developer }) => ({
          storeAppId,
          developer,
          title: `Detail Title ${storeAppId}`,
          ratingCount: 7000,
          ratingAvg: 4.6,
          daysSinceUpdate: 5,
          daysSinceRelease: 400,
          installs: 1_000_000,
        })),
      top30TitleMatchCount: 12,
      suggest: { status: 'absent' },
    });
    expect(collected.evidence).toEqual({
      searchResultCount: 40,
      suggestCompleted: true,
      suggestRequests: 1,
      detailTargetCount: 10,
      detailSuccessCount: 10,
      officialPopularityUsed: false,
    });
  });

  it('leaves App Store results as the search gave them', async () => {
    const { registry, search } = buildProvider([]);
    const service = new StatsCollectorService(
      buildPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collectFor({
      text: 'puzzle game',
      store: Store.APP_STORE,
      country: 'us',
    });

    const searched = (await search.mock.results[0].value) as SearchItem[];
    expect(collected.results).toEqual(searched);
  });

  it('keeps the short descriptions of the google play top 10 it read', async () => {
    const getApp = jest.fn((storeAppId: string) =>
      Promise.resolve(buildApp({ storeAppId, summary: `Short ${storeAppId}` })),
    );

    await collectPlay(getApp);

    expect(getApp).toHaveBeenCalledTimes(10);
    expect(keepShortDescriptions).toHaveBeenCalledTimes(1);
    const [{ data }] = keepShortDescriptions.mock.calls[0] as [
      { data: { storeAppId: string; country: string; text: string }[] },
    ];
    expect(data).toHaveLength(10);
    expect(data[3]).toMatchObject({
      storeAppId: 'app3',
      country: 'us',
      text: 'Short app3',
    });
  });

  it('scores a google play keyword when keeping short descriptions fails', async () => {
    const getApp = jest.fn((storeAppId: string) =>
      Promise.resolve(buildApp({ storeAppId, summary: `Short ${storeAppId}` })),
    );
    const kept = await collectPlay(getApp);
    keepShortDescriptions.mockRejectedValue(new Error('database is gone'));

    const collected = await collectPlay(getApp);

    expect(keepShortDescriptions).toHaveBeenCalledTimes(2);
    expect(collected.stats).toEqual(kept.stats);
    expect(collected.evidence).toEqual(kept.evidence);
  });

  it('keeps no short description on the app store', async () => {
    const { registry } = buildProvider([]);
    const service = new StatsCollectorService(
      buildPrisma(),
      registry,
      noOfficial,
    );

    await service.collect('kw1');

    expect(keepShortDescriptions).not.toHaveBeenCalled();
  });

  it('refuses to score when most google play detail lookups fail', async () => {
    const getApp = jest.fn().mockRejectedValue(new Error('rate limited'));
    const { registry } = buildGplayProvider({ getApp });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    await expect(service.collect('kw1')).rejects.toThrow(
      'only 0 of 10 detail lookups succeeded',
    );
  });

  it('scores a one result search whose only detail lookup fails on its search entry', async () => {
    const getApp = jest.fn().mockRejectedValue(new Error('parse failure'));
    const search = jest.fn().mockResolvedValue(buildSearch().slice(0, 1));
    const { registry } = buildGplayProvider({ getApp, search });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(collected?.stats.top10).toHaveLength(1);
    expect(collected?.evidence.detailTargetCount).toBe(1);
    expect(collected?.evidence.detailSuccessCount).toBe(0);
  });

  it('retries a one result search when the store refused its detail lookup', async () => {
    const getApp = jest
      .fn()
      .mockRejectedValue(
        new StoreRequestError(Store.GOOGLE_PLAY, 'getApp', 'HTTP 429'),
      );
    const search = jest.fn().mockResolvedValue(buildSearch().slice(0, 1));
    const { registry } = buildGplayProvider({ getApp, search });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    await expect(service.collect('kw1')).rejects.toThrow(
      'only 0 of 1 detail lookups succeeded',
    );
  });

  const collectTwoResults = (getApp: jest.Mock) => {
    const search = jest.fn().mockResolvedValue(buildSearch().slice(0, 2));
    const { registry } = buildGplayProvider({ getApp, search });
    return new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    ).collect('kw1');
  };

  it('retries a small page when the store answered its detail lookups with a server error', async () => {
    const unavailable = new StoreRequestError(
      Store.GOOGLE_PLAY,
      'getApp',
      'HttpError: Request to https://play.google.com/store/apps/details?id=app0 failed with status 503',
    );

    await expect(
      collectTwoResults(jest.fn().mockRejectedValue(unavailable)),
    ).rejects.toThrow('only 0 of 2 detail lookups succeeded');
  });

  it('keeps both search entries of a two result page whose details cannot be read', async () => {
    const collected = await collectTwoResults(
      jest.fn().mockRejectedValue(new Error('unexpected page shape')),
    );

    expect(collected?.stats.top10).toHaveLength(2);
    expect(collected?.evidence.detailSuccessCount).toBe(0);
  });

  it('accepts a two result page with one refused and one read detail', async () => {
    const getApp = jest
      .fn()
      .mockRejectedValueOnce(
        new StoreRequestError(Store.GOOGLE_PLAY, 'getApp', 'HTTP 429'),
      )
      .mockResolvedValue(buildApp());

    const collected = await collectTwoResults(getApp);

    expect(collected?.evidence.detailSuccessCount).toBe(1);
  });

  it('still refuses a small page once three lookups fail', async () => {
    const getApp = jest.fn().mockRejectedValue(new Error('rate limited'));
    const search = jest.fn().mockResolvedValue(buildSearch().slice(0, 3));
    const { registry } = buildGplayProvider({ getApp, search });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    await expect(service.collect('kw1')).rejects.toThrow(
      'only 0 of 3 detail lookups succeeded',
    );
  });

  it('stops prefix probing at the first suggest hit', async () => {
    const suggest = jest
      .fn()
      .mockImplementation((prefix: string) =>
        Promise.resolve(prefix.length >= 2 ? [{ term: 'puzzle game' }] : []),
      );
    const { registry } = buildGplayProvider({ suggest });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(suggest).toHaveBeenCalledTimes(3);
    expect(collected?.stats.suggest).toEqual({
      status: 'hit',
      prefixLength: 2,
      position: 1,
    });
  });

  it('stops after one request when the store never suggests the keyword', async () => {
    const suggest = jest.fn().mockResolvedValue([]);
    const { registry } = buildGplayProvider({ suggest });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(suggest).toHaveBeenCalledTimes(1);
    expect(collected?.stats.suggest).toEqual({ status: 'absent' });
  });

  it('scores on demand only when the google play suggest probe is unavailable', async () => {
    const suggest = jest.fn().mockRejectedValue(new Error('suggest failed'));
    const { registry } = buildGplayProvider({ suggest });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(suggest).toHaveBeenCalledTimes(1);
    expect(collected?.stats.suggest).toEqual({ status: 'unavailable' });
    expect(collected?.evidence).toMatchObject({
      suggestCompleted: false,
      suggestRequests: 1,
    });
  });

  it('carries an official popularity and says it was used', async () => {
    const lookup = jest.fn().mockResolvedValue({ value: 71 });
    const service = new StatsCollectorService(
      buildPrisma(),
      buildProvider([]).registry,
      { for: lookup } as unknown as OfficialPopularityLookup,
    );

    const collected = await service.collect('kw1');

    expect(lookup).toHaveBeenCalledWith(
      { text: 'puzzle game', store: Store.APP_STORE, country: 'us' },
      'GAMES',
    );
    expect(collected?.stats.official).toEqual({ value: 71 });
    expect(collected?.evidence.officialPopularityUsed).toBe(true);
  });

  it('caps without claiming the official source', async () => {
    const official = {
      for: jest.fn().mockResolvedValue({ absentBelow: 41 }),
    } as unknown as OfficialPopularityLookup;
    const service = new StatsCollectorService(
      buildPrisma(),
      buildProvider([]).registry,
      official,
    );

    const collected = await service.collect('kw1');

    expect(collected?.stats.official).toEqual({ absentBelow: 41 });
    expect(collected?.evidence.officialPopularityUsed).toBe(false);
  });

  it.each([
    [
      'a term listed at the floor',
      {
        value: 41,
        context: { week: '2026-10-18', floor: 41, lastAboveFloor: null },
      },
      true,
      'floor',
    ],
    [
      'a term left out',
      {
        absentBelow: 41,
        context: { week: '2026-10-18', floor: 41, lastAboveFloor: null },
      },
      false,
      'absent',
    ],
    [
      'a term listed above the floor',
      {
        value: 71,
        context: { week: '2026-10-18', floor: 56, lastAboveFloor: null },
      },
      true,
      'listed',
    ],
  ])(
    'names the Apple answer for %s in the evidence',
    async (_name, answer, used, state) => {
      const service = new StatsCollectorService(
        buildPrisma(),
        buildProvider([]).registry,
        {
          for: jest.fn().mockResolvedValue(answer),
        } as unknown as OfficialPopularityLookup,
      );

      const collected = await service.collect('kw1');

      expect(collected?.evidence).toMatchObject({
        officialPopularityUsed: used,
        officialPopularityState: state,
      });
    },
  );

  it('reads only the exact google play phrase as reach', async () => {
    const suggest = jest.fn((term: string) =>
      Promise.resolve(
        term === 'pu'
          ? [{ term: 'puzzle games' }, { term: 'puzzle game offline' }]
          : term === 'puzzle game' || term === 'puz'
            ? [{ term: 'puzzle game' }]
            : [{ term: 'pinterest' }],
      ),
    );
    const { registry } = buildGplayProvider({ suggest });
    const service = new StatsCollectorService(
      buildGplayPrisma(),
      registry,
      noOfficial,
    );

    const collected = await service.collect('kw1');

    expect(collected?.stats.suggest).toEqual({
      status: 'hit',
      prefixLength: 3,
      position: 1,
    });
    expect(collected?.stats).not.toHaveProperty('continuations');
  });
});
