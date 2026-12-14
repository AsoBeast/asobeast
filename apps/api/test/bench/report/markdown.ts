import type { RouteMeasure } from '../measure/route-pass';
import type { RunResult } from './run-result';

const HEADER = [
  'Case',
  'Persona',
  'p50 ms',
  'p95 ms',
  'max ms',
  'KB',
  'Statements',
  'Blocks read',
  'Temp blocks',
  'Slowest statement ms',
];

function row(measure: RouteMeasure): string[] {
  return [
    measure.stoppedEarly ? `${measure.key} (stopped)` : measure.key,
    measure.persona,
    String(Math.round(measure.p50Ms)),
    String(Math.round(measure.p95Ms)),
    String(Math.round(measure.maxMs)),
    String(Math.round(measure.bytes / 1024)),
    String(measure.totals.statements),
    String(measure.totals.blocksRead),
    String(measure.totals.tempBlocks),
    String(Math.round(measure.totals.slowestMs)),
  ];
}

const line = (cells: string[]) => `| ${cells.join(' | ')} |`;

export function routeTable(result: RunResult): string {
  const sorted = [...result.routes].sort((a, b) => b.p95Ms - a.p95Ms);
  return [
    `${result.size}, ${result.stats} statistics, ${result.gitSha}`,
    '',
    line(HEADER),
    line(HEADER.map(() => '---')),
    ...sorted.map((measure) => line(row(measure))),
  ].join('\n');
}
