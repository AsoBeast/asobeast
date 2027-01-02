import { describe, expect, it } from 'vitest';
import { auditBaseline, auditBaselineDays } from './audit-baseline';

const DAY = '2026-11-13';

const point = (
  date: string,
  overall: number | null,
  rubricVersion: string | undefined = 'v4',
) => ({ date, overall, rubricVersion });

describe('auditBaselineDays', () => {
  it('spans the scores that are 7 to 13 days old', () => {
    expect(auditBaselineDays(DAY)).toEqual({
      from: '2026-10-31',
      to: '2026-11-06',
    });
  });
});

describe('auditBaseline', () => {
  it('is the newest score at least a week old', () => {
    expect(
      auditBaseline(
        [
          point('2026-11-05', 60.2),
          point('2026-11-06', 65.1),
          point('2026-11-07', 70.9),
        ],
        DAY,
        'v4',
      ),
    ).toBe(65.1);
  });

  it('passes over the scores of other rules', () => {
    const points = [
      point('2026-11-04', 60),
      point('2026-11-05', 70, 'v3'),
      point('2026-11-06', 72, 'v5'),
    ];
    expect(auditBaseline(points, DAY, 'v4')).toBe(60);
    expect(auditBaseline(points, DAY, 'v2')).toBeNull();
  });

  it('passes over a day without a score and keeps a score of zero', () => {
    expect(
      auditBaseline(
        [point('2026-11-05', 0), point('2026-11-06', null)],
        DAY,
        'v4',
      ),
    ).toBe(0);
  });

  it('has nothing to compare outside the week before', () => {
    expect(auditBaseline([point('2026-10-31', 60)], DAY, 'v4')).toBe(60);
    expect(auditBaseline([point('2026-10-30', 60)], DAY, 'v4')).toBeNull();
    expect(auditBaseline([point('2026-11-07', 60)], DAY, 'v4')).toBeNull();
    expect(auditBaseline([], DAY, 'v4')).toBeNull();
  });
});
