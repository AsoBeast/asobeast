import { createHash } from 'node:crypto';

export interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  'Sort Method'?: string;
  'Sort Space Type'?: string;
  'Temp Written Blocks'?: number;
  Plans?: PlanNode[];
}

export interface PlanCapture {
  key: string;
  queryKey: string;
  durationMs: number;
  shape: string;
  warnings: string[];
}

export interface PlanChange {
  key: string;
  queryKey: string;
  before: string;
  after: string;
}

export const GROWING_TABLES: readonly string[] = [
  'KeywordRanking',
  'SerpEntry',
  'AppSnapshot',
  'SnapshotScreenshot',
  'KeywordMetric',
  'ChartEntry',
  'AlertEvent',
  'AlertDelivery',
  'Review',
  'CategoryRank',
  'AuditScore',
  'ShelfEntry',
];

const SORT_SPILLED = 'sort spilled to disk';
const TEMP_WRITTEN = 'temporary blocks written to disk';

function nodes(plan: PlanNode): PlanNode[] {
  return [plan, ...(plan.Plans ?? []).flatMap(nodes)];
}

export function planShape(plan: PlanNode): string {
  const target = plan['Index Name'] ?? plan['Relation Name'];
  const name = target ? `${plan['Node Type']}[${target}]` : plan['Node Type'];
  const children = plan.Plans ?? [];
  if (children.length === 0) return name;
  const inner = children.map(planShape).join(',');
  return children.length === 1 ? `${name}>${inner}` : `${name}>(${inner})`;
}

export function queryKey(queryText: string): string {
  const collapsed = queryText.replace(/\s+/g, ' ').trim();
  return createHash('sha1').update(collapsed).digest('hex').slice(0, 12);
}

export function planWarnings(plan: PlanNode): string[] {
  const all = nodes(plan);
  const seqScans = all
    .filter(
      (node) =>
        node['Node Type'] === 'Seq Scan' &&
        GROWING_TABLES.includes(node['Relation Name'] ?? ''),
    )
    .map((node) => `seq scan on ${node['Relation Name']}`);
  const sortSpilled = all.some((node) => node['Sort Space Type'] === 'Disk');
  const tempWritten = all.some(
    (node) => (node['Temp Written Blocks'] ?? 0) > 0,
  );
  return [
    ...new Set(seqScans),
    ...(sortSpilled ? [SORT_SPILLED] : tempWritten ? [TEMP_WRITTEN] : []),
  ];
}

export const PLAN_DIFF_MIN_MS = 100;

interface StatementPlans {
  key: string;
  queryKey: string;
  shapes: string;
  slowestMs: number;
}

function plansByStatement(
  captures: PlanCapture[],
): Map<string, StatementPlans> {
  const grouped = new Map<string, PlanCapture[]>();
  for (const capture of captures) {
    const id = `${capture.key}\n${capture.queryKey}`;
    grouped.set(id, [...(grouped.get(id) ?? []), capture]);
  }
  return new Map(
    [...grouped].map(([id, runs]) => [
      id,
      {
        key: runs[0].key,
        queryKey: runs[0].queryKey,
        shapes: [...new Set(runs.map((run) => run.shape))].sort().join(' | '),
        slowestMs: Math.max(...runs.map((run) => run.durationMs)),
      },
    ]),
  );
}

export function diffPlans(
  before: PlanCapture[],
  after: PlanCapture[],
): PlanChange[] {
  const earlier = plansByStatement(before);
  return [...plansByStatement(after)].flatMap(([id, later]) => {
    const previous = earlier.get(id);
    if (!previous || previous.shapes === later.shapes) return [];
    if (Math.max(previous.slowestMs, later.slowestMs) < PLAN_DIFF_MIN_MS) {
      return [];
    }
    return [
      {
        key: later.key,
        queryKey: later.queryKey,
        before: previous.shapes,
        after: later.shapes,
      },
    ];
  });
}
