import {
  daysFrom,
  KEYWORDS,
  paused,
  PositionOn,
  replay,
  Replay,
  Scenario,
} from './rank-drop-replay.fixture';

const RESUMED = ['kw_10'];

interface Resume {
  day: number;
  keywordIds?: readonly string[];
  comesBack?: number | null;
  positionOn: PositionOn;
}

const fell =
  (keywordIds: readonly string[], to: number | null = 40): PositionOn =>
  (dropDay, keywordId) =>
    dropDay >= 1 && keywordIds.includes(keywordId) ? to : 3;

const resumed = ({
  day,
  keywordIds = RESUMED,
  comesBack = 3,
  positionOn,
}: Resume): Pick<Scenario, 'positionOn' | 'onDay'> => ({
  onDay: paused(keywordIds, 1, day),
  positionOn: (dropDay, keywordId) => {
    if (dropDay < 1 || !keywordIds.includes(keywordId)) {
      return positionOn(dropDay, keywordId);
    }
    return dropDay < day ? undefined : comesBack;
  },
});

const reportsOf = ({ days }: Replay) =>
  days.map((actions) =>
    actions.map(({ rule, reported }) => ({ rule, reported })),
  );

const LIVE = [{ rule: 'rank.investigate_drop', reported: 'live' }];

describe('a keyword resumed while a drop after your change is open', () => {
  const scenarios = [5, 10, 13].flatMap((daysAgo) =>
    [2, 6].flatMap((others) =>
      [1, 3].flatMap((lag) =>
        [
          { comes: 'down', comesBack: 40 },
          { comes: 'up', comesBack: 3 },
        ].map((back) => ({ daysAgo, others, lag, ...back })),
      ),
    ),
  );

  it.each(scenarios)(
    'keeps the one action: changed $daysAgo days ago, $others others fell $lag days later, back $comes',
    ({ daysAgo, others, lag, comesBack }) => {
      const change = 1 - lag;
      const day = change + daysAgo;
      const firstRun = Math.max(change + 4, others < 3 ? 3 : 2);
      const runs = daysFrom(firstRun, day + 6);
      const result = replay({
        ...resumed({
          day,
          comesBack,
          positionOn: fell(KEYWORDS.slice(0, others)),
        }),
        changedOn: [change],
        runs,
      });

      expect(result.opened).toEqual([
        { rule: 'rank.investigate_drop', day: firstRun },
      ]);
      expect(reportsOf(result)).toEqual(runs.map(() => LIVE));
    },
  );

  it('keeps the one action when the first check after the resume is a bad day', () => {
    const { positionOn, onDay } = resumed({
      day: 10,
      positionOn: fell(KEYWORDS.slice(0, 6)),
    });
    const result = replay({
      positionOn: (dropDay, keywordId) =>
        dropDay === 10 ? null : positionOn(dropDay, keywordId),
      onDay,
      changedOn: [0],
      runs: daysFrom(4, 16),
    });

    expect(result.opened).toHaveLength(1);
    expect(reportsOf(result)).toEqual(daysFrom(4, 16).map(() => LIVE));
  });

  it.each([
    { comesBack: 40, onTheFirstDay: 'held' },
    { comesBack: 3, onTheFirstDay: 'live' },
  ])(
    'keeps the one action when five of ten come back together at $comesBack',
    ({ comesBack, onTheFirstDay }) => {
      const result = replay({
        ...resumed({
          day: 10,
          keywordIds: KEYWORDS.slice(5),
          comesBack,
          positionOn: fell(KEYWORDS.slice(0, 5)),
        }),
        changedOn: [0],
        runs: daysFrom(4, 16),
      });

      expect(result.opened).toHaveLength(1);
      expect(reportsOf(result)).toEqual(
        daysFrom(4, 16).map((runDay) =>
          runDay === 10 ? [{ ...LIVE[0], reported: onTheFirstDay }] : LIVE,
        ),
      );
    },
  );

  it('keeps the one action when the resumed keyword makes a small fall a large one', () => {
    const small = KEYWORDS.slice(0, 3);
    const deepened = resumed({
      day: 10,
      comesBack: null,
      positionOn: (dropDay, keywordId) =>
        dropDay >= 1 && small.includes(keywordId) ? 8 : 3,
    });
    const result = replay({
      ...deepened,
      changedOn: [0],
      runs: daysFrom(4, 16),
    });

    expect(result.opened).toHaveLength(1);
    expect(reportsOf(result)).toEqual(daysFrom(4, 16).map(() => LIVE));
  });

  it('opens one action when the resumed keyword first makes the fall large enough', () => {
    const small = KEYWORDS.slice(0, 2);
    const { opened } = replay({
      ...resumed({
        day: 10,
        comesBack: 9,
        positionOn: (dropDay, keywordId) =>
          dropDay >= 5 && small.includes(keywordId) ? 9 : 3,
      }),
      changedOn: [0],
      runs: daysFrom(4, 18),
    });

    expect(opened).toEqual([{ rule: 'rank.investigate_drop', day: 11 }]);
  });

  it('keeps the one action when the resumed keyword is not checked again', () => {
    const result = replay({
      positionOn: (dropDay, keywordId) =>
        dropDay >= 1 && RESUMED.includes(keywordId)
          ? undefined
          : fell(KEYWORDS.slice(0, 6))(dropDay, keywordId),
      onDay: paused(RESUMED, 1, 10),
      changedOn: [0],
      runs: daysFrom(4, 16),
    });

    expect(result.opened).toHaveLength(1);
    expect(reportsOf(result)).toEqual(daysFrom(4, 16).map(() => LIVE));
  });
});

describe('keywords nobody checked around your change', () => {
  it('opens one action for a fall that may have started before or after it', () => {
    const fallen = KEYWORDS.slice(0, 6);
    const { opened } = replay({
      positionOn: (dropDay, keywordId) => {
        if (!fallen.includes(keywordId) || dropDay < 3) return 3;
        return dropDay < 8 ? undefined : 40;
      },
      changedOn: [5],
      runs: daysFrom(3, 20),
    });

    expect(opened).toHaveLength(1);
    expect(opened[0].rule).toBe('rank.investigate_drop');
  });
});

describe('a fall that no change explains', () => {
  it('still opens long after your last change', () => {
    const { opened } = replay({
      positionOn: fell(KEYWORDS.slice(0, 6)),
      changedOn: [-12],
      runs: daysFrom(-4, 8),
    });

    expect(opened).toEqual([
      { rule: 'rank.investigate_unexplained_drop', day: 2 },
    ]);
  });

  it('still opens after a keyword that had not fallen was resumed', () => {
    const { opened } = replay({
      positionOn: (dropDay, keywordId) =>
        RESUMED.includes(keywordId) && dropDay >= -8 && dropDay < -1
          ? undefined
          : fell(KEYWORDS.slice(0, 6))(dropDay, keywordId),
      onDay: paused(RESUMED, -8, -1),
      changedOn: [-12],
      runs: daysFrom(-4, 8),
    });

    expect(opened).toEqual([
      { rule: 'rank.investigate_unexplained_drop', day: 2 },
    ]);
  });
});
