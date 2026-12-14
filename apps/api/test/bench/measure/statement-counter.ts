import type { Client } from 'pg';

export interface StatementTotals {
  statements: number;
  rows: number;
  blocks: number;
  blocksRead: number;
  tempBlocks: number;
  slowestMs: number;
}

function totalsOf(
  read: (column: keyof StatementTotals) => number,
): StatementTotals {
  return {
    statements: read('statements'),
    rows: read('rows'),
    blocks: read('blocks'),
    blocksRead: read('blocksRead'),
    tempBlocks: read('tempBlocks'),
    slowestMs: read('slowestMs'),
  };
}

export const STATEMENT_TOTALS_SQL = `SELECT
    coalesce(sum(s.calls), 0) AS statements,
    coalesce(sum(s.rows), 0) AS rows,
    coalesce(sum(s.shared_blks_hit + s.shared_blks_read), 0) AS blocks,
    coalesce(sum(s.shared_blks_read), 0) AS "blocksRead",
    coalesce(sum(s.temp_blks_written), 0) AS "tempBlocks",
    coalesce(max(s.max_exec_time), 0) AS "slowestMs"
  FROM pg_stat_statements s
  JOIN pg_database d ON d.oid = s.dbid
  WHERE d.datname = current_database()
    AND s.toplevel
    AND s.query !~* '^\\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|SET|SHOW|RESET|DEALLOCATE|DISCARD)\\M'
    AND s.query NOT LIKE '%app_enter_workspace%'
    AND s.query NOT LIKE '%app_enter_cross_tenant%'
    AND s.query NOT LIKE '%pg_stat_statements%'`;

export function smallestTotals(samples: StatementTotals[]): StatementTotals {
  if (samples.length === 0) throw new Error('no statement samples');
  return totalsOf((column) =>
    Math.min(...samples.map((sample) => sample[column])),
  );
}

export async function countStatements(
  observer: Client,
  send: () => Promise<unknown>,
): Promise<StatementTotals> {
  await observer.query('SELECT pg_stat_statements_reset()');
  await send();
  const { rows } =
    await observer.query<Record<keyof StatementTotals, string>>(
      STATEMENT_TOTALS_SQL,
    );
  return totalsOf((column) => Number(rows[0][column]));
}
