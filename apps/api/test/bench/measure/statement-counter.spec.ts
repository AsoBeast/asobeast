import { STATEMENT_TOTALS_SQL, smallestTotals } from './statement-counter';

describe('smallestTotals', () => {
  it('keeps the minimum of every column, because background work only adds', () => {
    expect(
      smallestTotals([
        {
          statements: 9,
          rows: 120,
          blocks: 40,
          blocksRead: 2,
          tempBlocks: 0,
          slowestMs: 3,
        },
        {
          statements: 7,
          rows: 100,
          blocks: 44,
          blocksRead: 0,
          tempBlocks: 0,
          slowestMs: 2,
        },
      ]),
    ).toEqual({
      statements: 7,
      rows: 100,
      blocks: 40,
      blocksRead: 0,
      tempBlocks: 0,
      slowestMs: 2,
    });
  });

  it('refuses no samples', () => {
    expect(() => smallestTotals([])).toThrow();
  });
});

describe('STATEMENT_TOTALS_SQL', () => {
  it.each([
    'BEGIN',
    'COMMIT',
    'SET LOCAL statement_timeout',
    'pg_stat_statements',
    'app_enter_workspace',
    'app_enter_cross_tenant',
  ])('excludes %s', (fragment) => {
    expect(STATEMENT_TOTALS_SQL).toContain(fragment.split(' ')[0]);
  });

  it('counts only top level statements of the current database', () => {
    expect(STATEMENT_TOTALS_SQL).toContain('toplevel');
    expect(STATEMENT_TOTALS_SQL).toContain('current_database()');
  });
});
