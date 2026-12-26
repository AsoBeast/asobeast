import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StatsMode } from '../dataset/sizes';
import { planChangeLines } from './plan-pass';
import type { PlanCapture } from './plan-shape';

const planned = (shape: string): PlanCapture => ({
  key: 'GET /apps',
  queryKey: 'a1',
  durationMs: 500,
  shape,
  warnings: [],
});

function earlierRun(stats: StatsMode, plans?: PlanCapture[]): string {
  const path = join(mkdtempSync(join(tmpdir(), 'bench-plans-')), 'run.json');
  writeFileSync(path, JSON.stringify({ stats, plans }));
  return path;
}

describe('planChangeLines', () => {
  const indexed = [planned('Index Scan[SerpEntry_pkey]')];
  const scanned = [planned('Seq Scan[SerpEntry]')];

  it.each<StatsMode>(['stale', 'fresh'])(
    'names a changed plan between two %s runs',
    (stats) => {
      expect(
        planChangeLines({ stats, plans: scanned }, earlierRun(stats, indexed)),
      ).toEqual([
        'plan changed for GET /apps a1: Index Scan[SerpEntry_pkey] -> Seq Scan[SerpEntry]',
      ]);
    },
  );

  it('never compares stale plans with fresh ones', () => {
    expect(
      planChangeLines(
        { stats: 'stale', plans: scanned },
        earlierRun('fresh', indexed),
      ),
    ).toEqual([]);
  });

  it('says nothing without an earlier run or without its plans', () => {
    const run = { stats: 'stale' as const, plans: scanned };
    expect(planChangeLines(run, undefined)).toEqual([]);
    expect(planChangeLines(run, earlierRun('stale'))).toEqual([]);
  });
});
