import type { ActionChangeEvent, ActionContextApp } from '../action-context';
import { scoreImpact } from '../action-impact';
import { actionFingerprint } from '../action-fingerprint';
import { detectRankInvestigateDrop } from './rank-investigate-drop';
import {
  detectRankInvestigateUnexplainedDrop,
  rankInvestigateUnexplainedDropDetector,
  UNEXPLAINED_BASELINE_FROM_DAYS,
  UNEXPLAINED_MIN_BASELINE_POINTS,
  UNEXPLAINED_WINDOW_DAYS,
} from './rank-investigate-unexplained-drop';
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
          return offset >= 3 ? base : latest;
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
      app([{ country: 'us' }], { changeEvents: [titleChange(10)] }),
    ]);

    const [detection] = detectRankInvestigateUnexplainedDrop(context, NOW);
    const explained = detectRankInvestigateDrop(context, NOW);

    expect(detection).toMatchObject({
      withheld: true,
      evidence: { lastOwnChangeAt: day(10) },
    });
    expect(explained).toHaveLength(1);
    expect(explained[0]).toMatchObject({ appId: 'app_1', country: 'us' });
  });

  it('keeps firing when your last change is older than the window', () => {
    const [detection] = detect([
      app([{ country: 'us' }], { changeEvents: [titleChange(20)] }),
    ]);

    expect(detection.withheld).toBeUndefined();
    expect(detection.evidence).toMatchObject({ lastOwnChangeAt: day(20) });
  });

  it('treats a change on the cutoff day as outside the window', () => {
    const [onCutoff] = detect([
      app([{ country: 'us' }], {
        changeEvents: [titleChange(UNEXPLAINED_WINDOW_DAYS)],
      }),
    ]);
    const [inside] = detect([
      app([{ country: 'us' }], {
        changeEvents: [titleChange(UNEXPLAINED_WINDOW_DAYS - 1)],
      }),
    ]);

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
    const markets = (changeEvents: ActionChangeEvent[]) =>
      detect([
        app(
          [
            { country: 'us', recent: 2 },
            { country: 'de', count: 5 },
          ],
          { changeEvents },
        ),
      ]);

    it('withholds a market drop that a change of that market explains', () => {
      const detections = markets([titleChange(10, 'de')]);

      expect(detections).toHaveLength(1);
      expect(detections[0]).toMatchObject({ country: 'de', withheld: true });
      expect(detections[0].evidence).toMatchObject({
        country: 'de',
        lastOwnChangeAt: day(10),
      });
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
      const [outside] = markets([titleChange(UNEXPLAINED_WINDOW_DAYS, 'de')]);
      const [inside] = markets([
        titleChange(UNEXPLAINED_WINDOW_DAYS - 1, 'de'),
      ]);

      expect(outside.withheld).toBeUndefined();
      expect(inside.withheld).toBe(true);
    });

    it('holds the market drop under the fingerprint of the live action', () => {
      const [held] = markets([titleChange(10, 'de')]);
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
});
