import {
  CHART_DAYS,
  DELIVERY_DAYS,
  SHELF_DAYS,
  SNAPSHOT_DAYS,
  checkedDays,
  deliveryDays,
  expectedRows,
  insertPlan,
  seededRows,
  serpRowsOf,
} from './expected-rows';
import {
  BENCH_SIZES,
  MAX_ROWS_PER_INSERT,
  RETENTION_DAYS,
  baseShape,
  shapeOf,
} from './sizes';

describe('expected benchmark rows', () => {
  it('reaches one day past each retention default, so one retention run has a night to prune', () => {
    for (const size of ['M', 'L'] as const) {
      for (const app of shapeOf(size).workspaces[0].apps) {
        expect({ size, history: app.historyDays }).toEqual({
          size,
          history: RETENTION_DAYS.rankings + 1,
        });
      }
    }
    expect(CHART_DAYS).toBe(RETENTION_DAYS.charts + 2);
    expect(SNAPSHOT_DAYS).toBe(RETENTION_DAYS.snapshots + 2);
    expect(SHELF_DAYS).toBe(RETENTION_DAYS.shelves + 2);
    expect(DELIVERY_DAYS).toBe(RETENTION_DAYS.deliveries + 2);
    expect(deliveryDays(shapeOf('M').workspaces[0])).toBe(DELIVERY_DAYS);
    expect(serpRowsOf(400)).toBe(
      10 * (RETENTION_DAYS.serp + 2) + 40 * (RETENTION_DAYS.serpDeep + 2),
    );
  });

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
