import {
  daysFrom,
  KEYWORDS,
  paused,
  PositionOn,
  removed,
  replay,
  runOn,
  Scenario,
  ShownAction,
} from './rank-drop-replay.fixture';

const FALLEN = KEYWORDS.slice(0, 6);
const STEADY = KEYWORDS.slice(6);
const BAD_DAY = 9;

const fellTo =
  (to: number | null, fallen: readonly string[] = FALLEN): PositionOn =>
  (dropDay, keywordId) =>
    dropDay >= 1 && fallen.includes(keywordId) ? to : 3;

const missingOn =
  (
    badDays: readonly number[],
    positionOn: PositionOn,
    keywordIds: readonly string[] = KEYWORDS,
  ): PositionOn =>
  (dropDay, keywordId) =>
    badDays.includes(dropDay) && keywordIds.includes(keywordId)
      ? null
      : positionOn(dropDay, keywordId);

const fromDay =
  (day: number, later: PositionOn, earlier: PositionOn): PositionOn =>
  (dropDay, keywordId) =>
    (dropDay >= day ? later : earlier)(dropDay, keywordId);

const uncheckedOn =
  (
    days: readonly number[],
    keywordIds: readonly string[],
    positionOn: PositionOn,
  ): PositionOn =>
  (dropDay, keywordId) =>
    days.includes(dropDay) && keywordIds.includes(keywordId)
      ? undefined
      : positionOn(dropDay, keywordId);

const figuresOf = (days: readonly ShownAction[][]) =>
  days.map((actions) =>
    actions.map(({ points, impact, priority, named }) => ({
      points,
      impact,
      priority,
      named,
    })),
  );

const namedOf = (days: readonly ShownAction[][]) =>
  days.map((actions) => actions.map(({ named }) => named));

const RULES = [
  {
    rule: 'rank.investigate_drop' as const,
    changedOn: [0],
    shown: { points: 11.9, impact: 68, priority: 'high', named: FALLEN },
  },
  {
    rule: 'rank.investigate_unexplained_drop' as const,
    changedOn: [],
    shown: { points: 11.9, impact: 86, priority: 'critical', named: FALLEN },
  },
];

describe.each(RULES)('an open $rule action', ({ changedOn, shown, rule }) => {
  const from = (runs: readonly number[], scenario: Omit<Scenario, 'runs'>) =>
    replay({ changedOn, runs, ...scenario });
  const pointsOn = (days: readonly ShownAction[][]) =>
    days.map((actions) => actions.map(({ points }) => points));

  describe('through one bad day', () => {
    it.each([
      { misses: 'every keyword', keywordIds: KEYWORDS },
      { misses: 'only the keywords that had not fallen', keywordIds: STEADY },
      { misses: 'only the keywords that had fallen', keywordIds: FALLEN },
      { misses: 'one of each', keywordIds: ['kw_1', 'kw_10'] },
    ])('keeps its figures when it misses $misses', ({ keywordIds }) => {
      const { opened, days } = from(daysFrom(6, 13), {
        positionOn: missingOn([BAD_DAY], fellTo(9), keywordIds),
      });

      expect(figuresOf(days)).toEqual(daysFrom(6, 13).map(() => [shown]));
      expect(opened).toEqual([{ rule, day: 6 }]);
    });

    it.each([
      { beside: 'the day before', unchecked: [BAD_DAY - 1] },
      { beside: 'the day after', unchecked: [BAD_DAY + 1] },
      { beside: 'the two days after', unchecked: [BAD_DAY + 1, BAD_DAY + 2] },
    ])('changes nothing with no check on $beside', ({ unchecked }) => {
      const runs = daysFrom(6, 14);
      const quiet = uncheckedOn(unchecked, KEYWORDS, fellTo(9));
      const bad = from(runs, { positionOn: missingOn([BAD_DAY], quiet) });

      expect(figuresOf(bad.days)).toEqual(
        figuresOf(from(runs, { positionOn: quiet }).days),
      );
      expect(pointsOn(bad.days)).toEqual(runs.map(() => [11.9]));
    });

    it('keeps its figures when half of the keywords were not checked that day', () => {
      const { days } = from(daysFrom(6, 13), {
        positionOn: uncheckedOn(
          [BAD_DAY],
          KEYWORDS.filter((_, index) => index % 2 === 0),
          missingOn([BAD_DAY], fellTo(9)),
        ),
      });

      expect(figuresOf(days)).toEqual(daysFrom(6, 13).map(() => [shown]));
    });

    it('keeps its points and names in a volatile market', () => {
      const { days } = from(daysFrom(6, 13), {
        positionOn: missingOn([BAD_DAY], fellTo(9)),
        onDay: (app) => ({
          ...app,
          volatilityByKeyword: new Map(
            KEYWORDS.map((keywordId) => [keywordId, 60]),
          ),
        }),
      });

      expect(
        new Set(figuresOf(days).map((day) => JSON.stringify(day))).size,
      ).toBe(1);
      expect(days[0][0]).toMatchObject({ points: 11.9, named: FALLEN });
    });

    it.each([
      { how: 'paused', leave: paused },
      { how: 'removed', leave: removed },
    ])('names no more after a fallen keyword was $how', ({ leave }) => {
      const runs = daysFrom(6, 13);
      const onDay = leave(['kw_1'], 7);
      const quiet = from(runs, { positionOn: fellTo(9), onDay });
      const bad = from(runs, {
        positionOn: missingOn([BAD_DAY], fellTo(9)),
        onDay,
      });

      expect(figuresOf(bad.days)).toEqual(figuresOf(quiet.days));
      expect(bad.days.at(-1)?.[0].named).toEqual(FALLEN.slice(1));
    });

    it('opens without the keywords only one check shows down', () => {
      const { days } = from(daysFrom(6, 8), {
        positionOn: missingOn([6], fellTo(9), ['kw_9', 'kw_10']),
      });

      expect(figuresOf(days)).toEqual(daysFrom(6, 8).map(() => [shown]));
    });

    it('never names a keyword added after the fall', () => {
      const added: PositionOn = (dropDay, keywordId) => {
        if (keywordId === 'kw_new') return dropDay < 7 ? undefined : 40;
        return fellTo(9)(dropDay, keywordId);
      };
      const { days } = from(daysFrom(6, 13), {
        keywords: [...KEYWORDS, 'kw_new'],
        positionOn: missingOn([BAD_DAY], added, [...KEYWORDS, 'kw_new']),
      });

      expect(namedOf(days)).toEqual(daysFrom(6, 13).map(() => [FALLEN]));
      expect(pointsOn(days)).toEqual(daysFrom(6, 13).map(() => [11.9]));
    });
  });

  describe('when the fall gets deeper', () => {
    it('shows the deeper fall from its second day', () => {
      const { days } = from(daysFrom(6, 12), {
        positionOn: fromDay(BAD_DAY, fellTo(30), fellTo(9)),
      });

      expect(figuresOf(days).slice(0, 4)).toEqual(
        daysFrom(6, BAD_DAY).map(() => [shown]),
      );
      const [first, second, third] = pointsOn(days.slice(4)).flat();
      expect(first).toBeGreaterThan(11.9);
      expect(second).toBeGreaterThan(first ?? 0);
      expect(third).toBe(second);
    });

    it('adds a keyword that falls later on its second day', () => {
      const { days } = from(daysFrom(6, 11), {
        positionOn: fromDay(BAD_DAY, fellTo(9, [...FALLEN, 'kw_7']), fellTo(9)),
      });

      expect(namedOf(days.slice(2))).toEqual([
        [FALLEN],
        [FALLEN],
        [[...FALLEN, 'kw_7']],
        [[...FALLEN, 'kw_7']],
      ]);
    });

    it('waits for the second of two bad days', () => {
      const { days } = from(daysFrom(6, 14), {
        positionOn: missingOn([BAD_DAY, BAD_DAY + 1], fellTo(9)),
      });

      expect(figuresOf(days).slice(0, 4)).toEqual(
        daysFrom(6, BAD_DAY).map(() => [shown]),
      );
      expect(days[4][0].named).toEqual(KEYWORDS);
      expect(days[4][0].points).toBeGreaterThan(11.9);
      expect(figuresOf(days).at(-1)).toEqual([shown]);
      expect(namedOf(days.slice(5))).toEqual(
        daysFrom(11, 14).map(() => [FALLEN]),
      );
    });
  });

  describe('once the keywords are back', () => {
    const backOn = (day: number) => fromDay(day, () => 3, fellTo(9));
    const lastOpenDay = (positionOn: PositionOn): number | undefined => {
      const runs = daysFrom(6, 16);
      const { days } = from(runs, { positionOn });
      return runs.filter((_, index) => days[index].length > 0).at(-1);
    };

    it('closes after a bad day on the first day back as soon as after a good one', () => {
      const good = lastOpenDay(backOn(BAD_DAY + 1));

      expect(lastOpenDay(missingOn([BAD_DAY], backOn(BAD_DAY)))).toBe(good);
    });

    it('keeps its last figures until it closes', () => {
      const { days } = from(daysFrom(6, 16), {
        positionOn: missingOn([BAD_DAY], backOn(BAD_DAY)),
      });
      const points = pointsOn(days).flat();

      expect(Math.max(...points.map((value) => value ?? 0))).toBe(11.9);
      expect(days.at(-1)).toEqual([]);
    });
  });
});

describe('without a fall', () => {
  it.each([{ changedOn: [0] }, { changedOn: [] }])(
    'opens nothing for one bad day after changes on $changedOn',
    ({ changedOn }) => {
      const { opened } = replay({
        positionOn: missingOn([BAD_DAY], () => 3),
        changedOn,
        runs: daysFrom(6, 14),
      });

      expect(opened).toEqual([]);
    },
  );
});

describe('a market where two days in a row each miss other keywords', () => {
  it.each([
    { after: 'a change of your own', changedOn: [7] },
    { after: 'no change', changedOn: [] },
  ])('opens nothing after $after', ({ changedOn }) => {
    const { opened } = replay({
      positionOn: missingOn(
        [12],
        missingOn([13], () => 3, KEYWORDS.slice(5)),
        KEYWORDS.slice(0, 5),
      ),
      changedOn,
      runs: daysFrom(10, 18),
    });

    expect(opened).toEqual([]);
  });
});

describe('a small unexplained fall', () => {
  const small = KEYWORDS.slice(0, 4);
  const positionOn: PositionOn = (dropDay, keywordId) =>
    dropDay >= 1 && small.includes(keywordId) ? 20 : 7;
  const runs = daysFrom(2, 18);

  it('ends after its 14 days as if there had been no bad day', () => {
    const quiet = replay({ positionOn, runs });
    const bad = replay({ positionOn: missingOn([BAD_DAY], positionOn), runs });

    expect(figuresOf(bad.days)).toEqual(figuresOf(quiet.days));
    expect(bad.opened).toHaveLength(1);
    expect(bad.days.at(-1)).toEqual([]);
  });

  it.each([
    { left: 0, named: [] },
    { left: 2, named: small.slice(2) },
  ])(
    'closes with $left keywords down though a bad day follows the first day back',
    ({ named }) => {
      const partlyBack: PositionOn = (dropDay, keywordId) =>
        dropDay >= 8 && !named.includes(keywordId)
          ? 7
          : positionOn(dropDay, keywordId);
      const { days } = replay({
        positionOn: missingOn([BAD_DAY], partlyBack),
        runs: daysFrom(6, 12),
      });

      expect(namedOf(days)).toEqual([
        [small],
        [small],
        [small],
        [small],
        [small],
        [],
        [],
      ]);
    },
  );

  it('is held while one check could still make three keywords down', () => {
    const back: Record<string, number> = { kw_1: 7, kw_3: 10 };
    const { days } = replay({
      positionOn: missingOn(
        [10],
        (dropDay, keywordId) =>
          dropDay >= (back[keywordId] ?? Number.POSITIVE_INFINITY)
            ? 7
            : positionOn(dropDay, keywordId),
        ['kw_1'],
      ),
      runs: daysFrom(6, 12),
    });

    expect(
      days.map((actions) => actions.map(({ reported }) => reported)),
    ).toEqual([
      ['live'],
      ['live'],
      ['live'],
      ['live'],
      ['held'],
      ['missed'],
      [],
    ]);
  });

  it('holds the advice of the keywords it names on the bad day alone', () => {
    const scenario = { positionOn: missingOn([BAD_DAY], positionOn), runs };
    const { rows } = replay({ ...scenario, runs: daysFrom(2, BAD_DAY - 1) });

    expect(runOn(scenario, BAD_DAY, rows).holds).toEqual(small);
  });
});

describe('a fall after your change that only the keywords show', () => {
  const small = KEYWORDS.slice(0, 4);
  const positionOn: PositionOn = (dropDay, keywordId) =>
    dropDay >= 1 && small.includes(keywordId) ? 20 : 10;

  it('keeps its figures through one bad day', () => {
    const { days } = replay({
      positionOn: missingOn([BAD_DAY], positionOn),
      changedOn: [0],
      runs: daysFrom(6, 13),
    });
    const [first] = figuresOf(days);

    expect(first[0].points).toBeLessThan(5);
    expect(first[0].named).toEqual(small);
    expect(figuresOf(days)).toEqual(daysFrom(6, 13).map(() => first));
  });
});

describe('a bad day soon after a second change of your own', () => {
  it('keeps the action about the first change as it is', () => {
    const { opened, days } = replay({
      positionOn: missingOn([12], fellTo(9)),
      changedOn: [0, 7],
      runs: daysFrom(6, 16),
    });

    expect(figuresOf(days)).toEqual(
      daysFrom(6, 16).map(() => [RULES[0].shown]),
    );
    expect(opened).toHaveLength(1);
  });
});

describe('a drop whose keywords were not found on the day it is compared with', () => {
  it.each([3, null])(
    'stays open while its keywords are down and your change explains a later fall (compared with %s)',
    (comparedWith) => {
      const down = KEYWORDS.slice(0, 6);
      const scenario: Scenario = {
        positionOn: (dropDay, keywordId) => {
          if (!down.includes(keywordId)) return dropDay >= 5 ? 40 : 3;
          if (dropDay === -5) return comparedWith;
          return dropDay >= 1 ? 40 : 3;
        },
        changedOn: [4],
        runs: daysFrom(2, 12),
      };
      const { days, rows } = replay(scenario);

      const unexplained = days.map((actions) =>
        actions.find(
          ({ rule }) => rule === 'rank.investigate_unexplained_drop',
        ),
      );
      expect(unexplained.map((action) => action?.reported)).not.toContain(
        'missed',
      );
      expect(unexplained.map((action) => action?.named)).toEqual(
        days.map(() => down),
      );
      expect(runOn(scenario, 12, rows).holds).toEqual(
        expect.arrayContaining([...down]),
      );
    },
  );
});
