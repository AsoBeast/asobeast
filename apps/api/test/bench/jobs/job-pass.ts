import type { Client } from 'pg';
import { ActionsGenerator } from '../../../src/actions/actions.generator';
import { DEFAULT_WORKSPACE_ID } from '../../../src/common/tenancy/default-workspace';
import { WorkspaceContext } from '../../../src/common/tenancy/workspace-context';
import { DailyBudgetService } from '../../../src/jobs/daily-budget.service';
import { RetentionService } from '../../../src/jobs/retention.service';
import { RankingsService } from '../../../src/rankings/rankings.service';
import { StoreIndexService } from '../../../src/store-index/store-index.service';
import { type BenchApp, personaAgent } from '../app/bench-app';
import { type BenchSize, RETENTION_DAYS, shapeOf } from '../dataset/sizes';
import { summarize } from '../measure/percentiles';
import {
  type StatementTotals,
  totalsAround,
} from '../measure/statement-counter';
import { gitShortSha } from '../report/run-result';
import type { CountingStoreRegistry, StoreCallCount } from './counting-store';
import { type ActivityDelta, measureActivity } from './database-activity';
import { probeWhile } from './request-probe';

export interface JobMeasure {
  job: string;
  activity: ActivityDelta;
  totals: StatementTotals;
  detail: Record<string, number>;
}

export interface JobRunResult {
  size: BenchSize;
  startedAt: string;
  gitSha: string;
  jobs: JobMeasure[];
  storeCalls: StoreCallCount[];
}

export const JOB_CHECKS_DEFAULT = 300;

export function historyReachesPastRetention(size: BenchSize): boolean {
  const operator = shapeOf(size).workspaces.find(
    (workspace) => workspace.persona === 'operator',
  );
  const longest = Math.max(
    0,
    ...(operator?.apps ?? []).map((app) => app.historyDays),
  );
  return longest > RETENTION_DAYS.rankings;
}

export function portfolioIdOf(size: BenchSize): string | undefined {
  return shapeOf(size).workspaces.find(
    (workspace) => workspace.persona === 'portfolio',
  )?.id;
}

interface JobRun {
  job: string;
  work: () => Promise<Record<string, number>>;
}

async function measureJob(
  observer: Client,
  { job, work }: JobRun,
): Promise<JobMeasure> {
  const [[detail, totals], activity] = await measureActivity(observer, () =>
    totalsAround(observer, work),
  );
  return { job, activity, totals, detail };
}

async function clearToday(
  observer: Client,
  checkIds: string[],
  today: string,
): Promise<void> {
  for (const table of ['KeywordRanking', 'SerpEntry']) {
    await observer.query(
      `DELETE FROM "${table}" WHERE "keywordId" = ANY($1::text[]) AND date = $2::date`,
      [checkIds, today],
    );
  }
}

function reportFirstFailure(keywordId: string, error: unknown): void {
  const reason = error instanceof Error ? error.message : String(error);
  process.stderr.write(`keyword check ${keywordId} failed: ${reason}\n`);
}

function checksJob(bench: BenchApp, checkIds: string[]): JobRun {
  const rankings = bench.app.get(RankingsService);
  const workspace = bench.app.get(WorkspaceContext);
  return {
    job: 'checks',
    work: async () => {
      const took: number[] = [];
      let failed = 0;
      for (const id of checkIds) {
        const started = performance.now();
        try {
          await workspace.run(DEFAULT_WORKSPACE_ID, () =>
            rankings.checkKeyword(id, false, 'scheduled'),
          );
        } catch (error: unknown) {
          if (failed === 0) reportFirstFailure(id, error);
          failed += 1;
        }
        took.push(performance.now() - started);
      }
      const timing = summarize(took);
      return {
        checks: checkIds.length,
        failedChecks: failed,
        perCheckP50Ms: Math.round(timing.p50),
        perCheckP95Ms: Math.round(timing.p95),
      };
    },
  };
}

function retentionJob(bench: BenchApp): JobRun {
  return {
    job: 'retention',
    work: () => bench.app.get(RetentionService).prune(),
  };
}

function storeIndexJob(bench: BenchApp): JobRun {
  return {
    job: 'storeIndex',
    work: async () => ({
      ...(await bench.app.get(StoreIndexService).recordClosedDays(new Date())),
    }),
  };
}

function actionsJob(bench: BenchApp, workspaceId: string): JobRun {
  const workspace = bench.app.get(WorkspaceContext);
  return {
    job: 'actions',
    work: () =>
      workspace.run(workspaceId, async () => {
        const budget = await bench.app.get(DailyBudgetService).estimate();
        const result = await bench.app
          .get(ActionsGenerator)
          .generateForWorkspace(budget, new Date());
        return {
          opened: result.opened,
          refreshed: result.refreshed,
          reopened: result.reopened,
          resolved: result.resolved,
          verified: result.verified,
          touched: result.touched,
          suppressedByCap: result.suppressedByCap,
        };
      }),
  };
}

async function portfolioActionsJob(
  bench: BenchApp,
  workspaceId: string,
): Promise<JobRun> {
  const agent = await personaAgent(bench, 'portfolio');
  const actions = actionsJob(bench, workspaceId);
  return {
    job: 'portfolioActions',
    work: async () => {
      const [detail, reading] = await probeWhile(
        { ask: async () => (await agent.get('/auth/me')).status },
        actions.work,
      );
      return { ...detail, ...reading };
    },
  };
}

function withPerCheck(measure: JobMeasure): JobMeasure {
  const checks = Math.max(1, measure.detail.checks);
  return {
    ...measure,
    detail: {
      ...measure.detail,
      statementsPerCheck: Math.ceil(measure.totals.statements / checks),
      walBytesPerCheck: Math.round(measure.activity.walBytes / checks),
    },
  };
}

export interface JobTarget {
  bench: BenchApp;
  observer: Client;
  registry: CountingStoreRegistry;
}

export interface JobPlan {
  size: BenchSize;
  checkIds: string[];
  today: string;
}

export async function runJobPass(
  { bench, observer, registry }: JobTarget,
  { size, checkIds, today }: JobPlan,
): Promise<JobRunResult> {
  const startedAt = new Date().toISOString();
  await clearToday(observer, checkIds, today);
  registry.reset();
  const jobs: JobMeasure[] = [];
  jobs.push(
    withPerCheck(await measureJob(observer, checksJob(bench, checkIds))),
  );
  const portfolioId = portfolioIdOf(size);
  for (const run of [
    retentionJob(bench),
    storeIndexJob(bench),
    actionsJob(bench, DEFAULT_WORKSPACE_ID),
    ...(portfolioId ? [await portfolioActionsJob(bench, portfolioId)] : []),
  ]) {
    jobs.push(await measureJob(observer, run));
  }
  return {
    size,
    startedAt,
    gitSha: gitShortSha(),
    jobs,
    storeCalls: registry.counts(),
  };
}
