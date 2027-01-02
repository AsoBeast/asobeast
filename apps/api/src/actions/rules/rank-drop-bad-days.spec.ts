import {
  daysFrom,
  PositionOn,
  replay,
  Scenario,
} from './rank-drop-replay.fixture';

const MARKET = Array.from({ length: 20 }, (_, index) => `kw_${index + 1}`);
const UNEXPLAINED = 'rank.investigate_unexplained_drop';

const indexOf = (keywordId: string): number => MARKET.indexOf(keywordId);

const badOn =
  (days: readonly number[], positionOn: PositionOn): PositionOn =>
  (dropDay, keywordId) => {
    const position = positionOn(dropDay, keywordId);
    return position !== undefined && days.includes(dropDay) ? null : position;
  };

const slippedOn =
  (day: number): PositionOn =>
  (dropDay, keywordId) =>
    dropDay === day && indexOf(keywordId) < 3 ? 12 : 3;

const missedBetween =
  (from: number, to: number, missed: number): PositionOn =>
  (dropDay, keywordId) =>
    dropDay > from && dropDay < to && indexOf(keywordId) < missed
      ? undefined
      : 3;

const openedIn = (scenario: Omit<Scenario, 'keywords'>) =>
  replay({ ...scenario, keywords: MARKET }).opened;

describe('one bad day beside a slip of three keywords', () => {
  it.each([
    { slipDay: -1, when: 'the day before' },
    { slipDay: 1, when: 'the day after' },
  ])('opens nothing when they slipped $when', ({ slipDay }) => {
    expect(
      openedIn({
        positionOn: badOn([0], slippedOn(slipDay)),
        runs: daysFrom(-3, 5),
      }),
    ).toEqual([]);
  });

  it('still opens a fall of the same three keywords on its second day', () => {
    expect(
      openedIn({
        positionOn: (dropDay, keywordId) =>
          dropDay >= 1 && indexOf(keywordId) < 3 ? 12 : 3,
        runs: daysFrom(-3, 5),
      }),
    ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
  });

  it.each([
    { first: 10, day: 2 },
    { first: 3, day: 3 },
  ])(
    'opens a fall that grows from $first keywords to all of them on day $day',
    ({ first, day }) => {
      expect(
        openedIn({
          positionOn: (dropDay, keywordId) =>
            dropDay >= 2 || (dropDay === 1 && indexOf(keywordId) < first)
              ? 12
              : 3,
          runs: daysFrom(-3, 8),
        }),
      ).toEqual([{ rule: UNEXPLAINED, day }]);
    },
  );
});

describe('a lasting fall of three keywords while others slip for a day', () => {
  it('opens on its second day', () => {
    const market = Array.from({ length: 30 }, (_, index) => `kw_${index + 1}`);
    const slipsOn = (dropDay: number, index: number): boolean =>
      dropDay >= -6 && (dropDay + 13 * 2 - index) % 13 === 0;

    expect(
      replay({
        keywords: market,
        positionOn: (dropDay, keywordId) => {
          const index = market.indexOf(keywordId);
          if (index < 3) return dropDay >= 1 ? 40 : 3;
          return slipsOn(dropDay, index) ? 9 : 3;
        },
        runs: daysFrom(0, 10),
      }).opened,
    ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
  });
});

describe('one bad day inside an open drop of three keywords', () => {
  it('keeps the action live', () => {
    const { days } = replay({
      keywords: MARKET,
      positionOn: badOn([7], (dropDay, keywordId) =>
        dropDay >= 1 && indexOf(keywordId) < 3 ? 12 : 3,
      ),
      changedOn: [0],
      runs: daysFrom(4, 10),
    });

    expect(days.map(([action]) => action.reported)).toEqual(
      days.map(() => 'live'),
    );
  });
});

describe('two bad days far apart', () => {
  it.each([
    { from: -3, missed: 3, changedOn: [] },
    { from: -5, missed: 3, changedOn: [] },
    { from: -18, missed: 3, changedOn: [-19] },
  ])(
    'opens nothing for bad days on $from and 0 with $missed keywords not checked between',
    ({ from, missed, changedOn }) => {
      expect(
        openedIn({
          positionOn: badOn([from, 0], missedBetween(from, 0, missed)),
          changedOn,
          runs: daysFrom(from, 3),
        }),
      ).toEqual([]);
    },
  );

  it('opens nothing when most days between had no run', () => {
    expect(
      openedIn({
        positionOn: badOn([-5, 0], (dropDay, keywordId) =>
          (dropDay > -5 && dropDay < -1) ||
          (dropDay === -1 && indexOf(keywordId) === 0)
            ? undefined
            : 3,
        ),
        runs: [-5, -1, 0, 1, 2],
      }),
    ).toEqual([]);
  });

  it('opens a fall although hardly anything was checked on the two days between', () => {
    expect(
      openedIn({
        positionOn: (dropDay, keywordId) => {
          const thinDay = dropDay === 2 || dropDay === 3;
          if (thinDay && indexOf(keywordId) >= 2) return undefined;
          return dropDay >= 1 ? 9 : 3;
        },
        runs: daysFrom(0, 8),
      }),
    ).toEqual([{ rule: UNEXPLAINED, day: 4 }]);
  });

  it('opens a fall on the day after the first check when three days had no run', () => {
    expect(
      openedIn({
        positionOn: (dropDay) => {
          if (dropDay > 1 && dropDay < 5) return undefined;
          return dropDay >= 1 ? 9 : 3;
        },
        runs: [0, 1, 5, 6, 7],
      }),
    ).toEqual([{ rule: UNEXPLAINED, day: 6 }]);
  });
});
