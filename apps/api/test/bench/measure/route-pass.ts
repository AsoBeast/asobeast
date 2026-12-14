import type { Client } from 'pg';
import request from 'supertest';
import { clearRateLimitCounters } from '../../obliterate-queues';
import { type BenchApp, personaAgent } from '../app/bench-app';
import { BENCH_TOKEN } from '../dataset/personas';
import type { BenchSize } from '../dataset/sizes';
import type { BenchIds } from '../routes/bench-ids';
import type { CasePersona, RouteCase } from '../routes/route-cases';
import { percentile, summarize } from './percentiles';
import {
  type StatementTotals,
  countStatements,
  smallestTotals,
} from './statement-counter';

export const ABSOLUTE_CEILING_MS = 10_000;

export interface RouteMeasure {
  key: string;
  template: string;
  persona: CasePersona;
  statuses: number[];
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  bytes: number;
  stoppedEarly: boolean;
  totals: StatementTotals;
}

export interface RoutePassOptions {
  runs: number;
  warmups: number;
  samples: number;
}

export const ROUTE_PASS_DEFAULTS: Record<BenchSize, RoutePassOptions> = {
  S: { runs: 15, warmups: 2, samples: 3 },
  M: { runs: 15, warmups: 2, samples: 3 },
  L: { runs: 7, warmups: 1, samples: 3 },
};

export interface RouteResponse {
  status: number;
  text: string;
}

export interface RouteAgent {
  send(path: string, query?: Record<string, string>): Promise<RouteResponse>;
  clearLimits(): Promise<void>;
}

export interface RouteContext {
  observer: Client;
  ids: BenchIds;
}

export interface RouteTarget extends RouteContext {
  agent: RouteAgent;
  clock?: () => bigint;
}

interface Sent extends RouteResponse {
  ms: number;
}

const NANOS_PER_MS = 1_000_000;

export function routePassOptions(
  size: BenchSize,
  env: NodeJS.ProcessEnv = process.env,
): RoutePassOptions {
  const defaults = ROUTE_PASS_DEFAULTS[size];
  if (env.BENCH_RUNS === undefined) return defaults;
  const runs = Number(env.BENCH_RUNS);
  if (!Number.isSafeInteger(runs) || runs < 1) {
    throw new Error('BENCH_RUNS must be a positive integer');
  }
  return { ...defaults, runs };
}

function tripsCeiling(sent: Sent): boolean {
  return sent.status >= 500 || sent.ms >= ABSOLUTE_CEILING_MS;
}

interface Sample {
  sent: Sent;
  totals: StatementTotals;
}

const failed = ({ sent }: Sample): boolean =>
  sent.status < 200 || sent.status >= 300 || tripsCeiling(sent);

export async function measureRoute(
  { agent, observer, ids, clock = () => process.hrtime.bigint() }: RouteTarget,
  routeCase: RouteCase,
  options: RoutePassOptions,
): Promise<RouteMeasure> {
  const path = routeCase.path(ids);
  const query = routeCase.query?.(ids);
  const send = () => agent.send(path, query);
  const timed = async (): Promise<Sent> => {
    const started = clock();
    const response = await send();
    return { ...response, ms: Number(clock() - started) / NANOS_PER_MS };
  };
  await agent.clearLimits();
  const recorded: Sent[] = [];
  for (let i = 0; i < options.warmups + options.runs; i += 1) {
    const sent = await timed();
    if (i >= options.warmups || tripsCeiling(sent)) recorded.push(sent);
    if (tripsCeiling(sent)) break;
  }
  const samples: Sample[] = [];
  const timedTripped = recorded.some(tripsCeiling);
  const sampleCount = timedTripped ? 1 : options.samples;
  for (let i = 0; i < sampleCount && !samples.some(failed); i += 1) {
    const sent: Sent[] = [];
    const totals = await countStatements(observer, async () => {
      sent.push(await timed());
    });
    samples.push({ sent: sent[0], totals });
  }
  const good = samples.filter((sample) => !failed(sample));
  const failedSamples = timedTripped
    ? []
    : samples.filter(failed).map((sample) => sample.sent);
  const counted = [...recorded, ...failedSamples];
  const timing = summarize(recorded.map((sent) => sent.ms));
  return {
    key: routeCase.key,
    template: routeCase.template,
    persona: routeCase.persona,
    statuses: counted.map((sent) => sent.status),
    p50Ms: timing.p50,
    p95Ms: timing.p95,
    maxMs: Math.max(timing.max, ...failedSamples.map((sent) => sent.ms)),
    bytes: percentile(
      recorded.map((sent) => Buffer.byteLength(sent.text ?? '')),
      50,
    ),
    stoppedEarly: counted.some(tripsCeiling),
    totals: smallestTotals(
      (good.length > 0 ? good : samples).map((sample) => sample.totals),
    ),
  };
}

function supertestAgent(
  bench: BenchApp,
  get: (path: string) => request.Test,
): RouteAgent {
  return {
    send: async (path, query) => {
      const response = await get(path).query(query ?? {});
      return { status: response.status, text: response.text };
    },
    clearLimits: () => clearRateLimitCounters(bench.app),
  };
}

export async function routeAgentFor(
  bench: BenchApp,
  persona: CasePersona,
): Promise<RouteAgent> {
  if (persona === 'operator-token') {
    return supertestAgent(bench, (path) =>
      request(bench.app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${BENCH_TOKEN}`),
    );
  }
  const agent = await personaAgent(bench, persona);
  return supertestAgent(bench, (path) => agent.get(path));
}

export function agentPool(
  bench: BenchApp,
): (persona: CasePersona) => Promise<RouteAgent> {
  const agents = new Map<CasePersona, Promise<RouteAgent>>();
  return (persona) => {
    let agent = agents.get(persona);
    if (!agent) {
      agent = routeAgentFor(bench, persona);
      agents.set(persona, agent);
    }
    return agent;
  };
}

export async function measureRoutes(
  bench: BenchApp,
  context: RouteContext,
  cases: RouteCase[],
  options: RoutePassOptions,
): Promise<RouteMeasure[]> {
  const agentOf = agentPool(bench);
  const measures: RouteMeasure[] = [];
  for (const routeCase of cases) {
    const agent = await agentOf(routeCase.persona);
    measures.push(
      await measureRoute({ ...context, agent }, routeCase, options),
    );
  }
  return measures;
}
