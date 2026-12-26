import { Prisma, type PrismaClient } from '@prisma/client';
import type { PrismaService } from '../../src/prisma/prisma.service';

interface PlanNode {
  'Relation Name'?: string;
  'Actual Rows': number;
  'Actual Loops': number;
  'Rows Removed by Filter'?: number;
  'Rows Removed by Index Recheck'?: number;
  Plans?: PlanNode[];
}

type Explained = { 'QUERY PLAN': { Plan: PlanNode }[] };

function rowsIn(node: PlanNode, table: string): number {
  const own =
    node['Relation Name'] === table
      ? node['Actual Loops'] *
        (node['Actual Rows'] +
          (node['Rows Removed by Filter'] ?? 0) +
          (node['Rows Removed by Index Recheck'] ?? 0))
      : 0;
  return (node.Plans ?? []).reduce(
    (total, child) => total + rowsIn(child, table),
    own,
  );
}

export async function statementsSent(
  service: PrismaService,
  work: () => Promise<unknown>,
): Promise<Prisma.Sql[]> {
  const sent = jest.spyOn(service, '$queryRaw');
  try {
    await work();
    return sent.mock.calls.map(([query, ...values]) =>
      Prisma.sql(query as TemplateStringsArray, ...(values as unknown[])),
    );
  } finally {
    sent.mockRestore();
  }
}

export async function rowsReadFrom(
  prisma: PrismaClient,
  statement: Prisma.Sql,
  table: string,
): Promise<number> {
  const [{ 'QUERY PLAN': explained }] = await prisma.$queryRaw<
    Explained[]
  >`EXPLAIN (ANALYZE, FORMAT JSON) ${statement}`;
  return Math.round(rowsIn(explained[0].Plan, table));
}
