import { filledRankings, FilledFrom } from './filled-checks';

const DATES = ['2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05'];

const filled = (
  checks: Record<string, number | null>,
  from: FilledFrom,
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
  const gap = { '2026-07-01': 3, '2026-07-02': 3, '2026-07-05': 40 };

  it('reads an unchecked day at the next check or at the last one', () => {
    expect(filled(gap, 'next check')).toEqual([3, 40, 40, 40]);
    expect(filled(gap, 'last check')).toEqual([3, 3, 3, 40]);
  });

  it.each(['next check', 'last check'] as const)(
    'keeps the only side there is when filled from the %s',
    (from) => {
      expect(filled({ '2026-07-01': 3 }, from)).toEqual([3, 3, 3, 3]);
      expect(filled({ '2026-07-05': null }, from)).toEqual([
        null,
        null,
        null,
        null,
      ]);
    },
  );

  it('leaves a keyword without a check unread', () => {
    expect(filled({}, 'next check')).toEqual(DATES.map(() => undefined));
  });
});
