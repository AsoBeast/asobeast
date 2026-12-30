import { actionFingerprint } from '../action-fingerprint';
import {
  dateOf,
  daysFrom,
  KEYWORDS,
  paused,
  PositionOn,
  replay,
  Replay,
  Scenario,
} from './rank-drop-replay.fixture';

const FALLEN = KEYWORDS.slice(0, 6);
const AFTER_CHANGE = 'rank.investigate_drop';
const UNEXPLAINED = 'rank.investigate_unexplained_drop';

type Fall = readonly [day: number, position: number | null];

const steps =
  (keywordIds: readonly string[], ...falls: readonly Fall[]): PositionOn =>
  (dropDay, keywordId) => {
    const fall = falls.filter(([day]) => dropDay >= day).at(-1);
    return fall !== undefined && keywordIds.includes(keywordId) ? fall[1] : 3;
  };

const unchecked =
  (
    days: readonly number[],
    keywordIds: readonly string[],
    positionOn: PositionOn,
  ): PositionOn =>
  (dropDay, keywordId) =>
    days.includes(dropDay) && keywordIds.includes(keywordId)
      ? undefined
      : positionOn(dropDay, keywordId);

const reportsOf = ({ days }: Replay, rule: string) =>
  days.map(
    (actions) => actions.find((action) => action.rule === rule)?.reported,
  );

describe('fallen keywords that go unchecked for five days', () => {
  it.each([4, 5, 8, 14])(
    'keeps the one action about your change open from day %i',
    (from) => {
      const result = replay({
        positionOn: unchecked(
          daysFrom(from, from + 4),
          FALLEN,
          steps(FALLEN, [1, 9]),
        ),
        changedOn: [0],
        runs: daysFrom(4, 24),
      });

      expect(result.opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
      expect(reportsOf(result, AFTER_CHANGE)).not.toContain('missed');
      expect(reportsOf(result, AFTER_CHANGE)).not.toContain(undefined);
    },
  );

  it.each([
    { keywordIds: FALLEN, to: 9, from: 17 },
    { keywordIds: KEYWORDS.slice(0, 2), to: 60, from: 5 },
  ])(
    'keeps an unexplained drop open from day $from',
    ({ keywordIds, to, from }) => {
      const result = replay({
        positionOn: unchecked(
          daysFrom(from, from + 4),
          keywordIds,
          steps(keywordIds, [1, to]),
        ),
        runs: daysFrom(3, 24),
      });

      expect(result.opened).toEqual([{ rule: UNEXPLAINED, day: 3 }]);
      expect(reportsOf(result, UNEXPLAINED)).not.toContain('missed');
      expect(reportsOf(result, UNEXPLAINED)).not.toContain(undefined);
    },
  );

  it('closes the action once the keywords are checked again and back', () => {
    const { opened, days } = replay({
      positionOn: unchecked(
        daysFrom(8, 12),
        FALLEN,
        steps(FALLEN, [1, 9], [13, 3]),
      ),
      changedOn: [0],
      runs: daysFrom(4, 16),
    });

    expect(opened).toHaveLength(1);
    expect(days.map(([action]) => action?.reported)).toEqual([
      ...daysFrom(4, 9).map(() => 'live'),
      ...daysFrom(10, 12).map(() => 'held'),
      'missed',
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('does not wait for keywords whose last check before the gap was one bad day', () => {
    const [first, second, ...others] = FALLEN;
    const { days } = replay({
      positionOn: unchecked(daysFrom(9, 20), others, (dropDay, keywordId) =>
        others.includes(keywordId)
          ? steps(others, [1, 9], [4, 3], [8, null])(dropDay, keywordId)
          : steps([first, second], [1, 60], [11, 3])(dropDay, keywordId),
      ),
      changedOn: [0],
      runs: daysFrom(4, 16),
    });

    expect(days.slice(0, 6).flat()).toHaveLength(6);
    expect(days.at(-1)).toEqual([]);
  });

  it('waits no longer than the 27 days of the change', () => {
    const { days } = replay({
      positionOn: unchecked(daysFrom(8, 40), FALLEN, steps(FALLEN, [1, 9])),
      changedOn: [0],
      runs: daysFrom(4, 28),
    });

    expect(days.slice(-3).map(([action]) => action?.reported)).toEqual([
      'held',
      'missed',
      undefined,
    ]);
  });

  it('keeps an unexplained drop without a paused keyword while two are unchecked and the others back', () => {
    const [first, second, ...others] = FALLEN;
    const result = replay({
      positionOn: unchecked(
        daysFrom(8, 12),
        [first, second],
        (dropDay, keywordId) =>
          others.includes(keywordId)
            ? steps(others, [1, 12], [8, 3])(dropDay, keywordId)
            : steps([first, second], [1, 60])(dropDay, keywordId),
      ),
      onDay: paused(['kw_10'], 4),
      runs: daysFrom(2, 16),
    });

    expect(result.opened).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
    expect(reportsOf(result, UNEXPLAINED)).not.toContain('missed');
    expect(reportsOf(result, UNEXPLAINED)).not.toContain(undefined);
  });
});

const both =
  (
    first: PositionOn,
    others: readonly string[],
    second: PositionOn,
  ): PositionOn =>
  (dropDay, keywordId) =>
    (others.includes(keywordId) ? second : first)(dropDay, keywordId);

const closedOn =
  (closedDay: number, changedDay: number): Scenario['onDay'] =>
  (app, dropDay) =>
    dropDay <= closedDay
      ? app
      : {
          ...app,
          closedDrops: new Map([
            [
              actionFingerprint({
                rule: AFTER_CHANGE,
                appId: app.id,
                store: app.store,
                country: 'us',
                keywordId: null,
                discriminator: dateOf(changedDay),
              }),
              dateOf(closedDay),
            ],
          ]),
        };

describe('a drop after your change that gets deeper', () => {
  it.each([5, 7, 8, 9, 10, 14, 16, 20])(
    'stays one action that takes in the deeper fall on day %i',
    (deeperOn) => {
      const { opened, days } = replay({
        positionOn: steps(FALLEN, [1, 9], [deeperOn, 30]),
        changedOn: [0],
        runs: daysFrom(4, 26),
      });

      expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
      expect(days.at(-1)).toEqual([
        expect.objectContaining({
          rule: AFTER_CHANGE,
          reported: 'live',
          points: 17.9,
          named: FALLEN,
        }),
      ]);
    },
  );

  it.each([9, 14, 20])(
    'opens nothing about the fall on day %i once the change is too old to judge',
    (deeperOn) => {
      const { opened, days } = replay({
        positionOn: steps(FALLEN, [1, 9], [deeperOn, 30]),
        changedOn: [0],
        runs: daysFrom(4, 40),
      });

      expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
      expect(days.at(-1)).toEqual([]);
    },
  );

  it.each([21, 23, 25, 26])(
    'names the keywords unranked from day %i as soon as the change is too old to judge',
    (deeperOn) => {
      const { opened, days } = replay({
        positionOn: steps(FALLEN, [1, 9], [deeperOn, null]),
        changedOn: [0],
        runs: daysFrom(4, 27),
      });

      expect(opened).toEqual([
        { rule: AFTER_CHANGE, day: 4 },
        { rule: UNEXPLAINED, day: 27 },
      ]);
      expect(days.at(-1)).toContainEqual(
        expect.objectContaining({
          rule: UNEXPLAINED,
          reported: 'live',
          named: FALLEN,
        }),
      );
    },
  );

  it('reports three keywords that fell further from day 24 although another slipped on the last told day', () => {
    const few = KEYWORDS.slice(0, 3);
    const { opened } = replay({
      positionOn: both(
        steps(few, [1, 14], [24, 60]),
        ['kw_5'],
        steps(['kw_5'], [20, 4], [23, 3]),
      ),
      changedOn: [0],
      runs: daysFrom(4, 34),
    });

    expect(opened).toEqual([
      { rule: AFTER_CHANGE, day: 4 },
      { rule: UNEXPLAINED, day: 27 },
    ]);
  });

  it('reports keywords unranked from day 25 after a first fall too small to open anything', () => {
    const few = KEYWORDS.slice(0, 3);
    const { opened } = replay({
      positionOn: unchecked(
        [26],
        KEYWORDS,
        both(
          (day, keywordId) => (few.includes(keywordId) ? 20 : 3),
          few,
          (day) => {
            if (day < 1) return 20;
            return day < 25 ? 27 : null;
          },
        ),
      ),
      changedOn: [0],
      runs: daysFrom(4, 34),
    });

    expect(opened).toEqual([{ rule: UNEXPLAINED, day: 27 }]);
  });

  it.each([28, 30])(
    'reports a fall on day %i the first action can no longer take in',
    (deeperOn) => {
      const { opened } = replay({
        positionOn: steps(FALLEN, [1, 9], [deeperOn, 30]),
        changedOn: [0],
        runs: daysFrom(4, 40),
      });

      expect(opened).toEqual([
        { rule: AFTER_CHANGE, day: 4 },
        { rule: UNEXPLAINED, day: deeperOn + 1 },
      ]);
    },
  );

  it('stays one action when the first step was too small to name a keyword', () => {
    const { opened } = replay({
      positionOn: steps(FALLEN, [1, 7], [9, 30]),
      changedOn: [0],
      runs: daysFrom(4, 26),
    });

    expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('stays one action after one good day of the first fall', () => {
    const { opened } = replay({
      positionOn: steps(FALLEN, [1, 9], [5, 3], [6, 9], [10, 30]),
      changedOn: [0],
      runs: daysFrom(4, 26),
    });

    expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('stays one action after one good day of some keywords more than a week after your change', () => {
    const { opened } = replay({
      positionOn: both(
        steps(FALLEN, [1, 9], [14, 30]),
        FALLEN.slice(0, 3),
        steps(FALLEN, [1, 9], [9, 3], [10, 9], [14, 30]),
      ),
      changedOn: [0],
      runs: daysFrom(4, 26),
    });

    expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('opens nothing about a small deeper fall once the change is too old to judge', () => {
    const few = FALLEN.slice(0, 3);
    const { opened } = replay({
      positionOn: steps(few, [1, 12], [20, 60]),
      changedOn: [0],
      runs: daysFrom(4, 40),
    });

    expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('finds the change the drop is blamed on behind a later harmless one', () => {
    const { opened } = replay({
      positionOn: steps(FALLEN, [1, 9], [20, null]),
      changedOn: [0, 5],
      runs: daysFrom(4, 33),
    });

    expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('leaves a later fall of other keywords its own action', () => {
    const others = KEYWORDS.slice(5);
    const { opened } = replay({
      positionOn: both(
        steps(KEYWORDS.slice(0, 4), [1, 9]),
        others,
        steps(others, [11, 30]),
      ),
      changedOn: [0],
      runs: daysFrom(4, 26),
    });

    expect(opened).toEqual([
      { rule: AFTER_CHANGE, day: 4 },
      { rule: UNEXPLAINED, day: 12 },
    ]);
  });

  it('opens nothing for one bad day of other keywords', () => {
    const others = KEYWORDS.slice(5);
    const { opened } = replay({
      positionOn: both(
        steps(KEYWORDS.slice(0, 4), [1, 9]),
        others,
        steps(others, [12, null], [13, 3]),
      ),
      changedOn: [0],
      runs: daysFrom(4, 26),
    });

    expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('does not take a keyword that slipped one place for part of the first drop', () => {
    const slipped = KEYWORDS.slice(3, 7);
    const { opened } = replay({
      positionOn: both(
        steps(KEYWORDS.slice(0, 3), [1, 12]),
        slipped,
        steps(slipped, [2, 4], [14, 60]),
      ),
      changedOn: [0],
      runs: daysFrom(4, 26),
    });

    expect(opened).toEqual([
      { rule: AFTER_CHANGE, day: 4 },
      { rule: UNEXPLAINED, day: 15 },
    ]);
  });

  it('leaves a fall of other keywords its own action while the first ones go unchecked', () => {
    const first = KEYWORDS.slice(0, 3);
    const others = KEYWORDS.slice(3, 9);
    const { opened } = replay({
      positionOn: unchecked(
        daysFrom(5, 40),
        first,
        both(steps(first, [1, 30]), others, steps(others, [12, 30])),
      ),
      changedOn: [0],
      runs: daysFrom(4, 26),
    });

    expect(opened).toEqual([
      { rule: AFTER_CHANGE, day: 4 },
      { rule: UNEXPLAINED, day: 13 },
    ]);
  });

  it('opens its own action once you closed the first one before the deeper fall', () => {
    const { opened } = replay({
      positionOn: steps(FALLEN, [1, 9], [9, 30]),
      changedOn: [0],
      onDay: closedOn(6, 0),
      runs: daysFrom(4, 26),
    });

    expect(opened).toContainEqual({ rule: UNEXPLAINED, day: 12 });
  });

  it.each([8, 9])(
    'opens its own action when you closed the first one on day %i, before it showed the fall of day 9',
    (closedDay) => {
      const { opened } = replay({
        positionOn: steps(FALLEN, [1, 9], [9, null]),
        changedOn: [0],
        onDay: closedOn(closedDay, 0),
        runs: daysFrom(4, 26),
      });

      expect(opened).toEqual([
        { rule: AFTER_CHANGE, day: 4 },
        { rule: UNEXPLAINED, day: 12 },
      ]);
    },
  );

  it('opens its own action when you closed the first one the day before a fall that went unchecked', () => {
    const { opened } = replay({
      positionOn: unchecked(
        daysFrom(21, 27),
        FALLEN,
        steps(FALLEN, [1, 9], [20, null]),
      ),
      changedOn: [0],
      onDay: closedOn(19, 0),
      runs: daysFrom(4, 34),
    });

    expect(opened).toEqual([
      { rule: AFTER_CHANGE, day: 4 },
      { rule: UNEXPLAINED, day: expect.any(Number) as number },
    ]);
  });

  it('opens nothing when you closed the first one after it showed the deeper fall', () => {
    const { opened } = replay({
      positionOn: steps(FALLEN, [1, 9], [9, 30]),
      changedOn: [0],
      onDay: closedOn(11, 0),
      runs: daysFrom(4, 26),
    });

    expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it.each([
    [18, 19],
    [20, 21],
    [20, 22],
    [22, 23],
  ])(
    'opens nothing later when the fall began on day %i and you closed the first one on day %i',
    (deeperOn, closedDay) => {
      const { opened } = replay({
        positionOn: steps(FALLEN, [1, 9], [deeperOn, null]),
        changedOn: [0],
        onDay: closedOn(closedDay, 0),
        runs: daysFrom(4, 33),
      });

      expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
    },
  );

  it.each([22, 23, 24, 25])(
    'opens nothing about the fall of day %i you closed a day later once the days before your change are gone',
    (deeperOn) => {
      const { opened } = replay({
        positionOn: steps(FALLEN, [1, 9], [deeperOn, null]),
        changedOn: [0],
        onDay: closedOn(deeperOn + 1, 0),
        runs: daysFrom(4, 44),
      });

      expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
    },
  );

  it('opens a fall that began after you closed the first one although the days before your change are gone', () => {
    const { opened } = replay({
      positionOn: steps(FALLEN, [1, 9], [33, null]),
      changedOn: [0],
      onDay: closedOn(26, 0),
      runs: daysFrom(4, 40),
    });

    expect(opened).toEqual([
      { rule: AFTER_CHANGE, day: 4 },
      { rule: UNEXPLAINED, day: 34 },
    ]);
  });

  it('opens a new fall to the level you closed after a recovery the stored days still show', () => {
    const { opened } = replay({
      positionOn: steps(FALLEN, [1, 9], [20, null], [23, 3], [28, null]),
      changedOn: [0],
      onDay: closedOn(22, 0),
      runs: daysFrom(4, 40),
    });

    expect(opened).toEqual([
      { rule: AFTER_CHANGE, day: 4 },
      { rule: UNEXPLAINED, day: 30 },
    ]);
  });

  it.each([
    { closed: 22, back: 24, again: 32, opens: 34 },
    { closed: 21, back: 25, again: 29, opens: 35 },
  ])(
    'opens a new fall of three keywords on day $again by less than the visibility threshold after you closed the first one on day $closed',
    ({ closed, back, again, opens }) => {
      const { opened } = replay({
        positionOn: steps(KEYWORDS.slice(0, 3), [1, 9], [back, 3], [again, 9]),
        changedOn: [0],
        onDay: closedOn(closed, 0),
        runs: daysFrom(4, 40),
      });

      expect(opened).toEqual([
        { rule: AFTER_CHANGE, day: 4 },
        { rule: UNEXPLAINED, day: opens },
      ]);
    },
  );

  it('keeps three keywords down after you closed their drop in spite of one good day', () => {
    const { opened } = replay({
      positionOn: steps(KEYWORDS.slice(0, 3), [1, 9], [27, 3], [28, 9]),
      changedOn: [0],
      onDay: closedOn(22, 0),
      runs: daysFrom(4, 40),
    });

    expect(opened).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('opens a new fall to the level you closed once the keywords had been back', () => {
    const { opened } = replay({
      positionOn: steps(FALLEN, [1, 9], [25, null], [28, 3], [36, null]),
      changedOn: [0],
      onDay: closedOn(26, 0),
      runs: daysFrom(4, 40),
    });

    expect(opened).toEqual([
      { rule: AFTER_CHANGE, day: 4 },
      { rule: UNEXPLAINED, day: 37 },
    ]);
  });

  it.each([20, 22])(
    'still opens the fall of day %i that went unchecked for a week when you had closed the first one long before',
    (deeperOn) => {
      const { opened } = replay({
        positionOn: unchecked(
          daysFrom(deeperOn + 1, deeperOn + 7),
          FALLEN,
          steps(FALLEN, [1, 9], [deeperOn, null]),
        ),
        changedOn: [0],
        onDay: closedOn(6, 0),
        runs: daysFrom(4, 33),
      });

      expect(opened).toEqual([
        { rule: AFTER_CHANGE, day: 4 },
        { rule: UNEXPLAINED, day: expect.any(Number) as number },
      ]);
    },
  );

  it.each([
    { searchChangedOn: 1, deeperOn: 22, day: 27 },
    { searchChangedOn: 2, deeperOn: 24, day: 29 },
    { searchChangedOn: 10, deeperOn: 24, day: 29 },
  ])(
    'opens the fall of day $deeperOn when a search change on day $searchChangedOn keeps the first drop from being judged',
    ({ searchChangedOn, deeperOn, day }) => {
      const { opened } = replay({
        positionOn: unchecked(
          daysFrom(deeperOn + 1, deeperOn + 4),
          FALLEN,
          steps(FALLEN, [1, 9], [deeperOn, 30]),
        ),
        changedOn: [0],
        searchChangedOn,
        runs: daysFrom(searchChangedOn + 14, 34),
      });

      expect(opened).toEqual([{ rule: UNEXPLAINED, day }]);
    },
  );
});
