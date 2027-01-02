import {
  auditBaseline,
  utcDayOf,
  type AuditScorePoint,
} from "@asobeast/shared";

export type ScoredPoint = AuditScorePoint & { overall: number };

export interface CurrentScore {
  overall: number | null;
  generatedAt: string;
  rubricVersion?: string;
}

export function scoredPoints(points: AuditScorePoint[]): ScoredPoint[] {
  return points.filter((point): point is ScoredPoint => point.overall !== null);
}

export function weekChange(
  points: AuditScorePoint[],
  current: CurrentScore,
): number | null {
  if (current.overall === null) return null;
  const baseline = auditBaseline(
    points,
    utcDayOf(new Date(current.generatedAt)),
    current.rubricVersion,
  );
  if (baseline === null) return null;
  return Math.round(current.overall) - Math.round(baseline);
}
