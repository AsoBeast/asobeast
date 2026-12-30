import {
  ActionItem,
  ActionRule,
  MetadataField,
  positionWeight,
} from '@asobeast/shared';
import { freeTurns } from '../keyword-load/keyword-turns.fixture';
import { PrismaService } from '../prisma/prisma.service';
import {
  historiesOf,
  historyWindows,
} from '../rankings/check-histories.fixture';
import { measureOutcome } from './action-outcome';
import { ActionSeriesReader } from './action-series.reader';
import { conversionPercent } from './action-trend';
import { comparableVisibility } from './rules/comparable-visibility';
import { confirmedRankings } from './rules/confirmed-checks';
import { trackedKeyword } from './rules/rule-context.fixture';

const TODAY = new Date('2026-07-30T00:00:00.000Z');

const item = (
  rule: ActionRule,
  keywordId: string | null = 'kw_1',
): ActionItem => ({
  id: 'act_1',
  rule,
  category: 'metadata',
  status: 'OPEN',
  priority: 'high',
  impact: 70,
  formulaVersion: 'actions-v1',
  scope: {
    appId: 'app_1',
    appName: 'Budget',
    store: 'APP_STORE',
    country: 'de',
    keywordId,
    keywordText: keywordId ? 'budget planner' : null,
  },
  evidence: null,
  degraded: true,
  firstSeenAt: '2026-07-25T03:00:00.000Z',
  lastSeenAt: '2026-07-29T03:00:00.000Z',
  resolvedAt: null,
  snoozedUntil: null,
  closedAt: null,
  verifiedAt: null,
  reopenCount: 0,
  note: null,
  ai: { explanation: null, model: null, generatedAt: null },
});

const buildPrisma = () => {
  const empty = jest.fn(() => Promise.resolve([]));
  const findTracked = jest.fn(empty);
  return {
    $queryRaw: historiesOf(findTracked),
    keywordRanking: {
      findMany: jest.fn(empty),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    trackedKeyword: { findMany: findTracked },
    auditScore: { findMany: jest.fn(empty) },
    review: { findMany: jest.fn(empty) },
    appSnapshot: {
      findMany: jest.fn(empty),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    app: {
      findMany: jest.fn(empty),
      findFirst: jest
        .fn()
        .mockResolvedValue({ country: 'us', storeAppId: 'com.garena.free' }),
    },
  };
};

const calls = (prisma: ReturnType<typeof buildPrisma>): number =>
  Object.values(prisma).reduce(
    (total, model) =>
      total + ('findMany' in model ? model.findMany.mock.calls.length : 0),
    0,
  );

const read = async (
  subject: ActionItem,
  prisma: ReturnType<typeof buildPrisma> = buildPrisma(),
) => {
  const { during, turns } = freeTurns();
  const trend = await new ActionSeriesReader(
    prisma as unknown as PrismaService,
    turns,
  ).read(subject, TODAY);
  return { prisma, trend, during };
};

describe('ActionSeriesReader', () => {
  it('reads the keyword positions of the app for a keyword rule', async () => {
    const { prisma, trend } = await read(item('keyword.defend'));

    expect(prisma.keywordRanking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: 'app_1',
          keywordId: 'kw_1',
          date: { gte: new Date('2026-06-25T00:00:00.000Z') },
        },
      }),
    );
    expect(trend).toMatchObject({
      metric: 'position',
      direction: 'lower_is_better',
    });
    expect(trend?.points).toHaveLength(36);
    expect(calls(prisma)).toBe(1);
  });

  it('has no trend for a keyword rule without its keyword', async () => {
    const { prisma, trend } = await read(item('keyword.defend', null));

    expect(trend).toBeNull();
    expect(calls(prisma)).toBe(0);
  });

  it('reads the first overtaken keyword for a competitor overtake', async () => {
    const overtake = (keywordIds: string[]): ActionItem => ({
      ...item('competitor.investigate_overtake', null),
      degraded: false,
      evidence: {
        rule: 'competitor.investigate_overtake',
        competitorAppId: 'comp_1',
        competitorName: 'Rival',
        changedAt: '2026-07-27',
        fields: ['title'],
        newTitle: 'Rival',
        newSubtitle: null,
        keywords: keywordIds.map((keywordId) => ({
          keywordId,
          text: keywordId,
          yourBefore: 6,
          yourAfter: 9,
          theirBefore: 14,
          theirAfter: 4,
          volume: 60,
          mentioned: false,
        })),
      },
    });

    const { prisma, trend } = await read(overtake(['kw_7', 'kw_8']));
    const empty = await read(overtake([]));

    expect(prisma.keywordRanking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: 'app_1',
          keywordId: 'kw_7',
          date: { gte: new Date('2026-06-25T00:00:00.000Z') },
        },
      }),
    );
    expect(trend).toMatchObject({ metric: 'position' });
    expect(empty.trend).toBeNull();
    expect(calls(empty.prisma)).toBe(0);
  });

  it('reads the store update age of the app for a stale listing', async () => {
    const { prisma, trend } = await read(item('listing.ship_update', null));

    expect(prisma.appSnapshot.findMany).toHaveBeenCalledWith({
      where: {
        appId: 'app_1',
        country: null,
        localization: null,
        capturedAt: { gte: new Date('2026-06-25T00:00:00.000Z') },
      },
      select: { capturedAt: true, storeUpdatedAt: true },
    });
    expect(trend).toMatchObject({
      metric: 'updateAge',
      direction: 'lower_is_better',
    });
    expect(calls(prisma)).toBe(1);
  });

  it('reads tracked keyword visibility for a market rule', async () => {
    const { prisma, trend } = await read(item('market.improve_country'));

    expect(prisma.trackedKeyword.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.trackedKeyword.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { appId: 'app_1', active: true, keyword: { country: 'de' } },
      }),
    );
    expect(trend?.metric).toBe('visibility');
    expect(calls(prisma)).toBe(1);
  });

  it('takes a turn only to read the whole list of the app', async () => {
    const market = await read(item('market.improve_country'));
    const keyword = await read(item('keyword.defend'));

    expect(market.during.mock.calls.map(([appId]) => appId)).toEqual(['app_1']);
    expect(keyword.during).not.toHaveBeenCalled();
  });

  it('reads the visibility rankings from the day before the window', async () => {
    const prisma = buildPrisma();
    prisma.trackedKeyword.findMany.mockResolvedValueOnce([
      { keywordId: 'kw_1', keyword: { metrics: [], rankings: [] } },
    ] as never);
    const { trend } = await read(item('market.improve_country'), prisma);

    expect(historyWindows(prisma.$queryRaw)).toEqual([
      { appId: 'app_1', from: '2026-06-24', to: '2026-07-30' },
    ]);
    expect(trend?.points[0]?.date).toBe('2026-06-25');
  });

  describe('the visibility panel', () => {
    const tracked = (
      keywordId: string,
      positions: readonly string[],
      position: number | null,
      metrics: ReadonlyArray<readonly [string, number | null]> = [
        ['2026-07-01', 10],
      ],
    ) => ({
      keywordId,
      source: 'MANUAL',
      relevance: null,
      keyword: {
        text: keywordId,
        country: 'de',
        metrics: metrics.map(([date, traffic]) => ({
          traffic,
          difficulty: null,
          date: new Date(`${date}T00:00:00.000Z`),
          formulaVersion: null,
        })),
        rankings: positions.map((date) => ({
          date: new Date(`${date}T00:00:00.000Z`),
          position,
          depth: 200,
          resultCount: null,
        })),
      },
    });
    const run = (from: number, to: number): string[] =>
      Array.from(
        { length: to - from + 1 },
        (_, index) => `2026-07-${String(from + index).padStart(2, '0')}`,
      );
    const pointsOf = async (rows: ReturnType<typeof tracked>[]) => {
      const prisma = buildPrisma();
      prisma.trackedKeyword.findMany.mockResolvedValueOnce(rows as never);
      const { trend } = await read(item('market.improve_country'), prisma);
      return trend?.points ?? [];
    };
    const on = (
      points: Awaited<ReturnType<typeof pointsOf>>,
      dates: readonly string[],
    ) => points.filter((point) => dates.includes(point.date));

    it('does not read a missed check as a fall', async () => {
      const points = await pointsOf([
        tracked('kw_a', run(20, 29), 1),
        tracked('kw_b', run(20, 29), 1),
        tracked('kw_c', run(20, 29), 1),
        tracked('kw_heavy', run(20, 28), 1, [['2026-07-01', 100]]),
      ]);

      expect(on(points, run(20, 29))).toEqual(
        run(20, 29).map((date) => ({ date, checked: true, value: 100 })),
      );
    });

    it('weighs a keyword by its current traffic', async () => {
      const points = await pointsOf([
        tracked('kw_hi', run(20, 29), 1, [
          ['2026-07-29', 90],
          ['2026-07-01', 10],
        ]),
        tracked('kw_lo', run(20, 29), null),
      ]);

      expect(on(points, run(20, 29)).map((point) => point.value)).toEqual(
        run(20, 29).map(() => 90),
      );
    });

    it('leaves a keyword tracked after the window began out of every point', async () => {
      const points = await pointsOf([
        tracked('kw_old', run(1, 29), 1),
        tracked('kw_old_2', run(1, 29), 1),
        tracked('kw_new', run(25, 29), 10),
      ]);

      expect(on(points, run(1, 29)).map((point) => point.value)).toEqual(
        run(1, 29).map(() => 100),
      );
    });

    it('has no point on a day no panel keyword was checked', async () => {
      const dates = [...run(20, 24), ...run(26, 29)];
      const points = await pointsOf([
        tracked('kw_a', dates, 1),
        tracked('kw_b', dates, 1),
      ]);

      expect(on(points, ['2026-07-25'])).toEqual([
        { date: '2026-07-25', checked: false, value: null },
      ]);
      expect(on(points, dates).every((point) => point.checked)).toBe(true);
    });

    it('answers a series of unchecked days when no keyword was on both edges', async () => {
      const points = await pointsOf([
        tracked('kw_early', run(20, 22), 1),
        tracked('kw_late', run(27, 29), 1),
      ]);

      expect(points.every((point) => !point.checked)).toBe(true);
    });
  });

  describe('a visibility day the store answered badly', () => {
    type Checks = readonly (number | null | undefined)[];

    const LAST = 29;
    const dateOf = (day: number): string =>
      new Date(Date.UTC(2026, 6, day)).toISOString().slice(0, 10);

    const checkedDaily = (keywordId: string, checks: Checks) => ({
      keywordId,
      source: 'MANUAL',
      relevance: null,
      keyword: {
        text: keywordId,
        country: 'de',
        metrics: [],
        rankings: checks.flatMap((position, index) =>
          position === undefined
            ? []
            : [
                {
                  date: new Date(
                    `${dateOf(LAST - checks.length + 1 + index)}T00:00:00.000Z`,
                  ),
                  position,
                  depth: 200,
                  resultCount: null,
                },
              ],
        ),
      },
    });

    const trendOf = async (
      rows: readonly Checks[],
      rule: ActionRule = 'rank.investigate_unexplained_drop',
    ) => {
      const prisma = buildPrisma();
      prisma.trackedKeyword.findMany.mockResolvedValueOnce(
        rows.map((checks, index) =>
          checkedDaily(`kw_${index}`, checks),
        ) as never,
      );
      const { trend } = await read(item(rule, null), prisma);
      if (trend === null) throw new Error('no trend');
      return trend;
    };

    const together = (...checks: Checks): Checks[] => [checks, checks, checks];

    const shownOver = async (
      rows: readonly Checks[],
      rule?: ActionRule,
    ): Promise<(number | null | undefined)[]> =>
      (await trendOf(rows, rule)).points
        .slice(-rows[0].length - 1, -1)
        .map((point) => (point.checked ? point.value : undefined));

    const at = (position: number | null): number =>
      Math.round(positionWeight(position) * 1000) / 10;

    const outcomeOf = async (rows: readonly Checks[], closedDay: number) =>
      measureOutcome(
        await trendOf(rows),
        new Date(`${dateOf(closedDay)}T10:00:00.000Z`),
      );

    const GAP = [undefined, undefined, undefined];

    it.each<{ shows: string; checks: Checks; levels: Checks }>([
      {
        shows: 'the level of the drop on one newest day out of the results',
        checks: [3, 3, 3, 9, 9, 9, null],
        levels: [3, 3, 3, 9, 9, 9, 9],
      },
      {
        shows: 'the level of the drop once the day after is as before',
        checks: [3, 3, 3, 9, 9, null, 9],
        levels: [3, 3, 3, 9, 9, 9, 9],
      },
      {
        shows: 'the level before a missed check beside the bad day',
        checks: [3, 3, undefined, null, 3],
        levels: [3, 3, undefined, 3, 3],
      },
      {
        shows: 'a fall to nothing from its first day once a second shows it',
        checks: [3, 3, 3, 3, 3, null, null],
        levels: [3, 3, 3, 3, 3, null, null],
      },
      {
        shows: 'zero for keywords that never ranked',
        checks: [null, null, null, null, null],
        levels: [null, null, null, null, null],
      },
      {
        shows: 'the only check of new keywords',
        checks: [null],
        levels: [null],
      },
      {
        shows: 'a recovery on its first day',
        checks: [3, 3, 9, 9, 9, 3],
        levels: [3, 3, 9, 9, 9, 3],
      },
      {
        shows: 'one good day',
        checks: [9, 9, 3, 9],
        levels: [9, 9, 3, 9],
      },
      {
        shows: 'no point for a lower first check after a long gap',
        checks: [3, 3, ...GAP, 9],
        levels: [3, 3, ...GAP, undefined],
      },
      {
        shows: 'the fall after a long gap once a second check confirms it',
        checks: [3, 3, ...GAP, 9, 9],
        levels: [3, 3, ...GAP, 9, 9],
      },
    ])('shows $shows', async ({ checks, levels }) => {
      expect(await shownOver(together(...checks))).toEqual(
        levels.map((position) =>
          position === undefined ? undefined : at(position),
        ),
      );
    });

    it('keeps the level when one keyword of the market has the bad day', async () => {
      const steady = [9, 9, 9, 9, 9];

      expect(await shownOver([steady, steady, [9, 9, 9, 9, null]])).toEqual(
        steady.map(at),
      );
    });

    it('leaves out a keyword whose lower check after a long gap waits', async () => {
      const steady = [9, 9, 9, 9, 9, 9];

      expect(await shownOver([steady, steady, [3, 3, ...GAP, 40]])).toEqual(
        steady.map(at),
      );
    });

    it('keeps the level on the first days it charts', async () => {
      const everyDay = (badDay: number): number[] =>
        Array.from({ length: 36 }, (_, index) => (index === badDay ? 90 : 9));

      for (const badDay of [0, 1]) {
        const { points } = await trendOf(together(...everyDay(badDay)));

        expect(points[0]).toMatchObject({ date: '2026-06-25', value: at(9) });
      }
    });

    it('charts a market action from the same reading', async () => {
      expect(
        await shownOver(together(9, 9, 9, null), 'market.improve_country'),
      ).toEqual([at(9), at(9), at(9), at(9)]);
    });

    it('ends on the level the rank drop rules quote', async () => {
      const checks: Checks = [3, 3, 3, 9, 9, 9, null];
      const trend = await trendOf(together(...checks));
      const keywords = ['kw_0', 'kw_1', 'kw_2'].map((keywordId) =>
        trackedKeyword({ keywordId, country: 'de', traffic: null }),
      );
      const dates = checks.map((_, index) =>
        dateOf(LAST - checks.length + 1 + index),
      );
      const rankings = new Map(
        keywords.map(({ keywordId }) => [
          keywordId,
          checks.map((position, index) => ({
            date: dates[index],
            position: position ?? null,
          })),
        ]),
      );

      expect(trend.points.filter((point) => point.checked).at(-1)?.value).toBe(
        comparableVisibility(
          keywords,
          confirmedRankings(rankings, keywords),
          dates.slice(0, 3),
          dates.slice(-3),
        )?.after,
      );
    });

    it('does not measure a done action by one bad day', async () => {
      expect(
        await outcomeOf(together(9, 9, 9, 9, 9, 9, null), 25),
      ).toMatchObject({ change: 0, verdict: 'unchanged' });
    });

    it('does not measure a done action from a bad day it was closed on', async () => {
      expect(
        await outcomeOf(together(9, 9, 9, null, 9, 9, 9, 9), 25),
      ).toMatchObject({ before: at(9), change: 0, verdict: 'unchanged' });
    });

    it('measures a fall after the close once a second day shows it', async () => {
      expect(
        await outcomeOf(together(9, 9, 9, 9, 9, null, null), 25),
      ).toMatchObject({ before: at(9), after: 0, verdict: 'worsened' });
    });

    it('keeps measuring while the only check after a pause is lower', async () => {
      expect(await outcomeOf(together(3, 3, ...GAP, 9), 25)).toMatchObject({
        verdict: 'pending',
      });
    });
  });

  it('reads the stored audit overall for an audit rule', async () => {
    const { prisma, trend } = await read(item('audit.fix_factor', null));

    expect(prisma.auditScore.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ overall: { not: null } }) as unknown,
      }),
    );
    expect(trend?.metric).toBe('audit');
    expect(calls(prisma)).toBe(1);
  });

  it.each([
    ['an open action on the newest version', null, [66, 67]],
    [
      'an action measured before the change on its own version',
      '2026-07-24T09:00:00.000Z',
      [59, 60, 61],
    ],
    [
      'an action closed too shortly before the change on the newest version',
      '2026-07-25T09:00:00.000Z',
      [66, 67],
    ],
    [
      'an action closed after the change on the newest version',
      '2026-07-28T09:00:00.000Z',
      [66, 67],
    ],
  ])('reads the audit scores of %s', async (_, closedAt, expected) => {
    const prisma = buildPrisma();
    const score = (day: string, overall: number, rubricVersion: string) => ({
      date: new Date(`${day}T00:00:00.000Z`),
      overall,
      rubricVersion,
    });
    prisma.auditScore.findMany.mockResolvedValue([
      score('2026-07-24', 59, 'v3'),
      score('2026-07-26', 60, 'v3'),
      score('2026-07-27', 61, 'v3'),
      score('2026-07-28', 66, 'v4'),
      score('2026-07-29', 67, 'v4'),
    ] as never);
    const { trend } = await read(
      { ...item('audit.fix_factor', null), closedAt },
      prisma,
    );

    expect(
      trend?.points.flatMap(({ value }) => (value === null ? [] : [value])),
    ).toEqual(expected);
  });

  it('reads reviews from two weeks before the window for a review rule', async () => {
    const { prisma, trend } = await read(
      item('reviews.investigate_theme', null),
    );

    expect(prisma.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: 'app_1',
          reviewedAt: { gte: new Date('2026-06-11T00:00:00.000Z') },
        },
      }),
    );
    expect(trend?.metric).toBe('rating');
    expect(calls(prisma)).toBe(1);
  });
});

describe('ActionSeriesReader text problems', () => {
  const lint = (
    country: string,
    field: MetadataField | null = 'title',
  ): ActionItem => ({
    ...item('metadata.fix_lint', null),
    scope: { ...item('metadata.fix_lint', null).scope, country },
    evidence:
      field === null
        ? null
        : {
            rule: 'metadata.fix_lint',
            field,
            chars: 34,
            limit: 30,
            issues: [],
          },
  });

  it('keeps the home audit score for a lint action in the home market', async () => {
    const { prisma, trend } = await read(lint('us'));

    expect(trend?.metric).toBe('audit');
    expect(prisma.auditScore.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.appSnapshot.findMany).not.toHaveBeenCalled();
  });

  it('counts the problems of the field in the stored listing of the action market', async () => {
    const prisma = buildPrisma();
    prisma.appSnapshot.findMany.mockResolvedValueOnce([
      {
        capturedAt: new Date('2026-07-28T05:00:00.000Z'),
        title: 'Bütçe Planlayıcı Para Takibi Pro',
        subtitle: null,
        summary: null,
        description: '',
      },
      {
        capturedAt: new Date('2026-07-29T05:00:00.000Z'),
        title: 'Bütçe Planlayıcı',
        subtitle: null,
        summary: null,
        description: '',
      },
    ] as never);

    const { trend } = await read(lint('tr'), prisma);

    expect(prisma.app.findFirst).toHaveBeenCalledWith({
      where: { id: 'app_1' },
      select: { country: true, storeAppId: true, defaultLocalization: true },
    });
    expect(prisma.appSnapshot.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          appId: 'app_1',
          country: 'tr',
          localization: null,
          capturedAt: { gte: new Date('2026-06-25T00:00:00.000Z') },
        },
      }),
    );
    expect(prisma.auditScore.findMany).not.toHaveBeenCalled();
    expect(trend).toMatchObject({
      metric: 'lintErrors',
      direction: 'lower_is_better',
      depth: null,
    });
    expect(trend?.points.slice(-3)).toEqual([
      { date: '2026-07-28', checked: true, value: 1 },
      { date: '2026-07-29', checked: true, value: 0 },
      { date: '2026-07-30', checked: false, value: null },
    ]);
  });

  it('never counts a filler word of the market language as a repeat', async () => {
    const prisma = buildPrisma();
    prisma.appSnapshot.findMany.mockResolvedValueOnce([
      {
        capturedAt: new Date('2026-07-29T05:00:00.000Z'),
        title: 'Treino em Casa',
        subtitle: 'Fique em forma sem academia',
        summary: null,
        description: '',
      },
    ] as never);

    const { trend } = await read(lint('br', 'subtitle'), prisma);

    expect(trend?.points.at(-2)).toEqual({
      date: '2026-07-29',
      checked: true,
      value: 0,
    });
  });

  it('counts no claim in a google play title its developer spells', async () => {
    const prisma = buildPrisma();
    prisma.appSnapshot.findFirst.mockResolvedValueOnce({
      raw: { developer: 'Free Fire Studio' },
    });
    prisma.appSnapshot.findMany.mockResolvedValueOnce([
      {
        capturedAt: new Date('2026-07-29T05:00:00.000Z'),
        title: 'Free Fire',
        subtitle: null,
        summary: null,
        description: '',
      },
    ] as never);
    const play = lint('tr');

    const { trend } = await read(
      { ...play, scope: { ...play.scope, store: 'GOOGLE_PLAY' } },
      prisma,
    );

    expect(trend?.points.at(-2)).toEqual({
      date: '2026-07-29',
      checked: true,
      value: 0,
    });
  });

  it('has no trend for a market keyword field, whose history is not stored', async () => {
    const { prisma, trend } = await read(lint('tr', 'keywordField'));

    expect(trend).toBeNull();
    expect(calls(prisma)).toBe(0);
  });

  it('has no trend for a market lint action without its evidence', async () => {
    const { prisma, trend } = await read(lint('tr', null));

    expect(trend).toBeNull();
    expect(calls(prisma)).toBe(0);
  });

  it('has no trend for a lint action of an app it cannot read', async () => {
    const prisma = buildPrisma();
    prisma.app.findFirst.mockResolvedValueOnce(null);

    const { trend } = await read(lint('tr'), prisma);

    expect(trend).toBeNull();
    expect(calls(prisma)).toBe(0);
  });
});

describe('ActionSeriesReader conversion', () => {
  const sums = [
    {
      date: new Date('2026-07-20T00:00:00.000Z'),
      _sum: { gets: 30, uniqueImpressions: 1000, pageViews: 600 },
    },
  ];

  const pageDays = sums.map((sum) => ({ ...sum, pageTitle: 'Summer sale' }));

  const conversionReader = (pageSums: readonly object[] = pageDays) => {
    const prisma = {
      storeFunnelDay: { groupBy: jest.fn(() => Promise.resolve(sums)) },
      storeFunnelPageDay: {
        groupBy: jest.fn(() => Promise.resolve(pageSums)),
      },
    };
    return {
      prisma,
      reader: new ActionSeriesReader(
        prisma as unknown as PrismaService,
        freeTurns().turns,
      ),
    };
  };

  it('reads the daily conversion of the app in the action market as a percentage', async () => {
    const { prisma, reader } = conversionReader();

    const trend = await reader.read(
      item('conversion.investigate_drop', null),
      TODAY,
    );

    expect(prisma.storeFunnelDay.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['date'],
        where: expect.objectContaining({
          appId: 'app_1',
          country: 'de',
        }) as unknown,
      }),
    );
    expect(trend).toMatchObject({
      metric: 'conversion',
      direction: 'higher_is_better',
    });
    expect(trend?.points.find((point) => point.date === '2026-07-20')).toEqual({
      date: '2026-07-20',
      checked: true,
      value: 3,
    });
  });

  it('reads google play conversion from the store listing visitors of every market', async () => {
    const { prisma, reader } = conversionReader();
    const base = item('conversion.investigate_drop', null);

    const trend = await reader.read(
      { ...base, scope: { ...base.scope, store: 'GOOGLE_PLAY' } },
      TODAY,
    );

    expect(prisma.storeFunnelDay.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          appId: 'app_1',
          territory: 'all',
        }) as unknown,
      }),
    );

    expect(
      trend?.points.find((point) => point.date === '2026-07-20')?.value,
    ).toBe(5);
  });

  it('reads the conversion of the product page a page action names', async () => {
    const { prisma, reader } = conversionReader();

    await reader.read(
      {
        ...item('listing.cpp_underperforms', null),
        degraded: false,
        evidence: {
          rule: 'listing.cpp_underperforms',
          country: 'de',
          pageTitle: 'Summer sale',
          windowDays: 14,
          pageUniqueImpressions: 1000,
          pageConversion: 0.02,
          defaultConversion: 0.04,
          ratio: 0.5,
        },
      },
      TODAY,
    );

    expect(prisma.storeFunnelPageDay.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ by: ['date', 'pageTitle'] }),
    );
    expect(prisma.storeFunnelDay.groupBy).not.toHaveBeenCalled();
  });

  it('reads every spelling of the page the action names as one page', async () => {
    const date = new Date('2026-07-20T00:00:00.000Z');
    const { reader } = conversionReader([
      {
        date,
        pageTitle: 'Summer Sale',
        _sum: { gets: 2, uniqueImpressions: 0, pageViews: 150 },
      },
      {
        date,
        pageTitle: 'summer  sale',
        _sum: { gets: 1, uniqueImpressions: 0, pageViews: 60 },
      },
      {
        date,
        pageTitle: 'Winter sale',
        _sum: { gets: 90, uniqueImpressions: 0, pageViews: 100 },
      },
    ] as never);

    const trend = await reader.read(
      {
        ...item('listing.cpp_underperforms', null),
        degraded: false,
        evidence: {
          rule: 'listing.cpp_underperforms',
          country: 'de',
          pageTitle: 'Summer Sale',
          windowDays: 14,
          pageUniqueImpressions: 0,
          pageViews: 210,
          pageConversion: 3 / 210,
          defaultConversion: 0.1,
          ratio: 0.14,
        },
      },
      TODAY,
    );

    expect(
      trend?.points.find((point) => point.date === '2026-07-20')?.value,
    ).toBe(conversionPercent(3, 210));
  });

  it('reads a product page conversion from its page views, since Apple counts no impression against a page', async () => {
    const { reader } = conversionReader([
      {
        date: new Date('2026-07-20T00:00:00.000Z'),
        pageTitle: 'Summer sale',
        _sum: { gets: 30, uniqueImpressions: 0, pageViews: 600 },
      },
    ]);

    const trend = await reader.read(
      {
        ...item('listing.cpp_underperforms', null),
        degraded: false,
        evidence: {
          rule: 'listing.cpp_underperforms',
          country: 'de',
          pageTitle: 'Summer sale',
          windowDays: 14,
          pageUniqueImpressions: 0,
          pageViews: 600,
          pageConversion: 0.05,
          defaultConversion: 0.1,
          ratio: 0.5,
        },
      },
      TODAY,
    );

    expect(
      trend?.points.find((point) => point.date === '2026-07-20')?.value,
    ).toBe(5);
  });

  it('has no trend for a page action whose evidence names no page', async () => {
    const { prisma, reader } = conversionReader();

    const trend = await reader.read(
      { ...item('listing.cpp_underperforms', null), degraded: true },
      TODAY,
    );

    expect(trend).toBeNull();
    expect(prisma.storeFunnelDay.groupBy).not.toHaveBeenCalled();
    expect(prisma.storeFunnelPageDay.groupBy).not.toHaveBeenCalled();
  });
});
