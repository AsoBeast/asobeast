import type { Client } from 'pg';
import { readBenchMeta } from '../dataset/bench-meta';
import { type BenchSize, shapeOf } from '../dataset/sizes';

export interface BenchIds {
  operatorApp: string;
  operatorPlayApp: string;
  typicalApp: string;
  competitor: string;
  keyword: string;
  action: string;
  inspection: string;
  webhook: string;
  localization: string;
  workspace: string;
  reviewMidpoint: string;
  rangeFrom: string;
  rangeTo: string;
}

export const BENCH_LOCALIZATION = 'en-US';
const YEAR_SPAN_DAYS = 364;

export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`dataset is missing ${name}; re-seed`);
  return value;
}

async function firstId(
  client: Client,
  name: string,
  text: string,
  params: unknown[],
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(text, params);
  return required(name, rows[0]?.id);
}

export async function resolveBenchIds(
  client: Client,
  size: BenchSize,
): Promise<BenchIds> {
  const meta = await readBenchMeta(client);
  if (meta?.size !== size) required(`a size ${size} seed`, undefined);
  const anchor = required('the seed anchor', meta?.anchor);
  const [operator, typical] = [
    shapeOf(size).workspaces.find((w) => w.persona === 'operator'),
    shapeOf(size).workspaces.find((w) => w.persona === 'typical'),
  ];
  const app = (name: string, key: string | undefined) =>
    firstId(client, name, 'SELECT id FROM "App" WHERE id = $1', [key]);
  const operatorApp = await app(
    'the operator App Store app',
    `bench-${size}-op-a0`,
  );
  return {
    operatorApp,
    operatorPlayApp: await app('the operator Play app', `bench-${size}-op-a1`),
    typicalApp: await app('the typical app', typical?.apps[0]?.key),
    competitor: await firstId(
      client,
      'a competitor',
      'SELECT id FROM "App" WHERE "primaryAppId" = $1 ORDER BY id LIMIT 1',
      [operatorApp],
    ),
    keyword: await firstId(
      client,
      'a keyword with search results today',
      `SELECT t."keywordId" AS id FROM "TrackedKeyword" t
       WHERE t."appId" = $1 AND t.active
         AND EXISTS (SELECT 1 FROM "SerpEntry" s WHERE s."keywordId" = t."keywordId" AND s.date = $2::date)
       ORDER BY t."keywordId" LIMIT 1`,
      [operatorApp, anchor],
    ),
    action: await firstId(
      client,
      'an open action',
      `SELECT id FROM "ActionItem" WHERE "workspaceId" = $1 AND status = 'OPEN' ORDER BY id LIMIT 1`,
      [operator?.id],
    ),
    inspection: await firstId(
      client,
      'an inspection',
      `SELECT id FROM "KeywordInspection" WHERE "workspaceId" = $1 ORDER BY "requestedAt" DESC LIMIT 1`,
      [operator?.id],
    ),
    webhook: await firstId(
      client,
      'a webhook',
      'SELECT id FROM "Webhook" WHERE "workspaceId" = $1 ORDER BY id LIMIT 1',
      [operator?.id],
    ),
    localization: BENCH_LOCALIZATION,
    workspace: required('the typical workspace', typical?.id),
    reviewMidpoint: await firstId(
      client,
      'the middle day of the reviews',
      `SELECT to_char(percentile_disc(0.5) WITHIN GROUP (ORDER BY "reviewedAt"), 'YYYY-MM-DD') AS id
       FROM "Review" WHERE "appId" = $1`,
      [operatorApp],
    ),
    rangeFrom: shiftDay(anchor, -YEAR_SPAN_DAYS),
    rangeTo: anchor,
  };
}
