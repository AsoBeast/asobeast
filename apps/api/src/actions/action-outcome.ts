import {
  ActionOutcome,
  ActionOutcomeVerdict,
  ActionTrend,
  ActionTrendMetric,
  ActionTrendPoint,
  RANK_DEPTH,
} from '@asobeast/shared';
import { addDays, toDateKey } from '../analytics/analytics.support';

export const ACTION_OUTCOME_MIN_DAYS = 3;
export const ACTION_OUTCOME_TOLERANCE: Record<ActionTrendMetric, number> = {
  position: 1,
  visibility: 1,
  audit: 2,
  rating: 0.1,
  updateAge: 1,
  conversion: 0.2,
  lintErrors: 0,
};

const round1 = (value: number): number => Math.round(value * 10) / 10;

type Verdict = Exclude<ActionOutcomeVerdict, 'pending'>;

function comparable(
  trend: ActionTrend,
  point: ActionTrendPoint,
  other: ActionTrendPoint,
): number {
  if (point.value !== null) return point.value;
  return Math.max(trend.depth ?? RANK_DEPTH, other.value ?? 0) + 1;
}

function rankingVerdict(
  trend: ActionTrend,
  before: ActionTrendPoint,
  after: ActionTrendPoint,
): Verdict | null {
  if (trend.metric !== 'position') return null;
  if ((before.value === null) === (after.value === null)) return null;
  return after.value === null ? 'worsened' : 'improved';
}

function verdictOf(trend: ActionTrend, change: number): Verdict {
  if (Math.abs(change) <= ACTION_OUTCOME_TOLERANCE[trend.metric]) {
    return 'unchanged';
  }
  const better =
    trend.direction === 'lower_is_better' ? change < 0 : change > 0;
  return better ? 'improved' : 'worsened';
}

function movementBetween(
  trend: ActionTrend,
  before: ActionTrendPoint,
  after: ActionTrendPoint,
): { change: number; verdict: Verdict } {
  const change = round1(
    comparable(trend, after, before) - comparable(trend, before, after),
  );
  return {
    change,
    verdict: rankingVerdict(trend, before, after) ?? verdictOf(trend, change),
  };
}

export function measureOutcome(
  trend: ActionTrend,
  closedAt: Date,
): ActionOutcome {
  const checked = trend.points.filter((point) => point.checked);
  const closedDay = toDateKey(closedAt);
  const before = checked.filter((point) => point.date <= closedDay).at(-1);
  const after = checked.at(-1);
  const movement =
    before && after ? movementBetween(trend, before, after) : null;
  const settled =
    after !== undefined &&
    after.date >= toDateKey(addDays(closedAt, ACTION_OUTCOME_MIN_DAYS));

  return {
    metric: trend.metric,
    direction: trend.direction,
    before: before?.value ?? null,
    beforeDate: before?.date ?? null,
    after: after?.value ?? null,
    afterDate: after?.date ?? null,
    change: movement?.change ?? null,
    verdict: movement && settled ? movement.verdict : 'pending',
  };
}
