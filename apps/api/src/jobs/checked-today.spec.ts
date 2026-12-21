import type { PrismaService } from '../prisma/prisma.service';
import { CheckedToday, coveredKeywordIds } from './checked-today';
import type { KeywordTarget } from './daily-targets.service';

const TODAY = new Date('2026-12-07T00:00:00.000Z');

const tracking = (
  keywordId: string,
  appId: string,
  competitorIds: string[] = [],
) => ({ keywordId, appId, competitorIds });

const check = (appId: string, keywordId: string) => ({ appId, keywordId });

const target = (keywordId: string): KeywordTarget => ({
  keywordId,
  store: 'APP_STORE',
});

describe('coveredKeywordIds', () => {
  it('covers a keyword when the app and its competitor have a row today', () => {
    expect(
      coveredKeywordIds(
        [tracking('k1', 'a1', ['c1'])],
        [check('a1', 'k1'), check('c1', 'k1')],
      ),
    ).toEqual(new Set(['k1']));
  });

  it('leaves a keyword out when a competitor lacks a row', () => {
    expect(
      coveredKeywordIds([tracking('k1', 'a1', ['c1'])], [check('a1', 'k1')]),
    ).toEqual(new Set());
  });

  it('leaves a keyword out when a second app tracking it lacks a row', () => {
    expect(
      coveredKeywordIds(
        [tracking('k1', 'a1'), tracking('k1', 'a2')],
        [check('a1', 'k1')],
      ),
    ).toEqual(new Set());
  });

  it('never counts a row for another keyword', () => {
    expect(
      coveredKeywordIds([tracking('k1', 'a1')], [check('a1', 'k2')]),
    ).toEqual(new Set());
  });
});

const build = (
  tracked: ReturnType<typeof tracking>[],
  checked: ReturnType<typeof check>[],
) => {
  const trackedFindMany = jest.fn().mockResolvedValue(
    tracked.map(({ keywordId, appId, competitorIds }) => ({
      keywordId,
      appId,
      app: { competitors: competitorIds.map((id) => ({ id })) },
    })),
  );
  const rankingFindMany = jest.fn().mockResolvedValue(checked);
  const prisma = {
    trackedKeyword: { findMany: trackedFindMany },
    keywordRanking: { findMany: rankingFindMany },
  } as unknown as PrismaService;
  return {
    checkedToday: new CheckedToday(prisma),
    trackedFindMany,
    rankingFindMany,
  };
};

describe('CheckedToday.uncheckedOf', () => {
  it('keeps the order of the targets and drops the covered ones', async () => {
    const { checkedToday } = build(
      [tracking('k1', 'a1'), tracking('k2', 'a1'), tracking('k3', 'a1')],
      [check('a1', 'k2')],
    );

    await expect(
      checkedToday.uncheckedOf(
        [target('k1'), target('k2'), target('k3')],
        TODAY,
      ),
    ).resolves.toEqual([target('k1'), target('k3')]);
  });

  it('reads the rows since the day and the keywords it plans only', async () => {
    const { checkedToday, trackedFindMany, rankingFindMany } = build([], []);

    await checkedToday.uncheckedOf([target('k1'), target('k2')], TODAY);

    const planned = { in: ['k1', 'k2'] };
    expect(rankingFindMany).toHaveBeenCalledWith({
      where: { date: { gte: TODAY }, keywordId: planned },
      select: { appId: true, keywordId: true },
    });
    expect(trackedFindMany).toHaveBeenCalledWith({
      where: { active: true, keywordId: planned },
      select: {
        keywordId: true,
        appId: true,
        app: { select: { competitors: { select: { id: true } } } },
      },
    });
  });

  it('answers nothing to plan without a query', async () => {
    const { checkedToday, trackedFindMany, rankingFindMany } = build([], []);

    await expect(checkedToday.uncheckedOf([], TODAY)).resolves.toEqual([]);
    expect(trackedFindMany).not.toHaveBeenCalled();
    expect(rankingFindMany).not.toHaveBeenCalled();
  });
});

describe('CheckedToday.allChecked', () => {
  it('is true once every app and competitor has a row for every keyword', async () => {
    const { checkedToday } = build(
      [
        tracking('k1', 'a1', ['c1']),
        tracking('k1', 'a2'),
        tracking('k2', 'a2'),
      ],
      [
        check('a1', 'k1'),
        check('c1', 'k1'),
        check('a2', 'k1'),
        check('a2', 'k2'),
      ],
    );

    await expect(checkedToday.allChecked(TODAY)).resolves.toBe(true);
  });

  it.each([
    ['a keyword', [check('a1', 'k1'), check('c1', 'k1')]],
    ['a competitor', [check('a1', 'k1'), check('a1', 'k2')]],
    ['everything', []],
  ])('is false while %s has no row', async (_missing, checked) => {
    const { checkedToday } = build(
      [tracking('k1', 'a1', ['c1']), tracking('k2', 'a1')],
      checked,
    );

    await expect(checkedToday.allChecked(TODAY)).resolves.toBe(false);
  });

  it('is false without an active keyword, because no check shows the day is in', async () => {
    const { checkedToday } = build([], []);

    await expect(checkedToday.allChecked(TODAY)).resolves.toBe(false);
  });

  it('counts the rows a run wrote after midnight', async () => {
    const { checkedToday, rankingFindMany } = build(
      [tracking('k1', 'a1')],
      [check('a1', 'k1')],
    );

    await checkedToday.allChecked(TODAY);

    expect(rankingFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { date: { gte: TODAY }, keywordId: { in: ['k1'] } },
      }),
    );
  });
});
