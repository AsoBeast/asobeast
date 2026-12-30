import { FilledFrom, filledRankings, lastKnownRankings } from './filled-checks';

const DATES = ['2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05'];

const filled = (
  checks: Record<string, number | null>,
  from: FilledFrom = 'next',
): (number | null | undefined)[] => {
  const days = Object.entries(checks).map(([date, position]) => ({
    date,
    position,
    depth: 200,
    resultCount: null,
  }));
  const read = filledRankings(
    new Map([['kw_1', days]]),
    [{ keywordId: 'kw_1' }],
    DATES,
    from,
  ).get('kw_1');
  return DATES.map(
    (asked) => read?.find(({ date }) => date === asked)?.position,
  );
};

describe('filledRankings', () => {
  it('reads an unchecked day at the next check', () => {
    expect(
      filled({ '2026-07-01': 3, '2026-07-02': 3, '2026-07-05': 40 }),
    ).toEqual([3, 40, 40, 40]);
  });

  it('reads an unchecked day at the last check', () => {
    expect(
      filled({ '2026-07-01': 3, '2026-07-02': 3, '2026-07-05': 40 }, 'last'),
    ).toEqual([3, 3, 3, 40]);
  });

  it('reads the days before the first check at that check', () => {
    expect(filled({ '2026-07-05': 40 }, 'last')).toEqual([40, 40, 40, 40]);
  });

  it('reads the days after the last check at that check', () => {
    expect(filled({ '2026-07-01': 3 })).toEqual([3, 3, 3, 3]);
  });

  it('leaves a keyword without a check unread', () => {
    expect(filled({})).toEqual(DATES.map(() => undefined));
  });
});

describe('lastKnownRankings', () => {
  const checksOf = (checks: Record<string, number | null>) =>
    Object.entries(checks).map(([date, position]) => ({
      date,
      position,
      depth: 200,
      resultCount: null,
    }));
  const recent = DATES.slice(-3);
  const read = (seen: Record<string, number | null>, last = seen) =>
    lastKnownRankings(
      new Map([['kw_1', checksOf(seen)]]),
      new Map([['kw_1', checksOf(last)]]),
      [{ keywordId: 'kw_1' }],
      recent,
    )
      .get('kw_1')
      ?.map(({ date, position }) => [date, position]);

  it('carries the last check into days without any', () => {
    expect(read({ '2026-07-01': 3, '2026-07-02': 9 })).toEqual([
      ['2026-07-01', 3],
      ['2026-07-02', 9],
      ...recent.map((date) => [date, 9]),
    ]);
  });

  it('leaves a keyword with one check on the days as it was checked', () => {
    expect(read({ '2026-07-02': 9, '2026-07-04': 3 })).toEqual([
      ['2026-07-02', 9],
      ['2026-07-04', 3],
    ]);
  });

  it('carries the check of the reading it is given', () => {
    expect(
      read(
        { '2026-07-01': 3, '2026-07-02': null },
        { '2026-07-01': 3, '2026-07-02': 3 },
      )?.at(-1),
    ).toEqual([recent[2], 3]);
  });
});
