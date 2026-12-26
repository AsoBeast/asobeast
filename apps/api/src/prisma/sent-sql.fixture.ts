import { Prisma } from '@prisma/client';

const isTemplate = (query: unknown): query is TemplateStringsArray =>
  Array.isArray(query) && 'raw' in query;

const isSql = (query: unknown): query is Prisma.Sql =>
  typeof query === 'object' && query !== null && 'sql' in query;

export function sentSql([query, ...values]: readonly unknown[]): Prisma.Sql {
  if (isTemplate(query)) return Prisma.sql(query, ...values);
  if (isSql(query)) return query;
  throw new Error('the call sent no SQL');
}
