import {
  checkedDays,
  expectedRows,
  insertPlan,
  seededRows,
} from './expected-rows';
import { BENCH_SIZES, MAX_ROWS_PER_INSERT, baseShape, shapeOf } from './sizes';

describe('expected benchmark rows', () => {
  it('counts S exactly', () => {
    expect(expectedRows(shapeOf('S'))).toMatchObject({
      Workspace: 2,
      User: 2,
      TrackedKeyword: 300,
      SearchSourceEpoch: 2,
      ApiToken: 1,
      KeywordRanking: checkedDays(31) * (2 * 200 + 2 * 50 + 2 * 50),
    });
  });

  it('adds the base shape to a stale seed only', () => {
    const base = expectedRows(baseShape());
    expect(base).toMatchObject({
      ChartCapture: 0,
      ChartEntry: 0,
      DailyRun: 0,
      SearchSourceEpoch: 0,
      ApiToken: 0,
    });
    expect(seededRows('M', 'fresh')).toEqual(expectedRows(shapeOf('M')));
    expect(seededRows('M', 'stale').KeywordRanking).toBe(
      expectedRows(shapeOf('M')).KeywordRanking + base.KeywordRanking,
    );
  });

  it.each([...BENCH_SIZES.map((size) => shapeOf(size)), baseShape()])(
    'plans $label in inserts that sum to the expected rows',
    (shape) => {
      const sums = insertPlan(shape).reduce<Record<string, number>>(
        (acc, p) => ({ ...acc, [p.table]: (acc[p.table] ?? 0) + p.rows }),
        {},
      );
      const expected = Object.fromEntries(
        Object.entries(expectedRows(shape)).filter(([, n]) => n > 0),
      );
      expect(sums).toEqual(expected);
    },
  );

  it.each(BENCH_SIZES)(
    'keeps every %s insert under the row ceiling',
    (size) => {
      for (const planned of insertPlan(shapeOf(size))) {
        expect(planned.rows).toBeLessThanOrEqual(MAX_ROWS_PER_INSERT);
      }
    },
  );

  it('skips one check day in 23', () => {
    expect(checkedDays(23)).toBe(22);
    expect(checkedDays(31)).toBe(30);
  });
});
