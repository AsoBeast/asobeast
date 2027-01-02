import { Prisma } from '@prisma/client';
import type {
  FunnelCounters,
  FunnelRow,
  PageFunnelRow,
} from './discovery-report';
import { countryOfTerritory } from './territory-codes';

export const FUNNEL_UPSERT_BATCH = 500;

const TRANSACTION_MS_PER_BATCH = 10_000;

export const reportTransaction = (rows: number) => ({
  timeout:
    (Math.ceil(rows / FUNNEL_UPSERT_BATCH) + 1) * TRANSACTION_MS_PER_BATCH,
});

type CounterRow = FunnelCounters & {
  date: string;
  territory: string;
  country?: string | null;
  processingDate: string;
};

const countryOf = (row: CounterRow): string | null =>
  row.country === undefined ? countryOfTerritory(row.territory) : row.country;

interface UpsertTarget<R extends CounterRow> {
  table: 'StoreFunnelDay' | 'StoreFunnelPageDay';
  keyColumns: readonly string[];
  keyValues: (row: R) => Prisma.Sql[];
  guardColumns?: readonly string[];
}

const COUNTER_COLUMNS = [
  'impressions',
  'uniqueImpressions',
  'pageViews',
  'uniquePageViews',
  'gets',
  'uniqueGets',
] as const;

const dateValue = (key: string): Date => new Date(`${key}T00:00:00.000Z`);

const quoted = (columns: readonly string[]): Prisma.Sql =>
  Prisma.raw(columns.map((column) => `"${column}"`).join(', '));

const guardOf = (columns: readonly string[]): Prisma.Sql =>
  Prisma.raw(
    columns
      .map((column) => `stored."${column}" = incoming."${column}"`)
      .concat('stored."processingDate" > incoming."processingDate"')
      .join('\n          AND '),
  );

function upserts<R extends CounterRow>(
  target: UpsertTarget<R>,
  workspaceId: string,
  appId: string,
  rows: R[],
): Prisma.Sql[] {
  const table = Prisma.raw(`"${target.table}"`);
  const columns = [
    'id',
    'workspaceId',
    'appId',
    'date',
    'territory',
    'country',
    ...target.keyColumns,
    ...COUNTER_COLUMNS,
    'processingDate',
  ];
  const updates = Prisma.raw(
    ['country', ...COUNTER_COLUMNS, 'processingDate']
      .map((column) => `"${column}" = EXCLUDED."${column}"`)
      .join(', '),
  );
  const conflict = quoted(['appId', 'date', 'territory', ...target.keyColumns]);
  const batches: Prisma.Sql[] = [];
  for (let start = 0; start < rows.length; start += FUNNEL_UPSERT_BATCH) {
    const values = rows
      .slice(start, start + FUNNEL_UPSERT_BATCH)
      .map(
        (row) =>
          Prisma.sql`(${Prisma.join([
            Prisma.sql`gen_random_uuid()::text`,
            Prisma.sql`${workspaceId}`,
            Prisma.sql`${appId}`,
            Prisma.sql`${dateValue(row.date)}::date`,
            Prisma.sql`${row.territory}`,
            Prisma.sql`${countryOf(row)}`,
            ...target.keyValues(row),
            ...COUNTER_COLUMNS.map((column) => Prisma.sql`${row[column]}::int`),
            Prisma.sql`${dateValue(row.processingDate)}::date`,
          ])})`,
      );
    batches.push(
      target.guardColumns
        ? Prisma.sql`
          INSERT INTO ${table} (${quoted(columns)})
          SELECT ${quoted(columns)} FROM (VALUES ${Prisma.join(values)}) AS incoming (${quoted(columns)})
          WHERE NOT EXISTS (
            SELECT 1 FROM ${table} AS stored
            WHERE ${guardOf(target.guardColumns)})
          ON CONFLICT (${conflict}) DO UPDATE SET ${updates}
          WHERE ${table}."processingDate" <= EXCLUDED."processingDate"`
        : Prisma.sql`
          INSERT INTO ${table} (${quoted(columns)})
          VALUES ${Prisma.join(values)}
          ON CONFLICT (${conflict}) DO UPDATE SET ${updates}
          WHERE ${table}."processingDate" <= EXCLUDED."processingDate"`,
    );
  }
  return batches;
}

const FUNNEL_DAY: UpsertTarget<FunnelRow> = {
  table: 'StoreFunnelDay',
  keyColumns: ['sourceType', 'pageType'],
  keyValues: (row) => [
    Prisma.sql`${row.sourceType}`,
    Prisma.sql`${row.pageType}`,
  ],
};

const FUNNEL_PAGE_DAY: UpsertTarget<PageFunnelRow> = {
  table: 'StoreFunnelPageDay',
  keyColumns: ['pageTitle', 'sourceType'],
  keyValues: (row) => [
    Prisma.sql`${row.pageTitle}`,
    Prisma.sql`${row.sourceType}`,
  ],
  guardColumns: ['appId', 'date', 'territory', 'pageTitle'],
};

export const funnelUpserts = (
  workspaceId: string,
  appId: string,
  rows: FunnelRow[],
): Prisma.Sql[] => upserts(FUNNEL_DAY, workspaceId, appId, rows);

export const pageUpserts = (
  workspaceId: string,
  appId: string,
  rows: PageFunnelRow[],
): Prisma.Sql[] => upserts(FUNNEL_PAGE_DAY, workspaceId, appId, rows);

type PageKey = Pick<PageFunnelRow, 'date' | 'territory' | 'pageTitle'>;

export function pageDeletes(
  appId: string,
  processingDate: string,
  rows: PageKey[],
): Prisma.Sql[] {
  const unique = new Map<string, PageKey>();
  for (const row of rows) {
    const id = JSON.stringify([row.date, row.territory, row.pageTitle]);
    if (!unique.has(id)) unique.set(id, row);
  }
  const keys = [...unique.values()];
  const table = Prisma.raw(`"${FUNNEL_PAGE_DAY.table}"`);
  const batches: Prisma.Sql[] = [];
  for (let start = 0; start < keys.length; start += FUNNEL_UPSERT_BATCH) {
    const tuples = keys
      .slice(start, start + FUNNEL_UPSERT_BATCH)
      .map(
        (key) =>
          Prisma.sql`(${dateValue(key.date)}::date, ${key.territory}, ${key.pageTitle})`,
      );
    batches.push(Prisma.sql`
      DELETE FROM ${table}
      WHERE "appId" = ${appId}
        AND "processingDate" <= ${dateValue(processingDate)}::date
        AND ("date", "territory", "pageTitle") IN (${Prisma.join(tuples)})`);
  }
  return batches;
}

export interface RepivotDay {
  appId: string;
  processingDate: string;
}

export function repivotDays(
  limit: number,
  after: RepivotDay | null,
): Prisma.Sql {
  const cursor = after
    ? Prisma.sql`
      AND (p."processingDate" < ${dateValue(after.processingDate)}::date
           OR (p."processingDate" = ${dateValue(after.processingDate)}::date AND p."appId" > ${after.appId}))`
    : Prisma.empty;
  return Prisma.sql`
    SELECT p."appId", p."processingDate"::text AS "processingDate"
    FROM "StoreFunnelPageDay" p
    WHERE p."sourceType" = 'all' AND EXISTS (
      SELECT 1 FROM "StoreReportInstance" i
      WHERE i."appId" = p."appId"
        AND i."processingDate" = p."processingDate"
        AND i."granularity" = 'DAILY')${cursor}
    GROUP BY p."appId", p."processingDate"
    ORDER BY p."processingDate" DESC, p."appId"
    LIMIT ${limit}`;
}

export function unresolvedTerritories(rows: CounterRow[]): string[] {
  return [
    ...new Set(
      rows
        .filter((row) => row.country === undefined && countryOf(row) === null)
        .map((row) => row.territory),
    ),
  ];
}
