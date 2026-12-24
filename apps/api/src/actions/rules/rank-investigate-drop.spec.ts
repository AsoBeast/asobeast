import {
  RankInvestigateDropEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import {
  type ActionChangeEvent,
  type ActionContext,
  type ActionContextApp,
  CONTEXT_WINDOW_DAYS,
} from '../action-context';
import {
  blamedChangeDay,
  detectRankInvestigateDrop,
  rankInvestigateDropDetector,
  REGRESSION_MEAN_DAYS,
  REGRESSION_MIN_DROPPED_KEYWORDS,
  REGRESSION_MIN_OBSERVED_DAYS,
  REGRESSION_ONSET_MAX_DAYS,
  REGRESSION_WINDOW_DAYS,
} from './rank-investigate-drop';
import { NO_TERMS } from '../action-impact';
import { runDetectors, scoreDetection } from '../detections';
import { VOLATILITY_THRESHOLD } from './serp-volatility';
import {
  actionContext,
  contextApp,
  keywordRows,
  rankedSeries,
  trackedFrom,
} from './rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const day = (offset: number): string =>
  new Date(NOW.getTime() - offset * 86_400_000).toISOString().slice(0, 10);

const CHANGE_OFFSET = 6;
const CHANGED_AT = day(CHANGE_OFFSET);

const keyword = (
  keywordId: string,
  overrides: Partial<TrackedKeywordItem> = {},
): TrackedKeywordItem => ({
  keywordId,
  text: `phrase ${keywordId}`,
  country: 'us',
  source: 'MANUAL',
  active: true,
  latestPosition: 20,
  latestDepth: 200,
  previousPosition: 4,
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

const KEYWORDS = ['kw_1', 'kw_2', 'kw_3', 'kw_4'].map((id) => keyword(id));
const KEYWORD_BY_ID = new Map(KEYWORDS.map((item) => [item.keywordId, item]));

interface History {
  before?: number;
  after?: (number | null)[];
  beforeDays?: number;
  afterDays?: number;
  country?: string;
  changeOffset?: number;
}

const history = ({
  before = 2,
  after = [4, 4, 4, 4],
  beforeDays = REGRESSION_MIN_OBSERVED_DAYS,
  afterDays = REGRESSION_MIN_OBSERVED_DAYS,
  country = 'us',
  changeOffset = CHANGE_OFFSET,
}: History = {}) =>
  rankedSeries(
    country,
    Object.fromEntries(
      KEYWORDS.map((item, index) => [
        item.keywordId,
        [
          ...Array.from({ length: beforeDays }, () => before),
          ...Array.from({ length: afterDays }, () => after[index]),
        ],
      ]),
    ),
    day(changeOffset + beforeDays),
    (keywordId) => ({ ...KEYWORD_BY_ID.get(keywordId), country }),
  );

const change = (
  offset = CHANGE_OFFSET,
  field: ActionChangeEvent['field'] = 'title',
  country = 'us',
): ActionChangeEvent => ({
  field,
  country,
  capturedAt: new Date(NOW.getTime() - offset * 86_400_000),
});

const app = (overrides: Partial<ActionContextApp> = {}): ActionContextApp =>
  contextApp({
    ...history(),
    changeEvents: [change()],
    ...overrides,
  });

const series = (
  fromOffset: number,
  positionAt: (offset: number, keywordId: string) => number | null,
) =>
  rankedSeries(
    'us',
    Object.fromEntries(
      KEYWORDS.map(({ keywordId }) => [
        keywordId,
        Array.from({ length: fromOffset + 1 }, (_, index) =>
          positionAt(fromOffset - index, keywordId),
        ),
      ]),
    ),
    day(fromOffset),
    (keywordId) => KEYWORD_BY_ID.get(keywordId) ?? {},
  );

const context = (apps: ActionContextApp[]): ActionContext =>
  actionContext(apps);

const evidenceOf = (
  detections: ReturnType<typeof detectRankInvestigateDrop>,
): RankInvestigateDropEvidence =>
  detections[0].evidence as RankInvestigateDropEvidence;

describe('rank.investigate_drop', () => {
  it('registers for its rule', () => {
    expect(rankInvestigateDropDetector.rule).toBe('rank.investigate_drop');
  });

  it('returns nothing for an empty context', () => {
    expect(detectRankInvestigateDrop(context([]), NOW)).toEqual([]);
  });

  it('fires on a visibility fall after an indexed metadata change', () => {
    const detections = detectRankInvestigateDrop(context([app()]), NOW);

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      rule: 'rank.investigate_drop',
      appId: 'app_1',
      country: 'us',
      keywordId: null,
      discriminator: CHANGED_AT,
    });
    expect(evidenceOf(detections)).toMatchObject({
      changedAt: CHANGED_AT,
      fields: ['title'],
      visibilityBefore: 63.1,
      visibilityAfter: 43.1,
      visibilityDelta: 20,
      windowDays: REGRESSION_WINDOW_DAYS,
      trackedKeywords: 4,
    });
  });

  it("ignores a change of another market's listing", () => {
    expect(
      detectRankInvestigateDrop(
        context([
          app({ changeEvents: [change(CHANGE_OFFSET, 'title', 'de')] }),
        ]),
        NOW,
      ),
    ).toEqual([]);
  });

  it("fires in a market after that market's own change", () => {
    const detections = detectRankInvestigateDrop(
      context([
        app({
          ...history({ country: 'de' }),
          changeEvents: [change(CHANGE_OFFSET, 'title', 'de')],
        }),
      ]),
      NOW,
    );

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      rule: 'rank.investigate_drop',
      country: 'de',
      discriminator: CHANGED_AT,
    });
    expect(evidenceOf(detections)).toMatchObject({
      visibilityDelta: 20,
      trackedKeywords: 4,
    });
  });

  it("does not blame a market's drop on a change of the home listing", () => {
    expect(
      detectRankInvestigateDrop(
        context([app({ ...history({ country: 'de' }) })]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('fires on a cluster of rank drops even when visibility barely moved', () => {
    const detections = detectRankInvestigateDrop(
      context([app(history({ before: 9, after: [9, 14, 14, 14] }))]),
      NOW,
    );

    expect(detections).toHaveLength(1);
    expect(evidenceOf(detections).droppedKeywords).toHaveLength(
      REGRESSION_MIN_DROPPED_KEYWORDS,
    );
    expect(detections[0].terms.reach).toBe(REGRESSION_MIN_DROPPED_KEYWORDS / 4);
  });

  it('stays silent below both the visibility and keyword thresholds', () => {
    expect(
      detectRankInvestigateDrop(
        context([app(history({ before: 9, after: [9, 9, 14, 14] }))]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('fires at exactly the visibility drop threshold', () => {
    expect(
      detectRankInvestigateDrop(
        context([app(history({ before: 2, after: [2, 2, 2, 4] }))]),
        NOW,
      ),
    ).toHaveLength(1);
  });

  it('does not blame a listing change for keywords tracked the same day', () => {
    const days = 14;
    const positions = {
      ...keywordRows(
        'kw_old',
        10,
        Array.from({ length: days }, () => 2),
      ),
      ...keywordRows('kw_new', 10, trackedFrom(days, days - 1 - CHANGE_OFFSET)),
    };

    expect(
      detectRankInvestigateDrop(
        context([
          contextApp({
            ...rankedSeries('us', positions, day(days - 1)),
            changeEvents: [change(CHANGE_OFFSET, 'subtitle')],
          }),
        ]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('does not blame a listing change for keywords tracked just before it', () => {
    const days = 14;
    const positions = {
      ...keywordRows(
        'kw_old',
        10,
        Array.from({ length: days }, () => 2),
      ),
      ...keywordRows('kw_new', 10, trackedFrom(days, days - 2 - CHANGE_OFFSET)),
    };

    expect(
      detectRankInvestigateDrop(
        context([
          contextApp({
            ...rankedSeries('us', positions, day(days - 1)),
            changeEvents: [change(CHANGE_OFFSET, 'subtitle')],
          }),
        ]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('holds the action while too few keywords were checked on both sides', () => {
    const days = 14;
    const positions = {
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
    };

    const detections = detectRankInvestigateDrop(
      context([
        contextApp({
          ...rankedSeries('us', positions, day(days - 1)),
          changeEvents: [change(CHANGE_OFFSET, 'subtitle')],
        }),
      ]),
      NOW,
    );

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      rule: 'rank.investigate_drop',
      discriminator: CHANGED_AT,
      withheld: true,
      terms: { reach: 0, severity: 0, confidence: 0 },
    });
    expect(detections[0]).not.toHaveProperty('dampenedBy');
  });

  it('stays silent when there was no indexed change at all', () => {
    expect(
      detectRankInvestigateDrop(context([app({ changeEvents: [] })]), NOW),
    ).toEqual([]);
  });

  it('ignores changes to fields the store does not index for search', () => {
    for (const field of ['price', 'icon', 'screenshots', 'whatsNew'] as const) {
      expect(
        detectRankInvestigateDrop(
          context([app({ changeEvents: [change(CHANGE_OFFSET, field)] })]),
          NOW,
        ),
      ).toEqual([]);
    }
  });

  it.each([14, 20, 26])(
    'keeps blaming a change %i days old while its drop lasts',
    (changeOffset) => {
      const [detection] = detectRankInvestigateDrop(
        context([
          app({
            ...history({ changeOffset, afterDays: changeOffset + 1 }),
            changeEvents: [change(changeOffset)],
          }),
        ]),
        NOW,
      );

      expect(detection.withheld).toBeUndefined();
      expect(detection.evidence).toMatchObject({
        changedAt: day(changeOffset),
        windowDays: REGRESSION_WINDOW_DAYS,
      });
    },
  );

  it('reads change days as far back as the context leaves room to compare before them', () => {
    expect(
      REGRESSION_WINDOW_DAYS +
        REGRESSION_MIN_OBSERVED_DAYS +
        REGRESSION_MEAN_DAYS,
    ).toBe(CONTEXT_WINDOW_DAYS);
  });

  it('ignores a change older than the window', () => {
    expect(
      detectRankInvestigateDrop(
        context([app({ changeEvents: [change(REGRESSION_WINDOW_DAYS + 1)] })]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('treats the cutoff day as outside the window', () => {
    const shifted = (days: number): Date =>
      new Date(NOW.getTime() + days * 86_400_000);

    expect(
      detectRankInvestigateDrop(
        context([app()]),
        shifted(REGRESSION_WINDOW_DAYS - CHANGE_OFFSET),
      ),
    ).toEqual([]);
    expect(
      detectRankInvestigateDrop(
        context([app()]),
        shifted(REGRESSION_WINDOW_DAYS - CHANGE_OFFSET - 1),
      ),
    ).toHaveLength(1);
  });

  it('groups several changes on one day into a single action', () => {
    const detections = detectRankInvestigateDrop(
      context([
        app({
          changeEvents: [
            change(CHANGE_OFFSET, 'title'),
            change(CHANGE_OFFSET, 'subtitle'),
          ],
        }),
      ]),
      NOW,
    );

    expect(detections).toHaveLength(1);
    expect(evidenceOf(detections).fields).toEqual(['subtitle', 'title']);
  });

  it('gives the change before a second drop its own discriminator', () => {
    const detections = detectRankInvestigateDrop(
      context([
        app({
          ...series(17, (offset) =>
            (offset <= 12 && offset >= 10) || offset <= 5 ? 30 : 2,
          ),
          changeEvents: [change(12), change(5)],
        }),
      ]),
      NOW,
    );

    expect(detections.map((detection) => detection.discriminator)).toEqual([
      day(5),
    ]);
  });

  describe('a search that listed no apps', () => {
    const emptied = (
      base: ActionContextApp,
      keywordIds: readonly string[],
    ): ActionContextApp => {
      for (const keywordId of keywordIds) {
        base.rankingDaysByKeyword.set(
          keywordId,
          (base.rankingDaysByKeyword.get(keywordId) ?? []).map((entry) =>
            entry.position === null ? { ...entry, resultCount: 0 } : entry,
          ),
        );
      }
      return base;
    };

    it('leaves a keyword whose latest search was empty out of the fallen list', () => {
      const detections = detectRankInvestigateDrop(
        context([
          emptied(app(history({ before: 2, after: [30, 30, 30, null] })), [
            'kw_4',
          ]),
        ]),
        NOW,
      );

      expect(
        evidenceOf(detections).droppedKeywords.map((item) => item.keywordId),
      ).toEqual(['kw_1', 'kw_2', 'kw_3']);
    });

    it('does not fire on empty searches alone', () => {
      const ids = Array.from({ length: 10 }, (_, index) => `kw_${index + 1}`);
      const base = contextApp({
        ...rankedSeries(
          'us',
          Object.fromEntries(
            ids.map((keywordId, index) => [
              keywordId,
              Array.from({ length: 12 }, (_, offset) =>
                index < 3 && offset >= 12 - CHANGE_OFFSET ? null : 100,
              ),
            ]),
          ),
          day(CHANGE_OFFSET + 6),
        ),
        changeEvents: [change()],
      });

      expect(
        detectRankInvestigateDrop(
          context([emptied(base, ids.slice(0, 3))]),
          NOW,
        ),
      ).toEqual([]);
    });
  });

  describe('a fall seen on one checked day only', () => {
    const liveOf = (
      fallsAt: number,
      [before, after]: [number, number | null],
      fallen = KEYWORDS.length,
    ) =>
      detectRankInvestigateDrop(
        actionContext([
          app(
            series(CHANGE_OFFSET + 7, (offset, keywordId) =>
              offset <= fallsAt &&
              KEYWORDS.findIndex((item) => item.keywordId === keywordId) <
                fallen
                ? after
                : before,
            ),
          ),
        ]),
        NOW,
      ).map(({ withheld }) => withheld !== true);

    it('waits for a second day when every keyword left the results', () => {
      expect(liveOf(0, [2, null])).toEqual([false]);
      expect(liveOf(1, [2, null])).toEqual([true]);
    });

    it('waits for a second day when three keywords fell', () => {
      expect(liveOf(0, [5, 11], 3)).toEqual([false]);
      expect(liveOf(1, [5, 11], 3)).toEqual([true]);
    });

    it('keeps the confirmed fall after an older change while a newer one waits', () => {
      const fallen = ['kw_1', 'kw_2', 'kw_3'];
      const detections = detectRankInvestigateDrop(
        actionContext([
          app({
            ...series(21, (offset, keywordId) => {
              if (offset === 0) return null;
              return offset <= 12 && fallen.includes(keywordId) ? 9 : 2;
            }),
            changeEvents: [change(14), change(5)],
          }),
        ]),
        NOW,
      );

      expect(
        detections.map(({ discriminator, withheld }) => ({
          discriminator,
          withheld,
        })),
      ).toEqual([
        { discriminator: day(5), withheld: true },
        { discriminator: day(14), withheld: undefined },
      ]);
    });

    it('keeps the fall away from the unexplained rule while it waits', () => {
      const blamedOn = (fallsAt: number) =>
        blamedChangeDay({
          app: app(
            series(CHANGE_OFFSET + 7, (offset) =>
              offset <= fallsAt ? null : 2,
            ),
          ),
          country: 'us',
          rankDropThreshold: 5,
          searchChanges: [],
          now: NOW,
        });

      expect(blamedOn(0)).toBe(CHANGED_AT);
      expect(blamedOn(1)).toBe(CHANGED_AT);
      expect(blamedOn(-1)).toBeNull();
    });
  });

  describe('when the drop began', () => {
    const fallFrom = (dropOffset: number) =>
      series(17, (offset) => (offset <= dropOffset ? 30 : 2));

    it('stays silent for a drop that began ten days after the change', () => {
      expect(
        detectRankInvestigateDrop(
          context([app({ ...fallFrom(2), changeEvents: [change(12)] })]),
          NOW,
        ),
      ).toEqual([]);
    });

    it('blames a change the drop followed within a week', () => {
      const detections = detectRankInvestigateDrop(
        context([app({ ...fallFrom(4), changeEvents: [change(9)] })]),
        NOW,
      );

      expect(detections).toHaveLength(1);
      expect(detections[0].discriminator).toBe(day(9));
      expect(detections[0].withheld).toBeUndefined();
    });

    it('treats the seventh day as inside and the eighth as outside', () => {
      expect(
        detectRankInvestigateDrop(
          context([
            app({
              ...fallFrom(3),
              changeEvents: [change(3 + REGRESSION_ONSET_MAX_DAYS)],
            }),
          ]),
          NOW,
        ),
      ).toHaveLength(1);
      expect(
        detectRankInvestigateDrop(
          context([
            app({
              ...fallFrom(3),
              changeEvents: [change(4 + REGRESSION_ONSET_MAX_DAYS)],
            }),
          ]),
          NOW,
        ),
      ).toEqual([]);
    });

    it('blames only the latest change before the drop', () => {
      const detections = detectRankInvestigateDrop(
        context([
          app({ ...fallFrom(4), changeEvents: [change(10), change(6)] }),
        ]),
        NOW,
      );

      expect(detections.map((detection) => detection.discriminator)).toEqual([
        day(6),
      ]);
    });

    it('blames no older change while the latest one before the drop is too fresh to judge', () => {
      const market = app({
        ...fallFrom(2),
        changeEvents: [change(6, 'subtitle'), change(3, 'title')],
      });

      expect(
        detectRankInvestigateDrop(context([market]), NOW).map(
          ({ discriminator, withheld }) => ({ discriminator, withheld }),
        ),
      ).toEqual([{ discriminator: day(3), withheld: true }]);
      expect(
        blamedChangeDay({
          app: market,
          country: 'us',
          rankDropThreshold: 5,
          searchChanges: [],
          now: NOW,
        }),
      ).toBeNull();
    });

    it('keeps blaming the change before the drop while a later change is too fresh to judge', () => {
      const detections = detectRankInvestigateDrop(
        context([
          app({ ...fallFrom(4), changeEvents: [change(9), change(2)] }),
        ]),
        NOW,
      );

      expect(
        detections.map(({ discriminator, withheld }) => ({
          discriminator,
          withheld,
        })),
      ).toEqual([
        { discriminator: day(2), withheld: true },
        { discriminator: day(9), withheld: undefined },
      ]);
    });

    it('blames the change before a fall in a market with a paused keyword', () => {
      const pausedAfter = 7;
      const detections = detectRankInvestigateDrop(
        context([
          app({
            ...rankedSeries(
              'us',
              {
                ...Object.fromEntries(
                  KEYWORDS.map(({ keywordId }, index) => [
                    keywordId,
                    Array.from({ length: 18 }, (_, at) =>
                      index < 2 && 17 - at <= 4 ? 40 : 2,
                    ),
                  ]),
                ),
                kw_paused: Array.from({ length: 18 }, (_, at) =>
                  17 - at >= pausedAfter ? 2 : undefined,
                ),
              },
              day(17),
              (keywordId) =>
                KEYWORD_BY_ID.get(keywordId) ??
                keyword(keywordId, { active: false }),
            ),
            changeEvents: [change(8, 'subtitle')],
          }),
        ]),
        NOW,
      );

      expect(detections).toHaveLength(1);
      expect(detections[0]).toMatchObject({ discriminator: day(8) });
      expect(detections[0].withheld).toBeUndefined();
      expect(evidenceOf(detections).fields).toEqual(['subtitle']);
    });

    it('holds a fall judged on too few active keywords while a paused one is still checked', () => {
      const falling = (_: unknown, at: number) => (17 - at <= 4 ? 40 : 2);
      const detections = detectRankInvestigateDrop(
        context([
          app({
            ...rankedSeries(
              'us',
              {
                kw_1: Array.from({ length: 18 }, falling),
                kw_2: Array.from({ length: 18 }, falling),
                kw_paused: Array.from({ length: 18 }, () => 2),
              },
              day(17),
              (keywordId) =>
                KEYWORD_BY_ID.get(keywordId) ??
                keyword(keywordId, { active: false }),
            ),
            changeEvents: [change(8, 'subtitle')],
          }),
        ]),
        NOW,
      );

      expect(
        detections.map(({ discriminator, withheld }) => ({
          discriminator,
          withheld,
        })),
      ).toEqual([{ discriminator: day(8), withheld: true }]);
    });

    it('names only the fields of the change it blames', () => {
      const detections = detectRankInvestigateDrop(
        context([
          app({
            ...fallFrom(4),
            changeEvents: [
              change(8, 'title'),
              change(5, 'description'),
              change(5, 'subtitle'),
            ],
          }),
        ]),
        NOW,
      );

      expect(detections).toHaveLength(1);
      expect(detections[0].discriminator).toBe(day(5));
      expect(evidenceOf(detections).fields).toEqual([
        'description',
        'subtitle',
      ]);
    });

    it('keeps a keyword cluster that fell right after the change', () => {
      const detections = detectRankInvestigateDrop(
        context([
          app({
            ...series(17, (offset, keywordId) =>
              offset <= 5 && keywordId !== 'kw_4' ? 35 : 20,
            ),
            changeEvents: [change(6)],
          }),
        ]),
        NOW,
      );

      expect(detections).toHaveLength(1);
      expect(evidenceOf(detections).visibilityDelta).toBeLessThan(5);
      expect(evidenceOf(detections).droppedKeywords).toHaveLength(3);
    });

    it('blames a release that carried a keyword field edit', () => {
      const detections = detectRankInvestigateDrop(
        context([
          app({
            ...fallFrom(4),
            changeEvents: [change(5, 'version')],
            keywordFieldSaves: [
              {
                localization: 'en-US',
                savedAt: new Date(NOW.getTime() - 8 * 86_400_000),
              },
            ],
          }),
        ]),
        NOW,
      );

      expect(detections).toHaveLength(1);
      expect(detections[0].discriminator).toBe(day(5));
      expect(evidenceOf(detections).fields).toEqual(['version']);
    });

    it('ignores a dip that recovered before today', () => {
      expect(
        detectRankInvestigateDrop(
          context([
            app({
              ...series(17, (offset) =>
                offset === 5 || offset === 4 ? 30 : 2,
              ),
              changeEvents: [change(6)],
            }),
          ]),
          NOW,
        ),
      ).toEqual([]);
    });
  });

  it('holds the action while either side has too few observed days', () => {
    const detections = detectRankInvestigateDrop(
      context([
        app(
          history({
            beforeDays: REGRESSION_MIN_OBSERVED_DAYS - 1,
            afterDays: REGRESSION_MIN_OBSERVED_DAYS - 1,
          }),
        ),
      ]),
      NOW,
    );

    expect(detections).toHaveLength(1);
    expect(detections[0]).toMatchObject({
      rule: 'rank.investigate_drop',
      country: 'us',
      discriminator: CHANGED_AT,
      withheld: true,
      terms: NO_TERMS,
    });
  });

  it('holds a market action whose history before the change thinned out', () => {
    const live = detectRankInvestigateDrop(
      context([
        app({
          ...history({ country: 'de' }),
          changeEvents: [change(CHANGE_OFFSET, 'title', 'de')],
        }),
      ]),
      NOW,
    );
    const thinned = detectRankInvestigateDrop(
      context([
        app({
          ...history({
            country: 'de',
            beforeDays: REGRESSION_MIN_OBSERVED_DAYS - 1,
          }),
          changeEvents: [change(CHANGE_OFFSET, 'title', 'de')],
        }),
      ]),
      NOW,
    );

    expect(thinned).toHaveLength(1);
    expect(thinned[0].withheld).toBe(true);
    expect(scoreDetection(thinned[0]).fingerprint).toBe(
      scoreDetection(live[0]).fingerprint,
    );
  });

  it('holds a market action whose keywords have no checks at all', () => {
    const live = detectRankInvestigateDrop(context([app()]), NOW);
    const unchecked = detectRankInvestigateDrop(
      context([app(history({ beforeDays: 0, afterDays: 0 }))]),
      NOW,
    );

    expect(unchecked).toHaveLength(1);
    expect(unchecked[0]).toMatchObject({ withheld: true, terms: NO_TERMS });
    expect(scoreDetection(unchecked[0]).fingerprint).toBe(
      scoreDetection(live[0]).fingerprint,
    );
  });

  describe('across a store search change', () => {
    const revisedOn = (offset: number): ActionContext =>
      actionContext([app()], {
        searchRevisionChanges: new Map([
          ['APP_STORE', [new Date(`${day(offset)}T05:00:00.000Z`)]],
        ]),
      });

    it('holds a comparison whose days straddle the change', () => {
      const detections = detectRankInvestigateDrop(revisedOn(8), NOW);

      expect(detections).toHaveLength(1);
      expect(detections[0]).toMatchObject({
        withheld: true,
        terms: NO_TERMS,
        evidence: { visibilityBefore: null, visibilityAfter: null },
      });
    });

    it('leaves out a keyword whose earlier check predates the change', () => {
      const unchecked = Array.from({ length: 5 }, () => undefined);
      const positions = {
        kw_steady: Array.from({ length: 14 }, () => 2),
        ...keywordRows('kw_fallen', 3, [
          2,
          2,
          ...unchecked,
          ...Array.from({ length: 7 }, () => 30),
        ]),
      };
      const contextAt = (changes: Date[]) =>
        actionContext(
          [
            contextApp({
              ...rankedSeries('us', positions, day(13)),
              changeEvents: [change()],
            }),
          ],
          { searchRevisionChanges: new Map([['APP_STORE', changes]]) },
        );

      const live = detectRankInvestigateDrop(contextAt([]), NOW);
      const revised = detectRankInvestigateDrop(
        contextAt([new Date(`${day(10)}T05:00:00.000Z`)]),
        NOW,
      );

      expect(live[0].withheld).toBeUndefined();
      expect(revised).toHaveLength(1);
      expect(revised[0].withheld).toBe(true);
    });

    it('stays live through runDetectors after a recent change it does not cross', () => {
      const { detections } = runDetectors(revisedOn(10), NOW, () => undefined);
      const drops = detections.filter(
        (detection) => detection.rule === 'rank.investigate_drop',
      );

      expect(drops).toHaveLength(1);
      expect(drops[0].withheld).toBeUndefined();
      expect(drops[0].terms).not.toEqual(NO_TERMS);
    });

    it('keeps a comparison made wholly after the change live', () => {
      const detections = detectRankInvestigateDrop(revisedOn(30), NOW);

      expect(detections).toHaveLength(1);
      expect(detections[0].withheld).toBeUndefined();
    });
  });

  it('treats recovery within tolerance as resolved', () => {
    const recovered = detectRankInvestigateDrop(
      context([app(history({ before: 20, after: [25, 25, 25, 25] }))]),
      NOW,
    );

    expect(recovered).toEqual([]);
  });

  it('damps confidence and flags the advisory on churning results', () => {
    const detections = detectRankInvestigateDrop(
      context([
        app({
          volatilityByKeyword: new Map(
            KEYWORDS.map((item) => [item.keywordId, VOLATILITY_THRESHOLD + 10]),
          ),
        }),
      ]),
      NOW,
    );

    expect(detections[0].terms.confidence).toBeLessThanOrEqual(0.3);
    expect(detections[0].dampenedBy).toBe('serp.hold_volatile');
    expect(evidenceOf(detections).meanVolatility).toBe(
      VOLATILITY_THRESHOLD + 10,
    );
  });
});
