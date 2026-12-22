import { setTimeout as sleep } from 'node:timers/promises';
import type { ProbeReading } from '../budgets/budget-rules';
import { peak } from './database-activity';

const MB = 1024 * 1024;
const PROBE_EVERY_MS = 500;

export interface Probe {
  ask: () => Promise<number>;
  everyMs?: number;
}

interface ProbeSummary extends ProbeReading {
  peakHeapMb: number;
}

interface ProbeSample {
  ok: boolean;
  tookMs: number;
  heapBytes: number;
}

async function probeOnce(
  ask: Probe['ask'],
  dueAt: number,
): Promise<ProbeSample> {
  const status = await ask().catch(() => null);
  return {
    ok: status === 200,
    tookMs: performance.now() - dueAt,
    heapBytes: process.memoryUsage().heapUsed,
  };
}

function readingOf(samples: ProbeSample[]): ProbeSummary {
  return {
    probes: samples.length,
    failedProbes: samples.filter((sample) => !sample.ok).length,
    worstProbeMs: Math.ceil(peak(samples.map((sample) => sample.tookMs))),
    peakHeapMb: Math.round(
      peak(samples.map((sample) => sample.heapBytes)) / MB,
    ),
  };
}

export async function probeWhile<T>(
  { ask, everyMs = PROBE_EVERY_MS }: Probe,
  work: () => Promise<T>,
): Promise<[T, ProbeSummary]> {
  const samples: ProbeSample[] = [];
  let working = true;
  const probeUntilDone = async (): Promise<void> => {
    let dueAt = performance.now();
    while (working) {
      const sample = await probeOnce(ask, dueAt);
      samples.push(sample);
      dueAt += sample.tookMs + everyMs;
      await sleep(everyMs);
    }
    samples.push(await probeOnce(ask, dueAt));
  };
  const probing = probeUntilDone();
  const result = await work().finally(() => {
    working = false;
    return probing;
  });
  return [result, readingOf(samples)];
}
