import {
  daysFrom,
  KEYWORDS,
  paused,
  PositionOn,
  replay,
  Replay,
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
