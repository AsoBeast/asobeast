import type { AuditScorePoint } from './contracts';
import { addUtcDays } from './utc-days';

export const AUDIT_CHANGE_DAYS = 7;

const BASELINE_SLACK_DAYS = 6;

export function auditBaselineDays(day: string): { from: string; to: string } {
  const to = addUtcDays(day, -AUDIT_CHANGE_DAYS);
  return { from: addUtcDays(to, -BASELINE_SLACK_DAYS), to };
}

export function auditBaseline(
  points: readonly Pick<
    AuditScorePoint,
    'date' | 'overall' | 'rubricVersion'
  >[],
  day: string,
  rubricVersion: string | undefined,
): number | null {
  const { from, to } = auditBaselineDays(day);
  const comparable = points.filter(
    (point) =>
      point.overall !== null &&
      point.rubricVersion === rubricVersion &&
      point.date >= from &&
      point.date <= to,
  );
  return comparable.at(-1)?.overall ?? null;
}
