import {
  KeywordCoverageRow,
  KeywordPruneEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import {
  ActionContext,
  ActionContextApp,
  ActionRankingDay,
} from '../action-context';
import { actionFingerprint } from '../action-fingerprint';
import {
  detectKeywordPrune,
  keywordPruneDetector,
  PRUNE_KEYWORD_FLOOR,
  PRUNE_MAX_PER_APP,
  PRUNE_MAX_RANKED_RATIO,
  PRUNE_MAX_RELEVANCE,
  PRUNE_MAX_VOLUME,
  PRUNE_MIN_OBSERVED_DAYS,
  PRUNE_RECENT_CHECKS,
  PRUNE_UTILIZATION_FLOOR,
} from './keyword-prune';
import {
  actionContext,
  contextApp,
  dailyBudget,
  trackedKeyword,
} from './rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const keyword = (
  overrides: Partial<TrackedKeywordItem> = {},
): TrackedKeywordItem =>
  trackedKeyword({
    text: 'obscure phrase',
    source: 'SUGGESTED',
    latestDepth: 200,
    traffic: 0.3,
    difficulty: 2,
    volume: 3,
    relevance: 20,
    opportunity: 12,
    scoredAt: '2026-07-29',
    ...overrides,
  });

const days = (count: number, rankedCount = 0): ActionRankingDay[] =>
  Array.from({ length: count }, (_, index) => ({
    date: `2026-07-${String(index + 1).padStart(2, '0')}`,
    position: index < rankedCount ? 12 : null,
  }));

const rankedAt = (
  count: number,
  fromEnd: number,
  position: number,
): ActionRankingDay[] =>
  days(count).map((day, index) =>
    index === count - 1 - fromEnd ? { ...day, position } : day,
  );

const app = (overrides: Partial<ActionContextApp> = {}): ActionContextApp =>
  contextApp({
    storeAppId: '1000',
    trackedKeywords: [keyword()],
    rankingDaysByKeyword: new Map([['kw_1', days(PRUNE_MIN_OBSERVED_DAYS)]]),
    ...overrides,
  });

const context = (apps: ActionContextApp[], utilization = 0.8): ActionContext =>
  actionContext(apps, {
    budget: dailyBudget({ keywords: 60, total: 62, utilization }),
  });

describe('keyword.prune', () => {
  it('registers for its rule', () => {
    expect(keywordPruneDetector.rule).toBe('keyword.prune');
  });

  it('returns nothing for an empty context', () => {
    expect(detectKeywordPrune(context([]), NOW)).toEqual([]);
  });

  it('fires on a never-ranked, low-value keyword under budget pressure', () => {
    const detections = detectKeywordPrune(context([app()]), NOW);

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      rule: 'keyword.prune',
      appId: 'app_1',
      keywordId: 'kw_1',
      country: 'us',
      discriminator: null,
      terms: { reach: 0.8, severity: 1, confidence: 1 },
    });
    const evidence = detections[0].evidence as KeywordPruneEvidence;
    expect(evidence).toMatchObject({
      checkedDays: PRUNE_MIN_OBSERVED_DAYS,
      rankedDays: 0,
      bestPosition: null,
      dailyRequestsSaved: 1,
    });
    expect(evidence).not.toHaveProperty('budgetUtilization');
  });

  describe('the depth of the checks', () => {
    const evidenceOf = (history: ActionRankingDay[]) =>
      detectKeywordPrune(
        context([app({ rankingDaysByKeyword: new Map([['kw_1', history]]) })]),
        NOW,
      )[0].evidence;

    it('reports how deep the checks looked', () => {
      expect(
        evidenceOf(
          days(PRUNE_MIN_OBSERVED_DAYS).map((day) => ({ ...day, depth: 30 })),
        ),
      ).toMatchObject({ checkedDepth: 30 });
    });

    it('reports the shallowest depth among the checks', () => {
      expect(
        evidenceOf(
          days(PRUNE_MIN_OBSERVED_DAYS).map((day, index) => ({
            ...day,
            depth: index === 3 ? 30 : 200,
          })),
        ),
      ).toMatchObject({ checkedDepth: 30 });
    });

    it('reports no depth when no check carries one', () => {
      expect(evidenceOf(days(PRUNE_MIN_OBSERVED_DAYS))).not.toHaveProperty(
        'checkedDepth',
      );
    });
  });

  describe('thin data', () => {
    const thin = days(PRUNE_MIN_OBSERVED_DAYS - 1);
    const withHistory = (
      overrides: Partial<TrackedKeywordItem>,
      history: ActionRankingDay[],
    ) =>
      detectKeywordPrune(
        context([
          app({
            trackedKeywords: [keyword(overrides)],
            rankingDaysByKeyword: new Map([['kw_1', history]]),
          }),
        ]),
        NOW,
      );

    it('holds nothing for a thin keyword with no volume', () => {
      expect(withHistory({ volume: null }, thin)).toEqual([]);
    });

    it('holds a keyword that was checked too few times', () => {
      const detections = withHistory({}, thin);

      expect(detections).toHaveLength(1);
      expect(detections[0]).toMatchObject({
        withheld: true,
        keywordId: 'kw_1',
        country: 'us',
        terms: { reach: 0, severity: 0, confidence: 0 },
      });
      expect(detections[0].evidence).toMatchObject({
        checkedDays: PRUNE_MIN_OBSERVED_DAYS - 1,
        rankedDays: 0,
      });
      expect(actionFingerprint(detections[0])).toBe(
        actionFingerprint(withHistory({}, days(PRUNE_MIN_OBSERVED_DAYS))[0]),
      );
    });

    it('holds nothing for a thin keyword that ranked in its last checks', () => {
      expect(
        withHistory({}, rankedAt(PRUNE_MIN_OBSERVED_DAYS - 1, 0, 3)),
      ).toEqual([]);
    });

    it('holds nothing for a thin keyword the rule would not judge', () => {
      expect(withHistory({ volume: PRUNE_MAX_VOLUME }, thin)).toEqual([]);
      expect(withHistory({ relevance: null }, thin)).toEqual([]);
      expect(withHistory({ active: false }, thin)).toEqual([]);
    });

    it('holds nothing for a thin keyword that add_uncovered claims', () => {
      const detections = detectKeywordPrune(
        context([
          app({
            trackedKeywords: [
              keyword({
                keywordId: 'kw_1',
                relevance: 80,
                volume: 62,
                opportunity: 66.5,
              }),
            ],
            rankingDaysByKeyword: new Map([['kw_1', thin]]),
            coverage: [
              {
                keywordId: 'kw_1',
                text: 'obscure phrase',
                bucket: null,
                fields: [{ field: 'title', covered: false }],
                uncovered: true,
              },
            ],
            metadataFields: [
              {
                field: 'title',
                value: 'Budget',
                chars: 6,
                limit: 30,
                indexed: true,
                issues: [],
              },
            ],
          }),
        ]),
        NOW,
      );

      expect(detections).toEqual([]);
    });

    const crowded = (held: ReadonlySet<string> = new Set()) => {
      const items = ['kw_0', 'kw_1', 'kw_2', 'kw_3', 'kw_4', 'kw_5'].map(
        (keywordId) => keyword({ keywordId }),
      );
      return detectKeywordPrune(
        context([
          app({
            trackedKeywords: items,
            rankingDaysByKeyword: new Map(
              items.map((item) => [
                item.keywordId,
                item.keywordId === 'kw_0'
                  ? thin
                  : days(PRUNE_MIN_OBSERVED_DAYS),
              ]),
            ),
            heldCappedFingerprints: held,
          }),
        ]),
        NOW,
      );
    };
    const live = (detections: ReturnType<typeof detectKeywordPrune>) =>
      detections.filter((d) => !d.withheld).map((d) => d.keywordId);
    const held = (detections: ReturnType<typeof detectKeywordPrune>) =>
      detections.filter((d) => d.withheld).map((d) => d.keywordId);

    it('keeps a held keyword out of the per app cap', () => {
      const detections = crowded();

      expect(live(detections)).toEqual([
        'kw_1',
        'kw_2',
        'kw_3',
        'kw_4',
        'kw_5',
      ]);
      expect(live(detections)).toHaveLength(PRUNE_MAX_PER_APP);
      expect(held(detections)).toEqual(['kw_0']);
    });

    it('a held keyword does not hold its slot', () => {
      const last = crowded().find((d) => d.keywordId === 'kw_5');
      if (!last) throw new Error('kw_5 qualifies');

      const detections = crowded(new Set([actionFingerprint(last)]));

      expect(live(detections)).toContain('kw_5');
      expect(held(detections)).toEqual(['kw_0']);
    });
  });

  describe('thresholds', () => {
    const fires = (
      overrides: Partial<TrackedKeywordItem>,
      history = days(PRUNE_MIN_OBSERVED_DAYS),
      utilization = 0.8,
    ): boolean =>
      detectKeywordPrune(
        context(
          [
            app({
              trackedKeywords: [keyword(overrides)],
              rankingDaysByKeyword: new Map([['kw_1', history]]),
            }),
          ],
          utilization,
        ),
        NOW,
      ).filter((detection) => !detection.withheld).length > 0;

    it('leaves out a keyword that ranks on its latest check', () => {
      expect(fires({}, rankedAt(PRUNE_MIN_OBSERVED_DAYS + 5, 0, 3))).toBe(
        false,
      );
    });

    it(`leaves out a keyword that ranked in any of its last ${PRUNE_RECENT_CHECKS} checks`, () => {
      expect(
        fires(
          {},
          rankedAt(PRUNE_MIN_OBSERVED_DAYS + 5, PRUNE_RECENT_CHECKS - 1, 3),
        ),
      ).toBe(false);
    });

    it('fires once the keyword missed its last checks', () => {
      expect(
        fires(
          {},
          rankedAt(PRUNE_MIN_OBSERVED_DAYS + 5, PRUNE_RECENT_CHECKS, 3),
        ),
      ).toBe(true);
    });

    it('still fires when only an old check ranked', () => {
      expect(fires({}, days(PRUNE_MIN_OBSERVED_DAYS + 5, 1))).toBe(true);
    });

    it('needs at least the minimum observed days', () => {
      expect(fires({}, days(PRUNE_MIN_OBSERVED_DAYS))).toBe(true);
      expect(fires({}, days(PRUNE_MIN_OBSERVED_DAYS - 1))).toBe(false);
    });

    it('allows the ranked ratio at exactly the ceiling and not above', () => {
      const atCeiling = Math.floor(
        PRUNE_MIN_OBSERVED_DAYS * PRUNE_MAX_RANKED_RATIO,
      );
      expect(fires({}, days(PRUNE_MIN_OBSERVED_DAYS, atCeiling))).toBe(true);
      expect(fires({}, days(PRUNE_MIN_OBSERVED_DAYS, atCeiling + 1))).toBe(
        false,
      );
    });

    it('requires a known volume strictly below the ceiling', () => {
      expect(fires({ volume: PRUNE_MAX_VOLUME - 1 })).toBe(true);
      expect(fires({ volume: PRUNE_MAX_VOLUME })).toBe(false);
      expect(fires({ volume: null })).toBe(false);
    });

    it('requires relevance at or below the ceiling and known', () => {
      expect(fires({ relevance: PRUNE_MAX_RELEVANCE })).toBe(true);
      expect(fires({ relevance: PRUNE_MAX_RELEVANCE + 1 })).toBe(false);
      expect(fires({ relevance: null })).toBe(false);
    });

    it('skips an inactive keyword', () => {
      expect(fires({ active: false })).toBe(false);
    });

    it('fires at exactly the utilization floor and not below it', () => {
      expect(
        fires({}, days(PRUNE_MIN_OBSERVED_DAYS), PRUNE_UTILIZATION_FLOOR),
      ).toBe(true);
      expect(
        fires(
          {},
          days(PRUNE_MIN_OBSERVED_DAYS),
          PRUNE_UTILIZATION_FLOOR - 0.01,
        ),
      ).toBe(false);
    });
  });

  it('fires below the utilization floor once the keyword count floor is passed', () => {
    const many = Array.from({ length: PRUNE_KEYWORD_FLOOR + 1 }, (_, index) =>
      keyword({ keywordId: `kw_${index}` }),
    );
    const history = new Map(
      many.map((item) => [item.keywordId, days(PRUNE_MIN_OBSERVED_DAYS)]),
    );

    const detections = detectKeywordPrune(
      context(
        [app({ trackedKeywords: many, rankingDaysByKeyword: history })],
        0.05,
      ),
      NOW,
    );

    expect(detections.filter((detection) => !detection.withheld)).toHaveLength(
      PRUNE_MAX_PER_APP,
    );
  });

  it('never fires below the utilization floor on a small tracking set', () => {
    const few = Array.from({ length: PRUNE_KEYWORD_FLOOR }, (_, index) =>
      keyword({ keywordId: `kw_${index}` }),
    );
    const history = new Map(
      few.map((item) => [item.keywordId, days(PRUNE_MIN_OBSERVED_DAYS)]),
    );

    expect(
      detectKeywordPrune(
        context(
          [app({ trackedKeywords: few, rankingDaysByKeyword: history })],
          0.05,
        ),
        NOW,
      ),
    ).toEqual([]);
  });

  it('emits at most the per-app cap, worst first', () => {
    const items = [
      keyword({ keywordId: 'kw_a' }),
      keyword({ keywordId: 'kw_b' }),
      keyword({ keywordId: 'kw_c' }),
      keyword({ keywordId: 'kw_d' }),
      keyword({ keywordId: 'kw_e' }),
      keyword({ keywordId: 'kw_f' }),
    ];
    const history = new Map([
      ['kw_a', days(PRUNE_MIN_OBSERVED_DAYS, 1)],
      ['kw_b', days(PRUNE_MIN_OBSERVED_DAYS)],
      ['kw_c', days(PRUNE_MIN_OBSERVED_DAYS)],
      ['kw_d', days(PRUNE_MIN_OBSERVED_DAYS)],
      ['kw_e', days(PRUNE_MIN_OBSERVED_DAYS)],
      ['kw_f', days(PRUNE_MIN_OBSERVED_DAYS)],
    ]);

    const detections = detectKeywordPrune(
      context([app({ trackedKeywords: items, rankingDaysByKeyword: history })]),
      NOW,
    );

    const reported = detections.filter((detection) => !detection.withheld);
    expect(reported).toHaveLength(PRUNE_MAX_PER_APP);
    expect(reported.map((detection) => detection.keywordId)).toEqual([
      'kw_b',
      'kw_c',
      'kw_d',
      'kw_e',
      'kw_f',
    ]);
  });

  it('keeps an open prune in its slot when a worse keyword appears', () => {
    const items = ['kw_a', 'kw_b', 'kw_c', 'kw_d', 'kw_e', 'kw_f'].map(
      (keywordId) => keyword({ keywordId }),
    );
    const history = new Map([
      ['kw_a', days(PRUNE_MIN_OBSERVED_DAYS, 1)],
      ...items
        .slice(1)
        .map(
          (item) => [item.keywordId, days(PRUNE_MIN_OBSERVED_DAYS)] as const,
        ),
    ]);
    const crowded = (held: ReadonlySet<string>) =>
      app({
        trackedKeywords: items,
        rankingDaysByKeyword: history,
        heldCappedFingerprints: held,
      });
    const weakest = detectKeywordPrune(context([crowded(new Set())]), NOW).find(
      (detection) => detection.keywordId === 'kw_a',
    );
    if (!weakest) throw new Error('the weakest keyword qualifies');

    const detections = detectKeywordPrune(
      context([crowded(new Set([actionFingerprint(weakest)]))]),
      NOW,
    );

    expect(
      detections.filter((d) => !d.withheld).map((d) => d.keywordId),
    ).toEqual(['kw_a', 'kw_b', 'kw_c', 'kw_d', 'kw_e']);
    expect(
      detections.filter((d) => d.withheld).map((d) => d.keywordId),
    ).toEqual(['kw_f']);
  });

  it('withholds the keywords past the per-app cap instead of dropping them', () => {
    const items = ['kw_a', 'kw_b', 'kw_c', 'kw_d', 'kw_e', 'kw_f'].map(
      (keywordId) => keyword({ keywordId }),
    );
    const history = new Map(
      items.map((item) => [item.keywordId, days(PRUNE_MIN_OBSERVED_DAYS)]),
    );

    const detections = detectKeywordPrune(
      context([app({ trackedKeywords: items, rankingDaysByKeyword: history })]),
      NOW,
    );

    expect(detections).toHaveLength(items.length);
    expect(
      detections
        .filter((detection) => detection.withheld)
        .map((detection) => detection.keywordId),
    ).toEqual(['kw_f']);
  });

  it('yields to keyword.add_uncovered on the same keyword', () => {
    const contested = keyword({
      keywordId: 'kw_1',
      relevance: 80,
      volume: 62,
      opportunity: 66.5,
    });
    const coverage: KeywordCoverageRow = {
      keywordId: 'kw_1',
      text: 'obscure phrase',
      bucket: null,
      fields: [{ field: 'title', covered: false }],
      uncovered: true,
    };

    const detections = detectKeywordPrune(
      context([
        app({
          trackedKeywords: [contested],
          coverage: [coverage],
          metadataFields: [
            {
              field: 'title',
              value: 'Budget',
              chars: 6,
              limit: 30,
              indexed: true,
              issues: [],
            },
          ],
        }),
      ]),
      NOW,
    );

    expect(detections).toEqual([]);
  });

  it('prunes an uncovered competitor brand keyword that add_uncovered leaves alone', () => {
    const rival = keyword({
      keywordId: 'kw_1',
      relevance: 10,
      volume: 1,
      opportunity: 0,
      keywordClass: 'competitorBrand',
    });
    const coverage: KeywordCoverageRow = {
      keywordId: 'kw_1',
      text: 'rival brand',
      bucket: null,
      fields: [{ field: 'title', covered: false }],
      uncovered: true,
    };

    expect(
      detectKeywordPrune(
        context([app({ trackedKeywords: [rival], coverage: [coverage] })]),
        NOW,
      ).map((detection) => detection.keywordId),
    ).toEqual(['kw_1']);
  });

  it('still prunes an uncovered keyword whose score is being recalculated', () => {
    const detections = detectKeywordPrune(
      context([
        app({
          trackedKeywords: [keyword({ scoreOutdated: true })],
          coverage: [
            {
              keywordId: 'kw_1',
              text: 'obscure phrase',
              bucket: null,
              fields: [{ field: 'title', covered: false }],
              uncovered: true,
            },
          ],
        }),
      ]),
      NOW,
    );

    expect(detections.map((detection) => detection.keywordId)).toEqual([
      'kw_1',
    ]);
  });

  it('records the best position a keyword ever reached', () => {
    const history = days(PRUNE_MIN_OBSERVED_DAYS, 1);
    history[0] = { date: '2026-07-01', position: 88 };

    const detections = detectKeywordPrune(
      context([app({ rankingDaysByKeyword: new Map([['kw_1', history]]) })]),
      NOW,
    );

    expect((detections[0].evidence as KeywordPruneEvidence).bestPosition).toBe(
      88,
    );
  });

  it('holds a keyword with no ranking history at all', () => {
    const detections = detectKeywordPrune(
      context([app({ rankingDaysByKeyword: new Map() })]),
      NOW,
    );

    expect(detections).toHaveLength(1);
    expect(detections[0].withheld).toBe(true);
    expect(detections[0].evidence).toMatchObject({ checkedDays: 0 });
  });
});
