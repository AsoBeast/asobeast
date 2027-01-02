import {
  daysFrom,
  PositionOn,
  replay,
  Scenario,
} from './rank-drop-replay.fixture';

const MARKET = Array.from({ length: 20 }, (_, index) => `kw_${index + 1}`);
const UNEXPLAINED = 'rank.investigate_unexplained_drop';
const AFTER_CHANGE = 'rank.investigate_drop';

const stoppedFrom =
  (day: number, followed: number, positionOn: PositionOn): PositionOn =>
  (dropDay, keywordId) =>
    dropDay >= day && MARKET.indexOf(keywordId) >= followed
      ? undefined
      : positionOn(dropDay, keywordId);

const fallTo =
  (position: number): PositionOn =>
  (dropDay) =>
    dropDay >= 1 ? position : 2;

const openedIn = (scenario: Omit<Scenario, 'keywords'>) =>
  replay({ ...scenario, keywords: MARKET }).opened;

describe('a market where half or more of the keywords are no longer checked', () => {
  it.each([
    { followed: 11, position: 6 },
    { followed: 10, position: 6 },
    { followed: 10, position: 7 },
    { followed: 5, position: 6 },
  ])(
    'reports a fall to #$position of the $followed keywords still checked on its second day',
    ({ followed, position }) => {
      expect(
        openedIn({
          positionOn: stoppedFrom(-1, followed, fallTo(position)),
          runs: daysFrom(0, 20),
        }),
      ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
    },
  );

  it('blames your change for a fall that began on its day', () => {
    expect(
      openedIn({
        positionOn: stoppedFrom(-1, 10, fallTo(6)),
        changedOn: [0],
        runs: daysFrom(0, 30),
      }),
    ).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
  });

  it.each([
    { followed: 10, from: 5, to: 9 },
    { followed: 5, from: 3, to: 6 },
    { followed: 3, from: 2, to: 6 },
  ])(
    'blames your change for the fall of the $followed keywords still checked from #$from to #$to',
    ({ followed, from, to }) => {
      expect(
        openedIn({
          positionOn: stoppedFrom(-1, followed, (dropDay) =>
            dropDay >= 1 ? to : from,
          ),
          changedOn: [0],
          runs: daysFrom(0, 30),
        }),
      ).toEqual([{ rule: AFTER_CHANGE, day: 4 }]);
    },
  );

  it('reports the fall within three days when the checks stop after it began', () => {
    expect(
      openedIn({
        positionOn: stoppedFrom(2, 10, fallTo(6)),
        runs: daysFrom(0, 20),
      }),
    ).toEqual([{ rule: UNEXPLAINED, day: 4 }]);
  });

  it('blames no change for a fall that began long after the last bad check of the others', () => {
    expect(
      openedIn({
        positionOn: (dropDay, keywordId) => {
          if (MARKET.indexOf(keywordId) < 10) return dropDay >= 1 ? 9 : 3;
          if (dropDay === -8) return null;
          return dropDay < -8 ? 3 : undefined;
        },
        changedOn: [-11],
        runs: daysFrom(-12, 14),
      }),
    ).toEqual([{ rule: UNEXPLAINED, day: 2 }]);
  });

  it('reads a good day of the keywords still checked as a recovery', () => {
    expect(
      openedIn({
        positionOn: stoppedFrom(-5, 10, (dropDay) =>
          dropDay === 0 || dropDay === 2 ? null : 3,
        ),
        runs: daysFrom(-3, 9),
      }),
    ).toEqual([]);
  });
});
