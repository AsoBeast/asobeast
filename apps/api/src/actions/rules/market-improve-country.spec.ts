import {
  MarketImproveCountryEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { ActionContext, ActionContextApp } from '../action-context';
import {
  detectMarketImproveCountry,
  MARKET_MAX_EXCLUDED_TRAFFIC_SHARE,
  MARKET_MIN_GAP,
  MARKET_MIN_KEYWORDS,
  MARKET_MIN_OBSERVED_DAYS,
  MARKET_WINDOW_DAYS,
  marketImproveCountryDetector,
} from './market-improve-country';
import {
  actionContext,
  contextApp,
  dailyBudget,
  keywordRows,
  rankedMarkets,
  rankedSeries,
  trackedFrom,
  type RankedSeries,
} from './rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const day = (offset: number): string =>
  new Date(NOW.getTime() - offset * 86_400_000).toISOString().slice(0, 10);

const keyword = (
  keywordId: string,
  country: string,
  overrides: Partial<TrackedKeywordItem> = {},
): TrackedKeywordItem => ({
  keywordId,
  text: `phrase ${keywordId}`,
  country,
  source: 'MANUAL',
  active: true,
  latestPosition: 12,
  latestDepth: 200,
  previousPosition: 12,
  positionDelta1d: null,
  positionDelta7d: null,
  traffic: 5,
  difficulty: 4,
  volume: 50,
  relevance: 70,
  opportunity: 55,
  bucket: null,
  scoredAt: null,
  scoreProvenance: null,
  serpVolatility7d: null,
  ...overrides,
});

const ranked = (
  country: string,
  positions: readonly (number | null)[],
  {
    days = MARKET_MIN_OBSERVED_DAYS,
    endOffset = 1,
    overrides = {},
  }: {
    days?: number;
    endOffset?: number;
    overrides?: Partial<TrackedKeywordItem>;
  } = {},
): RankedSeries =>
  rankedSeries(
    country,
    Object.fromEntries(
      positions.map((position, index) => [
        `${country}_${index}`,
        Array.from({ length: days }, () => position),
      ]),
    ),
    day(endOffset + days - 1),
    (keywordId) => keyword(keywordId, country, overrides),
  );

const repeat = (position: number | null, count: number): (number | null)[] =>
  Array.from({ length: count }, () => position);

const HOME = ranked('us', repeat(2, 10));
const MARKET = ranked('de', repeat(9, MARKET_MIN_KEYWORDS));

const app = (
  series: RankedSeries = rankedMarkets(HOME, MARKET),
  overrides: Partial<ActionContextApp> = {},
): ActionContextApp => contextApp({ ...series, ...overrides });

const context = (apps: ActionContextApp[]): ActionContext =>
  actionContext(apps, {
    budget: dailyBudget({ keywords: 20, total: 22, utilization: 0.22 }),
  });

const withheldCountries = (series: RankedSeries): string[] =>
  detectMarketImproveCountry(context([app(series)]), NOW)
    .filter((detection) => detection.withheld)
    .map((detection) => detection.country);

describe('market.improve_country', () => {
  it('registers for its rule', () => {
    expect(marketImproveCountryDetector.rule).toBe('market.improve_country');
  });

  it('returns nothing for an empty context', () => {
    expect(detectMarketImproveCountry(context([]), NOW)).toEqual([]);
  });

  it('fires on a market visibly behind the home market', () => {
    const detections = detectMarketImproveCountry(context([app()]), NOW);

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      rule: 'market.improve_country',
      appId: 'app_1',
      country: 'de',
      keywordId: null,
      discriminator: null,
    });
    expect(
      detections[0].evidence as MarketImproveCountryEvidence,
    ).toMatchObject({
      country: 'de',
      homeCountry: 'us',
      marketVisibility: 30.1,
      homeVisibility: 63.1,
      gap: 33,
      trackedKeywords: MARKET_MIN_KEYWORDS,
      rankedKeywords: MARKET_MIN_KEYWORDS,
      windowDays: MARKET_WINDOW_DAYS,
    });
  });

  it('never reports the home market as underperforming itself', () => {
    const detections = detectMarketImproveCountry(context([app()]), NOW);

    expect(detections.map((detection) => detection.country)).not.toContain(
      'us',
    );
  });

  it('never fires for a single-market app', () => {
    expect(detectMarketImproveCountry(context([app(HOME)]), NOW)).toEqual([]);
  });

  it('fires at exactly the minimum keyword count and not below', () => {
    const withCount = (count: number): number =>
      detectMarketImproveCountry(
        context([app(rankedMarkets(HOME, ranked('de', repeat(9, count))))]),
        NOW,
      ).length;

    expect(withCount(MARKET_MIN_KEYWORDS)).toBe(1);
    expect(withCount(MARKET_MIN_KEYWORDS - 1)).toBe(0);
  });

  it('fires at exactly the minimum gap and not below', () => {
    const withMarket = (positions: (number | null)[]): number =>
      detectMarketImproveCountry(
        context([app(rankedMarkets(HOME, ranked('de', positions)))]),
        NOW,
      ).length;

    expect(MARKET_MIN_GAP).toBe(15);
    expect(withMarket([1, 2, 5, 5, null])).toBe(1);
    expect(withMarket([1, 2, 9, 10, 40])).toBe(0);
  });

  it('never fires when the markets perform equally', () => {
    expect(
      detectMarketImproveCountry(
        context([app(rankedMarkets(HOME, ranked('de', repeat(2, 5))))]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('holds a market with keywords but no rankings yet', () => {
    expect(
      withheldCountries(
        rankedMarkets(HOME, ranked('de', repeat(9, 5), { days: 0 })),
      ),
    ).toEqual(['de']);
  });

  it('observes no more days than the window holds across daily visibility', () => {
    const throughToday = { days: MARKET_WINDOW_DAYS + 1, endOffset: 0 };
    const detections = detectMarketImproveCountry(
      context([
        app(
          rankedMarkets(
            ranked('us', repeat(2, 10), throughToday),
            ranked('de', repeat(9, 5), throughToday),
          ),
        ),
      ]),
      NOW,
    );

    expect(detections[0].evidence).toMatchObject({
      windowDays: MARKET_WINDOW_DAYS,
      observedDays: MARKET_WINDOW_DAYS,
    });
    expect(detections[0].terms.confidence).toBe(1);
  });

  it('holds a market while all its visibility is older than the window', () => {
    const stale = { endOffset: MARKET_WINDOW_DAYS + 1 };

    expect(
      withheldCountries(
        rankedMarkets(
          ranked('us', repeat(2, 10), stale),
          ranked('de', repeat(9, 5), stale),
        ),
      ),
    ).toEqual(['de']);
  });

  it('reports an inactive-heavy market by its active keywords only', () => {
    const market = rankedSeries(
      'de',
      {
        ...keywordRows(
          'de',
          MARKET_MIN_KEYWORDS,
          repeat(9, MARKET_MIN_OBSERVED_DAYS),
        ),
        ...keywordRows('de_inactive', 3, repeat(9, MARKET_MIN_OBSERVED_DAYS)),
      },
      day(MARKET_MIN_OBSERVED_DAYS),
      (keywordId) =>
        keyword(keywordId, 'de', {
          active: !keywordId.startsWith('de_inactive'),
        }),
    );

    const detections = detectMarketImproveCountry(
      context([app(rankedMarkets(HOME, market))]),
      NOW,
    );

    expect(
      (detections[0].evidence as MarketImproveCountryEvidence).trackedKeywords,
    ).toBe(MARKET_MIN_KEYWORDS);
  });

  it('does not read keywords a market tracked lately as a gap', () => {
    const days = MARKET_WINDOW_DAYS;
    const home = ranked('us', repeat(2, 10), { days, endOffset: 0 });
    const market = rankedSeries(
      'de',
      {
        ...keywordRows('de', MARKET_MIN_KEYWORDS, repeat(2, days)),
        ...keywordRows('de_new', 15, trackedFrom(days, days - 5)),
      },
      day(days - 1),
      (keywordId) => keyword(keywordId, 'de'),
    );

    expect(
      detectMarketImproveCountry(
        context([app(rankedMarkets(home, market))]),
        NOW,
      ),
    ).toEqual([]);
  });

  describe('while a market has too few observed days', () => {
    const short = { days: MARKET_MIN_OBSERVED_DAYS - 1 };
    const held = (series: RankedSeries) =>
      detectMarketImproveCountry(context([app(series)]), NOW).map(
        ({ country, withheld, terms }) => ({ country, withheld, terms }),
      );
    const HELD_DE = {
      country: 'de',
      withheld: true,
      terms: { reach: 0, severity: 0, confidence: 0 },
    };

    it('holds every judged market while home is short', () => {
      expect(
        held(rankedMarkets(ranked('us', repeat(2, 10), short), MARKET)),
      ).toEqual([HELD_DE]);
    });

    it('holds a market that is short itself', () => {
      expect(
        held(rankedMarkets(HOME, ranked('de', repeat(9, 5), short))),
      ).toEqual([HELD_DE]);
    });

    it('holds nothing for a market under the keyword minimum', () => {
      expect(
        held(
          rankedMarkets(
            ranked('us', repeat(2, 10), short),
            ranked('de', repeat(9, MARKET_MIN_KEYWORDS - 1)),
          ),
        ),
      ).toEqual([]);
    });

    it('holds a market whose compared keywords were checked on too few days', () => {
      const ends = [9, ...repeat(null, 5).map(() => undefined), 9];
      const market = rankedSeries(
        'de',
        {
          ...keywordRows('de_panel', MARKET_MIN_KEYWORDS, ends),
          ...keywordRows('de_gap', 3, [
            ...repeat(50, 4),
            undefined,
            undefined,
            undefined,
          ]),
        },
        day(MARKET_MIN_OBSERVED_DAYS),
        (keywordId) => keyword(keywordId, 'de'),
      );

      expect(withheldCountries(rankedMarkets(HOME, market))).toEqual(['de']);
    });
  });

  describe('a panel that lost keyword checks', () => {
    const LATE_GAP = [9, 9, 9, 9, undefined, undefined, undefined];
    const series = (
      country: string,
      positions: Record<string, readonly (number | null | undefined)[]>,
      traffic: (keywordId: string) => Partial<TrackedKeywordItem>,
    ) =>
      rankedSeries(
        country,
        positions,
        day(MARKET_MIN_OBSERVED_DAYS),
        (keywordId) => keyword(keywordId, country, traffic(keywordId)),
      );
    const detect = (market: RankedSeries, home: RankedSeries = HOME) =>
      detectMarketImproveCountry(
        context([app(rankedMarkets(home, market))]),
        NOW,
      );
    const gapOf = (detection: { evidence: unknown }) =>
      (detection.evidence as MarketImproveCountryEvidence).gap;

    it('does not open an action when the strongest keyword misses the last check', () => {
      const market = series(
        'de',
        {
          de_heavy: [1, 1, 1, 1, 1, 1, undefined],
          ...keywordRows('de', 4, repeat(9, 7)),
        },
        (keywordId) => ({ traffic: keywordId === 'de_heavy' ? 100 : 5 }),
      );

      expect(detect(market)).toEqual([]);
    });

    it('holds the market while keywords that stopped being checked carry most of its traffic', () => {
      const market = series(
        'de',
        {
          ...keywordRows('de', 3, repeat(9, 7)),
          ...keywordRows('de_lost', 2, LATE_GAP),
        },
        (keywordId) => ({ traffic: keywordId.startsWith('de_lost') ? 20 : 5 }),
      );
      const [detection] = detect(market);

      expect(withheldCountries(rankedMarkets(HOME, market))).toEqual(['de']);
      expect(detection.terms).toEqual({
        reach: 0,
        severity: 0,
        confidence: 0,
      });
    });

    it('judges a market up to a quarter of its traffic left out', () => {
      const market = (gapTraffic: number) =>
        series(
          'de',
          { ...keywordRows('de', 4, repeat(9, 7)), de_gap: LATE_GAP },
          (keywordId) => ({ traffic: keywordId === 'de_gap' ? gapTraffic : 3 }),
        );
      const [atShare] = detect(market(4));

      expect(MARKET_MAX_EXCLUDED_TRAFFIC_SHARE).toBe(0.25);
      expect(atShare.withheld).toBeUndefined();
      expect(gapOf(atShare)).toBe(33);
      expect(withheldCountries(rankedMarkets(HOME, market(5)))).toEqual(['de']);
    });

    it('does not count a paused keyword as left out', () => {
      const market = series(
        'de',
        { ...keywordRows('de', 5, repeat(9, 7)), de_off: LATE_GAP },
        (keywordId) =>
          keywordId === 'de_off'
            ? { traffic: 50, active: false }
            : { traffic: 5 },
      );
      const [detection] = detect(market);

      expect(detection.withheld).toBeUndefined();
      expect(gapOf(detection)).toBe(33);
    });

    it('does not count a keyword tracked inside the window as left out', () => {
      const market = series(
        'de',
        {
          ...keywordRows('de', 5, repeat(9, 7)),
          ...keywordRows('de_new', 10, trackedFrom(7, 5)),
        },
        () => ({ traffic: 5 }),
      );
      const [detection] = detect(market);

      expect(detection.withheld).toBeUndefined();
      expect(gapOf(detection)).toBe(33);
    });

    it('holds a market when home lost keyword checks', () => {
      const home = series(
        'us',
        {
          ...keywordRows('home', 6, repeat(2, 7)),
          ...keywordRows('home_lost', 2, [
            2,
            2,
            2,
            2,
            undefined,
            undefined,
            undefined,
          ]),
        },
        (keywordId) => ({
          traffic: keywordId.startsWith('home_lost') ? 20 : 5,
        }),
      );

      expect(withheldCountries(rankedMarkets(home, MARKET))).toEqual(['de']);
    });
  });
});
