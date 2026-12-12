import { ConfigService } from '@nestjs/config';
import { Store } from '@prisma/client';
import { DailyBudget, PLAN_LIMITS } from '@asobeast/shared';
import { QuotaService } from '../auth/quota.service';
import {
  CategoryBucket,
  CategoryRanksService,
} from '../category-ranks/category-ranks.service';
import { ChartFollowsService } from '../charts/chart-follows.service';
import { Env } from '../config/env';
import { DailyBudgetService } from './daily-budget.service';
import { DailyCategoryBuckets } from './daily-category-buckets.service';
import { DailyCapacity } from './daily-capacity.service';
import { DailyTargets, DailyTargetsCollector } from './daily-targets.service';
import { OverLimitRegistry } from './over-limit.registry';

const NOW = new Date('2026-07-27T23:59:59.000Z');

const targetsOf = (over: Partial<DailyTargets> = {}): DailyTargets => ({
  apps: [
    { id: 'apple', store: Store.APP_STORE, country: 'us' },
    { id: 'gplay', store: Store.GOOGLE_PLAY, country: 'us' },
  ],
  keywords: [
    { keywordId: 'apple-keyword', store: Store.APP_STORE },
    { keywordId: 'gplay-keyword', store: Store.GOOGLE_PLAY },
  ],
  reviewApps: [{ id: 'apple', store: Store.APP_STORE, country: 'us' }],
  marketListings: [],
  ...over,
});

const BUCKETS: CategoryBucket[] = [
  { collection: 'free', genre: '6007', country: 'us', store: 'APP_STORE' },
  {
    collection: 'grossing',
    genre: 'overall',
    country: 'us',
    store: 'GOOGLE_PLAY',
  },
];

describe('DailyBudgetService', () => {
  const collect = jest.fn<Promise<DailyTargets>, []>();
  const shipped = jest.fn<Promise<Map<string, string[]>>, []>();
  const discoveryApps = jest.fn<
    Promise<{ id: string; store: Store; country: string }[]>,
    []
  >();
  const buckets = jest.fn<Promise<CategoryBucket[]>, []>();
  const followed = jest.fn<Promise<CategoryBucket[]>, []>();
  const perDay = jest.fn<Promise<number>, [Store]>();

  const build = (
    quota: Partial<QuotaService> = { enforced: false },
    discoveryCron = '30 7 * * 1',
    dailyCron = '0 3 * * *',
  ) =>
    new DailyBudgetService(
      { collect, shipped, discoveryApps } as unknown as DailyTargetsCollector,
      new DailyCategoryBuckets(
        { buckets } as unknown as CategoryRanksService,
        { buckets: followed } as unknown as ChartFollowsService,
      ),
      { perDay } as unknown as DailyCapacity,
      quota as unknown as QuotaService,
      {
        state: jest.fn().mockResolvedValue({ since: null, notifiedAt: null }),
      } as unknown as OverLimitRegistry,
      {
        get: (key: string) =>
          key === 'CRON_DISCOVERY' ? discoveryCron : dailyCron,
      } as unknown as ConfigService<Env, true>,
    );

  beforeAll(() => {
    jest
      .useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] })
      .setSystemTime(NOW);
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    collect.mockReset().mockResolvedValue(targetsOf());
    shipped.mockReset().mockResolvedValue(new Map());
    discoveryApps.mockReset().mockResolvedValue([]);
    buckets.mockReset().mockResolvedValue(BUCKETS);
    followed.mockReset().mockResolvedValue([]);
    perDay
      .mockReset()
      .mockImplementation((store) =>
        Promise.resolve((store === Store.GOOGLE_PLAY ? 10 : 15) * 60 * 24),
      );
  });

  it('counts the target jobs by store and charges them in store requests', async () => {
    const budget = await build().estimate();

    expect(budget).toMatchObject({
      apps: 2,
      keywords: 2,
      categories: 2,
      reviews: 1,
      total: 21,
      capacityPerDay: 25 * 60 * 24,
    });
    expect(budget.stores).toEqual([
      expect.objectContaining({
        store: 'APP_STORE',
        total: 4,
        marketListings: 0,
      }),
      expect.objectContaining({
        store: 'GOOGLE_PLAY',
        total: 17,
        marketListings: 0,
      }),
    ]);
  });

  it('counts one review request per language a Google Play storefront reads', async () => {
    const reviewApps: DailyTargets['reviewApps'] = [
      { id: 'apple', store: Store.APP_STORE, country: 'us' },
      { id: 'apple-be', store: Store.APP_STORE, country: 'be' },
    ];
    collect.mockResolvedValue(targetsOf({ reviewApps }));
    const before = await build().estimate();
    collect.mockResolvedValue(
      targetsOf({
        reviewApps: [
          ...reviewApps,
          { id: 'gplay-be', store: Store.GOOGLE_PLAY, country: 'be' },
        ],
      }),
    );

    const after = await build().estimate();
    const play = (budget: DailyBudget) =>
      budget.stores.find((store) => store.store === 'GOOGLE_PLAY');
    const appStore = (budget: DailyBudget) =>
      budget.stores.find((store) => store.store === 'APP_STORE');

    expect(appStore(before)).toMatchObject({ reviews: 2, total: 5 });
    expect(play(after)?.reviews).toBe(1);
    expect((play(after)?.total ?? 0) - (play(before)?.total ?? 0)).toBe(3);
    expect(after.reviews - before.reviews).toBe(1);
  });

  describe('the weekly discovery checks', () => {
    const dailyPart = (budget: DailyBudget) => ({
      ...budget,
      discovery: undefined,
      stores: budget.stores.map((store) => ({
        ...store,
        discovery: undefined,
      })),
    });
    const primaryApps = [
      { id: 'apple-a', store: Store.APP_STORE, country: 'us' },
      { id: 'apple-b', store: Store.APP_STORE, country: 'de' },
      { id: 'gplay-a', store: Store.GOOGLE_PLAY, country: 'us' },
    ];

    it('reports the weekly checks and requests of every listed primary app beside the daily budget', async () => {
      const without = await build().estimate();
      discoveryApps.mockResolvedValue(primaryApps);

      const budget = await build().estimate();

      expect(
        budget.stores.map(({ store, discovery }) => [store, discovery]),
      ).toEqual([
        ['APP_STORE', { checksPerWeek: 80, requestsPerWeek: 80 }],
        ['GOOGLE_PLAY', { checksPerWeek: 20, requestsPerWeek: 160 }],
      ]);
      expect(budget.discovery).toEqual({
        checksPerWeek: 100,
        requestsPerWeek: 240,
      });
      expect(dailyPart(budget)).toEqual(dailyPart(without));
    });

    it('reports no weekly checks while the schedule is off', async () => {
      discoveryApps.mockResolvedValue(primaryApps);

      const budget = await build({ enforced: false }, '').estimate();

      expect(budget.discovery).toEqual({
        checksPerWeek: 0,
        requestsPerWeek: 0,
      });
    });
  });

  it('counts a followed chart once beside the charts the apps sit in', async () => {
    followed.mockResolvedValue([BUCKETS[0], { ...BUCKETS[0], genre: '6014' }]);

    const budget = await build().estimate();

    expect(budget.categories).toBe(3);
    expect(
      budget.stores.find((store) => store.store === 'APP_STORE')?.categories,
    ).toBe(2);
  });

  it('charges a market listing as an app job and reports it', async () => {
    collect.mockResolvedValue(
      targetsOf({
        marketListings: [
          { id: 'apple', store: Store.APP_STORE, country: 'de' },
        ],
      }),
    );

    const budget = await build().estimate();

    expect(budget.apps).toBe(3);
    expect(budget.marketListings).toBe(1);
    expect(budget.stores).toEqual([
      expect.objectContaining({
        store: 'APP_STORE',
        apps: 2,
        marketListings: 1,
        total: 5,
      }),
      expect.objectContaining({ store: 'GOOGLE_PLAY', total: 17 }),
    ]);
  });

  it('charges a read per native localization of an english default storefront and reports it', async () => {
    collect.mockResolvedValue(
      targetsOf({
        apps: [{ id: 'apple', store: Store.APP_STORE, country: 'pl' }],
        marketListings: [
          { id: 'apple', store: Store.APP_STORE, country: 'tr' },
        ],
      }),
    );
    const plain = await build().estimate();
    collect.mockResolvedValue(
      targetsOf({
        apps: [{ id: 'apple', store: Store.APP_STORE, country: 'us' }],
        marketListings: [
          { id: 'apple', store: Store.APP_STORE, country: 'de' },
        ],
      }),
    );
    const without = await build().estimate();

    expect(plain.stores[0]).toMatchObject({
      store: 'APP_STORE',
      apps: 4,
      localizations: 2,
    });
    expect(plain.localizations).toBe(2);
    expect(plain.total).toBe(without.total + 2);
    expect(without.localizations).toBe(0);
  });

  it('charges a read per shipped localization in every market that reads it beside its default', async () => {
    collect.mockResolvedValue(
      targetsOf({
        apps: [{ id: 'apple', store: Store.APP_STORE, country: 'us' }],
        marketListings: [
          { id: 'apple', store: Store.APP_STORE, country: 'ch' },
        ],
      }),
    );
    shipped.mockResolvedValue(new Map([['apple', ['fr', 'it', 'de']]]));

    const budget = await build().estimate();

    expect(budget.localizations).toBe(3);
    expect(budget.stores[0]).toMatchObject({ apps: 5, localizations: 3 });
  });

  it('reports no market listings when no market has a keyword', async () => {
    const budget = await build().estimate();

    expect(budget.marketListings).toBe(0);
  });

  it('charges a play search the requests it fans out to, not one', async () => {
    collect.mockResolvedValue({
      apps: [],
      keywords: [{ keywordId: 'gplay-keyword', store: Store.GOOGLE_PLAY }],
      reviewApps: [],
      marketListings: [],
    });
    buckets.mockResolvedValue([]);

    const budget = await build().estimate();

    expect(budget).toMatchObject({ keywords: 1, total: 8 });
  });

  it('projects completion from the next scheduled run', async () => {
    const budget = await build().estimate();

    expect(budget.completion.startsAt).toBe('2026-07-28T03:00:00.000Z');
    expect(budget.completion.hours).toBe(0.03);
    expect(budget.completion.completesAt).toBe('2026-07-28T03:01:48.000Z');
  });

  it('projects completion from the next weekday a weekday schedule runs', async () => {
    const budget = await build(
      { enforced: false },
      '30 7 * * 1',
      '0 9 * * 1-5',
    ).estimate();

    expect(budget.completion.startsAt).toBe('2026-07-28T09:00:00.000Z');
  });

  it('projects completion from the store that finishes last', async () => {
    collect.mockResolvedValue({
      apps: [],
      keywords: [{ keywordId: 'gplay-keyword', store: Store.GOOGLE_PLAY }],
      reviewApps: [],
      marketListings: [],
    });
    buckets.mockResolvedValue([]);
    perDay.mockImplementation((store) =>
      Promise.resolve(store === Store.GOOGLE_PLAY ? 24 : 240_000),
    );

    const budget = await build().estimate();

    expect(budget.completion.hours).toBe(8);
  });

  it('never averages a saturated store away against an idle one', async () => {
    collect.mockResolvedValue({
      apps: [],
      keywords: [
        { keywordId: 'gplay-keyword', store: Store.GOOGLE_PLAY },
        { keywordId: 'apple-keyword', store: Store.APP_STORE },
      ],
      reviewApps: [],
      marketListings: [],
    });
    buckets.mockResolvedValue([]);
    perDay.mockImplementation((store) =>
      Promise.resolve(store === Store.GOOGLE_PLAY ? 24 : 240_000),
    );

    const budget = await build().estimate();
    const combined = (8 + 1) / ((24 + 240_000) / 24);

    expect(budget.completion.hours).toBe(8);
    expect(budget.completion.hours).toBeGreaterThan(combined);
  });

  it('still projects completion when an idle store has no capacity', async () => {
    collect.mockResolvedValue({
      apps: [{ id: 'apple', store: Store.APP_STORE, country: 'us' }],
      keywords: [{ keywordId: 'apple-keyword', store: Store.APP_STORE }],
      reviewApps: [],
      marketListings: [],
    });
    buckets.mockResolvedValue([]);
    perDay.mockImplementation((store) =>
      Promise.resolve(store === Store.GOOGLE_PLAY ? 0 : 48),
    );

    const budget = await build().estimate();

    expect(budget.stores).toEqual([
      expect.objectContaining({
        store: 'APP_STORE',
        total: 2,
        marketListings: 0,
      }),
      expect.objectContaining({
        store: 'GOOGLE_PLAY',
        total: 0,
        marketListings: 0,
      }),
    ]);
    expect(budget.completion.hours).toBe(1);
  });

  it('reports an unknown completion when either store has no capacity', async () => {
    perDay.mockImplementation((store) =>
      Promise.resolve(store === Store.GOOGLE_PLAY ? 0 : 240_000),
    );

    const budget = await build().estimate();

    expect(budget.completion.hours).toBeNull();
  });

  it('omits plan usage on a self hosted instance', async () => {
    await expect(build().estimate()).resolves.toMatchObject({ quota: null });
  });

  it('reports plan usage once billing is enabled', async () => {
    const budget = await build({
      enforced: true,
      usage: jest.fn().mockResolvedValue({
        plan: 'indie',
        limits: PLAN_LIMITS.indie,
        apps: 2,
        keywordMarkets: 2,
      }),
    }).estimate();

    expect(budget.quota).toEqual({
      plan: 'indie',
      apps: { used: 2, limit: PLAN_LIMITS.indie.apps },
      keywordMarkets: {
        used: 2,
        limit: PLAN_LIMITS.indie.keywordMarkets,
      },
      overLimitSince: null,
    });
  });

  it('reports no utilization when there is no capacity', async () => {
    perDay.mockResolvedValue(0);

    const budget = await build().estimate();

    expect(budget.utilization).toBe(0);
    expect(budget.completion.hours).toBeNull();
  });
});
