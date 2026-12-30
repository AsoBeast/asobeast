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

  it('keeps the one action when keywords come back far down as others recover', () => {
    const falls = new Map([
      ['kw_1', { from: 5, to: 11 }],
      ['kw_2', { from: 3, to: 9 }],
      ['kw_3', { from: 12, to: 18 }],
    ]);
    const { opened } = replay({
      ...resumed({
        day: 10,
        keywordIds: KEYWORDS.slice(8),
        comesBack: 45,
        positionOn: (dropDay, keywordId) => {
          const fall = falls.get(keywordId);
          if (fall === undefined) return 3;
          const back = dropDay >= 10 && keywordId !== 'kw_1';
          return dropDay >= 1 && !back ? fall.to : fall.from;
        },
      }),
      changedOn: [0],
      runs: daysFrom(4, 16),
    });

    expect(opened).toEqual([{ rule: 'rank.investigate_drop', day: 4 }]);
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

    expect(opened).toEqual([
      { rule: 'rank.investigate_unexplained_drop', day: 11 },
    ]);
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

describe('a keyword resumed while a drop no change explains is open', () => {
  const UNEXPLAINED = [
    { rule: 'rank.investigate_unexplained_drop', reported: 'live' },
  ];
  const RUNS = daysFrom(-2, 24);

  interface LateResume {
    title: string;
    changedOn: number;
    pausedOn: number;
    day: number;
    keywordIds?: readonly string[];
    onFirstCheck: number | null;
    later: number | null;
    badForAll?: boolean;
    unpaused?: boolean;
  }

  const resumes: LateResume[] = [
    {
      title: 'its first check is a bad one',
      changedOn: -7,
      pausedOn: -3,
      day: 10,
      onFirstCheck: null,
      later: 3,
    },
    {
      title: 'its first check falls on a bad day of every keyword',
      changedOn: -7,
      pausedOn: -3,
      day: 10,
      onFirstCheck: null,
      later: 3,
      badForAll: true,
    },
    {
      title: 'it was only unchecked and its first check is a bad one',
      changedOn: -7,
      pausedOn: -3,
      day: 10,
      onFirstCheck: null,
      later: 3,
      unpaused: true,
    },
    {
      title: 'it was paused long before the drop',
      changedOn: -12,
      pausedOn: -10,
      day: 10,
      onFirstCheck: null,
      later: 3,
    },
    {
      title: 'it comes back early in the drop on a bad check',
      changedOn: -9,
      pausedOn: -5,
      day: 3,
      onFirstCheck: null,
      later: 3,
    },
    {
      title: 'it is not found any more',
      changedOn: -7,
      pausedOn: -3,
      day: 10,
      onFirstCheck: null,
      later: null,
    },
    {
      title: 'two keywords come back far down',
      changedOn: -7,
      pausedOn: -3,
      day: 10,
      keywordIds: KEYWORDS.slice(8),
      onFirstCheck: 40,
      later: 40,
    },
    {
      title: 'three keywords come back far down',
      changedOn: -7,
      pausedOn: -3,
      day: 10,
      keywordIds: KEYWORDS.slice(7),
      onFirstCheck: 40,
      later: 40,
    },
  ];

  it.each(resumes)(
    'blames no older change when $title',
    ({
      changedOn,
      pausedOn,
      day,
      keywordIds = RESUMED,
      onFirstCheck,
      later,
      badForAll = false,
      unpaused = false,
    }) => {
      const result = replay({
        positionOn: (dropDay, keywordId) => {
          if (badForAll && dropDay === day) return null;
          if (!keywordIds.includes(keywordId) || dropDay < pausedOn) {
            return fell(KEYWORDS.slice(0, 6), 9)(dropDay, keywordId);
          }
          if (dropDay < day) return undefined;
          return dropDay === day ? onFirstCheck : later;
        },
        onDay: unpaused ? undefined : paused(keywordIds, pausedOn, day),
        changedOn: [changedOn],
        runs: RUNS,
      });

      expect(result.opened).toEqual([{ rule: UNEXPLAINED[0].rule, day: 2 }]);
    },
  );

  it('keeps the figures on the first check of keywords that come back far down', () => {
    const { days } = replay({
      positionOn: (dropDay, keywordId) => {
        if (KEYWORDS.indexOf(keywordId) < 6 || dropDay < 4) {
          return fell(KEYWORDS.slice(0, 6), 9)(dropDay, keywordId);
        }
        return dropDay < 10 ? undefined : 45;
      },
      onDay: paused(KEYWORDS.slice(6), 4, 10),
      runs: daysFrom(2, 12),
    });
    const [before, first, second] = days.slice(7, 10).map(([action]) => action);

    expect(first).toEqual(before);
    expect(second.points).toBeGreaterThan(before.points ?? 0);
    expect(second.named).toHaveLength(10);
  });
});

describe('a keyword that went unchecked while the others came back for a while', () => {
  it.each([1, 2])(
    'keeps the first day of the drop when it is checked again high up (others back for %i days)',
    (daysBack) => {
      const [unchecked, ...others] = KEYWORDS.slice(0, 4);
      const result = replay({
        keywords: [unchecked, ...others],
        positionOn: (dropDay, keywordId) => {
          if (dropDay < 1) return 2;
          if (keywordId !== unchecked)
            return dropDay >= 2 && dropDay < 2 + daysBack ? 2 : 30;
          if (dropDay === 1) return 30;
          return dropDay < 12 ? undefined : 2;
        },
        changedOn: [-6],
        runs: daysFrom(6, 16),
      });

      expect(result.opened).toEqual([
        { rule: 'rank.investigate_drop', day: 6 },
      ]);
      expect(reportsOf(result)).toEqual(result.days.map(() => LIVE));
    },
  );

  it('keeps the action when all fallen keywords are back for one day and a steady one was not checked', () => {
    const result = replay({
      positionOn: (dropDay, keywordId) => {
        if (keywordId === 'kw_10') {
          return dropDay >= 2 && dropDay <= 6 ? undefined : 3;
        }
        return dropDay === 5
          ? 3
          : fell(KEYWORDS.slice(0, 6))(dropDay, keywordId);
      },
      changedOn: [-1],
      runs: daysFrom(3, 12),
    });

    expect(result.opened).toEqual([{ rule: 'rank.investigate_drop', day: 3 }]);
    expect(reportsOf(result)).toEqual(result.days.map(() => LIVE));
  });

  it.each([9, 10, 12])(
    'never takes a bad day a week before for the start of a new drop (resumed on day %i)',
    (day) => {
      const { opened } = replay({
        ...resumed({
          day,
          positionOn: (dropDay, keywordId) => {
            if (dropDay === 1) return null;
            return dropDay >= 8 && KEYWORDS.indexOf(keywordId) < 6 ? 20 : 3;
          },
        }),
        changedOn: [0],
        runs: daysFrom(5, 16),
      });

      expect(opened).toEqual([
        { rule: 'rank.investigate_unexplained_drop', day: 9 },
      ]);
    },
  );
});
