import {
  ActionWrite,
  ExistingRow,
  heldWrite,
  MissedWrite,
  PlannedWrite,
  ScoredDetection,
  touchWrite,
} from './action-writes';

export interface SurfacedDetection {
  detection: ScoredDetection;
  reopened: boolean;
}

export interface PlannedStep {
  appId: string;
  actionId: string | null;
  write: ActionWrite;
  counter: PlannedWrite['counter'] | MissedWrite['counter'];
  surfaced: SurfacedDetection | null;
}

export function heldSteps(
  scored: readonly ScoredDetection[],
  existing: ReadonlyMap<string, ExistingRow>,
  now: Date,
): PlannedStep[] {
  return scored.flatMap((detection) => {
    const row = existing.get(detection.fingerprint);
    const planned =
      row && detection.withheld ? heldWrite(row, detection, now) : null;
    return row && planned
      ? [{ ...planned, appId: row.appId, actionId: row.id, surfaced: null }]
      : [];
  });
}

export function stepsByApp(
  steps: readonly PlannedStep[],
): Map<string, PlannedStep[]> {
  const groups = new Map<string, PlannedStep[]>();
  for (const step of steps) {
    const group = groups.get(step.appId);
    if (group) group.push(step);
    else groups.set(step.appId, [step]);
  }
  return groups;
}

export function cappedSteps(
  live: readonly ScoredDetection[],
  kept: readonly ScoredDetection[],
  existing: ReadonlyMap<string, ExistingRow>,
  now: Date,
): PlannedStep[] {
  const passed = new Set(kept.map((detection) => detection.fingerprint));
  return live.flatMap((detection) => {
    const row = existing.get(detection.fingerprint);
    return row && !passed.has(detection.fingerprint)
      ? [
          {
            ...touchWrite(row, now),
            appId: row.appId,
            actionId: row.id,
            surfaced: null,
          },
        ]
      : [];
  });
}

export function detectionStep(
  planned: PlannedWrite,
  row: ExistingRow | null,
  detection: ScoredDetection,
): PlannedStep {
  const surfaced =
    planned.counter === 'opened' || planned.counter === 'reopened';
  return {
    ...planned,
    appId: detection.appId,
    actionId: row?.id ?? null,
    surfaced: surfaced
      ? { detection, reopened: planned.counter === 'reopened' }
      : null,
  };
}
