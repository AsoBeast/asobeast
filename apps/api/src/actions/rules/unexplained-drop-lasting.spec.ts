import type {
  RankInvestigateUnexplainedDropEvidence,
  Store,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { ActionAnchor } from '../action-anchors';
import type { ActionChangeEvent, ActionContextApp } from '../action-context';
import { actionFingerprint } from '../action-fingerprint';
import { heldKeywords } from './held-keywords';
import { detectRankInvestigateUnexplainedDrop } from './rank-investigate-unexplained-drop';
import {
  actionContext,
  contextApp,
  rankedSeries,
} from './rule-context.fixture';

const FALL_DAY = Date.UTC(2026, 6, 1);
const HISTORY_DAYS = 34;
const KEYWORDS = Array.from({ length: 10 }, (_, index) => `kw_${index + 1}`);
const FALLEN = KEYWORDS.slice(0, 4);

const SUBJECT = {
  rule: 'rank.investigate_unexplained_drop' as const,
  appId: 'app_1',
  store: 'APP_STORE' as const,
  country: 'us',
  keywordId: null,
  discriminator: null,
};

type PositionOn = (
  dropDay: number,
  keywordId: string,
) => number | null | undefined;

const dateOf = (dropDay: number): string =>
  new Date(FALL_DAY + (dropDay - 1) * 86_400_000).toISOString().slice(0, 10);

const fellFor =
  (days: number, fallen: readonly string[] = FALLEN, to = 20): PositionOn =>
  (dropDay, keywordId) =>
    dropDay >= 1 && dropDay <= days && fallen.includes(keywordId) ? to : 7;

interface Scenario {
  positionOn: PositionOn;
  runs: readonly number[];
  keywords?: readonly string[];
  onDay?: (app: ActionContextApp, dropDay: number) => ActionContextApp;
  searchChangedOn?: number;
}

interface Run {
  state: 'live' | 'held' | 'silent';
  fell: number | null;
  since: string | undefined;
  holds: string[];
}

const appOn = (
  { positionOn, keywords = KEYWORDS, onDay = (app) => app }: Scenario,
  dropDay: number,
  anchor: ActionAnchor | null,
): ActionContextApp =>
  onDay(
    contextApp({
      ...rankedSeries(
        'us',
        Object.fromEntries(
          keywords.map((keywordId) => [
            keywordId,
            Array.from({ length: HISTORY_DAYS + 1 }, (_, index) =>
              positionOn(dropDay - HISTORY_DAYS + index, keywordId),
            ),
          ]),
        ),
        dateOf(dropDay - HISTORY_DAYS),
      ),
      anchors:
        anchor === null
          ? new Map()
          : new Map([[actionFingerprint(SUBJECT), anchor]]),
    }),
    dropDay,
  );

const searchChanges = (
  { searchChangedOn }: Scenario,
  dropDay: number,
): ReadonlyMap<Store, readonly Date[]> =>
  searchChangedOn === undefined || dropDay < searchChangedOn
    ? new Map()
    : new Map([
        ['APP_STORE', [new Date(`${dateOf(searchChangedOn)}T01:00:00.000Z`)]],
      ]);

function follow(scenario: Scenario): Run[] {
  let anchor: ActionAnchor | null = null;
  let missed = false;
  return scenario.runs.map((dropDay) => {
    const now = new Date(`${dateOf(dropDay)}T03:00:00.000Z`);
    const context = actionContext([appOn(scenario, dropDay, anchor)], {
      searchRevisionChanges: searchChanges(scenario, dropDay),
    });
    const [detection] = detectRankInvestigateUnexplainedDrop(context, now);
    const holds = [...heldKeywords(context, now).keys()].map(
      (key) => key.split(':')[2],
    );
    if (detection === undefined) {
      if (missed) anchor = null;
      missed = true;
      return { state: 'silent', fell: null, since: undefined, holds };
    }
    missed = false;
    const evidence =
      detection.evidence as RankInvestigateUnexplainedDropEvidence;
    if (!detection.withheld) {
      anchor = { since: evidence.since ?? dateOf(dropDay), evidence };
    }
    return {
      state: detection.withheld ? 'held' : 'live',
      fell: evidence.droppedKeywords.length,
      since: evidence.since,
      holds,
    };
  });
}

const titleChangedOn = (dropDay: number): ActionChangeEvent => ({
  field: 'title',
  capturedAt: new Date(`${dateOf(dropDay)}T01:00:00.000Z`),
  country: 'us',
});

const daysFrom = (first: number, last: number): number[] =>
  Array.from({ length: last - first + 1 }, (_, index) => first + index);

const statesOf = (runs: readonly Run[]) => runs.map(({ state }) => state);

const statesAndCounts = (runs: readonly Run[]) =>
  runs.map(({ state, fell }) => [state, fell]);

const withKeywords = (
  app: ActionContextApp,
  change: (keywords: TrackedKeywordItem[]) => TrackedKeywordItem[],
): ActionContextApp => ({
  ...app,
  trackedKeywords: change(app.trackedKeywords),
  keywordsByCountry: new Map([['us', change(app.trackedKeywords)]]),
});

const paused =
  (keywordIds: readonly string[], fromDay: number): Scenario['onDay'] =>
  (app, dropDay) =>
    dropDay < fromDay
      ? app
      : withKeywords(app, (keywords) =>
          keywords.map((keyword) =>
            keywordIds.includes(keyword.keywordId)
              ? { ...keyword, active: false }
              : keyword,
          ),
        );

const removed =
  (keywordIds: readonly string[], fromDay: number): Scenario['onDay'] =>
  (app, dropDay) =>
    dropDay < fromDay
      ? app
      : withKeywords(app, (keywords) =>
          keywords.filter(({ keywordId }) => !keywordIds.includes(keywordId)),
        );

const backFrom =
  (day: number, keywordIds: readonly string[]): PositionOn =>
  (dropDay, keywordId) =>
    dropDay >= day && keywordIds.includes(keywordId)
      ? 7
      : fellFor(60)(dropDay, keywordId);

describe('an unexplained drop that lasts', () => {
  describe('four keywords down while visibility barely moved', () => {
    it('stays open, names the keywords and holds their advice for 14 days', () => {
      const runs = follow({ positionOn: fellFor(60), runs: daysFrom(2, 18) });

      expect(runs.slice(0, 15)).toEqual(
        daysFrom(2, 16).map(() => ({
          state: 'live',
          fell: FALLEN.length,
          since: dateOf(2),
          holds: FALLEN,
        })),
      );
      expect(statesOf(runs.slice(15))).toEqual(['silent', 'silent']);
    });

    it('stays open through a second run on the day it opened', () => {
      expect(
        statesOf(follow({ positionOn: fellFor(60), runs: [2, 2, 3, 4] })),
      ).toEqual(['live', 'live', 'live', 'live']);
    });

    it('reads no recovery into days without any ranking check', () => {
      const runs = follow({
        positionOn: (dropDay, keywordId) =>
          dropDay === 3 || dropDay === 4
            ? undefined
            : fellFor(60)(dropDay, keywordId),
        runs: daysFrom(2, 6),
      });

      expect(statesAndCounts(runs)).toEqual(
        daysFrom(2, 6).map(() => ['live', FALLEN.length]),
      );
    });

    it('holds while only the fallen keywords go unchecked', () => {
      const runs = follow({
        positionOn: (dropDay, keywordId) =>
          dropDay >= 3 && dropDay <= 6 && FALLEN.includes(keywordId)
            ? undefined
            : fellFor(60)(dropDay, keywordId),
        runs: daysFrom(2, 8),
      });

      expect(statesOf(runs)).toEqual([
        'live',
        'live',
        'live',
        'held',
        'held',
        'live',
        'live',
      ]);
      expect(runs.map(({ holds }) => holds)).toEqual(runs.map(() => FALLEN));
    });

    it('stays open while two keywords take turns around the threshold', () => {
      const turns: PositionOn = (dropDay, keywordId) => {
        if (dropDay < 3) return fellFor(60)(dropDay, keywordId);
        if (keywordId === FALLEN[0]) return dropDay % 2 === 0 ? 20 : 11;
        if (keywordId === FALLEN[1]) return dropDay % 2 === 0 ? 11 : 20;
        return fellFor(60)(dropDay, keywordId);
      };

      expect(
        statesOf(follow({ positionOn: turns, runs: daysFrom(2, 10) })),
      ).toEqual(daysFrom(2, 10).map(() => 'live'));
    });

    it('lets a real recovery go', () => {
      expect(
        statesOf(
          follow({ positionOn: backFrom(6, FALLEN), runs: daysFrom(2, 9) }),
        ),
      ).toEqual([
        'live',
        'live',
        'live',
        'live',
        'silent',
        'silent',
        'silent',
        'silent',
      ]);
    });

    it.each([
      { back: 1, after: ['live', 3] },
      { back: 2, after: ['silent', null] },
    ])('follows the keywords that are left once $back are back', (partial) => {
      const runs = follow({
        positionOn: backFrom(6, FALLEN.slice(0, partial.back)),
        runs: daysFrom(5, 8),
      });

      expect(statesAndCounts(runs)).toEqual([
        ['live', FALLEN.length],
        partial.after,
        partial.after,
        partial.after,
      ]);
    });

    it('names no keyword added after the fall', () => {
      const added = ['kw_new_1', 'kw_new_2', 'kw_new_3'];
      const runs = follow({
        keywords: [...KEYWORDS, ...added],
        positionOn: (dropDay, keywordId) =>
          added.includes(keywordId)
            ? dropDay < 4
              ? undefined
              : null
            : fellFor(60)(dropDay, keywordId),
        runs: daysFrom(2, 16),
      });

      expect(runs.map(({ state, holds }) => [state, holds])).toEqual(
        daysFrom(2, 16).map(() => ['live', FALLEN]),
      );
    });

    it('stays open in a volatile market', () => {
      const runs = follow({
        positionOn: fellFor(60),
        runs: daysFrom(2, 8),
        onDay: (app) => ({
          ...app,
          volatilityByKeyword: new Map(
            KEYWORDS.map((keywordId) => [keywordId, 60]),
          ),
        }),
      });

      expect(statesAndCounts(runs)).toEqual(
        daysFrom(2, 8).map(() => ['live', FALLEN.length]),
      );
    });

    it('is held from the day the store changes its search', () => {
      const runs = follow({
        positionOn: fellFor(60),
        runs: daysFrom(2, 8),
        searchChangedOn: 5,
      });

      expect(statesOf(runs)).toEqual([
        'live',
        'live',
        'live',
        'held',
        'held',
        'held',
        'held',
      ]);
    });
  });

  describe('a keyword that leaves while the others are down', () => {
    const leaves = [
      { how: 'paused', leave: paused },
      { how: 'removed', leave: removed },
    ];

    it.each(leaves)('stays open with three left after one is $how', (row) => {
      const runs = follow({
        positionOn: fellFor(60),
        runs: daysFrom(2, 10),
        onDay: row.leave(FALLEN.slice(0, 1), 5),
      });

      expect(statesAndCounts(runs)).toEqual([
        ['live', 4],
        ['live', 4],
        ['live', 4],
        ...daysFrom(5, 10).map(() => ['live', 3]),
      ]);
    });

    it.each(leaves)('waits with two left after two are $how', (row) => {
      const runs = follow({
        positionOn: fellFor(60),
        runs: daysFrom(4, 10),
        onDay: row.leave(FALLEN.slice(0, 2), 5),
      });

      expect(runs.map(({ state, holds }) => [state, holds])).toEqual([
        ['live', FALLEN],
        ...daysFrom(5, 10).map(() => ['held', FALLEN.slice(2)]),
      ]);
    });

    it('waits for a keyword paused days before another one is back', () => {
      const runs = follow({
        positionOn: backFrom(8, FALLEN.slice(1, 2)),
        runs: daysFrom(4, 10),
        onDay: paused(FALLEN.slice(0, 1), 5),
      });

      expect(runs.map(({ state, holds }) => [state, holds])).toEqual([
        ['live', FALLEN],
        ...daysFrom(5, 7).map(() => ['live', FALLEN.slice(1)]),
        ...daysFrom(8, 10).map(() => ['held', FALLEN.slice(2)]),
      ]);
    });

    it('holds only the advice of a keyword that is still down', () => {
      const runs = follow({
        positionOn: backFrom(7, FALLEN.slice(2, 3)),
        runs: daysFrom(4, 8),
        onDay: paused(FALLEN.slice(0, 2), 5),
      });

      expect(runs.map(({ state, holds }) => [state, holds])).toEqual([
        ['live', FALLEN],
        ['held', FALLEN.slice(2)],
        ['held', FALLEN.slice(2)],
        ['held', FALLEN.slice(3)],
        ['held', FALLEN.slice(3)],
      ]);
    });

    it.each(leaves)(
      'lets the drop go once the others are back after two are $how',
      (row) => {
        const runs = follow({
          positionOn: backFrom(7, FALLEN.slice(2)),
          runs: daysFrom(5, 9),
          onDay: row.leave(FALLEN.slice(0, 2), 6),
        });

        expect(statesOf(runs)).toEqual([
          'live',
          'held',
          'silent',
          'silent',
          'silent',
        ]);
      },
    );

    it('judges the drop beside a keyword paused long before it', () => {
      const onDay = paused(['kw_10'], -10);

      expect(
        statesOf(
          follow({ positionOn: fellFor(60), runs: daysFrom(2, 16), onDay }),
        ),
      ).toEqual(daysFrom(2, 16).map(() => 'live'));
      expect(
        statesOf(
          follow({
            positionOn: backFrom(6, FALLEN),
            runs: daysFrom(5, 7),
            onDay,
          }),
        ),
      ).toEqual(['live', 'silent', 'silent']);
    });
  });

  describe('once the 14 days are over', () => {
    it('no longer waits for a market left with four keywords', () => {
      const runs = follow({
        positionOn: fellFor(60),
        runs: daysFrom(2, 18),
        onDay: removed(KEYWORDS.slice(4), 5),
      });

      expect(statesOf(runs.slice(-4))).toEqual([
        'held',
        'held',
        'silent',
        'silent',
      ]);
    });

    it('reports a fresh fall as a new one', () => {
      const runs = follow({
        positionOn: (dropDay, keywordId) =>
          dropDay >= 17 && KEYWORDS.slice(5, 9).includes(keywordId)
            ? 20
            : fellFor(60)(dropDay, keywordId),
        runs: daysFrom(2, 19),
      });

      expect(
        runs.slice(-4).map(({ state, holds, since }) => [state, holds, since]),
      ).toEqual([
        ['live', FALLEN, dateOf(2)],
        ['silent', [], undefined],
        ['live', KEYWORDS.slice(5, 9), dateOf(18)],
        ['live', KEYWORDS.slice(5, 9), dateOf(18)],
      ]);
    });
  });

  it('keeps a larger drop that eases under 5 points while its keywords are down', () => {
    const runs = follow({
      positionOn: (dropDay, keywordId) =>
        dropDay >= 1 && KEYWORDS.slice(0, 5).includes(keywordId)
          ? dropDay < 6
            ? 30
            : 14
          : 7,
      runs: daysFrom(4, 12),
    });

    expect(statesAndCounts(runs)).toEqual(
      daysFrom(4, 12).map(() => ['live', 5]),
    );
  });

  it.each([
    { beside: 'every keyword kept', onDay: undefined },
    { beside: 'a keyword paused before it', onDay: paused(['kw_10'], -10) },
  ])(
    'holds a larger drop that other keywords make up for, with $beside',
    ({ onDay }) => {
      const runs = follow({
        positionOn: (dropDay, keywordId) => {
          if (dropDay < 1) return 7;
          if (KEYWORDS.slice(0, 5).includes(keywordId)) return 30;
          return dropDay < 8 ? 7 : 1;
        },
        runs: daysFrom(4, 10),
        onDay,
      });

      expect(statesOf(runs)).toEqual([
        ...daysFrom(4, 7).map(() => 'live'),
        ...daysFrom(8, 10).map(() => 'held'),
      ]);
    },
  );

  it('holds no advice once the store changed its search, however long ago', () => {
    const runs = follow({
      positionOn: fellFor(60, KEYWORDS.slice(0, 6), 60),
      runs: daysFrom(2, 28),
      searchChangedOn: 5,
    });

    expect(runs.map(({ state, holds }) => [state, holds.length])).toEqual([
      ...daysFrom(2, 4).map(() => ['live', 6]),
      ...daysFrom(5, 28).map(() => ['held', 0]),
    ]);
  });

  it('holds only the keywords it named after a change of your own', () => {
    const runs = follow({
      positionOn: (dropDay, keywordId) =>
        dropDay >= 9 && !FALLEN.includes(keywordId)
          ? 60
          : fellFor(60)(dropDay, keywordId),
      runs: daysFrom(7, 12),
      onDay: (app, dropDay) =>
        dropDay < 8 ? app : { ...app, changeEvents: [titleChangedOn(8)] },
    });

    expect(runs.map(({ state, holds }) => [state, holds])).toEqual([
      ['live', FALLEN],
      ['live', FALLEN],
      ...daysFrom(9, 12).map(() => ['held', FALLEN]),
    ]);
  });

  describe('a small second fall after a change of your own', () => {
    const SECOND = KEYWORDS.slice(4, 8);
    const ownChange: Scenario['onDay'] = (app, dropDay) =>
      dropDay < 8 ? app : { ...app, changeEvents: [titleChangedOn(8)] };

    it.each([
      { first: 'small', to: 20, lastDay: 16 },
      { first: 'large', to: 60, lastDay: 24 },
    ])('is never added to an older $first drop', ({ to, lastDay }) => {
      const runs = follow({
        positionOn: (dropDay, keywordId) =>
          dropDay >= 9 && SECOND.includes(keywordId)
            ? 20
            : fellFor(60, FALLEN, to)(dropDay, keywordId),
        runs: daysFrom(7, lastDay),
        onDay: ownChange,
      });

      expect(runs.map(({ state, holds }) => [state, holds])).toEqual([
        ['live', FALLEN],
        ['live', FALLEN],
        ...daysFrom(9, lastDay).map(() => ['held', FALLEN]),
      ]);
    });

    it.each([
      { first: 'small', to: 20, lastLow: 11 },
      { first: 'large', to: 60, lastLow: 11 },
      { first: 'large', to: 60, lastLow: 17 },
    ])(
      'lets an older $first drop go once the keywords it names are back after day $lastLow',
      ({ to, lastLow }) => {
        const runs = follow({
          positionOn: (dropDay, keywordId) => {
            if (dropDay >= 9 && SECOND.includes(keywordId)) return 20;
            return fellFor(lastLow, FALLEN, to)(dropDay, keywordId);
          },
          runs: daysFrom(7, lastLow + 2),
          onDay: ownChange,
        });

        expect(statesOf(runs)).toEqual([
          'live',
          'live',
          ...daysFrom(9, lastLow).map(() => 'held'),
          'silent',
          'silent',
        ]);
      },
    );

    it('holds a drop that names fewer than three after they are back', () => {
      const runs = follow({
        positionOn: (dropDay, keywordId) => {
          if (dropDay >= 9 && KEYWORDS.slice(7).includes(keywordId)) return 20;
          if (dropDay < 1 || KEYWORDS.slice(8).includes(keywordId)) return 7;
          if (keywordId === KEYWORDS[0]) return dropDay < 10 ? 60 : 7;
          return 11;
        },
        runs: daysFrom(7, 12),
        onDay: ownChange,
      });

      expect(statesAndCounts(runs)).toEqual([
        ['live', 1],
        ['live', 1],
        ...daysFrom(9, 12).map(() => ['held', 0]),
      ]);
    });

    it('stays out of a large drop when the change came right after it', () => {
      const runs = follow({
        positionOn: (dropDay, keywordId) =>
          dropDay >= 5 && SECOND.includes(keywordId)
            ? 20
            : fellFor(60, FALLEN, 60)(dropDay, keywordId),
        runs: daysFrom(2, 27),
        onDay: (app, dropDay) =>
          dropDay < 4 ? app : { ...app, changeEvents: [titleChangedOn(4)] },
      });

      expect(runs.map(({ holds }) => holds)).toEqual(runs.map(() => FALLEN));
    });

    it('is added when it began more than a week after the change', () => {
      const runs = follow({
        positionOn: (dropDay, keywordId) =>
          dropDay >= 13 && SECOND.includes(keywordId)
            ? 20
            : fellFor(60)(dropDay, keywordId),
        runs: daysFrom(2, 14),
        onDay: (app, dropDay) =>
          dropDay < 4 ? app : { ...app, changeEvents: [titleChangedOn(4)] },
      });

      expect(statesOf(runs)).toEqual(runs.map(() => 'live'));
      expect(runs.at(-1)?.holds).toEqual([...FALLEN, ...SECOND]);
    });
  });

  it('names the fallen keywords of a large drop after the first week', () => {
    const runs = follow({
      positionOn: fellFor(60, KEYWORDS.slice(0, 6), 60),
      runs: daysFrom(2, 28),
    });

    expect(runs.map(({ state, fell }) => [state, fell])).toEqual(
      daysFrom(2, 28).map(() => ['live', 6]),
    );
    expect(runs.at(-1)?.holds).toEqual(KEYWORDS.slice(0, 6));
  });
});
