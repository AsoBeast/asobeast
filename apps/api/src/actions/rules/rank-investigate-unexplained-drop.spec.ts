import type {
  RankInvestigateUnexplainedDropEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type {
  ActionChangeEvent,
  ActionContext,
  ActionContextApp,
} from '../action-context';
import { scoreImpact } from '../action-impact';
import { actionFingerprint } from '../action-fingerprint';
import { detectRankInvestigateDrop } from './rank-investigate-drop';
import {
  detectRankInvestigateUnexplainedDrop,
  rankInvestigateUnexplainedDropDetector,
  UNEXPLAINED_BASELINE_FROM_DAYS,
  UNEXPLAINED_MIN_BASELINE_POINTS,
  UNEXPLAINED_MIN_VISIBILITY_DROP,
  UNEXPLAINED_WINDOW_DAYS,
  unexplainedFalls,
} from './rank-investigate-unexplained-drop';
import { RANK_ANCHOR_MAX_DAYS } from '../action-anchors';
import {
  actionContext,
  contextApp,
  keywordRows,
  rankedMarkets,
  rankedSeries,
  trackedFrom,
} from './rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const day = (offset: number): string =>
  new Date(NOW.getTime() - offset * 86_400_000).toISOString().slice(0, 10);

interface Market {
  country: string;
  count?: number;
  base?: number;
  recent?: number;
  fallen?: number;
  days?: number;
  missing?: number[];
  recentOf?: Record<string, number | null>;
  fallsAt?: number;
}

const positionsOf = ({
  country,
  count = 5,
  base = 2,
  recent = 3,
  fallen = 0,
  days = 21,
  missing = [],
  recentOf = {},
  fallsAt = 2,
}: Market): Record<string, (number | null | undefined)[]> =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => {
      const keywordId = `kw_${country}_${index + 1}`;
      const latest =
        keywordId in recentOf
          ? recentOf[keywordId]
          : index < fallen
            ? 20
            : recent;
      return [
        keywordId,
        Array.from({ length: days }, (_, position) => {
          const offset = days - 1 - position;
          if (missing.includes(offset)) return undefined;
          return offset > fallsAt ? base : latest;
        }),
      ];
    }),
  );

const app = (
  markets: Market[],
  overrides: Partial<ActionContextApp> = {},
  volatility = 10,
): ActionContextApp => {
  const series = rankedMarkets(
    ...markets.map((market) =>
      rankedSeries(
        market.country,
        positionsOf(market),
        day((market.days ?? 21) - 1),
        (keywordId) => ({ text: `phrase ${keywordId.split('_').at(-1)}` }),
      ),
    ),
  );
  return contextApp({
    ...series,
    volatilityByKeyword: new Map(
      series.trackedKeywords.map((keyword) => [keyword.keywordId, volatility]),
    ),
    ...overrides,
  });
};

const titleChange = (offset: number, country = 'us'): ActionChangeEvent => ({
  field: 'title',
  country,
  capturedAt: new Date(`${day(offset)}T03:00:00.000Z`),
});

const detect = (apps: ActionContextApp[]) =>
  detectRankInvestigateUnexplainedDrop(actionContext(apps), NOW);

type PositionAt = (
  offset: number,
  keywordId: string,
) => number | null | undefined;

const ORIGINAL = Array.from({ length: 5 }, (_, index) => `kw_us_${index + 1}`);

const lasting = (
  positionAt: PositionAt,
  days = 35,
  keywordIds: readonly string[] = ORIGINAL,
): ActionContextApp =>
  contextApp(
    rankedSeries(
      'us',
      Object.fromEntries(
        keywordIds.map((keywordId) => [
          keywordId,
          Array.from({ length: days }, (_, index) =>
            positionAt(days - 1 - index, keywordId),
          ),
        ]),
      ),
      day(days - 1),
      (keywordId) => ({ text: `phrase ${keywordId.split('_').at(-1)}` }),
    ),
  );

const fellAt =
  (fallOffset: number, fallen = 30): PositionAt =>
  (offset) =>
    offset > fallOffset ? 2 : fallen;

const LIVE_SUBJECT = {
  rule: 'rank.investigate_unexplained_drop' as const,
  appId: 'app_1',
  store: 'APP_STORE' as const,
  country: 'us',
  keywordId: null,
  discriminator: null,
};

const STORED = {
  rule: 'rank.investigate_unexplained_drop',
  visibilityBefore: 63.1,
  visibilityAfter: 20.2,
  visibilityDelta: 42.9,
};

const anchored = (
  base: ActionContextApp,
  since: string,
  evidence: unknown = { ...STORED, since },
): ActionContextApp => ({
  ...base,
  anchors: new Map([[actionFingerprint(LIVE_SUBJECT), { since, evidence }]]),
});

describe('rank.investigate_unexplained_drop', () => {
  it('fires on a home drop that followed no change of yours', () => {
    const context = actionContext([app([{ country: 'us' }])]);
    const [detection] = detectRankInvestigateUnexplainedDrop(context, NOW);

    expect(detection).toEqual({
      rule: 'rank.investigate_unexplained_drop',
      appId: 'app_1',
      store: 'APP_STORE',
      country: 'us',
      keywordId: null,
      discriminator: null,
      terms: { reach: 1, severity: 0.655, confidence: 0.9 },
      evidence: {
        rule: 'rank.investigate_unexplained_drop',
        country: 'us',
        visibilityBefore: 63.1,
        visibilityAfter: 50,
        visibilityDelta: 13.1,
        windowDays: 14,
        trackedKeywords: 5,
        droppedKeywords: [],
        meanVolatility: 10,
        lastOwnChangeAt: null,
        since: day(0),
      },
    });
    expect(scoreImpact(detection.rule, detection.terms)).toEqual({
      impact: 86,
      priority: 'critical',
    });
    expect(detectRankInvestigateDrop(context, NOW)).toEqual([]);
    expect(rankInvestigateUnexplainedDropDetector.rule).toBe(
      'rank.investigate_unexplained_drop',
    );
  });

  it('fires on three fallen keywords with a smaller visibility drop', () => {
    const [detection] = detect([
      app([{ country: 'us', base: 10, recent: 10, fallen: 3 }]),
    ]);

    expect(detection.evidence).toMatchObject({
      visibilityDelta: 3.7,
      droppedKeywords: [
        { keywordId: 'kw_us_1', from: 10, to: 20 },
        { keywordId: 'kw_us_2', from: 10, to: 20 },
        { keywordId: 'kw_us_3', from: 10, to: 20 },
      ],
    });
  });

  it('counts a keyword that fell out of the results as dropped', () => {
    const [detection] = detect([
      app([
        {
          country: 'us',
          base: 10,
          recent: 10,
          fallen: 2,
          recentOf: { kw_us_5: null },
        },
      ]),
    ]);

    expect(detection.evidence).toMatchObject({
      droppedKeywords: [
        { keywordId: 'kw_us_1', from: 10, to: 20 },
        { keywordId: 'kw_us_2', from: 10, to: 20 },
        { keywordId: 'kw_us_5', text: 'phrase 5', from: 10, to: null },
      ],
    });
  });

  it('stays silent below the drop and the fallen keyword thresholds', () => {
    expect(
      detect([app([{ country: 'us', base: 10, recent: 10, fallen: 2 }])]),
    ).toEqual([]);
  });

  it('stays silent when visibility rose while keywords fell', () => {
    expect(
      detect([app([{ country: 'us', base: 10, recent: 1, fallen: 3 }])]),
    ).toEqual([]);
  });

  it('withholds a drop that your own title change explains', () => {
    const context = actionContext([
      app([{ country: 'us' }], { changeEvents: [titleChange(6)] }),
    ]);

    const [detection] = detectRankInvestigateUnexplainedDrop(context, NOW);
    const explained = detectRankInvestigateDrop(context, NOW);

    expect(detection).toMatchObject({
      withheld: true,
      evidence: { lastOwnChangeAt: day(6) },
    });
    expect(explained).toHaveLength(1);
    expect(explained[0]).toMatchObject({ appId: 'app_1', country: 'us' });
  });

  describe('a fall seen on one checked day only', () => {
    const liveOf = (market: Omit<Market, 'country'>) =>
      detect([app([{ country: 'us', ...market }])]).map(
        ({ withheld }) => withheld !== true,
      );
    const unranked = Object.fromEntries(ORIGINAL.map((id) => [id, null]));

    it('waits for a second day when every keyword left the results', () => {
      expect(liveOf({ recentOf: unranked, fallsAt: 0 })).toEqual([false]);
      expect(liveOf({ recentOf: unranked, fallsAt: 1 })).toEqual([true]);
    });

    it('waits for a second day when three keywords fell', () => {
      const cluster = {
        base: 3,
        recent: 3,
        recentOf: { kw_us_1: 9, kw_us_2: 9, kw_us_3: 9 },
      };

      expect(liveOf({ ...cluster, fallsAt: 0 })).toEqual([false]);
      expect(liveOf({ ...cluster, fallsAt: 1 })).toEqual([true]);
    });

    it('reads the day before a missed one as the second day', () => {
      const gap = { recentOf: unranked, missing: [1] };

      expect(liveOf({ ...gap, fallsAt: 0 })).toEqual([false]);
      expect(liveOf({ ...gap, fallsAt: 2 })).toEqual([true]);
    });

    it('waits when only a few keywords were checked on the newest day', () => {
      const partial = lasting((offset, keywordId) => {
        if (offset === 0 && !['kw_us_1', 'kw_us_2'].includes(keywordId)) {
          return undefined;
        }
        return offset > 1 ? 2 : null;
      }, 21);

      expect(detect([partial]).map(({ withheld }) => withheld)).toEqual([true]);
    });

    it('confirms a fall although one keyword is never checked again', () => {
      const oneMissing = lasting((offset, keywordId) => {
        if (offset < 8 && keywordId === 'kw_us_5') return undefined;
        return offset > 1 ? 2 : null;
      }, 21);

      expect(detect([oneMissing]).map(({ withheld }) => withheld)).toEqual([
        undefined,
      ]);
    });
  });

  describe('when the drop began', () => {
    it('reports a drop your later edit cannot explain', () => {
      const [detection] = detect([
        app([{ country: 'us', fallsAt: 6 }], {
          changeEvents: [titleChange(2)],
        }),
      ]);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({ lastOwnChangeAt: day(2) });
    });

    it('withholds a drop that followed your change within a week', () => {
      const [detection] = detect([
        app([{ country: 'us' }], { changeEvents: [titleChange(5)] }),
      ]);

      expect(detection.withheld).toBe(true);
    });

    it('reports a drop that began more than a week after your change', () => {
      const [detection] = detect([
        app([{ country: 'us' }], { changeEvents: [titleChange(12)] }),
      ]);

      expect(detection.withheld).toBeUndefined();
    });

    it.each([14, 16])(
      'holds a drop that followed your change within a week once the change is %i days old',
      (changedDaysAgo) => {
        const [detection] = detect([
          app(
            [
              {
                country: 'us',
                recent: 30,
                fallsAt: changedDaysAgo - 6,
                days: 35,
              },
            ],
            {
              changeEvents: [titleChange(changedDaysAgo)],
            },
          ),
        ]);

        expect(detection.withheld).toBe(true);
      },
    );

    it('leaves a deeper fall of the same keywords to the drop your change is blamed for', () => {
      const deeper = {
        ...lasting((offset) => (offset > 14 ? 2 : offset > 4 ? 6 : 30)),
        changeEvents: [titleChange(20)],
      };

      expect(
        detectRankInvestigateDrop(actionContext([deeper]), NOW).map(
          (detection) => detection.withheld,
        ),
      ).toEqual([undefined]);
      const [detection] = detect([deeper]);
      expect(detection.withheld).toBe(true);
    });

    it('reports a later fall of other keywords than the drop your change is blamed for', () => {
      const first = ORIGINAL.slice(0, 3);
      const others = ['kw_us_4', 'kw_us_5', 'kw_us_6'];
      const separate = {
        ...lasting(
          (offset, keywordId) =>
            first.includes(keywordId)
              ? offset > 14
                ? 2
                : 12
              : offset > 4
                ? 2
                : 30,
          35,
          [...first, ...others],
        ),
        changeEvents: [titleChange(20)],
      };

      const [detection] = detect([separate]);
      expect(detection.withheld).toBeUndefined();
    });

    it("keeps today's rule when the fall has no clear first day", () => {
      const [detection] = detect([
        app(
          [
            {
              country: 'us',
              base: 10,
              recent: 10,
              recentOf: { kw_us_1: 20, kw_us_2: 20, kw_us_3: 20 },
            },
          ],
          { changeEvents: [titleChange(10)] },
        ),
      ]);

      expect(detection.evidence).toMatchObject({ visibilityDelta: 3.7 });
      expect(detection.withheld).toBe(true);
    });
  });

  describe('a release with a keyword field edit', () => {
    const release = (
      keywordFieldSaves: ActionContextApp['keywordFieldSaves'],
    ) =>
      detect([
        app([{ country: 'us' }], {
          changeEvents: [
            {
              field: 'version',
              country: 'us',
              capturedAt: new Date(`${day(5)}T03:00:00.000Z`),
            },
          ],
          keywordFieldSaves,
        }),
      ]);

    it('withholds a drop that followed a release with a keyword field edit', () => {
      const [detection] = release([
        {
          localization: 'en-US',
          savedAt: new Date(`${day(8)}T10:00:00.000Z`),
        },
      ]);

      expect(detection).toMatchObject({
        withheld: true,
        evidence: { lastOwnChangeAt: day(5) },
      });
    });

    it('reports a drop after a release with no keyword field edit', () => {
      const [detection] = release([]);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({ lastOwnChangeAt: null });
    });
  });

  it('leaves a keyword whose latest search was empty out of the fallen list', () => {
    const base = app([
      { country: 'us', fallen: 3, recentOf: { kw_us_4: null } },
    ]);
    base.rankingDaysByKeyword.set(
      'kw_us_4',
      (base.rankingDaysByKeyword.get('kw_us_4') ?? []).map((entry) =>
        entry.position === null ? { ...entry, resultCount: 0 } : entry,
      ),
    );

    const [detection] = detect([base]);

    expect(
      (
        detection.evidence as { droppedKeywords: { keywordId: string }[] }
      ).droppedKeywords.map((keyword) => keyword.keywordId),
    ).toEqual(['kw_us_1', 'kw_us_2', 'kw_us_3']);
  });

  describe('a drop that lasts', () => {
    it('keeps firing on day twenty against the stored level', () => {
      const [detection] = detect([anchored(lasting(fellAt(20)), day(20))]);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({
        visibilityBefore: 63.1,
        visibilityAfter: 20.2,
        visibilityDelta: 42.9,
        since: day(20),
      });
    });

    it('stops once visibility is back within the minimum drop', () => {
      expect(
        detect([
          anchored(
            lasting((offset) => (offset > 20 || offset <= 2 ? 2 : 30)),
            day(20),
          ),
        ]),
      ).toEqual([]);
    });

    it('stays quiet at the stored level though the sliding baseline is higher', () => {
      expect(detect([lasting(fellAt(5))])).toHaveLength(1);
      expect(
        detect([
          anchored(lasting(fellAt(5)), day(20), {
            ...STORED,
            visibilityBefore: 25,
          }),
        ]),
      ).toEqual([]);
    });

    describe('a stored level measured on keywords that left', () => {
      const SIX = [...ORIGINAL, 'kw_us_6'];
      const steady = lasting(
        (offset, keywordId) => (keywordId === SIX[0] ? 1 : 15),
        35,
        SIX,
      );
      const withKeywords = (
        base: ActionContextApp,
        change: (keywords: TrackedKeywordItem[]) => TrackedKeywordItem[],
      ): ActionContextApp => ({
        ...base,
        trackedKeywords: change(base.trackedKeywords),
        keywordsByCountry: new Map(
          [...base.keywordsByCountry].map(([country, keywords]) => [
            country,
            change(keywords),
          ]),
        ),
      });
      const leader = (keyword: TrackedKeywordItem) =>
        keyword.keywordId === SIX[0];
      const paused = withKeywords(steady, (keywords) =>
        keywords.map((keyword) =>
          leader(keyword) ? { ...keyword, active: false } : keyword,
        ),
      );
      const removed = withKeywords(steady, (keywords) =>
        keywords.filter((keyword) => !leader(keyword)),
      );
      const storedOnSix = { ...STORED, since: day(20), trackedKeywords: 6 };

      const falling = (positionAt: PositionAt, days = 35) =>
        withKeywords(lasting(positionAt, days, SIX), (keywords) =>
          keywords.map((keyword) =>
            leader(keyword) ? { ...keyword, active: false } : keyword,
          ),
        );
      const held = (detections: ReturnType<typeof detect>) =>
        detections.map((detection) => detection.withheld);

      it('measures a lasting drop again on the keywords that stayed', () => {
        const app = falling(fellAt(20));
        expect(detect([app])).toEqual([]);

        const [detection] = detect([anchored(app, day(20), storedOnSix)]);

        expect(detection.withheld).toBeUndefined();
        expect(detection.evidence).toMatchObject({
          since: day(20),
          trackedKeywords: 5,
        });
        const { visibilityBefore, visibilityAfter } =
          detection.evidence as RankInvestigateUnexplainedDropEvidence;
        expect(visibilityBefore - visibilityAfter).toBeGreaterThanOrEqual(
          UNEXPLAINED_MIN_VISIBILITY_DROP,
        );
      });

      it('lets the drop go once the keywords that stayed are back', () => {
        const recovered = falling((offset) =>
          offset > 20 || offset <= 2 ? 2 : 30,
        );

        expect(detect([anchored(recovered, day(20), storedOnSix)])).toEqual([]);
      });

      it('holds a drop the keywords that stayed never showed', () => {
        expect(held(detect([anchored(paused, day(20), storedOnSix)]))).toEqual([
          true,
        ]);
        expect(held(detect([anchored(removed, day(20), storedOnSix)]))).toEqual(
          [true],
        );
      });

      it("holds the drop once the anchor's baseline days left the stored checks", () => {
        expect(
          held(
            detect([
              anchored(falling(fellAt(22), 30), day(22), {
                ...storedOnSix,
                since: day(22),
              }),
            ]),
          ),
        ).toEqual([true]);
      });

      it('measures again only while the anchor leaves enough baseline days', () => {
        const sinceFor = (baselinePoints: number) =>
          35 - UNEXPLAINED_BASELINE_FROM_DAYS - baselinePoints;
        const anchoredAt = (offset: number) =>
          held(
            detect([
              anchored(falling(fellAt(offset)), day(offset), {
                ...storedOnSix,
                since: day(offset),
              }),
            ]),
          );

        expect(
          anchoredAt(sinceFor(UNEXPLAINED_MIN_BASELINE_POINTS - 1)),
        ).toEqual([true]);
        expect(anchoredAt(sinceFor(UNEXPLAINED_MIN_BASELINE_POINTS))).toEqual([
          undefined,
        ]);
      });

      it('holds a recovery the keywords that fell were not checked through', () => {
        const unchecked = new Set(['kw_us_2', 'kw_us_3']);
        const app = falling((offset, keywordId) => {
          if (!unchecked.has(keywordId)) return 2;
          if (offset <= 2) return undefined;
          return offset > 20 ? 2 : 30;
        });

        expect(held(detect([anchored(app, day(20), storedOnSix)]))).toEqual([
          true,
        ]);
      });

      it('holds a market that fell under the keyword minimum while its drop is anchored', () => {
        const few = withKeywords(steady, (keywords) => keywords.slice(2));

        expect(detect([few])).toEqual([]);
        expect(held(detect([anchored(few, day(20), storedOnSix)]))).toEqual([
          true,
        ]);
      });

      it('keeps the stored level while every keyword stays', () => {
        expect(detect([anchored(steady, day(20), storedOnSix)])).toHaveLength(
          1,
        );
      });
    });

    it('fires at exactly the minimum drop under the stored level', () => {
      const stored = (visibilityBefore: number) =>
        detect([
          anchored(lasting(fellAt(20)), day(20), {
            ...STORED,
            visibilityBefore,
          }),
        ]);

      expect(stored(20.2 + UNEXPLAINED_MIN_VISIBILITY_DROP)).toHaveLength(1);
      expect(stored(20.1 + UNEXPLAINED_MIN_VISIBILITY_DROP)).toEqual([]);
    });

    it('keeps the stored level while the sliding baseline is lower', () => {
      const sliding = detect([lasting(fellAt(10))]);
      const [detection] = detect([anchored(lasting(fellAt(10)), day(10))]);

      expect(sliding[0].evidence).toMatchObject({ visibilityBefore: 41.6 });
      expect(detection.evidence).toMatchObject({
        visibilityBefore: 63.1,
        visibilityAfter: 20.2,
      });
    });

    it('lets the anchor go after 27 days', () => {
      const since = (offset: number) =>
        detect([anchored(lasting(fellAt(offset), 40), day(offset))]);

      expect(since(RANK_ANCHOR_MAX_DAYS + 1)).toEqual([]);
      expect(since(RANK_ANCHOR_MAX_DAYS)).toHaveLength(1);
    });

    it('holds a fresh fall your later change explains', () => {
      const base = anchored(
        lasting((offset) => (offset > 20 ? 2 : offset > 4 ? 10 : 30)),
        day(20),
      );
      const detections = detect([{ ...base, changeEvents: [titleChange(5)] }]);

      expect(detections).toHaveLength(1);
      expect(detections[0].withheld).toBe(true);
      expect(actionFingerprint(detections[0])).toBe(
        actionFingerprint(LIVE_SUBJECT),
      );
    });

    it('keeps firing when the change before a fresh fall predates the anchor day', () => {
      const base = anchored(
        lasting((offset) => (offset > 10 ? 2 : offset > 4 ? 10 : 30)),
        day(10),
      );
      const [detection] = detect([
        { ...base, changeEvents: [titleChange(11)] },
      ]);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({ since: day(10) });
    });

    it('holds across a search change after the anchor day', () => {
      const detections = detectRankInvestigateUnexplainedDrop(
        actionContext([anchored(lasting(fellAt(20)), day(20))], {
          searchRevisionChanges: new Map([
            ['APP_STORE', [new Date(`${day(5)}T06:00:00.000Z`)]],
          ]),
        }),
        NOW,
      );

      expect(detections).toHaveLength(1);
      expect(detections[0].withheld).toBe(true);
      expect(actionFingerprint(detections[0])).toBe(
        actionFingerprint(LIVE_SUBJECT),
      );
    });

    it('leaves keywords added after the baseline out of the current level', () => {
      const added = ['kw_us_6', 'kw_us_7', 'kw_us_8'];
      const later = ['kw_us_9', 'kw_us_10', 'kw_us_11'];
      const firstDay = (keywordId: string) =>
        added.includes(keywordId) ? 25 : 15;
      const withAdded = (original: PositionAt) =>
        anchored(
          lasting(
            (offset, keywordId) =>
              ORIGINAL.includes(keywordId)
                ? original(offset, keywordId)
                : offset <= firstDay(keywordId)
                  ? null
                  : undefined,
            35,
            [...ORIGINAL, ...added, ...later],
          ),
          day(20),
        );

      const [detection] = detect([withAdded(fellAt(20))]);
      expect(detection.evidence).toMatchObject({
        visibilityBefore: 63.1,
        visibilityAfter: 20.2,
      });
      expect(
        detect([withAdded((offset) => (offset > 20 || offset <= 2 ? 2 : 30))]),
      ).toEqual([]);
    });

    it("reads nothing from a held row's placeholder", () => {
      const placeholder = {
        ...STORED,
        visibilityBefore: 0,
        visibilityAfter: 0,
        visibilityDelta: 0,
      };

      expect(
        detect([anchored(lasting(fellAt(20)), day(20), placeholder)]),
      ).toEqual(detect([lasting(fellAt(20))]));
    });

    it('stamps the first day on a new drop', () => {
      const [detection] = detect([app([{ country: 'us' }])]);

      expect(detection.evidence).toMatchObject({ since: day(0) });
    });
  });

  it('keeps firing when your last change is older than the window', () => {
    const [detection] = detect([
      app([{ country: 'us' }], { changeEvents: [titleChange(20)] }),
    ]);

    expect(detection.withheld).toBeUndefined();
    expect(detection.evidence).toMatchObject({ lastOwnChangeAt: day(20) });
  });

  it('treats a change on the cutoff day as outside the window when the fall has no clear first day', () => {
    const unclear = (changedDaysAgo: number) =>
      detect([
        app(
          [
            {
              country: 'us',
              base: 10,
              recent: 10,
              recentOf: { kw_us_1: 20, kw_us_2: 20, kw_us_3: 20 },
            },
          ],
          { changeEvents: [titleChange(changedDaysAgo)] },
        ),
      ]);
    const [onCutoff] = unclear(UNEXPLAINED_WINDOW_DAYS);
    const [inside] = unclear(UNEXPLAINED_WINDOW_DAYS - 1);

    expect(onCutoff.withheld).toBeUndefined();
    expect(inside.withheld).toBe(true);
  });

  it('scores confidence against the days the window holds', () => {
    const [detection] = detect([app([{ country: 'us', missing: [5] }])]);

    expect(detection.terms.confidence).toBeCloseTo(
      ((UNEXPLAINED_WINDOW_DAYS - 1) / UNEXPLAINED_WINDOW_DAYS) * 0.9,
      10,
    );
  });

  it('stays silent once visibility recovered within the tolerance', () => {
    expect(
      detect([app([{ country: 'us', base: 10, recent: 7, fallen: 3 }])]),
    ).toEqual([]);
  });

  it('does not read keywords tracked lately as a drop', () => {
    const days = 14;
    const positions = {
      ...keywordRows(
        'kw_old',
        10,
        Array.from({ length: days }, () => 2),
      ),
      ...keywordRows('kw_new', 10, trackedFrom(days, days / 2)),
    };

    expect(
      detect([contextApp(rankedSeries('us', positions, day(days - 1)))]),
    ).toEqual([]);
  });

  it('does not read keywords tracked inside the baseline as a drop', () => {
    const days = 14;
    const positions = {
      ...keywordRows(
        'kw_old',
        10,
        Array.from({ length: days }, () => 2),
      ),
      ...keywordRows('kw_new', 10, trackedFrom(days, 4)),
    };

    expect(
      detect([contextApp(rankedSeries('us', positions, day(days - 1)))]),
    ).toEqual([]);
  });

  it('holds the action while too few keywords were checked on both sides', () => {
    const days = 14;
    const detections = detect([
      contextApp(
        rankedSeries(
          'us',
          {
            ...keywordRows(
              'kw_kept',
              2,
              Array.from({ length: days }, () => 2),
            ),
            ...keywordRows('kw_missed', 3, [
              ...Array.from({ length: days - 3 }, () => 2),
              undefined,
              undefined,
              undefined,
            ]),
          },
          day(days - 1),
        ),
      ),
    ]);

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      rule: 'rank.investigate_unexplained_drop',
      country: 'us',
      keywordId: null,
      withheld: true,
      terms: { reach: 0, severity: 0, confidence: 0 },
    });
  });

  it('stays silent in a market with four keywords', () => {
    expect(detect([app([{ country: 'us', count: 4 }])])).toEqual([]);
  });

  it('stays silent in a thin market with four keywords', () => {
    expect(detect([app([{ country: 'us', count: 4, days: 5 }])])).toEqual([]);
  });

  describe('a baseline short of points', () => {
    const thinDays =
      UNEXPLAINED_BASELINE_FROM_DAYS + UNEXPLAINED_MIN_BASELINE_POINTS - 1;

    it('holds the action without three baseline points', () => {
      const detections = detect([app([{ country: 'us', days: thinDays }])]);

      expect(detections).toHaveLength(1);
      expect(detections[0]).toMatchObject({
        withheld: true,
        terms: { reach: 0, severity: 0, confidence: 0 },
        country: 'us',
        keywordId: null,
        discriminator: null,
      });
      expect(detections[0].evidence).toMatchObject({
        visibilityBefore: 0,
        visibilityAfter: 0,
        trackedKeywords: 5,
      });
    });

    it('judges the drop once the baseline holds three points', () => {
      const [detection] = detect([
        app([{ country: 'us', days: thinDays + 1 }]),
      ]);

      expect(detection.withheld).toBeUndefined();
    });

    it('holds under the fingerprint of the live action', () => {
      const [held] = detect([app([{ country: 'us', days: thinDays }])]);
      const [live] = detect([app([{ country: 'us', days: thinDays + 1 }])]);

      expect(actionFingerprint(held)).toBe(actionFingerprint(live));
    });
  });

  describe('a change of a market listing', () => {
    const markets = (changeEvents: ActionChangeEvent[], fallsAt = 2) =>
      detect([
        app(
          [
            { country: 'us', recent: 2 },
            { country: 'de', count: 5, fallsAt },
          ],
          { changeEvents },
        ),
      ]);

    it('withholds a market drop that a change of that market explains', () => {
      const detections = markets([titleChange(6, 'de')]);

      expect(detections).toHaveLength(1);
      expect(detections[0]).toMatchObject({ country: 'de', withheld: true });
      expect(detections[0].evidence).toMatchObject({
        country: 'de',
        lastOwnChangeAt: day(6),
      });
    });

    it('reports a market drop a later edit of that market cannot explain', () => {
      const [detection] = markets([titleChange(2, 'de')], 6);

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({ lastOwnChangeAt: day(2) });
    });

    it('withholds a market drop that followed its change within a week', () => {
      const [detection] = markets([titleChange(5, 'de')]);

      expect(detection.withheld).toBe(true);
    });

    it('reports a market drop that began more than a week after its change', () => {
      const [detection] = markets([titleChange(12, 'de')]);

      expect(detection.withheld).toBeUndefined();
    });

    it('keeps firing at home when only a market changed', () => {
      const [detection] = detect([
        app([{ country: 'us' }, { country: 'de', recent: 2 }], {
          changeEvents: [titleChange(10, 'de')],
        }),
      ]);

      expect(detection).toMatchObject({
        country: 'us',
        evidence: { lastOwnChangeAt: null },
      });
      expect(detection.withheld).toBeUndefined();
    });

    it('reads a market change inside the window only', () => {
      const [outside] = markets(
        [titleChange(UNEXPLAINED_WINDOW_DAYS, 'de')],
        6,
      );
      const [inside] = markets(
        [titleChange(UNEXPLAINED_WINDOW_DAYS - 1, 'de')],
        6,
      );

      expect(outside.withheld).toBeUndefined();
      expect(inside.withheld).toBe(true);
    });

    it('holds the market drop under the fingerprint of the live action', () => {
      const [held] = markets([titleChange(6, 'de')]);
      const [live] = markets([]);

      expect(actionFingerprint(held)).toBe(actionFingerprint(live));
    });
  });

  it('fires in another market whatever changed at home', () => {
    const detections = detect([
      app(
        [
          { country: 'us', recent: 2 },
          { country: 'de', count: 5 },
        ],
        { changeEvents: [titleChange(10)] },
      ),
    ]);

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      country: 'de',
      terms: { reach: 0.5 },
      evidence: { country: 'de', lastOwnChangeAt: null },
    });
    expect(detections[0].withheld).toBeUndefined();
  });

  it('caps confidence on a volatile series without damping another rule', () => {
    const [detection] = detect([app([{ country: 'us' }], {}, 50)]);

    expect(detection.terms.confidence).toBe(0.3);
    expect(detection.dampenedBy).toBeUndefined();
  });

  describe('one judgement for every rule of a run', () => {
    const fallingRun = () => {
      const falling = app([{ country: 'us', fallen: 3 }]);
      const reads = jest.spyOn(falling.rankingDaysByKeyword, 'get');
      return { context: actionContext([falling]), reads };
    };
    const droppedIn = (context: ActionContext, now = NOW) =>
      detectRankInvestigateUnexplainedDrop(context, now).map(
        ({ evidence }) =>
          (evidence as RankInvestigateUnexplainedDropEvidence).droppedKeywords
            .length,
      );

    it('judges a market once for every rule that asks', () => {
      const { context, reads } = fallingRun();
      const first = detectRankInvestigateUnexplainedDrop(context, NOW);
      const falls = unexplainedFalls(actionContext(context.apps), NOW);
      reads.mockClear();

      expect(detectRankInvestigateUnexplainedDrop(context, NOW)).toEqual(first);
      expect(unexplainedFalls(context, NOW)).toEqual(falls);
      expect(first).toHaveLength(1);
      expect(falls[0].keywordIds).toHaveLength(3);
      expect(reads).not.toHaveBeenCalled();
    });

    it('judges again for another day', () => {
      const { context, reads } = fallingRun();
      detectRankInvestigateUnexplainedDrop(context, NOW);
      reads.mockClear();
      const tomorrow = new Date(NOW.getTime() + 86_400_000);

      const [detection] = detectRankInvestigateUnexplainedDrop(
        context,
        tomorrow,
      );

      expect(reads).toHaveBeenCalled();
      expect(detection.evidence).toMatchObject({ since: day(-1) });
    });

    it('judges again for another context of the same app', () => {
      const { context, reads } = fallingRun();
      expect(droppedIn(context)).toEqual([3]);
      reads.mockClear();

      expect(droppedIn({ ...context, rankDropThreshold: 50 })).toEqual([0]);
      expect(reads).toHaveBeenCalled();
      expect(droppedIn(context)).toEqual([3]);
    });

    it('does not remember a judgement that failed', () => {
      const { context, reads } = fallingRun();
      reads.mockImplementationOnce(() => {
        throw new Error('bad data');
      });

      expect(() => detectRankInvestigateUnexplainedDrop(context, NOW)).toThrow(
        'bad data',
      );
      expect(droppedIn(context)).toEqual([3]);
    });
  });
});
