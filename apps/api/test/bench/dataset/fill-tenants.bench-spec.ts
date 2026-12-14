import { createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { DEFAULT_WORKSPACE_ID } from '../../../src/common/tenancy/default-workspace';
import type { BenchSql } from './bench-sql';
import {
  allRows,
  countRows,
  firstRow,
  openSpecSql,
  truncateBench,
} from './bench-spec-db';
import { expectedRows } from './expected-rows';
import { fillTenants } from './fill-tenants';
import { BENCH_TOKEN, benchPassword, personaEmail } from './personas';
import { baseShape, shapeOf } from './sizes';

describe('fillTenants at S', () => {
  jest.setTimeout(120_000);
  let sql: BenchSql;

  beforeAll(async () => {
    sql = await openSpecSql();
    await truncateBench(sql);
    await fillTenants(sql, shapeOf('S'));
  });

  afterAll(() => sql.close());

  it('writes exactly the expected tenant rows', async () => {
    const expected = expectedRows(shapeOf('S'));
    for (const table of [
      'Workspace',
      'User',
      'App',
      'Keyword',
      'TrackedKeyword',
    ] as const) {
      expect({ table, n: await countRows(sql, table) }).toEqual({
        table,
        n: expected[table],
      });
    }
  });

  it('counts what it inserted', () => {
    const expected = expectedRows(shapeOf('S'));
    for (const [table, rows] of sql.inserted)
      expect({ table, rows }).toEqual({ table, rows: expected[table] });
  });

  it('lets the operator persona sign in with the bench password', async () => {
    const owner = await firstRow<{ passwordHash: string }>(
      sql,
      'SELECT "passwordHash", "workspaceId", role FROM "User" WHERE email = $1',
      [personaEmail('operator')],
    );
    expect(owner).toMatchObject({
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'owner',
    });
    expect(await argon2.verify(owner.passwordHash, benchPassword())).toBe(true);
  });

  it('links every competitor to its primary in the same workspace', async () => {
    const linked = await firstRow<{ n: number }>(
      sql,
      'SELECT count(*)::int AS n FROM "App" c JOIN "App" p ON p.id = c."primaryAppId" WHERE c."isCompetitor" AND p."workspaceId" = c."workspaceId"',
    );
    expect(linked.n).toBe(3);
  });

  it('lets the bench token find its user', async () => {
    const rows = await allRows<{ email: string }>(
      sql,
      'SELECT u.email FROM "ApiToken" t JOIN "User" u ON u.id = t."userId" WHERE t."tokenHash" = $1',
      [createHash('sha256').update(BENCH_TOKEN).digest('hex')],
    );
    expect(rows).toEqual([{ email: personaEmail('operator') }]);
  });

  it('pauses, tags and notes some tracked keywords', async () => {
    const marked = await firstRow<{
      paused: number;
      tagged: number;
      noted: number;
    }>(
      sql,
      `SELECT count(*) FILTER (WHERE NOT active)::int AS paused, count(*) FILTER (WHERE tags = '{bench}')::int AS tagged, count(*) FILTER (WHERE note IS NOT NULL)::int AS noted FROM "TrackedKeyword"`,
    );
    expect(marked.paused).toBeGreaterThan(0);
    expect(marked.tagged).toBeGreaterThan(0);
    expect(marked.noted).toBeGreaterThan(0);
  });

  it('fills the base shape without touching size keys', async () => {
    await fillTenants(sql, baseShape());
    expect(
      await firstRow<{ n: number }>(
        sql,
        `SELECT count(*)::int AS n FROM "App" WHERE id LIKE 'bench-base-%'`,
      ),
    ).toEqual({ n: 4 });
  });
});
