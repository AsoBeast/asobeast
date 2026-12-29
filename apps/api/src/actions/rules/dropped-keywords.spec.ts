import type { ActionRankingDay } from '../action-context';
import { droppedSince, FallChecks } from './dropped-keywords';

const check = (
  date: string,
  position: number | null,
  resultCount: number | null = null,
): ActionRankingDay => ({ date, position, depth: 200, resultCount });

const droppedIn = (days: ActionRankingDay[], checks: FallChecks) =>
  droppedSince({
    checks,
    keywords: [{ keywordId: 'kw_1', text: 'habit tracker' }],
    rankingDays: new Map([['kw_1', days]]),
    since: '2026-07-02',
    threshold: 5,
  }).map(({ from, to }) => ({ from, to }));

describe('droppedSince', () => {
  const steady = [
    check('2026-07-01', 3),
    check('2026-07-02', 3),
    check('2026-07-03', 3),
  ];

  it('names a fall one check shows only among the checks as seen', () => {
    const days = [...steady, check('2026-07-04', null)];

    expect(droppedIn(days, 'seen')).toEqual([{ from: 3, to: null }]);
    expect(droppedIn(days, 'confirmed')).toEqual([]);
  });

  it('names a fall two checks show at the depth both reach', () => {
    const days = [...steady, check('2026-07-04', 20), check('2026-07-05', 40)];

    expect(droppedIn(days, 'confirmed')).toEqual([{ from: 3, to: 20 }]);
  });

  it('never takes a search that listed no apps for the second check', () => {
    const days = [
      ...steady,
      check('2026-07-04', null, 0),
      check('2026-07-05', 40),
    ];

    expect(droppedIn(days, 'confirmed')).toEqual([]);
  });
});
