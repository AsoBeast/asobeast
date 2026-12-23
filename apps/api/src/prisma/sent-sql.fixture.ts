import { Prisma } from '@prisma/client';

export function sentSql([query, ...values]: readonly unknown[]): Prisma.Sql {
  return Array.isArray(query)
    ? Prisma.sql(query as TemplateStringsArray, ...values)
    : (query as Prisma.Sql);
}
