import { MARKET_SIZE } from '@asobeast/shared';
import {
  type AppStoreApp,
  appStoreMonths,
  type AppStoreMonth,
  type CheckedMarket,
  checkScope,
  completeMonths,
  judgeAppStore,
  judgePlay,
  marketMonth,
  type PlayApp,
  type PlayPair,
  playPairs,
} from './estimates-check';

const captured = { ...MARKET_SIZE };

beforeEach(() => {
  MARKET_SIZE.APP_STORE = { us: 1, gb: 0.5 };
  MARKET_SIZE.GOOGLE_PLAY = { us: 1, gb: 0.5 };
});

afterEach(() => {
  Object.assign(MARKET_SIZE, captured);
});

const AUGUST_AT_FIRST = (31.5 * 31) / 30;
const SEPTEMBER_AT_FIRST = 31.5;

const days = (month: string, count: number) =>
  Array.from(
    { length: count },
    (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`,
  );

const market = (
  volume: number | null,
  position: number | null,
  country = 'us',
  checked = 31,
): CheckedMarket => ({
  country,
  volume,
  keywordClass: 'generic',
  positions: new Map(days('2026-08', checked).map((day) => [day, position])),
});

const playApp = (overrides: Partial<PlayApp> = {}): PlayApp => ({
  storeAppId: 'a',
  installs: new Map([['us', 100]]),
  terms: new Map([['2026-08', new Map([['habit tracker', 10]])]]),
  keywords: [{ term: 'habit tracker', markets: [market(40, 1)] }],
  ...overrides,
});

describe('checkScope', () => {
  it('reads repeated workspaces', () => {
    expect(checkScope(['--', '--workspace', 'a', '--workspace', 'b'])).toEqual({
      all: false,
      workspaceIds: ['a', 'b'],
    });
  });

  it('reads all workspaces', () => {
    expect(checkScope(['--all-workspaces'])).toEqual({
      all: true,
      workspaceIds: [],
    });
  });

  it('reads a workspace named twice once', () => {
    expect(checkScope(['--workspace', 'a', '--workspace', 'a'])).toEqual({
      all: false,
      workspaceIds: ['a'],
    });
  });

  it('refuses to run without a choice', () => {
    expect(() => checkScope([])).toThrow(/--workspace/);
  });

  it('refuses both choices at once', () => {
    expect(() => checkScope(['--all-workspaces', '--workspace', 'a'])).toThrow(
      /--workspace/,
    );
  });

  it('refuses a flag it does not know', () => {
    expect(() => checkScope(['--nope'])).toThrow();
  });
});

describe('completeMonths', () => {
  it('stops at the last finished month', () => {
    expect(completeMonths('2026-08', '2026-10-30')).toEqual([
      '2026-08',
      '2026-09',
    ]);
    expect(completeMonths('2026-08', '2026-10-31')).toEqual([
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
    expect(completeMonths('2026-08', '2026-08-30')).toEqual([]);
  });

  it('crosses the end of a year', () => {
    expect(completeMonths('2026-12', '2027-01-31')).toEqual([
      '2026-12',
      '2027-01',
    ]);
  });
});

describe('marketMonth', () => {
  it('sums a month over daily positions', () => {
    const month = marketMonth('APP_STORE', market(40, 1), '2026-08');
    expect(month?.high).toBeCloseTo(AUGUST_AT_FIRST, 9);
    expect(month?.low).toBeCloseTo(AUGUST_AT_FIRST / 10, 9);
    expect(month?.bestPosition).toBe(1);
  });

  it('keeps the best position of the month', () => {
    const positions = new Map(
      days('2026-08', 31).map((day, index) => [day, index === 4 ? 3 : 8]),
    );
    expect(
      marketMonth('APP_STORE', { ...market(40, 8), positions }, '2026-08')
        ?.bestPosition,
    ).toBe(3);
  });

  it('adds nothing for a day the app was not found', () => {
    const positions = new Map(
      days('2026-08', 31).map((day, index) => [day, index < 15 ? 1 : null]),
    );
    const half = marketMonth(
      'APP_STORE',
      { ...market(40, 1), positions },
      '2026-08',
    );
    expect(half?.high).toBeCloseTo((31.5 * 15) / 30, 9);
    expect(marketMonth('APP_STORE', market(40, null), '2026-08')).toEqual({
      low: 0,
      high: 0,
      bestPosition: null,
    });
  });

  it('refuses a month with too few checks', () => {
    expect(
      marketMonth('APP_STORE', market(40, 1, 'us', 27), '2026-08'),
    ).toBeNull();
    expect(
      marketMonth('APP_STORE', market(40, 1, 'us', 28), '2026-08'),
    ).not.toBeNull();
  });

  it('counts a month checked on exactly nine days in ten', () => {
    const september = (checked: number): CheckedMarket => ({
      ...market(40, 1),
      positions: new Map(days('2026-09', checked).map((day) => [day, 1])),
    });
    expect(marketMonth('APP_STORE', september(27), '2026-09')).not.toBeNull();
    expect(marketMonth('APP_STORE', september(26), '2026-09')).toBeNull();
  });

  it('refuses a keyword without a popularity', () => {
    expect(marketMonth('APP_STORE', market(null, 1), '2026-08')).toBeNull();
  });

  it('refuses a market without a factor', () => {
    expect(
      marketMonth('GOOGLE_PLAY', market(40, 1, 'cn'), '2026-08'),
    ).toBeNull();
  });
});

describe('playPairs', () => {
  it('pairs a generic term with its measured installs', () => {
    const { pairs, underThreshold, namedUnestimated } = playPairs([playApp()]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].storeAppId).toBe('a');
    expect(pairs[0].measured).toBe(10);
    expect(pairs[0].high).toBeCloseTo(AUGUST_AT_FIRST, 9);
    expect(pairs[0].low).toBeCloseTo(AUGUST_AT_FIRST / 10, 9);
    expect(underThreshold).toBe(0);
    expect(namedUnestimated).toBe(0);
  });

  it('adds the markets of a term', () => {
    const { pairs } = playPairs([
      playApp({
        installs: new Map([
          ['us', 100],
          ['gb', 50],
        ]),
        keywords: [
          {
            term: 'habit tracker',
            markets: [market(40, 1, 'us'), market(40, 1, 'gb')],
          },
        ],
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].high).toBeCloseTo(AUGUST_AT_FIRST * 1.5, 9);
  });

  it('adds the months of a pair', () => {
    const positions = new Map(
      [...days('2026-08', 31), ...days('2026-09', 30)].map((day) => [day, 1]),
    );
    const { pairs } = playPairs([
      playApp({
        terms: new Map([
          ['2026-08', new Map([['habit tracker', 10]])],
          ['2026-09', new Map([['habit tracker', 7]])],
        ]),
        keywords: [
          {
            term: 'habit tracker',
            markets: [{ ...market(40, 1), positions }],
          },
        ],
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].measured).toBe(17);
    expect(pairs[0].high).toBeCloseTo(AUGUST_AT_FIRST + SEPTEMBER_AT_FIRST, 9);
  });

  it('skips a term that is not generic in every market', () => {
    const { pairs, underThreshold } = playPairs([
      playApp({
        installs: new Map([
          ['us', 100],
          ['gb', 50],
        ]),
        keywords: [
          {
            term: 'habit tracker',
            markets: [
              market(40, 1, 'us'),
              { ...market(40, 1, 'gb'), keywordClass: 'ownBrand' },
            ],
          },
        ],
      }),
    ]);
    expect(pairs).toEqual([]);
    expect(underThreshold).toBe(0);
  });

  it('skips a term whose class is unknown', () => {
    const { pairs } = playPairs([
      playApp({
        keywords: [
          {
            term: 'habit tracker',
            markets: [{ ...market(40, 1), keywordClass: undefined }],
          },
        ],
      }),
    ]);
    expect(pairs).toEqual([]);
  });

  it('skips an app whose installs are mostly in markets it does not track', () => {
    const elsewhere = (us: number, de: number) =>
      playPairs([
        playApp({
          installs: new Map([
            ['us', us],
            ['de', de],
          ]),
        }),
      ]).pairs;
    expect(elsewhere(89, 11)).toEqual([]);
    expect(elsewhere(90, 10)).toHaveLength(1);
  });

  it('skips an app without installs by country', () => {
    expect(playPairs([playApp({ installs: new Map() })]).pairs).toEqual([]);
  });

  it('skips a month in which the store named nothing', () => {
    expect(
      playPairs([playApp({ terms: new Map([['2026-08', new Map()]]) })]),
    ).toEqual({ pairs: [], underThreshold: 0, namedUnestimated: 0 });
  });

  it('skips a term whose month has a market without enough checks', () => {
    const { pairs, underThreshold } = playPairs([
      playApp({
        installs: new Map([
          ['us', 100],
          ['gb', 50],
        ]),
        keywords: [
          {
            term: 'habit tracker',
            markets: [market(40, 1, 'us'), market(40, 1, 'gb', 20)],
          },
        ],
      }),
    ]);
    expect(pairs).toEqual([]);
    expect(underThreshold).toBe(0);
  });

  it('counts a well ranked unnamed term apart', () => {
    const unnamedAt = (position: number) =>
      playPairs([
        playApp({
          terms: new Map([['2026-08', new Map([['another phrase', 25]])]]),
          keywords: [
            { term: 'habit tracker', markets: [market(40, position)] },
          ],
        }),
      ]);
    expect(unnamedAt(3)).toEqual({
      pairs: [],
      underThreshold: 1,
      namedUnestimated: 0,
    });
    expect(unnamedAt(10)).toEqual({
      pairs: [],
      underThreshold: 1,
      namedUnestimated: 0,
    });
    expect(unnamedAt(11)).toEqual({
      pairs: [],
      underThreshold: 0,
      namedUnestimated: 0,
    });
  });

  it('skips a term without a popularity', () => {
    expect(
      playPairs([
        playApp({
          keywords: [{ term: 'habit tracker', markets: [market(null, 1)] }],
        }),
      ]),
    ).toEqual({ pairs: [], underThreshold: 0, namedUnestimated: 0 });
  });

  it('counts a named term ranked for a keyword of no popularity apart', () => {
    expect(
      playPairs([
        playApp({
          keywords: [{ term: 'habit tracker', markets: [market(0, 1)] }],
        }),
      ]),
    ).toEqual({ pairs: [], underThreshold: 0, namedUnestimated: 1 });
  });

  it('counts a named term the app never ranked for apart', () => {
    expect(
      playPairs([
        playApp({
          keywords: [{ term: 'habit tracker', markets: [market(40, null)] }],
        }),
      ]),
    ).toEqual({ pairs: [], underThreshold: 0, namedUnestimated: 1 });
  });

  it('skips a term that was neither named nor ranked', () => {
    expect(
      playPairs([
        playApp({
          terms: new Map([['2026-08', new Map([['another phrase', 25]])]]),
          keywords: [{ term: 'habit tracker', markets: [market(40, null)] }],
        }),
      ]),
    ).toEqual({ pairs: [], underThreshold: 0, namedUnestimated: 0 });
  });

  it('counts an app tracked in two rows once', () => {
    const { pairs } = playPairs([playApp(), playApp()]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].measured).toBe(10);
    expect(pairs[0].high).toBeCloseTo(AUGUST_AT_FIRST, 9);
  });

  it('adds the markets two rows of one app track', () => {
    const installs = new Map([
      ['us', 100],
      ['gb', 50],
    ]);
    const { pairs } = playPairs([
      playApp({ installs }),
      playApp({
        installs,
        keywords: [{ term: 'habit tracker', markets: [market(40, 1, 'gb')] }],
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].high).toBeCloseTo(AUGUST_AT_FIRST * 1.5, 9);
  });

  it('joins the days two rows of one app checked a keyword', () => {
    const checkedOn = (from: number, to: number) =>
      playApp({
        keywords: [
          {
            term: 'habit tracker',
            markets: [
              {
                ...market(40, 1),
                positions: new Map(
                  days('2026-08', 31)
                    .slice(from, to)
                    .map((day) => [day, 1]),
                ),
              },
            ],
          },
        ],
      });
    const halves = [checkedOn(0, 15), checkedOn(15, 31)];
    for (const copies of [halves, [...halves].reverse()]) {
      const { pairs } = playPairs(copies);
      expect(pairs).toHaveLength(1);
      expect(pairs[0].high).toBeCloseTo(AUGUST_AT_FIRST, 9);
    }
  });

  it('lets a found position win over a row that did not find the app', () => {
    const at = (position: number | null) =>
      playApp({
        keywords: [{ term: 'habit tracker', markets: [market(40, position)] }],
      });
    for (const copies of [
      [at(null), at(1)],
      [at(1), at(null)],
    ]) {
      const { pairs } = playPairs(copies);
      expect(pairs).toHaveLength(1);
      expect(pairs[0].high).toBeCloseTo(AUGUST_AT_FIRST, 9);
    }
  });

  it('compares a term only when every row of the app calls it generic', () => {
    const classed = (keywordClass: CheckedMarket['keywordClass']) =>
      playApp({
        keywords: [
          {
            term: 'habit tracker',
            markets: [{ ...market(40, 1), keywordClass }],
          },
        ],
      });
    for (const other of ['ownBrand', undefined] as const) {
      expect(playPairs([classed('generic'), classed(other)]).pairs).toEqual([]);
      expect(playPairs([classed(other), classed('generic')]).pairs).toEqual([]);
    }
  });

  it('reads each month of search terms from the row that names the most', () => {
    const fuller = playApp({
      terms: new Map([
        [
          '2026-08',
          new Map([
            ['habit tracker', 10],
            ['another phrase', 3],
          ]),
        ],
      ]),
    });
    const thinner = playApp({
      terms: new Map([['2026-08', new Map([['habit tracker', 4]])]]),
    });
    const without = playApp({ terms: new Map() });
    for (const copies of [
      [thinner, fuller],
      [fuller, thinner],
      [without, fuller],
      [fuller, without],
    ]) {
      const { pairs } = playPairs(copies);
      expect(pairs).toHaveLength(1);
      expect(pairs[0].measured).toBe(10);
    }
  });

  it('reads installs by country from the row that holds the most', () => {
    const full = playApp();
    const stale = playApp({
      installs: new Map([
        ['us', 5],
        ['de', 5],
      ]),
    });
    const empty = playApp({ installs: new Map() });
    for (const copies of [
      [stale, full],
      [full, stale],
      [empty, full],
      [full, empty],
    ]) {
      expect(playPairs(copies).pairs).toHaveLength(1);
    }
  });

  it('settles a tie between two rows by the installs they name', () => {
    const final = playApp();
    const early = playApp({
      terms: new Map([['2026-08', new Map([['habit tracker', 4]])]]),
    });
    for (const copies of [
      [early, final],
      [final, early],
    ]) {
      expect(playPairs(copies).pairs[0].measured).toBe(10);
    }
  });

  it('reads the better position when two rows disagree on a day', () => {
    const at = (position: number) =>
      playApp({
        keywords: [{ term: 'habit tracker', markets: [market(40, position)] }],
      });
    for (const copies of [
      [at(1), at(5)],
      [at(5), at(1)],
    ]) {
      expect(playPairs(copies).pairs[0].high).toBeCloseTo(AUGUST_AT_FIRST, 9);
    }
  });

  it('adds the unnamed terms of every app', () => {
    const unnamed = playApp({
      terms: new Map([['2026-08', new Map([['another phrase', 25]])]]),
    });
    expect(
      playPairs([unnamed, { ...unnamed, storeAppId: 'b' }]).underThreshold,
    ).toBe(2);
  });
});

const SMALL = { low: 10, high: 100 };
const LARGE = { low: 30, high: 300 };
const middle = ({ low, high }: { low: number; high: number }) =>
  Math.sqrt(low * high);

const pairsFrom = (
  count: number,
  apps: number,
  measuredOf: (range: typeof SMALL, index: number) => number,
): PlayPair[] =>
  Array.from({ length: count }, (_, index) => {
    const range = index % 2 ? LARGE : SMALL;
    return {
      storeAppId: `app-${index % apps}`,
      ...range,
      measured: measuredOf(range, index),
    };
  });

const judged = (pairs: PlayPair[], underThreshold = 0) =>
  judgePlay({ pairs, underThreshold, namedUnestimated: 0 });

describe('judgePlay', () => {
  it('passes pairs measured at the middle of their range', () => {
    const verdict = judged(pairsFrom(50, 5, middle), 4);
    expect(verdict).toMatchObject({
      status: 'passed',
      pairs: 50,
      apps: 5,
      underThreshold: 4,
      insideShare: 1,
    });
    expect(verdict.medianRatio).toBeCloseTo(1, 9);
    expect(verdict.rankCorrelation).toBeCloseTo(1, 9);
  });

  it('passes with the median exactly on either bound', () => {
    expect(
      judged(
        pairsFrom(50, 5, (range) => middle(range) * 0.5),
        0,
      ),
    ).toMatchObject({ status: 'passed', medianRatio: 0.5 });
    expect(
      judged(
        pairsFrom(50, 5, (range) => middle(range) * 2),
        0,
      ),
    ).toMatchObject({ status: 'passed', medianRatio: 2 });
  });

  it('passes with exactly the stated share inside the range', () => {
    const verdict = judged(
      pairsFrom(50, 5, (range, index) =>
        range === LARGE && index < 30 ? range.high * 2 : middle(range),
      ),
      0,
    );
    expect(verdict).toMatchObject({ status: 'passed', insideShare: 0.7 });
  });

  it('carries the counts of what was left out', () => {
    expect(
      judgePlay({
        pairs: pairsFrom(50, 5, middle),
        underThreshold: 4,
        namedUnestimated: 2,
      }),
    ).toMatchObject({
      status: 'passed',
      underThreshold: 4,
      namedUnestimated: 2,
    });
  });

  it('does not judge too few pairs or too few apps', () => {
    expect(judged(pairsFrom(49, 5, middle), 0).status).toBe('notChecked');
    expect(judged(pairsFrom(50, 4, middle), 0).status).toBe('notChecked');
  });

  it('does not judge too little data that would have failed', () => {
    expect(
      judged(
        pairsFrom(49, 5, (range) => middle(range) * 20),
        0,
      ).status,
    ).toBe('notChecked');
  });

  it('fails when the measured installs fall outside the range', () => {
    const verdict = judged(
      pairsFrom(50, 5, (range) => middle(range) * 20),
      0,
    );
    expect(verdict.status).toBe('failed');
    expect(verdict.insideShare).toBe(0);
  });

  it('fails when the middle of the range is far too high', () => {
    const verdict = judged(
      pairsFrom(50, 5, (range) => middle(range) * 0.4),
      0,
    );
    expect(verdict.status).toBe('failed');
    expect(verdict.insideShare).toBe(1);
    expect(verdict.medianRatio).toBeCloseTo(0.4, 9);
    expect(verdict.rankCorrelation).toBeCloseTo(1, 9);
  });

  it('fails when bigger estimates go with fewer installs', () => {
    const verdict = judged(
      pairsFrom(50, 5, (range) => (range === SMALL ? 60 : 50)),
      0,
    );
    expect(verdict.status).toBe('failed');
    expect(verdict.insideShare).toBe(1);
    expect(verdict.medianRatio).toBeGreaterThan(0.5);
    expect(verdict.medianRatio).toBeLessThan(2);
    expect(verdict.rankCorrelation).toBeCloseTo(-1, 9);
  });

  it('answers for no pairs', () => {
    expect(judged([], 0)).toEqual({
      status: 'notChecked',
      pairs: 0,
      apps: 0,
      underThreshold: 0,
      namedUnestimated: 0,
      insideShare: null,
      medianRatio: null,
      rankCorrelation: null,
    });
  });
});

const searchRows = (country: string, count = 31, gets = 10) =>
  days('2026-08', count).map((date) => ({ date, country, gets }));

const tracked = (term: string, ...markets: CheckedMarket[]) => ({
  term,
  markets,
});

const appStoreApp = (overrides: Partial<AppStoreApp> = {}): AppStoreApp => ({
  storeAppId: 'a',
  reportedDays: days('2026-08', 31),
  rows: searchRows('us'),
  keywords: [tracked('habit tracker', market(40, 1))],
  ...overrides,
});

describe('appStoreMonths', () => {
  it('bounds a month by the search downloads the store reported', () => {
    const months = appStoreMonths([appStoreApp()], ['2026-08']);
    expect(months).toHaveLength(1);
    expect(months[0].storeAppId).toBe('a');
    expect(months[0].measured).toBe(310);
    expect(months[0].low).toBeCloseTo(AUGUST_AT_FIRST / 10, 9);
  });

  it('adds the keywords of a storefront', () => {
    const [month] = appStoreMonths(
      [
        appStoreApp({
          keywords: [
            tracked('habit tracker', market(40, 1)),
            tracked('mood journal', market(40, 1)),
          ],
        }),
      ],
      ['2026-08'],
    );
    expect(month.low).toBeCloseTo((AUGUST_AT_FIRST / 10) * 2, 9);
    expect(month.measured).toBe(310);
  });

  it('counts only the storefronts it estimated', () => {
    const [month] = appStoreMonths(
      [
        appStoreApp({
          rows: [...searchRows('us'), ...searchRows('de', 31, 99)],
        }),
      ],
      ['2026-08'],
    );
    expect(month.measured).toBe(310);
  });

  it('leaves out a keyword in a market without a factor', () => {
    const [month] = appStoreMonths(
      [
        appStoreApp({
          rows: [...searchRows('us'), ...searchRows('de', 31, 99)],
          keywords: [
            tracked('habit tracker', market(40, 1), market(40, 1, 'de')),
          ],
        }),
      ],
      ['2026-08'],
    );
    expect(month.low).toBeCloseTo(AUGUST_AT_FIRST / 10, 9);
    expect(month.measured).toBe(310);
  });

  it('skips a month with too few reported days', () => {
    expect(
      appStoreMonths(
        [appStoreApp({ reportedDays: days('2026-08', 27) })],
        ['2026-08'],
      ),
    ).toEqual([]);
  });

  it('judges a month reported in full with search downloads on few days', () => {
    const months = appStoreMonths(
      [appStoreApp({ rows: searchRows('us', 20) })],
      ['2026-08'],
    );
    expect(months).toHaveLength(1);
    expect(months[0].measured).toBe(200);
  });

  it('reads a reported month without a search download as none', () => {
    const months = appStoreMonths([appStoreApp({ rows: [] })], ['2026-08']);
    expect(months).toHaveLength(1);
    expect(months[0].measured).toBe(0);
    expect(judgeAppStore(months).over).toBe(1);
  });

  it('counts a day reported for several sources once', () => {
    const twice = [...days('2026-08', 14), ...days('2026-08', 14)];
    expect(
      appStoreMonths([appStoreApp({ reportedDays: twice })], ['2026-08']),
    ).toEqual([]);
  });

  it('skips a month in which nothing ranked', () => {
    expect(
      appStoreMonths(
        [
          appStoreApp({
            keywords: [tracked('habit tracker', market(40, null))],
          }),
        ],
        ['2026-08'],
      ),
    ).toEqual([]);
  });

  it('skips a month the store reported nothing for', () => {
    expect(appStoreMonths([appStoreApp()], ['2026-09'])).toEqual([]);
  });

  it('adds the keywords two rows of one app track', () => {
    const months = appStoreMonths(
      [
        appStoreApp(),
        appStoreApp({
          keywords: [tracked('mood journal', market(40, 1))],
        }),
      ],
      ['2026-08'],
    );
    expect(months).toHaveLength(1);
    expect(months[0].low).toBeCloseTo((AUGUST_AT_FIRST / 10) * 2, 9);
    expect(months[0].measured).toBe(310);
  });

  it('counts a keyword two rows of one app share once', () => {
    const months = appStoreMonths([appStoreApp(), appStoreApp()], ['2026-08']);
    expect(months).toHaveLength(1);
    expect(months[0].low).toBeCloseTo(AUGUST_AT_FIRST / 10, 9);
  });

  it('reads each month from the row the store reported most days for', () => {
    const full = appStoreApp();
    const stale = appStoreApp({
      reportedDays: days('2026-08', 10),
      rows: searchRows('us', 10),
    });
    const empty = appStoreApp({ reportedDays: [], rows: [] });
    for (const copies of [
      [stale, full],
      [full, stale],
      [empty, full],
      [full, empty],
    ]) {
      const months = appStoreMonths(copies, ['2026-08']);
      expect(months).toHaveLength(1);
      expect(months[0].measured).toBe(310);
    }
  });

  it('settles a tie in reported days by the search downloads', () => {
    const final = appStoreApp();
    const early = appStoreApp({ rows: searchRows('us', 31, 4) });
    for (const copies of [
      [early, final],
      [final, early],
    ]) {
      expect(appStoreMonths(copies, ['2026-08'])[0].measured).toBe(310);
    }
  });

  it('keeps two apps apart', () => {
    expect(
      appStoreMonths(
        [appStoreApp(), appStoreApp({ storeAppId: 'b' })],
        ['2026-08'],
      ).map(({ storeAppId }) => storeAppId),
    ).toEqual(['a', 'b']);
  });
});

const appMonths = (
  count: number,
  apps: number,
  measured = 100,
): AppStoreMonth[] =>
  Array.from({ length: count }, (_, index) => ({
    storeAppId: `app-${index % apps}`,
    low: 20,
    measured,
  }));

describe('judgeAppStore', () => {
  it('bounds a store whose low ends stay under the reported downloads', () => {
    expect(judgeAppStore(appMonths(6, 3))).toEqual({
      status: 'bounded',
      apps: 3,
      appMonths: 6,
      over: 0,
      highestShare: 0.2,
    });
  });

  it('counts a month that matches the reported downloads as under', () => {
    expect(judgeAppStore(appMonths(6, 3, 20)).status).toBe('bounded');
  });

  it('fails on one month over', () => {
    const verdict = judgeAppStore([
      ...appMonths(5, 3),
      { storeAppId: 'app-0', low: 20, measured: 19 },
    ]);
    expect(verdict.status).toBe('failed');
    expect(verdict.over).toBe(1);
  });

  it('does not judge too few months or too few apps', () => {
    expect(judgeAppStore(appMonths(5, 3)).status).toBe('notChecked');
    expect(judgeAppStore(appMonths(6, 2)).status).toBe('notChecked');
  });

  it('answers for no months', () => {
    expect(judgeAppStore([])).toEqual({
      status: 'notChecked',
      apps: 0,
      appMonths: 0,
      over: 0,
      highestShare: null,
    });
  });
});
