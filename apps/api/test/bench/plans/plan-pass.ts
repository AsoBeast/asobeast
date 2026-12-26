import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Client } from 'pg';
import { startBenchApp } from '../app/bench-app';
import { assertBenchDatabase, benchPostgres } from '../bench-database';
import { agentPool } from '../measure/route-pass';
import type { RunResult } from '../report/run-result';
import type { BenchIds } from '../routes/bench-ids';
import type { RouteCase } from '../routes/route-cases';
import { ROUTE_MARKER, markedRoutes } from './plan-log';
import {
  type PlanCapture,
  diffPlans,
  planShape,
  planWarnings,
  queryKey,
} from './plan-shape';
import { PLAN_SETTINGS, withPlanSettings } from './plan-settings';

const say = (line: string) => process.stdout.write(`${line}\n`);

function dockerAvailable(): boolean {
  try {
    execFileSync('docker', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function postgresLog(since: Date): string {
  const read = spawnSync(
    'docker',
    benchPostgres(
      'logs',
      '--no-log-prefix',
      '--since',
      since.toISOString(),
      'postgres',
    ),
    { encoding: 'utf8', maxBuffer: 1 << 30 },
  );
  if (read.error || read.status !== 0) {
    throw new Error(
      `could not read the bench postgres log for plans: ${read.error?.message ?? read.stderr.trim()}`,
    );
  }
  return `${read.stdout}${read.stderr}`;
}

function markerSql(key: string): string {
  const text = `${ROUTE_MARKER}${key}`
    .replaceAll("'", "''")
    .replaceAll('%', '%%');
  return `DO $$ BEGIN RAISE LOG '${text}'; END $$`;
}

async function isSuperuser(observer: Client): Promise<boolean> {
  const { rows } = await observer.query<{ rolsuper: boolean }>(
    'SELECT rolsuper FROM pg_roles WHERE rolname = current_user',
  );
  return rows[0]?.rolsuper === true;
}

async function sendOncePerCase(
  observer: Client,
  cases: RouteCase[],
  ids: BenchIds,
): Promise<void> {
  const bench = await startBenchApp({
    databaseUrl: withPlanSettings(
      assertBenchDatabase(process.env.DATABASE_URL),
      PLAN_SETTINGS,
    ),
  });
  try {
    const agentOf = agentPool(bench);
    for (const persona of new Set(
      cases.map((routeCase) => routeCase.persona),
    )) {
      await agentOf(persona);
    }
    for (const routeCase of cases) {
      const agent = await agentOf(routeCase.persona);
      await observer.query(markerSql(routeCase.key));
      await agent.send(routeCase.path(ids), routeCase.query?.(ids));
    }
  } finally {
    await bench.close();
  }
}

export async function capturePlans(
  observer: Client,
  cases: RouteCase[],
  ids: BenchIds,
  since: Date,
): Promise<PlanCapture[]> {
  if (!dockerAvailable()) {
    say('warning: docker is not on the path; plan capture skipped');
    return [];
  }
  if (!(await isSuperuser(observer))) {
    say('plan capture needs a superuser login; skipped');
    return [];
  }
  await sendOncePerCase(observer, cases, ids);
  return markedRoutes(postgresLog(since)).flatMap((route) =>
    route.plans.map((logged) => ({
      key: route.key,
      queryKey: queryKey(logged.queryText),
      durationMs: logged.durationMs,
      shape: planShape(logged.plan),
      warnings: planWarnings(logged.plan),
    })),
  );
}

export function planChangeLines(
  { stats, plans = [] }: Pick<RunResult, 'stats' | 'plans'>,
  comparePath: string | undefined,
): string[] {
  if (!comparePath) return [];
  const earlier = JSON.parse(readFileSync(comparePath, 'utf8')) as RunResult;
  if (earlier.stats !== stats) return [];
  return diffPlans(earlier.plans ?? [], plans).map(
    (change) =>
      `plan changed for ${change.key} ${change.queryKey}: ${change.before} -> ${change.after}`,
  );
}
