import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BENCH_OUT_DIRECTORY } from '../report/run-result';
import type { JobMeasure, JobRunResult } from './job-pass';

const MB = 1024 * 1024;
const HEADER = [
  'Job',
  'ms',
  'Statements',
  'Slowest ms',
  'WAL MB',
  'Temp MB',
  'Peak connections',
  'Detail',
];

const line = (cells: string[]) => `| ${cells.join(' | ')} |`;

function row({ job, activity, totals, detail }: JobMeasure): string[] {
  return [
    job,
    String(Math.round(activity.ms)),
    String(totals.statements),
    String(Math.round(totals.slowestMs)),
    (activity.walBytes / MB).toFixed(1),
    (activity.tempBytes / MB).toFixed(1),
    String(activity.peakConnections),
    Object.entries(detail)
      .map(([name, value]) => `${name} ${value}`)
      .join(', '),
  ];
}

export function jobTable(result: JobRunResult): string {
  const calls = result.storeCalls
    .map(({ store, method, calls: count }) => `${store} ${method} ${count}`)
    .join(', ');
  return [
    `${result.size} jobs, ${result.gitSha}`,
    '',
    line(HEADER),
    line(HEADER.map(() => '---')),
    ...result.jobs.map((measure) => line(row(measure))),
    '',
    `store calls: ${calls || 'none'}`,
  ].join('\n');
}

export function writeJobResult(
  result: JobRunResult,
  directory = BENCH_OUT_DIRECTORY,
): string {
  mkdirSync(directory, { recursive: true });
  const stamp = result.startedAt.replaceAll(':', '-');
  const path = join(directory, `jobs-${result.size}-${stamp}.json`);
  writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`);
  return path;
}
