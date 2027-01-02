import {
  daysFrom,
  PositionOn,
  replay,
  Scenario,
} from './rank-drop-replay.fixture';

const MARKET = Array.from({ length: 20 }, (_, index) => `kw_${index + 1}`);
const UNEXPLAINED = 'rank.investigate_unexplained_drop';
const AFTER_CHANGE = 'rank.investigate_drop';

const indexOf = (keywordId: string): number => MARKET.indexOf(keywordId);

const fallOnDayOne =
  (missed = 0): PositionOn =>
  (dropDay, keywordId) => {
    if (dropDay === 1 && indexOf(keywordId) < missed) return undefined;
    return dropDay >= 1 ? 9 : 3;
  };

const openedIn = (scenario: Omit<Scenario, 'keywords'>) =>
  replay({ ...scenario, keywords: MARKET }).opened;

describe('a listing change made after the fall began', () => {
  it.each([
    { changeDay: 2, missed: 0 },
    { changeDay: 2, missed: 1 },
    { changeDay: 3, missed: 0 },
    { changeDay: 3, missed: 1 },
    { changeDay: 4, missed: 0 },
  ])(
    'keeps the one action for a change on day $changeDay with $missed keywords not checked on the first day',
    ({ changeDay, missed }) => {
      expect(
        openedIn({
          positionOn: fallOnDayOne(missed),
          changedOn: [changeDay],
          runs: daysFrom(0, 14),
        }),
      ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
    },
  );

  it.each([2, 3])(
    'keeps blaming the change before the fall when another follows on day %i',
    (changeDay) => {
      expect(
        openedIn({
          positionOn: fallOnDayOne(),
          changedOn: [0, changeDay],
          runs: daysFrom(0, 14),
        }),
      ).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
    },
  );
});

describe('a fall that no run saw in its first week', () => {
  it.each([
    { changeDay: 2, firstRun: 7 },
    { changeDay: 2, firstRun: 9 },
    { changeDay: 3, firstRun: 9 },
    { changeDay: 3, firstRun: 12 },
  ])(
    'is still reported when you changed the listing on day $changeDay and the first run comes on day $firstRun',
    ({ changeDay, firstRun }) => {
      expect(
        openedIn({
          positionOn: fallOnDayOne(),
          changedOn: [changeDay],
          runs: daysFrom(firstRun, 24),
        }),
      ).toEqual([{ rule: UNEXPLAINED, day: firstRun }]);
    },
  );

  it('is still blamed on the change it followed', () => {
    expect(
      openedIn({
        positionOn: fallOnDayOne(),
        changedOn: [0],
        runs: daysFrom(9, 24),
      }),
    ).toEqual([{ rule: AFTER_CHANGE, day: 9 }]);
  });
});

describe('several keywords that nobody checked on the day the others fell', () => {
  it('leaves their fall to the one action', () => {
    expect(
      openedIn({
        positionOn: fallOnDayOne(5),
        changedOn: [2],
        runs: daysFrom(0, 14),
      }),
    ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
  });
});

describe('a fall that is mostly hidden by the days compared with the change', () => {
  it.each([
    { changeDay: 2, from: 10, to: 20 },
    { changeDay: 3, from: 5, to: 11 },
    { changeDay: 3, from: 8, to: 14 },
  ])(
    'keeps the one action for a change on day $changeDay after a fall from #$from to #$to that three keywords were not checked for',
    ({ changeDay, from, to }) => {
      expect(
        openedIn({
          positionOn: (dropDay, keywordId) => {
            if (dropDay < 1) return from;
            return dropDay < changeDay && indexOf(keywordId) < 3
              ? undefined
              : to;
          },
          changedOn: [changeDay],
          runs: daysFrom(0, 14),
        }),
      ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
    },
  );
});

describe('one bad day long after the fall and a later change', () => {
  it('opens no second action', () => {
    const fell = fallOnDayOne();

    expect(
      openedIn({
        positionOn: (dropDay, keywordId) =>
          dropDay === 12 ? null : fell(dropDay, keywordId),
        changedOn: [2],
        runs: daysFrom(0, 20),
      }),
    ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
  });
});

describe('an unexplained drop that stays', () => {
  it.each([2, 3, 6])(
    'keeps showing its figures after a change on day %i',
    (changeDay) => {
      const { days } = replay({
        keywords: MARKET,
        positionOn: fallOnDayOne(),
        changedOn: [changeDay],
        runs: daysFrom(2, 26),
      });

      expect(days.map(([action]) => action.reported)).toEqual(
        days.map(() => 'live'),
      );
    },
  );
});

describe('a listing change that the fall did follow', () => {
  it.each([
    { changeDay: 0, day: 4 },
    { changeDay: 1, day: 5 },
  ])('blames a change on day $changeDay', ({ changeDay, day }) => {
    expect(
      openedIn({
        positionOn: fallOnDayOne(),
        changedOn: [changeDay],
        runs: daysFrom(0, 14),
      }),
    ).toEqual([{ rule: AFTER_CHANGE, day }]);
  });

  it('blames the change when the keywords had only just risen before it', () => {
    expect(
      openedIn({
        positionOn: (dropDay) => (dropDay >= 1 || dropDay < -3 ? 9 : 3),
        changedOn: [0],
        runs: daysFrom(-3, 12),
      }),
    ).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('blames the change after a bad day before it that had passed', () => {
    expect(
      openedIn({
        positionOn: (dropDay) => (dropDay >= 1 || dropDay === -1 ? 9 : 3),
        changedOn: [0],
        runs: daysFrom(-3, 12),
      }),
    ).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it('reports the larger fall after the change beside a smaller one from before it', () => {
    expect(
      openedIn({
        positionOn: (dropDay, keywordId) => {
          if (dropDay >= 1) return 20;
          return dropDay === 0 && indexOf(keywordId) < 5 ? null : 3;
        },
        changedOn: [1],
        runs: daysFrom(-3, 12),
      }),
    ).toContainEqual({ rule: AFTER_CHANGE, day: 5 });
  });

  it('reports a second fall after the change that only visibility shows', () => {
    expect(
      openedIn({
        positionOn: (dropDay) => {
          if (dropDay >= 1) return 6;
          return dropDay >= -3 ? 3 : 2;
        },
        changedOn: [0],
        runs: daysFrom(-4, 12),
      }),
    ).toContainEqual({ rule: AFTER_CHANGE, day: 4 });
  });

  it('takes no move of a store search change for an earlier fall', () => {
    expect(
      openedIn({
        positionOn: (dropDay) => {
          if (dropDay >= 1) return 5;
          return dropDay >= -3 ? 3 : 2;
        },
        changedOn: [0],
        searchChangedOn: -4,
        runs: daysFrom(-4, 12),
      }),
    ).toContainEqual({ rule: AFTER_CHANGE, day: 4 });
  });

  it('holds the older action while the newer one reports the second fall', () => {
    const { days } = replay({
      keywords: MARKET,
      positionOn: (dropDay) => {
        if (dropDay >= 1) return 6;
        return dropDay >= -3 ? 3 : 2;
      },
      changedOn: [0],
      runs: daysFrom(-4, 9),
    });

    expect(
      days.at(-1)?.map(({ rule, reported }) => ({ rule, reported })),
    ).toEqual([
      { rule: UNEXPLAINED, reported: 'held' },
      { rule: AFTER_CHANGE, reported: 'live' },
    ]);
  });
});

describe('a second fall long after a change made during the first one', () => {
  it.each([
    { changeDay: 2, secondFall: 10 },
    { changeDay: 3, secondFall: 15 },
    { changeDay: 2, secondFall: 22 },
  ])(
    'is not put down to the change on day $changeDay when it comes on day $secondFall',
    ({ changeDay, secondFall }) => {
      expect(
        openedIn({
          positionOn: (dropDay) => {
            if (dropDay >= secondFall) return 20;
            return dropDay >= 1 ? 9 : 3;
          },
          changedOn: [changeDay],
          runs: daysFrom(0, 27),
        }),
      ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
    },
  );
});

describe('a fall and a late change right after days without checks', () => {
  const uncheckedFrom =
    (first: number, last: number): PositionOn =>
    (dropDay, keywordId) =>
      dropDay >= first && dropDay <= last
        ? undefined
        : fallOnDayOne()(dropDay, keywordId);

  it.each([
    { first: -9, changeDay: 2, day: 6 },
    { first: -25, changeDay: 2, day: 6 },
    { first: -25, changeDay: 3, day: 7 },
  ])(
    'is reported on day $day when nobody checked from day $first to day -1',
    ({ first, changeDay, day }) => {
      expect(
        openedIn({
          positionOn: uncheckedFrom(first, -1),
          changedOn: [changeDay],
          runs: daysFrom(0, 20),
        }),
      ).toEqual([{ rule: AFTER_CHANGE, day }]);
    },
  );

  it('keeps the one action after only two days without checks', () => {
    expect(
      openedIn({
        positionOn: uncheckedFrom(-3, -2),
        changedOn: [2],
        runs: daysFrom(0, 20),
      }),
    ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
  });

  it.each([4, 5, 6, 7])(
    'is reported by the first run on day 9 after %i days without checks',
    (unchecked) => {
      expect(
        openedIn({
          positionOn: uncheckedFrom(1 - unchecked, 0),
          changedOn: [2],
          runs: daysFrom(9, 26),
        }).map(({ day }) => day),
      ).toEqual([9]);
    },
  );
});
