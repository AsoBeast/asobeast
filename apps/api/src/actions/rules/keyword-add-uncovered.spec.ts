import type { ActionCoverageRow } from '../../metadata/listing-audit-builder';
import {
  KeywordAddUncoveredEvidence,
  KeywordCoverageRow,
  MetadataFieldAudit,
  POSSIBLE_BRAND_BLOCK,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { OPPORTUNITY_HIGH } from '../../scoring/opportunity';
import {
  actionFingerprint,
  keywordActionFingerprint,
} from '../action-fingerprint';
import { PLANNED_WORDS_BLOCK } from '../placement-plan';
import { MOVE_UNRELEASED_BLOCK } from './placement-advice';
import {
  ActionContext,
  ActionContextApp,
  ActionRankingDay,
} from '../action-context';
import { ActionMarketMetadata } from '../action-market-metadata';
import { openPlan } from '../placement-plan';
import {
  detectKeywordAddUncovered,
  keywordAddUncoveredDetector,
  plannedUncovered,
  planKey,
  UNCOVERED_MIN_RELEVANCE,
  UNCOVERED_MIN_VOLUME,
  UNCOVERED_RANKS_WELL_MAX,
  UNCOVERED_WINDOW_DAYS,
} from './keyword-add-uncovered';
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

const checks = (positions: Array<number | null>): ActionRankingDay[] =>
  positions.map((position, index) => ({
    date: day(positions.length - 1 - index),
    position,
  }));

const keyword = (
  overrides: Partial<TrackedKeywordItem> = {},
): TrackedKeywordItem =>
  trackedKeyword({
    traffic: 6.2,
    difficulty: 4.1,
    volume: 62,
    relevance: 80,
    opportunity: 66.5,
    scoredAt: '2026-07-29',
    scoreProvenance: {
      source: 'APPLE_SUGGEST_SEARCH',
      formulaVersion: 'app-store-v1',
      capturedAt: '2026-07-29',
      confidence: 'HIGH',
    },
    ...overrides,
  });

const APPLE_FIELDS: MetadataFieldAudit[] = [
  {
    field: 'title',
    value: 'Budget',
    chars: 6,
    limit: 30,
    indexed: true,
    issues: [],
  },
  {
    field: 'subtitle',
    value: 'Plan',
    chars: 4,
    limit: 30,
    indexed: true,
    issues: [],
  },
  {
    field: 'keywordField',
    value: 'money,save',
    chars: 10,
    limit: 100,
    indexed: true,
    issues: [],
  },
  {
    field: 'description',
    value: 'Long copy',
    chars: 9,
    limit: 4000,
    indexed: false,
    issues: [],
  },
];

const PLAY_FIELDS: MetadataFieldAudit[] = [
  {
    field: 'title',
    value: 'Budget',
    chars: 6,
    limit: 30,
    indexed: true,
    issues: [],
  },
  {
    field: 'shortDescription',
    value: 'Plan money',
    chars: 10,
    limit: 80,
    indexed: true,
    issues: [],
  },
  {
    field: 'description',
    value: 'Long copy',
    chars: 9,
    limit: 4000,
    indexed: true,
    issues: [],
  },
];

const coverage = (
  covered: Record<string, boolean>,
  keywordId = 'kw_1',
): KeywordCoverageRow => {
  const fields = Object.entries(covered).map(([field, isCovered]) => ({
    field: field as KeywordCoverageRow['fields'][number]['field'],
    covered: isCovered,
  }));
  return {
    keywordId,
    text: 'budget planner',
    bucket: null,
    fields,
    uncovered: fields.every((field) => !field.covered),
  };
};

const APPLE_UNCOVERED = coverage({
  title: false,
  subtitle: false,
  keywordField: false,
});

const app = (overrides: Partial<ActionContextApp> = {}): ActionContextApp =>
  contextApp({
    storeAppId: '1000',
    trackedKeywords: [keyword()],
    coverage: [APPLE_UNCOVERED],
    metadataFields: APPLE_FIELDS,
    ...overrides,
  });

const context = (apps: ActionContextApp[]): ActionContext =>
  actionContext(apps);

const evidenceOf = (
  detections: ReturnType<typeof detectKeywordAddUncovered>,
): KeywordAddUncoveredEvidence =>
  detections[0].evidence as KeywordAddUncoveredEvidence;

describe('keyword.add_uncovered', () => {
  it('registers as a read-only detector for its rule', () => {
    expect(keywordAddUncoveredDetector.rule).toBe('keyword.add_uncovered');
  });

  it('returns nothing for an empty context', () => {
    expect(detectKeywordAddUncovered(context([]), NOW)).toEqual([]);
  });

  it('fires on the worked example and scores it high', () => {
    const detections = detectKeywordAddUncovered(context([app()]), NOW);

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      rule: 'keyword.add_uncovered',
      appId: 'app_1',
      country: 'us',
      keywordId: 'kw_1',
      discriminator: null,
      terms: { reach: 0.62, severity: 0.665, confidence: 1 },
    });
  });

  it('reports the indexed and uncovered fields plus keyword-field headroom', () => {
    const evidence = evidenceOf(
      detectKeywordAddUncovered(context([app()]), NOW),
    );

    expect(evidence.indexedFields).toEqual([
      'title',
      'subtitle',
      'keywordField',
    ]);
    expect(evidence.uncoveredFields).toEqual([
      'title',
      'subtitle',
      'keywordField',
    ]);
    expect(evidence.keywordFieldCharsFree).toBe(90);
  });

  it.each([
    { latestPosition: null, latestDepth: null },
    { latestPosition: null, latestDepth: 200 },
    { latestPosition: 7, latestDepth: 200 },
  ])('carries the depth of the latest check with $latestPosition', (latest) => {
    const evidence = evidenceOf(
      detectKeywordAddUncovered(
        context([app({ trackedKeywords: [keyword(latest)] })]),
        NOW,
      ),
    );

    expect(evidence).toMatchObject(latest);
  });

  it.each([
    [
      'reports no free keyword field characters when the field is not saved',
      placement('keywordField', {
        free: 0,
        room: false,
        after: null,
        blockedBy: ['keyword-field-unsaved'],
      }),
      null,
    ],
    [
      'reports the full keyword field as free when the import served it empty',
      placement('keywordField', { free: 100 }),
      100,
    ],
  ])('%s', (_name, keywordField, free) => {
    const fields = APPLE_FIELDS.filter(
      (field) => field.field !== 'keywordField',
    );
    const evidence = evidenceOf(
      detectKeywordAddUncovered(
        context([
          app({
            metadataFields: fields,
            placements: placementsFor('kw_1', [keywordField]),
          }),
        ]),
        NOW,
      ),
    );

    expect(evidence.keywordFieldCharsFree).toBe(free);
  });

  it('never reports keyword-field headroom on Google Play', () => {
    const play = app({
      store: 'GOOGLE_PLAY',
      metadataFields: PLAY_FIELDS,
      coverage: [
        coverage({ title: false, shortDescription: false, description: false }),
      ],
    });
    const evidence = evidenceOf(
      detectKeywordAddUncovered(context([play]), NOW),
    );

    expect(evidence.keywordFieldCharsFree).toBeNull();
    expect(evidence.indexedFields).toEqual([
      'title',
      'shortDescription',
      'description',
    ]);
  });

  it('does not fire when Play covers the keyword in the long description', () => {
    const play = app({
      store: 'GOOGLE_PLAY',
      metadataFields: PLAY_FIELDS,
      coverage: [
        coverage({ title: false, shortDescription: false, description: true }),
      ],
    });

    expect(detectKeywordAddUncovered(context([play]), NOW)).toEqual([]);
  });

  it('does not fire when the title already covers the keyword', () => {
    const covered = app({
      coverage: [
        coverage({ title: true, subtitle: false, keywordField: false }),
      ],
    });

    expect(detectKeywordAddUncovered(context([covered]), NOW)).toEqual([]);
  });

  describe('thresholds', () => {
    const fires = (overrides: Partial<TrackedKeywordItem>): boolean =>
      detectKeywordAddUncovered(
        context([app({ trackedKeywords: [keyword(overrides)] })]),
        NOW,
      ).length > 0;

    it('fires at exactly the opportunity threshold and not below', () => {
      expect(OPPORTUNITY_HIGH).toBe(35);
      expect(fires({ opportunity: 35 })).toBe(true);
      expect(fires({ opportunity: 34.9 })).toBe(false);
    });

    it('fires at exactly the relevance threshold and not below', () => {
      expect(fires({ relevance: UNCOVERED_MIN_RELEVANCE })).toBe(true);
      expect(fires({ relevance: UNCOVERED_MIN_RELEVANCE - 1 })).toBe(false);
    });

    it('fires at exactly the volume threshold and not below', () => {
      expect(fires({ volume: UNCOVERED_MIN_VOLUME })).toBe(true);
      expect(fires({ volume: UNCOVERED_MIN_VOLUME - 1 })).toBe(false);
    });

    it('skips a keyword with no relevance, no volume or no opportunity', () => {
      expect(fires({ relevance: null })).toBe(false);
      expect(fires({ volume: null })).toBe(false);
      expect(fires({ opportunity: null })).toBe(false);
    });

    it('skips an inactive keyword', () => {
      expect(fires({ active: false })).toBe(false);
    });
  });

  it('never fires in a market whose listing has no audit', () => {
    const foreign = app({
      trackedKeywords: [keyword({ country: 'de' })],
    });

    expect(detectKeywordAddUncovered(context([foreign]), NOW)).toEqual([]);
  });

  describe('market listings', () => {
    const german = (
      overrides: Partial<ActionMarketMetadata> = {},
    ): ActionMarketMetadata =>
      marketEntry('de', {
        coverage: [
          coverage(
            { title: false, subtitle: false, keywordField: false },
            'kw_de',
          ),
        ],
        fields: APPLE_FIELDS,
        ...overrides,
      });

    it('judges a market keyword by its own market listing', () => {
      const detections = detectKeywordAddUncovered(
        context([
          app({
            trackedKeywords: [keyword({ keywordId: 'kw_de', country: 'de' })],
            coverage: [],
            marketMetadata: [german()],
          }),
        ]),
        NOW,
      );

      expect(detections).toHaveLength(1);
      expect(detections[0]).toMatchObject({
        country: 'de',
        keywordId: 'kw_de',
      });
    });

    it('opens one action per market for the same text', () => {
      const detections = detectKeywordAddUncovered(
        context([
          app({
            trackedKeywords: [
              keyword(),
              keyword({ keywordId: 'kw_de', country: 'de' }),
            ],
            marketMetadata: [german()],
          }),
        ]),
        NOW,
      );

      expect(
        detections.map(({ country, keywordId }) => [country, keywordId]),
      ).toEqual([
        ['us', 'kw_1'],
        ['de', 'kw_de'],
      ]);
    });

    it('reads headroom from the market keyword field, not the home one', () => {
      const full = APPLE_FIELDS.map((field) =>
        field.field === 'keywordField'
          ? { ...field, value: 'x'.repeat(100), chars: 100 }
          : field,
      );
      const detections = detectKeywordAddUncovered(
        context([
          app({
            trackedKeywords: [keyword({ keywordId: 'kw_de', country: 'de' })],
            marketMetadata: [german({ fields: full })],
          }),
        ]),
        NOW,
      );

      expect(evidenceOf(detections).keywordFieldCharsFree).toBe(0);
    });

    it('does not fire when the market listing covers the keyword', () => {
      const detections = detectKeywordAddUncovered(
        context([
          app({
            trackedKeywords: [keyword({ keywordId: 'kw_de', country: 'de' })],
            marketMetadata: [
              german({
                coverage: [coverage({ title: true, subtitle: false }, 'kw_de')],
              }),
            ],
          }),
        ]),
        NOW,
      );

      expect(detections).toEqual([]);
    });
  });

  describe('where it advises the keyword', () => {
    const PLAY_UNCOVERED = coverage({
      title: false,
      shortDescription: false,
      description: false,
    });
    const play = (placements: ReturnType<typeof placement>[]) =>
      app({
        store: 'GOOGLE_PLAY',
        coverage: [PLAY_UNCOVERED],
        metadataFields: PLAY_FIELDS,
        placements: placementsFor('kw_1', placements),
      });

    it('advises the first clean placement with room, and only that one', () => {
      const evidence = evidenceOf(
        detectKeywordAddUncovered(
          context([
            app({
              placements: placementsFor('kw_1', [
                placement('subtitle', { room: false, after: null }),
                placement('keywordField', { words: 'budget,planner' }),
                placement('title'),
              ]),
            }),
          ]),
          NOW,
        ),
      );

      expect(evidence.placements).toEqual([
        {
          field: 'keywordField',
          words: 'budget,planner',
          needs: 15,
          free: 90,
          room: true,
        },
      ]);
      expect(evidence).not.toHaveProperty('blockedBy');
    });

    it('Play: falls back to the description when the title and short description are blocked', () => {
      const evidence = evidenceOf(
        detectKeywordAddUncovered(
          context([
            play([
              placement('title', { blockedBy: ['policy-term'] }),
              placement('shortDescription', { blockedBy: ['policy-term'] }),
              placement('description'),
            ]),
          ]),
          NOW,
        ),
      );

      expect(evidence.placements?.map((entry) => entry.field)).toEqual([
        'description',
      ]);
    });

    it('Play: adds the description when the clean short description has no room', () => {
      const evidence = evidenceOf(
        detectKeywordAddUncovered(
          context([
            play([
              placement('title', { blockedBy: ['over-limit'] }),
              placement('shortDescription', { room: false, after: null }),
              placement('description'),
            ]),
          ]),
          NOW,
        ),
      );

      expect(
        evidence.placements?.map(({ field, room }) => [field, room]),
      ).toEqual([['description', true]]);
    });

    const VIDEO_KEYWORDS = [
      keyword({
        keywordId: 'kw_editor',
        text: 'video editor',
        volume: 90,
        opportunity: 90,
      }),
      keyword({
        keywordId: 'kw_maker',
        text: 'video maker',
        volume: 50,
        opportunity: 50,
      }),
    ];
    const videoPlacements = (
      fields: Array<[ReturnType<typeof placement>['field'], boolean]>,
    ) =>
      new PlacedEverywhere(
        VIDEO_KEYWORDS.map(({ keywordId, text }) => [
          keywordId,
          fields.map(([field, room]) =>
            placement(field, {
              words: text,
              after: text,
              room,
              needs: text.length,
              free: room ? 60 : 0,
            }),
          ),
        ]),
      );
    const videoApp = (
      store: 'APP_STORE' | 'GOOGLE_PLAY',
      fields: Array<[ReturnType<typeof placement>['field'], boolean]>,
    ) =>
      app({
        store,
        trackedKeywords: VIDEO_KEYWORDS,
        coverage: VIDEO_KEYWORDS.map(({ keywordId }) =>
          coverage(
            store === 'GOOGLE_PLAY'
              ? { title: false, shortDescription: false, description: false }
              : { title: false, subtitle: false, keywordField: false },
            keywordId,
          ),
        ),
        metadataFields: store === 'GOOGLE_PLAY' ? PLAY_FIELDS : APPLE_FIELDS,
        placements: videoPlacements(fields),
      });
    const placedOf = (
      detections: ReturnType<typeof detectKeywordAddUncovered>,
      keywordId: string,
    ) =>
      (
        detections.find((detection) => detection.keywordId === keywordId)
          ?.evidence as KeywordAddUncoveredEvidence | undefined
      )?.placements?.map(({ field, room }) => [field, room]);

    it("Play: offers the description when the plan takes the short description's word", () => {
      const detections = detectKeywordAddUncovered(
        context([
          videoApp('GOOGLE_PLAY', [
            ['title', false],
            ['shortDescription', true],
            ['description', true],
          ]),
        ]),
        NOW,
      );

      expect(placedOf(detections, 'kw_editor')).toEqual([
        ['shortDescription', true],
      ]);
      expect(placedOf(detections, 'kw_maker')).toEqual([['description', true]]);
    });

    it('Play: keeps the short description for a keyword the plan leaves alone', () => {
      const evidence = evidenceOf(
        detectKeywordAddUncovered(
          context([
            play([
              placement('title', { room: false, after: null }),
              placement('shortDescription'),
              placement('description'),
            ]),
          ]),
          NOW,
        ),
      );

      expect(
        evidence.placements?.map(({ field, room }) => [field, room]),
      ).toEqual([['shortDescription', true]]);
    });

    it('App Store: offers nothing new when the plan takes the only field', () => {
      const detections = detectKeywordAddUncovered(
        context([
          videoApp('APP_STORE', [
            ['title', false],
            ['subtitle', true],
          ]),
        ]),
        NOW,
      );
      const maker = detections.find(
        (detection) => detection.keywordId === 'kw_maker',
      );

      expect(maker?.withheld).toBe(true);
      expect(
        (maker?.evidence as KeywordAddUncoveredEvidence).blockedBy,
      ).toEqual([PLANNED_WORDS_BLOCK]);
    });

    it('App Store: holds the keyword when no field is clean', () => {
      const detections = detectKeywordAddUncovered(
        context([
          app({
            placements: placementsFor('kw_1', [
              placement('subtitle', { blockedBy: ['repeats-title-word'] }),
              placement('keywordField', {
                blockedBy: ['repeats-title-word', 'contains-generic-word'],
              }),
              placement('title'),
            ]),
          }),
        ]),
        NOW,
      );

      expect(detections).toHaveLength(1);
      expect(detections[0].withheld).toBe(true);
      const evidence = evidenceOf(detections);
      expect(evidence.blockedBy).toEqual([
        'contains-generic-word',
        'repeats-title-word',
      ]);
      expect(evidence).not.toHaveProperty('placements');
    });

    it('keeps the fingerprint of an existing action', () => {
      const [detection] = detectKeywordAddUncovered(context([app()]), NOW);

      expect(actionFingerprint(detection)).toBe(
        actionFingerprint({
          rule: 'keyword.add_uncovered',
          appId: 'app_1',
          store: 'APP_STORE',
          country: 'us',
          keywordId: 'kw_1',
          discriminator: null,
        }),
      );
    });
  });

  it('add_uncovered holds a held keyword', () => {
    const volatile = app({ volatilityByKeyword: new Map([['kw_1', 60]]) });
    const [detection] = keywordAddUncoveredDetector.detect(
      context([volatile]),
      NOW,
    );

    expect(detection.withheld).toBe(true);
    expect(detection.evidence).toMatchObject({ heldBy: 'serp.hold_volatile' });
  });

  it('advises a keyword that is not held', () => {
    const settled = app({ volatilityByKeyword: new Map([['kw_1', 12]]) });
    const [detection] = keywordAddUncoveredDetector.detect(
      context([settled]),
      NOW,
    );

    expect(detection.withheld).toBeUndefined();
    expect(detection.evidence).not.toHaveProperty('heldBy');
  });

  it('withholds an uncovered keyword while its score is outdated', () => {
    const outdated = app({
      trackedKeywords: [
        keyword({ scoreOutdated: true, volume: 5, opportunity: 10 }),
      ],
    });

    const detections = detectKeywordAddUncovered(context([outdated]), NOW);

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      keywordId: 'kw_1',
      withheld: true,
    });
  });

  it('withholds nothing for an outdated keyword that is covered or paused', () => {
    const covered = app({
      trackedKeywords: [keyword({ scoreOutdated: true })],
      coverage: [coverage({ title: true, subtitle: false })],
    });
    const paused = app({
      trackedKeywords: [keyword({ scoreOutdated: true, active: false })],
    });

    expect(detectKeywordAddUncovered(context([covered, paused]), NOW)).toEqual(
      [],
    );
  });

  it('never withholds a keyword whose score is current', () => {
    const detections = detectKeywordAddUncovered(context([app()]), NOW);

    expect(detections[0]).not.toHaveProperty('withheld');
  });

  describe('keyword class', () => {
    it('never asks to add a competitor brand to the listing', () => {
      expect(
        detectKeywordAddUncovered(
          context([
            app({
              trackedKeywords: [keyword({ keywordClass: 'competitorBrand' })],
            }),
          ]),
          NOW,
        ),
      ).toEqual([]);
    });

    it('withholds no action for a competitor brand with an outdated score', () => {
      expect(
        detectKeywordAddUncovered(
          context([
            app({
              trackedKeywords: [
                keyword({
                  keywordClass: 'competitorBrand',
                  scoreOutdated: true,
                }),
              ],
            }),
          ]),
          NOW,
        ),
      ).toEqual([]);
    });

    it.each([
      ['generic', 'owner'],
      ['generic', 'detected'],
      ['ownBrand', 'detected'],
    ] as const)(
      'still fires for a %s class the %s set',
      (keywordClass, keywordClassSource) => {
        expect(
          detectKeywordAddUncovered(
            context([
              app({
                trackedKeywords: [
                  keyword({ keywordClass, keywordClassSource }),
                ],
              }),
            ]),
            NOW,
          ),
        ).toHaveLength(1);
      },
    );
  });

  describe('a keyword that may be the name of another app', () => {
    const detect = (
      overrides: Partial<TrackedKeywordItem> = {},
      placements?: PlacedEverywhere,
    ) =>
      detectKeywordAddUncovered(
        context([
          app({
            trackedKeywords: [keyword({ possibleBrand: true, ...overrides })],
            ...(placements ? { placements } : {}),
          }),
        ]),
        NOW,
      );

    it('asks first instead of naming a field', () => {
      const [action] = detect();

      expect(action.withheld).toBeUndefined();
      expect(action.evidence).toMatchObject({
        blockedBy: [POSSIBLE_BRAND_BLOCK],
      });
      expect(action.evidence).not.toHaveProperty('placements');
    });

    it('asks nothing while no field would take the keyword', () => {
      const [action] = detect(
        {},
        placementsFor('kw_1', [
          placement('subtitle', { blockedBy: ['policy-term'] }),
        ]),
      );

      expect(action.withheld).toBe(true);
      expect(action.evidence).toMatchObject({ blockedBy: ['policy-term'] });
    });

    it('reserves no room for the keyword it asks about', () => {
      const [left] = [
        ...plannedUncovered(
          context([
            app({ trackedKeywords: [keyword({ possibleBrand: true })] }),
          ]),
          NOW,
          new Map(),
        ).values(),
      ];

      expect([...left.words.values()].flatMap((words) => [...words])).toEqual(
        [],
      );
    });

    it('keeps the fingerprint the advice will have once it is answered', () => {
      const [asked] = detect();
      const [advised] = detect({ possibleBrand: false });

      expect(actionFingerprint(asked)).toBe(actionFingerprint(advised));
      expect(advised.evidence).toHaveProperty('placements');
    });
  });

  it('lowers confidence for weaker score provenance', () => {
    const confidenceOf = (
      confidence: 'HIGH' | 'MEDIUM' | 'LOW' | null,
    ): number =>
      detectKeywordAddUncovered(
        context([
          app({
            trackedKeywords: [
              keyword({
                scoreProvenance:
                  confidence === null
                    ? null
                    : {
                        source: 'APPLE_SUGGEST_SEARCH',
                        formulaVersion: 'app-store-v1',
                        capturedAt: '2026-07-29',
                        confidence,
                      },
              }),
            ],
          }),
        ]),
        NOW,
      )[0].terms.confidence;

    expect(confidenceOf('HIGH')).toBe(1);
    expect(confidenceOf('MEDIUM')).toBe(0.6);
    expect(confidenceOf('LOW')).toBe(0.3);
    expect(confidenceOf(null)).toBe(0.3);
  });

  it('skips a keyword with no coverage row at all', () => {
    expect(
      detectKeywordAddUncovered(context([app({ coverage: [] })]), NOW),
    ).toEqual([]);
  });

  it('handles an app tracking no keywords', () => {
    expect(
      detectKeywordAddUncovered(context([app({ trackedKeywords: [] })]), NOW),
    ).toEqual([]);
  });
});

describe('a keyword that already ranks well', () => {
  const ranked = (history: ActionRankingDay[]) =>
    app({ rankingDaysByKeyword: new Map([['kw_1', history]]) });
  const repeat = (position: number | null) =>
    checks(Array.from({ length: 7 }, () => position));

  it('reads seven days and the top three', () => {
    expect(UNCOVERED_WINDOW_DAYS).toBe(7);
    expect(UNCOVERED_RANKS_WELL_MAX).toBe(3);
  });

  it('opens nothing for a keyword at position 1', () => {
    expect(
      detectKeywordAddUncovered(context([ranked(repeat(1))]), NOW),
    ).toEqual([]);
  });

  it.each([
    [1, false],
    [2, false],
    [3, false],
    [4, true],
    [10, true],
  ])('at position %i fires: %s', (position, fires) => {
    expect(
      detectKeywordAddUncovered(context([ranked(repeat(position))]), NOW),
    ).toHaveLength(fires ? 1 : 0);
  });

  it('counts the best check of the window', () => {
    expect(
      detectKeywordAddUncovered(
        context([ranked(checks([9, 9, 9, 9, 9, 9, 2]))]),
        NOW,
      ),
    ).toEqual([]);
    expect(
      detectKeywordAddUncovered(
        context([ranked(checks([2, 9, 9, 9, 9, 9, 9]))]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('forgets a check older than the window', () => {
    expect(
      detectKeywordAddUncovered(
        context([ranked(checks([2, 9, 9, 9, 9, 9, 9, 9]))]),
        NOW,
      ),
    ).toHaveLength(1);
  });

  it('never reads a check that found nothing as a rank', () => {
    expect(
      detectKeywordAddUncovered(context([ranked(repeat(null))]), NOW),
    ).toHaveLength(1);
    expect(
      detectKeywordAddUncovered(
        context([ranked(checks([null, null, null, null, null, null, 2]))]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('still fires for a keyword never checked', () => {
    expect(detectKeywordAddUncovered(context([ranked([])]), NOW)).toHaveLength(
      1,
    );
  });

  it('reserves no room for a keyword that ranks well', () => {
    const left = (position: number) =>
      plannedUncovered(context([ranked(repeat(position))]), NOW, new Map()).get(
        planKey('app_1', 'en-US'),
      );

    expect(left(1)).toBeUndefined();
    expect(left(12)).not.toEqual(openPlan(APPLE_FIELDS));
  });

  it('drops a held keyword that ranks well instead of holding it', () => {
    const volatile = app({
      volatilityByKeyword: new Map([['kw_1', 60]]),
      rankingDaysByKeyword: new Map([['kw_1', repeat(1)]]),
    });

    expect(
      keywordAddUncoveredDetector.detect(context([volatile]), NOW),
    ).toEqual([]);
  });
});

describe('a keyword whose pushed move is not live', () => {
  const fingerprintOf = (appId: string, country: string, keywordId: string) =>
    keywordActionFingerprint('keyword.add_uncovered', {
      appId,
      store: 'APP_STORE',
      country,
      keywordId,
    });
  const MOVED = fingerprintOf('app_1', 'us', 'kw_1');
  const moved = (fingerprints: string[], overrides = {}) =>
    app({ movedKeywordFingerprints: new Set(fingerprints), ...overrides });

  it('names the block move-unreleased', () => {
    expect(MOVE_UNRELEASED_BLOCK).toBe('move-unreleased');
  });

  it('holds the keyword with the fingerprint of its live advice', () => {
    const [held] = detectKeywordAddUncovered(context([moved([MOVED])]), NOW);
    const [live] = detectKeywordAddUncovered(context([app()]), NOW);

    expect(held.withheld).toBe(true);
    expect(held.evidence).toMatchObject({ blockedBy: ['move-unreleased'] });
    expect(held.evidence).not.toHaveProperty('placements');
    expect(actionFingerprint(held)).toBe(actionFingerprint(live));
  });

  it.each([
    ['another keyword', fingerprintOf('app_1', 'us', 'kw_2')],
    ['another country', fingerprintOf('app_1', 'de', 'kw_1')],
    ['another app', fingerprintOf('app_2', 'us', 'kw_1')],
  ])('holds nothing for %s', (_name, fingerprint) => {
    const [detection] = detectKeywordAddUncovered(
      context([moved([fingerprint])]),
      NOW,
    );

    expect(detection.withheld).toBeUndefined();
    expect(detection.evidence).toHaveProperty('placements');
  });

  it('holds the keyword of a market outside the home storefront', () => {
    const german = moved([fingerprintOf('app_1', 'de', 'kw_de')], {
      trackedKeywords: [keyword({ keywordId: 'kw_de', country: 'de' })],
      coverage: [],
      marketMetadata: [
        marketEntry('de', {
          coverage: [
            coverage(
              { title: false, subtitle: false, keywordField: false },
              'kw_de',
            ),
          ],
          fields: APPLE_FIELDS,
        }),
      ],
    });

    const [detection] = detectKeywordAddUncovered(context([german]), NOW);

    expect(detection).toMatchObject({ country: 'de', withheld: true });
  });

  it('reads the keyword field room of no placement while held', () => {
    const roomy = {
      metadataFields: APPLE_FIELDS.filter(
        (field) => field.field !== 'keywordField',
      ),
      placements: placementsFor('kw_1', [
        placement('keywordField', { free: 40 }),
      ]),
    };
    const free = (target: ActionContextApp) =>
      evidenceOf(detectKeywordAddUncovered(context([target]), NOW))
        .keywordFieldCharsFree;

    expect(free(moved([MOVED], roomy))).toBe(
      free(
        app({
          metadataFields: roomy.metadataFields,
          placements: placementsFor('kw_1', []),
        }),
      ),
    );
    expect(free(moved([MOVED], roomy))).not.toBe(free(app(roomy)));
  });

  it('reserves no room for a held keyword', () => {
    expect(
      plannedUncovered(context([moved([MOVED])]), NOW, new Map()).get(
        planKey('app_1', 'en-US'),
      ),
    ).toEqual(openPlan(APPLE_FIELDS));
  });

  it('invents no hold for a covered or well ranked keyword', () => {
    expect(
      detectKeywordAddUncovered(
        context([
          moved([MOVED], {
            coverage: [
              {
                keywordId: 'kw_1',
                text: 'habit tracker',
                bucket: null,
                uncovered: false,
                fields: [{ field: 'subtitle', covered: true }],
              },
            ],
          }),
        ]),
        NOW,
      ),
    ).toEqual([]);
    expect(
      detectKeywordAddUncovered(
        context([
          moved([MOVED], {
            rankingDaysByKeyword: new Map([['kw_1', checks([1])]]),
          }),
        ]),
        NOW,
      ),
    ).toEqual([]);
  });
});

describe('keyword.add_uncovered across accent siblings', () => {
  const marked = (overrides: Partial<TrackedKeywordItem> = {}) =>
    keyword({ keywordId: 'kw_1', text: 'türkiye', ...overrides });
  const plain = (overrides: Partial<TrackedKeywordItem> = {}) =>
    keyword({ keywordId: 'kw_2', text: 'turkiye', ...overrides });
  const UNCOVERED = { title: false, subtitle: false, keywordField: false };
  const COVERED = { title: true, subtitle: false, keywordField: false };
  const detectFor = (
    trackedKeywords: TrackedKeywordItem[],
    rows: ActionCoverageRow[] = [
      coverage(UNCOVERED, 'kw_1'),
      coverage(UNCOVERED, 'kw_2'),
    ],
  ) =>
    detectKeywordAddUncovered(
      context([app({ trackedKeywords, coverage: rows })]),
      NOW,
    );

  it.each([
    ['marked first', () => [marked(), plain()]],
    ['plain first', () => [plain(), marked()]],
  ])('advises the marked spelling once, %s', (_name, keywords) => {
    const detections = detectFor(keywords());
    expect(detections).toHaveLength(1);
    expect(detections[0].keywordId).toBe('kw_1');
  });

  it('advises neither spelling once the listing covers one', () => {
    expect(
      detectFor(
        [marked(), plain()],
        [coverage(UNCOVERED, 'kw_1'), coverage(COVERED, 'kw_2')],
      ),
    ).toHaveLength(0);
    expect(
      detectFor(
        [marked(), plain()],
        [coverage(COVERED, 'kw_1'), coverage(UNCOVERED, 'kw_2')],
      ),
    ).toHaveLength(0);
  });

  it('advises nothing while the listing holds another spelling', () => {
    expect(
      detectFor(
        [plain()],
        [{ ...coverage(UNCOVERED, 'kw_2'), otherSpelling: true }],
      ),
    ).toEqual([]);
  });

  it('never lets the sibling stand in for a competitor brand', () => {
    expect(
      detectFor([marked({ keywordClass: 'competitorBrand' }), plain()]),
    ).toEqual([]);
  });

  it('advises the unaccented spelling when only it qualifies', () => {
    expect(
      detectFor([marked({ opportunity: 10 }), plain()]).map(
        (detection) => detection.keywordId,
      ),
    ).toEqual(['kw_2']);
  });

  it('advises the unaccented spelling while the marked one has no coverage row', () => {
    expect(
      detectFor([marked(), plain()], [coverage(UNCOVERED, 'kw_2')]).map(
        (detection) => detection.keywordId,
      ),
    ).toEqual(['kw_2']);
  });

  it('advises no spelling while a weak spelling ranks in the top three', () => {
    const detections = detectKeywordAddUncovered(
      context([
        app({
          trackedKeywords: [marked({ opportunity: 10 }), plain()],
          coverage: [coverage(UNCOVERED, 'kw_1'), coverage(UNCOVERED, 'kw_2')],
          rankingDaysByKeyword: new Map([['kw_1', checks([2])]]),
        }),
      ]),
      NOW,
    );
    expect(detections).toEqual([]);
  });

  it('never lets a qualifying spelling stand in for a weak competitor brand', () => {
    expect(
      detectFor([
        marked({ opportunity: 10, keywordClass: 'competitorBrand' }),
        plain(),
      ]),
    ).toEqual([]);
  });

  it('holds the marked spelling while its score is outdated', () => {
    const detections = detectFor([
      marked({ opportunity: 10, scoreOutdated: true }),
      plain(),
    ]);
    expect(
      detections.map(({ keywordId, withheld }) => [keywordId, withheld]),
    ).toEqual([['kw_1', true]]);
  });

  it('advises no spelling of a keyword whose accented spelling ranks first', () => {
    const vn = (keywordId: string, text: string) =>
      keyword({ keywordId, text });
    const detections = detectKeywordAddUncovered(
      context([
        app({
          trackedKeywords: [vn('kw_1', 'ví điện tử'), vn('kw_2', 'vi dien tu')],
          coverage: [coverage(UNCOVERED, 'kw_1'), coverage(UNCOVERED, 'kw_2')],
          rankingDaysByKeyword: new Map([
            ['kw_1', checks([1, 1, 1, 1, 1, 1, 1])],
            ['kw_2', checks([5, 5, 5, 5, 5, 5, 5])],
          ]),
        }),
      ]),
      NOW,
    );
    expect(detections).toEqual([]);
  });

  it('reads only active spellings as siblings', () => {
    expect(
      detectFor([marked(), plain({ active: false })]).map(
        (detection) => detection.keywordId,
      ),
    ).toEqual(['kw_1']);
    expect(
      detectFor([marked({ active: false }), plain()]).map(
        (detection) => detection.keywordId,
      ),
    ).toEqual(['kw_2']);
  });

  it('advises each spelling in its own market', () => {
    const detections = detectKeywordAddUncovered(
      context([
        app({
          trackedKeywords: [marked(), plain({ country: 'de' })],
          coverage: [coverage(UNCOVERED, 'kw_1')],
          marketMetadata: [
            marketEntry('de', {
              coverage: [coverage(UNCOVERED, 'kw_2')],
              fields: APPLE_FIELDS,
            }),
          ],
        }),
      ]),
      NOW,
    );
    expect(
      detections.map((detection) => [detection.country, detection.keywordId]),
    ).toEqual([
      ['us', 'kw_1'],
      ['de', 'kw_2'],
    ]);
  });
});

describe('markets that read one localization', () => {
  const localFields = (subtitle: string): MetadataFieldAudit[] => [
    {
      field: 'title',
      value: 'Budget',
      chars: 6,
      limit: 30,
      indexed: true,
      issues: [],
    },
    {
      field: 'subtitle',
      value: subtitle,
      chars: subtitle.length,
      limit: 30,
      indexed: true,
      issues: [],
    },
    {
      field: 'keywordField',
      value: 'x'.repeat(90),
      chars: 90,
      limit: 100,
      indexed: true,
      issues: [],
    },
  ];
  const UNCOVERED = { title: false, subtitle: false, keywordField: false };
  const fieldPlacement = (words: string, free = 10) =>
    placement('keywordField', { words, after: words, needs: 8, free });
  const market = (
    country: string,
    keywordId: string,
    words: string,
    fields = localFields('Plane'),
  ): ActionMarketMetadata =>
    marketEntry(country, {
      coverage: [coverage(UNCOVERED, keywordId)],
      fields,
      placements: placementsFor(keywordId, [fieldPlacement(words)]),
    });
  const tracked = (entries: Array<[string, string]>) =>
    entries.map(([keywordId, country]) => keyword({ keywordId, country }));
  const byCountry = (
    detections: ReturnType<typeof detectKeywordAddUncovered>,
  ) =>
    detections.map((detection) => [
      detection.country,
      detection.withheld === true,
      (detection.evidence as KeywordAddUncoveredEvidence).blockedBy ?? [],
    ]);

  it('spends a shared keyword field once across two markets', () => {
    const detections = detectKeywordAddUncovered(
      context([
        app({
          trackedKeywords: tracked([
            ['kw_de', 'de'],
            ['kw_at', 'at'],
          ]),
          marketMetadata: [
            market('at', 'kw_at', 'konto,ab'),
            market('de', 'kw_de', 'geld,neu'),
          ],
        }),
      ]),
      NOW,
    );
    const roomy = detections.flatMap(
      (detection) =>
        (detection.evidence as KeywordAddUncoveredEvidence).placements?.filter(
          (entry) => entry.room,
        ) ?? [],
    );

    expect(roomy.reduce((sum, entry) => sum + entry.needs, 0)).toBeLessThan(11);
    expect(roomy).toHaveLength(1);
  });

  it('opens one action for a phrase tracked in two markets of one localization', () => {
    const detections = detectKeywordAddUncovered(
      context([
        app({
          trackedKeywords: tracked([
            ['kw_a', 'de'],
            ['kw_b', 'at'],
          ]),
          marketMetadata: [
            market('at', 'kw_b', 'geld,sparen'),
            market('de', 'kw_a', 'geld,sparen'),
          ],
        }),
      ]),
      NOW,
    );

    expect(byCountry(detections)).toEqual([
      ['at', false, []],
      ['de', true, [PLANNED_WORDS_BLOCK]],
    ]);
  });

  it('leaves the shared words to a listed market when the other is unlisted', () => {
    const detections = detectKeywordAddUncovered(
      context([
        app({
          unlistedMarkets: new Set(['at']),
          trackedKeywords: tracked([
            ['kw_a', 'de'],
            ['kw_b', 'at'],
          ]),
          marketMetadata: [
            market('at', 'kw_b', 'geld,sparen'),
            market('de', 'kw_a', 'geld,sparen'),
          ],
        }),
      ]),
      NOW,
    );

    expect(byCountry(detections)).toEqual([
      ['at', true, []],
      ['de', false, []],
    ]);
  });

  it('shares the plan of a market that shows the home listing', () => {
    const detections = detectKeywordAddUncovered(
      context([
        app({
          trackedKeywords: tracked([
            ['kw_z', 'us'],
            ['kw_a', 'de'],
          ]),
          coverage: [coverage(UNCOVERED, 'kw_z')],
          placements: placementsFor('kw_z', [
            fieldPlacement('geld,sparen', 90),
          ]),
          marketMetadata: [market('de', 'kw_a', 'geld,sparen', APPLE_FIELDS)],
        }),
      ]),
      NOW,
    );

    expect(byCountry(detections)).toEqual([
      ['us', false, []],
      ['de', true, [PLANNED_WORDS_BLOCK]],
    ]);
  });

  it('keeps two markets of different localizations apart', () => {
    const detections = detectKeywordAddUncovered(
      context([
        app({
          trackedKeywords: tracked([
            ['kw_z', 'us'],
            ['kw_a', 'de'],
          ]),
          coverage: [coverage(UNCOVERED, 'kw_z')],
          placements: placementsFor('kw_z', [
            fieldPlacement('geld,sparen', 90),
          ]),
          marketMetadata: [market('de', 'kw_a', 'geld,sparen')],
        }),
      ]),
      NOW,
    );

    expect(byCountry(detections)).toEqual([
      ['us', false, []],
      ['de', false, []],
    ]);
  });

  it('picks the same market on every run', () => {
    const live = (markets: ActionMarketMetadata[], order: string[]) =>
      detectKeywordAddUncovered(
        context([
          app({
            trackedKeywords: tracked(
              order.map((id) => [id, id === 'kw_a' ? 'de' : 'at']),
            ),
            marketMetadata: markets,
          }),
        ]),
        NOW,
      )
        .filter((detection) => !detection.withheld)
        .map((detection) => detection.country);
    const at = market('at', 'kw_b', 'geld,sparen');
    const de = market('de', 'kw_a', 'geld,sparen');

    expect(live([at, de], ['kw_a', 'kw_b'])).toEqual(['at']);
    expect(live([de, at], ['kw_b', 'kw_a'])).toEqual(['at']);
  });

  it('keeps Google Play markets apart', () => {
    const playFields = localFields('Plane').filter(
      (entry) => entry.field === 'title',
    );
    const playMarket = (country: string, keywordId: string) =>
      marketEntry(country, {
        coverage: [
          coverage(
            { title: false, shortDescription: false, description: false },
            keywordId,
          ),
        ],
        fields: playFields,
        placements: placementsFor(keywordId, [
          placement('shortDescription', {
            words: 'budget planner',
            after: 'budget planner',
          }),
        ]),
      });
    const detections = detectKeywordAddUncovered(
      context([
        app({
          store: 'GOOGLE_PLAY',
          metadataFields: playFields,
          trackedKeywords: tracked([
            ['kw_gb', 'gb'],
            ['kw_ie', 'ie'],
          ]),
          marketMetadata: [
            playMarket('gb', 'kw_gb'),
            playMarket('ie', 'kw_ie'),
          ],
        }),
      ]),
      NOW,
    );

    expect(byCountry(detections)).toEqual([
      ['gb', false, []],
      ['ie', false, []],
    ]);
  });
});
