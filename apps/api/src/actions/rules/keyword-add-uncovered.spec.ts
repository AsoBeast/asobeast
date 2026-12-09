import {
  KeywordAddUncoveredEvidence,
  KeywordCoverageRow,
  MetadataFieldAudit,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { OPPORTUNITY_HIGH } from '../../scoring/opportunity';
import { actionFingerprint } from '../action-fingerprint';
import { ActionContext, ActionContextApp } from '../action-context';
import { ActionMarketMetadata } from '../action-market-metadata';
import {
  detectKeywordAddUncovered,
  keywordAddUncoveredDetector,
  UNCOVERED_MIN_RELEVANCE,
  UNCOVERED_MIN_VOLUME,
} from './keyword-add-uncovered';
import {
  actionContext,
  contextApp,
  marketEntry,
  placement,
  placementsFor,
  trackedKeyword,
} from './rule-context.fixture';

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
    expect(detectKeywordAddUncovered(context([]))).toEqual([]);
  });

  it('fires on the worked example and scores it high', () => {
    const detections = detectKeywordAddUncovered(context([app()]));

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
    const evidence = evidenceOf(detectKeywordAddUncovered(context([app()])));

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
    const evidence = evidenceOf(detectKeywordAddUncovered(context([play])));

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

    expect(detectKeywordAddUncovered(context([play]))).toEqual([]);
  });

  it('does not fire when the title already covers the keyword', () => {
    const covered = app({
      coverage: [
        coverage({ title: true, subtitle: false, keywordField: false }),
      ],
    });

    expect(detectKeywordAddUncovered(context([covered]))).toEqual([]);
  });

  describe('thresholds', () => {
    const fires = (overrides: Partial<TrackedKeywordItem>): boolean =>
      detectKeywordAddUncovered(
        context([app({ trackedKeywords: [keyword(overrides)] })]),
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

    expect(detectKeywordAddUncovered(context([foreign]))).toEqual([]);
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
        ),
      );

      expect(
        evidence.placements?.map(({ field, room }) => [field, room]),
      ).toEqual([['description', true]]);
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
      const [detection] = detectKeywordAddUncovered(context([app()]));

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
      new Date('2026-07-30T03:00:00.000Z'),
    );

    expect(detection.withheld).toBe(true);
    expect(detection.evidence).toMatchObject({ heldBy: 'serp.hold_volatile' });
  });

  it('advises a keyword that is not held', () => {
    const settled = app({ volatilityByKeyword: new Map([['kw_1', 12]]) });
    const [detection] = keywordAddUncoveredDetector.detect(
      context([settled]),
      new Date('2026-07-30T03:00:00.000Z'),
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

    const detections = detectKeywordAddUncovered(context([outdated]));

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

    expect(detectKeywordAddUncovered(context([covered, paused]))).toEqual([]);
  });

  it('never withholds a keyword whose score is current', () => {
    const detections = detectKeywordAddUncovered(context([app()]));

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
          ),
        ).toHaveLength(1);
      },
    );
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
      )[0].terms.confidence;

    expect(confidenceOf('HIGH')).toBe(1);
    expect(confidenceOf('MEDIUM')).toBe(0.6);
    expect(confidenceOf('LOW')).toBe(0.3);
    expect(confidenceOf(null)).toBe(0.3);
  });

  it('skips a keyword with no coverage row at all', () => {
    expect(detectKeywordAddUncovered(context([app({ coverage: [] })]))).toEqual(
      [],
    );
  });

  it('handles an app tracking no keywords', () => {
    expect(
      detectKeywordAddUncovered(context([app({ trackedKeywords: [] })])),
    ).toEqual([]);
  });

  describe('accent siblings', () => {
    const marked = (overrides: Partial<TrackedKeywordItem> = {}) =>
      keyword({ keywordId: 'kw_1', text: 'türkiye', ...overrides });
    const plain = (overrides: Partial<TrackedKeywordItem> = {}) =>
      keyword({ keywordId: 'kw_2', text: 'turkiye', ...overrides });
    const UNCOVERED = { title: false, subtitle: false, keywordField: false };
    const COVERED = { title: true, subtitle: false, keywordField: false };
    const detectFor = (
      trackedKeywords: TrackedKeywordItem[],
      rows = [coverage(UNCOVERED, 'kw_1'), coverage(UNCOVERED, 'kw_2')],
    ) =>
      detectKeywordAddUncovered(
        context([app({ trackedKeywords, coverage: rows })]),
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

    it('never lets the sibling stand in for a competitor brand', () => {
      expect(
        detectFor([marked({ keywordClass: 'competitorBrand' }), plain()]),
      ).toEqual([]);
    });

    it('never lets the sibling stand in for a weak representative', () => {
      expect(detectFor([marked({ opportunity: 10 }), plain()])).toEqual([]);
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
      );
      expect(
        detections.map((detection) => [detection.country, detection.keywordId]),
      ).toEqual([
        ['us', 'kw_1'],
        ['de', 'kw_2'],
      ]);
    });
  });
});
