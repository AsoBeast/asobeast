import {
  KeywordCoverageRow,
  KeywordPushToTop10Evidence,
  MetadataField,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { SerpSnapshotDay } from '../../rankings/serp-movers';
import type { ActionContextApp, ActionRankingDay } from '../action-context';
import { actionFingerprint } from '../action-fingerprint';
import { NO_TERMS, scoreImpact } from '../action-impact';
import { FIELD_TAKEN_BLOCK } from '../placement-plan';
import type { ActionMarketMetadata } from '../action-market-metadata';
import {
  detectKeywordPushToTop10,
  keywordPushToTop10Detector,
  PUSH_MAX_PER_APP,
  PUSH_WINDOW_DAYS,
} from './keyword-push-to-top10';
import {
  actionContext,
  contextApp,
  marketEntry,
  PlacedEverywhere,
  placement,
  placementsFor,
  trackedKeyword,
} from './rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const day = (offset: number): string =>
  new Date(NOW.getTime() - offset * 86_400_000).toISOString().slice(0, 10);

const lastWeek = (positions: Array<number | null>): ActionRankingDay[] =>
  positions.map((position, index) => ({
    date: day(positions.length - 1 - index),
    position,
  }));

const keyword = (
  overrides: Partial<TrackedKeywordItem> = {},
): TrackedKeywordItem =>
  trackedKeyword({
    text: 'habit tracker',
    latestPosition: 12,
    volume: 60,
    relevance: 80,
    opportunity: 44,
    ...overrides,
  });

const coverage = (
  keywordId: string,
  covered: MetadataField[],
  fields: MetadataField[] = ['title', 'subtitle', 'keywordField'],
): KeywordCoverageRow => ({
  keywordId,
  text: 'habit tracker',
  bucket: null,
  uncovered: covered.length === 0,
  fields: fields.map((field) => ({ field, covered: covered.includes(field) })),
});

const IN_BAND = [22, 14, 13, 12, 12, 12, 12];

const app = (overrides: Partial<ActionContextApp> = {}): ActionContextApp =>
  contextApp({
    trackedKeywords: [keyword()],
    coverage: [coverage('kw_1', ['keywordField'])],
    rankingDaysByKeyword: new Map([['kw_1', lastWeek(IN_BAND)]]),
    volatilityByKeyword: new Map([['kw_1', 12]]),
    ...overrides,
  });

const detect = (apps: ActionContextApp[]) =>
  detectKeywordPushToTop10(actionContext(apps), NOW);

const live = (apps: ActionContextApp[]) =>
  detect(apps).filter((detection) => !detection.withheld);

describe('keyword.push_to_top10', () => {
  it('leaves out a keyword whose words sit across the title and subtitle', () => {
    expect(
      detect([
        app({
          coverage: [
            { ...coverage('kw_1', ['keywordField']), strongSplit: true },
          ],
        }),
      ]),
    ).toEqual([]);
    expect(detect([app()])).toHaveLength(1);
  });

  it.each([
    ['four checked days', [12, 12, 12, 12]],
    ['no checked day at all', []],
  ])('holds a keyword it cannot judge with %s in the window', (_name, days) => {
    const [detection] = detect([
      app({ rankingDaysByKeyword: new Map([['kw_1', lastWeek(days)]]) }),
    ]);

    expect(detection.withheld).toBe(true);
    expect(detection.terms).toEqual(NO_TERMS);
    expect(detection.evidence).toMatchObject({
      bestPosition: 12,
      daysInBand: days.length,
    });
  });

  it('drops a keyword that spent too few of its checked days in the band', () => {
    expect(
      detect([
        app({
          rankingDaysByKeyword: new Map([
            ['kw_1', lastWeek([22, 21, 25, 12, 12])],
          ]),
        }),
      ]),
    ).toEqual([]);
  });

  it('registers for its rule', () => {
    expect(keywordPushToTop10Detector.rule).toBe('keyword.push_to_top10');
  });

  it('fires on a keyword held just outside the top 10 by a weak field', () => {
    const [detection] = detect([app()]);

    expect(detection).toMatchObject({
      rule: 'keyword.push_to_top10',
      appId: 'app_1',
      store: 'APP_STORE',
      country: 'us',
      keywordId: 'kw_1',
      discriminator: null,
    });
    expect(detection.withheld).toBeUndefined();
    expect(detection.evidence).toEqual<KeywordPushToTop10Evidence>({
      rule: 'keyword.push_to_top10',
      latestPosition: 12,
      bestPosition: 12,
      daysInBand: 6,
      windowDays: PUSH_WINDOW_DAYS,
      volume: 60,
      relevance: 80,
      opportunity: 44,
      coveredFields: ['keywordField'],
      strongFields: ['title', 'subtitle'],
      placements: [
        {
          field: 'title',
          words: 'budget planner',
          needs: 15,
          free: 100,
          room: true,
        },
      ],
    });
    expect(scoreImpact(detection.rule, detection.terms)).toEqual({
      impact: 76,
      priority: 'high',
    });
  });

  it.each([10, 21])('stays silent at position %i', (position) => {
    expect(
      detect([
        app({
          trackedKeywords: [keyword({ latestPosition: position })],
          rankingDaysByKeyword: new Map([
            ['kw_1', lastWeek([14, 13, 12, 12, 12, 12, position])],
          ]),
        }),
      ]),
    ).toEqual([]);
  });

  it('counts no more days in the band than the window holds', () => {
    const [detection] = detect([
      app({
        rankingDaysByKeyword: new Map([
          ['kw_1', lastWeek([12, 12, 12, 12, 12, 12, 12, 12])],
        ]),
      }),
    ]);

    expect(detection.evidence).toMatchObject({ daysInBand: 7, windowDays: 7 });
    expect(detection.terms.confidence).toBe(1);
  });

  it('stays silent with only four days in the band', () => {
    expect(
      detect([
        app({
          rankingDaysByKeyword: new Map([
            ['kw_1', lastWeek([30, 25, 24, 12, 12, 12, 12])],
          ]),
        }),
      ]),
    ).toEqual([]);
  });

  it('stays silent while the keyword is falling', () => {
    expect(
      detect([
        app({
          trackedKeywords: [keyword({ latestPosition: 18 })],
          rankingDaysByKeyword: new Map([
            ['kw_1', lastWeek([12, 12, 14, 16, 18, 18, 18])],
          ]),
        }),
      ]),
    ).toEqual([]);
  });

  const firesOn = (positions: number[]): boolean =>
    live([
      app({
        trackedKeywords: [keyword({ latestPosition: positions.at(-1) })],
        rankingDaysByKeyword: new Map([['kw_1', lastWeek(positions)]]),
      }),
    ]).length === 1;

  it('keeps firing through a daily wobble that ends a place below the first day', () => {
    expect(firesOn([16, 18, 17, 17, 18, 18, 17])).toBe(true);
  });

  it('keeps firing while the trend slips by less than two places', () => {
    expect(firesOn([14, 14, 14, 15, 15, 15, 15])).toBe(true);
    expect(firesOn([13, 13, 13, 14, 15, 15, 15])).toBe(false);
  });

  it('stays silent once a strong field covers the keyword', () => {
    expect(
      detect([app({ coverage: [coverage('kw_1', ['subtitle'])] })]),
    ).toEqual([]);
    expect(
      detect([
        app({
          store: 'GOOGLE_PLAY',
          coverage: [
            coverage(
              'kw_1',
              ['shortDescription'],
              ['title', 'shortDescription', 'description'],
            ),
          ],
        }),
      ]),
    ).toEqual([]);
  });

  it('stays silent for a keyword whose words are split across the fields', () => {
    expect(
      detect([
        app({
          coverage: [
            { ...coverage('kw_1', []), uncovered: false, wordsSplit: true },
          ],
        }),
      ]),
    ).toEqual([]);
  });

  it('stays silent for a keyword no field covers while a subtitle was not read', () => {
    expect(
      detect([
        app({ coverage: [{ ...coverage('kw_1', []), uncovered: false }] }),
      ]),
    ).toEqual([]);
  });

  it('stays silent for a keyword in a weak field while a strong field was not read', () => {
    const unreadSubtitle = coverage('kw_1', ['keywordField']);
    expect(
      detect([
        app({
          coverage: [
            {
              ...unreadSubtitle,
              fields: unreadSubtitle.fields.map((field) =>
                field.field === 'subtitle' ? { ...field, unread: true } : field,
              ),
            },
          ],
        }),
      ]),
    ).toEqual([]);
  });

  it('asks a Play app to use its title or short description', () => {
    const [detection] = detect([
      app({
        store: 'GOOGLE_PLAY',
        coverage: [
          coverage(
            'kw_1',
            ['description'],
            ['title', 'shortDescription', 'description'],
          ),
        ],
      }),
    ]);

    expect(detection.evidence).toMatchObject({
      coveredFields: ['description'],
      strongFields: ['title', 'shortDescription'],
    });
  });

  it('withholds a keyword whose results are volatile', () => {
    const detections = detect([
      app({ volatilityByKeyword: new Map([['kw_1', 60]]) }),
    ]);

    expect(detections).toHaveLength(1);
    expect(detections[0].withheld).toBe(true);
  });

  it('push keeps holding a volatile keyword, now with heldBy', () => {
    const [detection] = detect([
      app({ volatilityByKeyword: new Map([['kw_1', 60]]) }),
    ]);

    expect(detection.withheld).toBe(true);
    expect(detection.evidence).toMatchObject({ heldBy: 'serp.hold_volatile' });
  });

  describe('a search two new apps entered', () => {
    const snapshot = (offset: number, ids: string[]): SerpSnapshotDay => ({
      date: day(offset),
      entries: ids.map((storeAppId, index) => ({
        storeAppId,
        position: index + 1,
        title: `Habit ${storeAppId}`,
      })),
    });
    const settled = ['x1', 'x2', 'x3'];
    const invaded = ['new1', 'new2', 'x1'];
    const pushWith = (positions: number[]) =>
      detect([
        app({
          rankingDaysByKeyword: new Map([['kw_1', lastWeek(positions)]]),
          serpDaysByKeyword: new Map([
            [
              'kw_1',
              [
                snapshot(4, settled),
                snapshot(3, settled),
                snapshot(2, settled),
                snapshot(1, invaded),
              ],
            ],
          ]),
        }),
      ]);

    it('withholds a keyword the defend rule already covers', () => {
      const detections = pushWith([10, 12, 12, 10, 12, 12, 12]);

      expect(detections).toHaveLength(1);
      expect(detections[0].withheld).toBe(true);
    });

    it('pushes a keyword that never held the top ten', () => {
      const detections = pushWith(IN_BAND);

      expect(detections).toHaveLength(1);
      expect(detections[0].withheld).toBeUndefined();
    });
  });

  it('still pushes a keyword whose defend advice waits for more days', () => {
    const detections = detect([
      app({
        serpDaysByKeyword: new Map([
          [
            'kw_1',
            [
              { date: day(2), entries: [] },
              { date: day(1), entries: [] },
            ],
          ],
        ]),
      }),
    ]);

    expect(detections).toHaveLength(1);
    expect(detections[0].withheld).toBeUndefined();
  });

  it('keeps the five strongest keywords and withholds the rest', () => {
    const ids = Array.from(
      { length: PUSH_MAX_PER_APP + 2 },
      (_, index) => `kw_${index}`,
    );
    const detections = detect([
      app({
        trackedKeywords: ids.map((keywordId, index) =>
          keyword({ keywordId, volume: 90 - index * 5 }),
        ),
        coverage: ids.map((keywordId) => coverage(keywordId, ['keywordField'])),
        rankingDaysByKeyword: new Map(ids.map((id) => [id, lastWeek(IN_BAND)])),
      }),
    ]);

    expect(
      detections
        .filter((detection) => !detection.withheld)
        .map((d) => d.keywordId),
    ).toEqual(ids.slice(0, PUSH_MAX_PER_APP));
    expect(
      detections
        .filter((detection) => detection.withheld)
        .map((d) => d.keywordId),
    ).toEqual(ids.slice(PUSH_MAX_PER_APP));
  });

  it('keeps an open push in its slot when a stronger candidate appears', () => {
    const ids = Array.from(
      { length: PUSH_MAX_PER_APP + 1 },
      (_, index) => `kw_${index}`,
    );
    const crowded = (held: ReadonlySet<string>) =>
      app({
        trackedKeywords: ids.map((keywordId, index) =>
          keyword({ keywordId, volume: 90 - index * 5 }),
        ),
        coverage: ids.map((keywordId) => coverage(keywordId, ['keywordField'])),
        rankingDaysByKeyword: new Map(ids.map((id) => [id, lastWeek(IN_BAND)])),
        heldCappedFingerprints: held,
      });
    const weakest = detect([crowded(new Set())]).find(
      (detection) => detection.keywordId === ids[PUSH_MAX_PER_APP],
    );
    if (!weakest) throw new Error('the weakest keyword qualifies');

    const detections = detect([crowded(new Set([actionFingerprint(weakest)]))]);

    expect(
      detections.filter((d) => !d.withheld).map((d) => d.keywordId),
    ).toEqual([ids[PUSH_MAX_PER_APP], ...ids.slice(0, PUSH_MAX_PER_APP - 1)]);
    expect(
      detections.filter((d) => d.withheld).map((d) => d.keywordId),
    ).toEqual([ids[PUSH_MAX_PER_APP - 1]]);
  });

  it('keeps the slot of an open push an unread subtitle holds', () => {
    const ids = Array.from(
      { length: PUSH_MAX_PER_APP },
      (_, index) => `kw_gb_${index}`,
    );
    const crowded = (held: ReadonlySet<string>) =>
      app({
        trackedKeywords: [
          keyword({ keywordId: 'kw_held' }),
          ...ids.map((keywordId, index) =>
            keyword({ keywordId, country: 'gb', volume: 90 - index * 5 }),
          ),
        ],
        coverage: [
          {
            ...coverage('kw_held', ['keywordField']),
            fields: [
              { field: 'title', covered: false },
              { field: 'subtitle', covered: false, unread: true },
              { field: 'keywordField', covered: true },
            ],
          },
        ],
        subtitleUnread: true,
        marketMetadata: [
          marketEntry('gb', {
            coverage: ids.map((keywordId) =>
              coverage(keywordId, ['keywordField']),
            ),
          }),
        ],
        rankingDaysByKeyword: new Map(
          ['kw_held', ...ids].map((id) => [id, lastWeek(IN_BAND)]),
        ),
        heldCappedFingerprints: held,
      });
    const heldPush = actionFingerprint({
      rule: 'keyword.push_to_top10',
      appId: 'app_1',
      store: 'APP_STORE',
      country: 'us',
      keywordId: 'kw_held',
      discriminator: null,
    });

    expect(live([crowded(new Set())])).toHaveLength(PUSH_MAX_PER_APP);
    expect(
      live([crowded(new Set([heldPush]))]).map((d) => d.keywordId),
    ).toEqual(ids.slice(0, PUSH_MAX_PER_APP - 1));
  });

  it('frees the slot of an unread push in a market the store no longer lists', () => {
    const ids = Array.from(
      { length: PUSH_MAX_PER_APP },
      (_, index) => `kw_${index}`,
    );
    const unreadGb = {
      ...coverage('kw_gb', ['keywordField']),
      fields: [
        { field: 'title' as const, covered: false },
        { field: 'subtitle' as const, covered: false, unread: true },
        { field: 'keywordField' as const, covered: true },
      ],
    };
    const heldPush = actionFingerprint({
      rule: 'keyword.push_to_top10',
      appId: 'app_1',
      store: 'APP_STORE',
      country: 'gb',
      keywordId: 'kw_gb',
      discriminator: null,
    });

    const detections = live([
      app({
        trackedKeywords: [
          keyword({ keywordId: 'kw_gb', country: 'gb' }),
          ...ids.map((keywordId, index) =>
            keyword({ keywordId, volume: 90 - index * 5 }),
          ),
        ],
        coverage: ids.map((keywordId) => coverage(keywordId, ['keywordField'])),
        marketMetadata: [
          marketEntry('gb', { coverage: [unreadGb], subtitleUnread: true }),
        ],
        unlistedMarkets: new Set(['gb']),
        rankingDaysByKeyword: new Map(
          ['kw_gb', ...ids].map((id) => [id, lastWeek(IN_BAND)]),
        ),
        heldCappedFingerprints: new Set([heldPush]),
      }),
    ]);

    expect(detections.map((d) => d.keywordId)).toEqual(ids);
  });

  it('never pushes a competitor brand into a stronger field', () => {
    expect(
      detect([
        app({
          trackedKeywords: [keyword({ keywordClass: 'competitorBrand' })],
        }),
      ]),
    ).toEqual([]);
  });

  it('never pushes a competitor brand on Google Play', () => {
    expect(
      detect([
        app({
          store: 'GOOGLE_PLAY',
          trackedKeywords: [keyword({ keywordClass: 'competitorBrand' })],
          coverage: [
            coverage(
              'kw_1',
              ['description'],
              ['title', 'shortDescription', 'description'],
            ),
          ],
        }),
      ]),
    ).toEqual([]);
  });

  it('asks whether a possible brand is another app before it pushes it', () => {
    const [action] = detect([
      app({ trackedKeywords: [keyword({ possibleBrand: true })] }),
    ]);

    expect(action.withheld).toBeUndefined();
    expect(action.evidence).toMatchObject({
      blockedBy: ['possible-brand'],
    });
    expect(action.evidence).not.toHaveProperty('placements');
  });

  it('still pushes the app own brand', () => {
    expect(
      live([app({ trackedKeywords: [keyword({ keywordClass: 'ownBrand' })] })]),
    ).toHaveLength(1);
  });

  it('gives a brand no slot of the five', () => {
    const ids = Array.from(
      { length: PUSH_MAX_PER_APP + 1 },
      (_, index) => `kw_${index}`,
    );
    const [brand] = ids;
    const detections = detect([
      app({
        trackedKeywords: ids.map((keywordId, index) =>
          keyword({
            keywordId,
            volume: 90 - index * 5,
            keywordClass: keywordId === brand ? 'competitorBrand' : 'generic',
          }),
        ),
        coverage: ids.map((keywordId) => coverage(keywordId, ['keywordField'])),
        rankingDaysByKeyword: new Map(ids.map((id) => [id, lastWeek(IN_BAND)])),
      }),
    ]);

    expect(
      detections
        .filter((detection) => !detection.withheld)
        .map((d) => d.keywordId),
    ).toEqual(ids.slice(1));
    expect(detections.map((d) => d.keywordId)).not.toContain(brand);
  });

  it('never considers an outdated score', () => {
    expect(
      live([app({ trackedKeywords: [keyword({ scoreOutdated: true })] })]),
    ).toEqual([]);
  });
});

describe('where it moves the keyword', () => {
  const evidenceOf = (detection: { evidence: unknown }) =>
    detection.evidence as KeywordPushToTop10Evidence;

  it('advises the clean strong placement it reserves', () => {
    const [detection] = detect([
      app({
        placements: placementsFor('kw_1', [
          placement('title', { room: false, after: null }),
          placement('subtitle', { words: 'tracker' }),
          placement('keywordField'),
        ]),
      }),
    ]);

    expect(detection.withheld).toBeUndefined();
    expect(
      evidenceOf(detection).placements?.map(({ field, words, room }) => [
        field,
        words,
        room,
      ]),
    ).toEqual([['subtitle', 'tracker', true]]);
  });

  it('holds a keyword with no clean strong field', () => {
    const blocked = app({
      placements: placementsFor('kw_1', [
        placement('title', { blockedBy: ['not-covered'] }),
        placement('subtitle', { blockedBy: ['repeats-title-word'] }),
      ]),
    });
    const [fresh] = detect([blocked]);
    const [kept] = detect([
      {
        ...blocked,
        heldCappedFingerprints: new Set([actionFingerprint(fresh)]),
      },
    ]);

    for (const detection of [fresh, kept]) {
      expect(detection.withheld).toBe(true);
      expect(evidenceOf(detection).blockedBy).toEqual([
        'not-covered',
        'repeats-title-word',
      ]);
      expect(evidenceOf(detection)).not.toHaveProperty('placements');
    }
  });

  it('a held keyword still keeps its slot under the cap', () => {
    const ids = Array.from(
      { length: PUSH_MAX_PER_APP + 1 },
      (_, index) => `kw_${index}`,
    );
    const crowded = (held: ReadonlySet<string>, blocked: boolean) =>
      app({
        trackedKeywords: ids.map((keywordId, index) =>
          keyword({ keywordId, volume: 90 - index * 5 }),
        ),
        coverage: ids.map((keywordId) => coverage(keywordId, ['keywordField'])),
        rankingDaysByKeyword: new Map(ids.map((id) => [id, lastWeek(IN_BAND)])),
        heldCappedFingerprints: held,
        placements: new PlacedEverywhere(
          blocked
            ? ids
                .slice(0, PUSH_MAX_PER_APP)
                .map((id) => [
                  id,
                  [placement('title', { blockedBy: ['policy-term'] })],
                ])
            : [],
        ),
      });
    const open = new Set(
      detect([crowded(new Set(), false)])
        .filter((detection) => !detection.withheld)
        .map(actionFingerprint),
    );

    const detections = detect([crowded(open, true)]);

    expect(detections.filter((detection) => !detection.withheld)).toEqual([]);
  });

  it('moves a keyword only into the room an uncovered keyword left', () => {
    const subtitleOnly = [placement('subtitle', { needs: 15, free: 20 })];
    const [detection] = detect([
      app({
        trackedKeywords: [
          keyword(),
          keyword({
            keywordId: 'kw_new',
            text: 'focus timer',
            latestPosition: null,
            volume: 80,
            relevance: 90,
            opportunity: 90,
          }),
        ],
        coverage: [coverage('kw_1', ['keywordField']), coverage('kw_new', [])],
        placements: new PlacedEverywhere([
          ['kw_1', subtitleOnly],
          [
            'kw_new',
            [
              placement('subtitle', {
                words: 'focus timer',
                needs: 15,
                free: 20,
              }),
            ],
          ],
        ]),
      }),
    ]);

    expect(detection.withheld).toBe(true);
    expect(evidenceOf(detection).blockedBy).toEqual([FIELD_TAKEN_BLOCK]);
  });

  it("starts a market's push from the plan its localization's add advice left", () => {
    const subtitle = (words: string) => [
      placement('subtitle', { words, after: words, needs: 15, free: 20 }),
    ];
    const [detection] = detect([
      app({
        trackedKeywords: [
          keyword({ keywordId: 'kw_at', country: 'at' }),
          keyword({
            keywordId: 'kw_de',
            country: 'de',
            text: 'focus timer',
            latestPosition: null,
            volume: 80,
            relevance: 90,
            opportunity: 90,
          }),
        ],
        coverage: [],
        rankingDaysByKeyword: new Map([['kw_at', lastWeek(IN_BAND)]]),
        volatilityByKeyword: new Map([['kw_at', 12]]),
        marketMetadata: [
          marketEntry('at', {
            coverage: [coverage('kw_at', ['keywordField'])],
            placements: placementsFor('kw_at', subtitle('habit tracker')),
          }),
          marketEntry('de', {
            coverage: [coverage('kw_de', [])],
            placements: placementsFor('kw_de', subtitle('focus timer')),
          }),
        ],
      }),
    ]);

    expect(detection.country).toBe('at');
    expect(detection.withheld).toBe(true);
    expect(evidenceOf(detection).blockedBy).toEqual([FIELD_TAKEN_BLOCK]);
  });

  it('leaves a dismissed uncovered keyword no room or words to hold', () => {
    const subtitleOnly = [placement('subtitle', { needs: 15, free: 20 })];
    const uncovered = keyword({
      keywordId: 'kw_new',
      text: 'budget planner',
      latestPosition: null,
      volume: 80,
      relevance: 90,
      opportunity: 90,
    });
    const [detection] = detect([
      app({
        trackedKeywords: [keyword(), uncovered],
        coverage: [coverage('kw_1', ['keywordField']), coverage('kw_new', [])],
        placements: new PlacedEverywhere([
          ['kw_1', subtitleOnly],
          ['kw_new', subtitleOnly],
        ]),
        declinedKeywordFingerprints: new Set([
          actionFingerprint({
            rule: 'keyword.add_uncovered',
            appId: 'app_1',
            store: 'APP_STORE',
            country: 'us',
            keywordId: 'kw_new',
            discriminator: null,
          }),
        ]),
      }),
    ]);

    expect(detection.withheld).toBeUndefined();
    expect(evidenceOf(detection).placements).toEqual([
      expect.objectContaining({ field: 'subtitle', free: 20, room: true }),
    ]);
  });

  it('keeps the fingerprint', () => {
    const [detection] = detect([app()]);

    expect(actionFingerprint(detection)).toBe(
      actionFingerprint({
        rule: 'keyword.push_to_top10',
        appId: 'app_1',
        store: 'APP_STORE',
        country: 'us',
        keywordId: 'kw_1',
        discriminator: null,
      }),
    );
  });
});

describe('keyword.push_to_top10 in other markets', () => {
  const market = (
    country: string,
    rows: KeywordCoverageRow[],
  ): ActionMarketMetadata => marketEntry(country, { coverage: rows });

  it('pushes a market keyword the listing of its own market holds weakly', () => {
    const [detection] = live([
      app({
        trackedKeywords: [keyword({ keywordId: 'kw_de', country: 'de' })],
        coverage: [],
        marketMetadata: [market('de', [coverage('kw_de', ['keywordField'])])],
        rankingDaysByKeyword: new Map([['kw_de', lastWeek(IN_BAND)]]),
      }),
    ]);

    expect(detection).toMatchObject({
      rule: 'keyword.push_to_top10',
      country: 'de',
      keywordId: 'kw_de',
    });
    expect(detection.evidence).toMatchObject({
      coveredFields: ['keywordField'],
    });
  });

  it('stays silent once a strong field of the market listing covers it', () => {
    expect(
      detect([
        app({
          trackedKeywords: [keyword({ keywordId: 'kw_de', country: 'de' })],
          coverage: [coverage('kw_de', ['keywordField'])],
          marketMetadata: [market('de', [coverage('kw_de', ['title'])])],
          rankingDaysByKeyword: new Map([['kw_de', lastWeek(IN_BAND)]]),
        }),
      ]),
    ).toEqual([]);
  });

  it('opens nothing in a market whose listing is not captured', () => {
    expect(
      detect([
        app({
          trackedKeywords: [keyword({ keywordId: 'kw_de', country: 'de' })],
          coverage: [coverage('kw_de', ['keywordField'])],
          rankingDaysByKeyword: new Map([['kw_de', lastWeek(IN_BAND)]]),
        }),
      ]),
    ).toEqual([]);
  });

  it('never judges a home keyword by a market listing', () => {
    const detections = detect([
      app({
        marketMetadata: [market('de', [coverage('kw_1', ['keywordField'])])],
      }),
    ]);

    expect(detections.map((d) => d.country)).toEqual(['us']);
  });

  it('shares the five slots of the app across its markets', () => {
    const home = ['kw_0', 'kw_1', 'kw_2'];
    const german = ['kw_3', 'kw_4', 'kw_5'];
    const ids = [...home, ...german];
    const detections = detect([
      app({
        trackedKeywords: ids.map((keywordId, index) =>
          keyword({
            keywordId,
            country: german.includes(keywordId) ? 'de' : 'us',
            volume: 90 - index * 5,
          }),
        ),
        coverage: home.map((id) => coverage(id, ['keywordField'])),
        marketMetadata: [
          market(
            'de',
            german.map((id) => coverage(id, ['keywordField'])),
          ),
        ],
        rankingDaysByKeyword: new Map(ids.map((id) => [id, lastWeek(IN_BAND)])),
      }),
    ]);

    expect(
      detections.filter((d) => !d.withheld).map((d) => d.keywordId),
    ).toEqual(ids.slice(0, PUSH_MAX_PER_APP));
    expect(
      detections.filter((d) => d.withheld).map((d) => [d.keywordId, d.country]),
    ).toEqual([['kw_5', 'de']]);
  });

  it('gives no slot to a market the store no longer lists', () => {
    const german = ['kw_0', 'kw_1', 'kw_2'];
    const home = ['kw_3', 'kw_4', 'kw_5'];
    const ids = [...german, ...home];
    const detections = detect([
      app({
        unlistedMarkets: new Set(['de']),
        trackedKeywords: ids.map((keywordId, index) =>
          keyword({
            keywordId,
            country: german.includes(keywordId) ? 'de' : 'us',
            volume: 90 - index * 5,
          }),
        ),
        coverage: home.map((id) => coverage(id, ['keywordField'])),
        marketMetadata: [
          market(
            'de',
            german.map((id) => coverage(id, ['keywordField'])),
          ),
        ],
        rankingDaysByKeyword: new Map(ids.map((id) => [id, lastWeek(IN_BAND)])),
      }),
    ]);

    expect(
      detections.filter((d) => !d.withheld).map((d) => d.keywordId),
    ).toEqual(home);
  });

  it('keeps the slot of an action already open in a market the store no longer lists', () => {
    const home = ['kw_1', 'kw_2', 'kw_3', 'kw_4', 'kw_5'];
    const ids = ['kw_0', ...home];
    const detections = detect([
      app({
        unlistedMarkets: new Set(['de']),
        heldCappedFingerprints: new Set([
          actionFingerprint({
            rule: 'keyword.push_to_top10',
            appId: 'app_1',
            store: 'APP_STORE',
            country: 'de',
            keywordId: 'kw_0',
            discriminator: null,
          }),
        ]),
        trackedKeywords: ids.map((keywordId, index) =>
          keyword({
            keywordId,
            country: keywordId === 'kw_0' ? 'de' : 'us',
            volume: 90 - index * 5,
          }),
        ),
        coverage: home.map((id) => coverage(id, ['keywordField'])),
        marketMetadata: [market('de', [coverage('kw_0', ['keywordField'])])],
        rankingDaysByKeyword: new Map(ids.map((id) => [id, lastWeek(IN_BAND)])),
      }),
    ]);

    expect(
      detections.filter((d) => !d.withheld).map((d) => d.keywordId),
    ).toEqual(home.slice(0, PUSH_MAX_PER_APP - 1));
  });
});

describe('accent siblings', () => {
  const marked = (overrides: Partial<TrackedKeywordItem> = {}) =>
    keyword({ keywordId: 'kw_1', text: 'türkiye', ...overrides });
  const plain = keyword({ keywordId: 'kw_2', text: 'turkiye' });
  const siblings = (
    representative: TrackedKeywordItem,
    days: ActionRankingDay[] = lastWeek(IN_BAND),
    overrides: Partial<ActionContextApp> = {},
  ) =>
    app({
      trackedKeywords: [plain, representative],
      coverage: [
        coverage('kw_1', ['keywordField']),
        coverage('kw_2', ['keywordField']),
      ],
      rankingDaysByKeyword: new Map([
        ['kw_1', days],
        ['kw_2', lastWeek(IN_BAND)],
      ]),
      volatilityByKeyword: new Map(),
      ...overrides,
    });
  const ids = (detections: { keywordId: string | null }[]) =>
    detections.map((detection) => detection.keywordId);

  it('pushes the marked spelling once', () => {
    expect(ids(live([siblings(marked())]))).toEqual(['kw_1']);
  });

  it('keeps the sibling push when the representative is out of the band', () => {
    expect(
      ids(live([siblings(marked({ latestPosition: 9 }), lastWeek([9]))])),
    ).toEqual(['kw_2']);
  });

  it('keeps the sibling push when the representative has too few days', () => {
    expect(
      ids(
        live([
          siblings(marked(), lastWeek([null, null, null, null, 12, 12, 12])),
        ]),
      ),
    ).toEqual(['kw_2']);
  });

  it('keeps the sibling push when the representative has barely been checked', () => {
    const detections = detect([siblings(marked(), lastWeek([12, 12]))]);

    expect(
      detections.map(({ keywordId, withheld }) => [
        keywordId,
        withheld === true,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ['kw_1', true],
        ['kw_2', false],
      ]),
    );
  });

  it('yields to a representative held for its placements', () => {
    const detections = detect([
      siblings(marked(), lastWeek(IN_BAND), {
        placements: new PlacedEverywhere([
          ['kw_1', [placement('title', { blockedBy: ['policy-term'] })]],
        ]),
      }),
    ]);
    expect(
      detections.map((detection) => [detection.keywordId, detection.withheld]),
    ).toEqual([['kw_1', true]]);
  });
});
