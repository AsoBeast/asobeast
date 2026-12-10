import {
  RankInvestigateDropEvidence,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type {
  ActionChangeEvent,
  ActionContext,
  ActionContextApp,
} from '../action-context';
import {
  detectRankInvestigateDrop,
  rankInvestigateDropDetector,
  REGRESSION_MIN_DROPPED_KEYWORDS,
  REGRESSION_MIN_OBSERVED_DAYS,
  REGRESSION_WINDOW_DAYS,
} from './rank-investigate-drop';
import { NO_TERMS } from '../action-impact';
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
}

const history = ({
  before = 2,
  after = [4, 4, 4, 4],
  beforeDays = REGRESSION_MIN_OBSERVED_DAYS,
  afterDays = REGRESSION_MIN_OBSERVED_DAYS,
}: History = {}) =>
  rankedSeries(
    'us',
    Object.fromEntries(
      KEYWORDS.map((item, index) => [
        item.keywordId,
        [
          ...Array.from({ length: beforeDays }, () => before),
          ...Array.from({ length: afterDays }, () => after[index]),
        ],
      ]),
    ),
    day(CHANGE_OFFSET + beforeDays),
    (keywordId) => KEYWORD_BY_ID.get(keywordId) ?? {},
  );

const change = (
  offset = CHANGE_OFFSET,
  field: ActionChangeEvent['field'] = 'title',
): ActionChangeEvent => ({
  field,
  capturedAt: new Date(NOW.getTime() - offset * 86_400_000),
});

const app = (overrides: Partial<ActionContextApp> = {}): ActionContextApp =>
  contextApp({
    ...history(),
    changeEvents: [change()],
    ...overrides,
  });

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

  it('gives a later change its own fingerprint discriminator', () => {
    const detections = detectRankInvestigateDrop(
      context([
        app({
          ...history({ beforeDays: 8, afterDays: 7 }),
          changeEvents: [change(CHANGE_OFFSET), change(CHANGE_OFFSET + 3)],
        }),
      ]),
      NOW,
    );

    expect(detections.map((detection) => detection.discriminator)).toEqual([
      day(CHANGE_OFFSET),
      day(CHANGE_OFFSET + 3),
    ]);
  });

  it('needs enough observed days on both sides of the change', () => {
    expect(
      detectRankInvestigateDrop(
        context([
          app(
            history({
              beforeDays: REGRESSION_MIN_OBSERVED_DAYS - 1,
              afterDays: REGRESSION_MIN_OBSERVED_DAYS - 1,
            }),
          ),
        ]),
        NOW,
      ),
    ).toEqual([]);
  });

  it('stays silent when there is no visibility history at all', () => {
    expect(
      detectRankInvestigateDrop(
        context([app(history({ beforeDays: 0, afterDays: 0 }))]),
        NOW,
      ),
    ).toEqual([]);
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
