import {
  funnelConversion,
  type ConversionInvestigateDropEvidence,
} from '@asobeast/shared';
import { shiftDate } from '../../store-connect/store-funnel';
import type { ActionContext, ActionContextApp } from '../action-context';
import type { ActionFunnelDay } from '../action-funnel';
import { ANCHOR_MAX_DAYS, anchorOf, utcDayOf } from '../action-anchors';
import { clampUnit, NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';

export const CONVERSION_WINDOW_DAYS = 7;
export const CONVERSION_BASELINE_DAYS = 14;
export const CONVERSION_MIN_GETS = 20;
export const CONVERSION_MIN_DROP = 0.2;
export const CONVERSION_PAGE_VIEW_TOLERANCE = 0.1;
export const CONVERSION_SEVERE_DROP = 0.5;
export const CONVERSION_CONFIDENCE_GETS = 200;

const PLACES = 10_000;
const round = (value: number): number => Math.round(value * PLACES) / PLACES;
const round1 = (value: number): number => Math.round(value * 10) / 10;

interface Period {
  pageViews: number;
  gets: number;
  uniqueImpressions: number;
}

function periodOf(days: ActionFunnelDay[]): Period {
  return days.reduce(
    (sum, day) => ({
      pageViews: sum.pageViews + day.pageViews,
      gets: sum.gets + day.gets,
      uniqueImpressions: sum.uniqueImpressions + day.uniqueImpressions,
    }),
    { pageViews: 0, gets: 0, uniqueImpressions: 0 },
  );
}

const relativeChange = (after: number, before: number): number =>
  round((after - before) / before);

const SPAN = CONVERSION_WINDOW_DAYS + CONVERSION_BASELINE_DAYS;

function calendarDays(
  app: ActionContextApp,
  span: number,
): ActionFunnelDay[] | null {
  const byDate = new Map(app.funnel.days.map((day) => [day.date, day]));
  const days: ActionFunnelDay[] = [];
  for (let back = span - 1; back >= 0; back -= 1) {
    const day = byDate.get(shiftDate(app.funnel.completeThrough, -back));
    if (!day) return null;
    days.push(day);
  }
  return days;
}

interface Side {
  pageViews: number;
  gets: number;
  conversion: number | null;
  totals: { pageViews: number; gets: number };
}

const sideFrom = (
  totals: Side['totals'],
  days: number,
  conversion: number | null,
): Side => ({
  pageViews: totals.pageViews / days,
  gets: totals.gets / days,
  conversion,
  totals,
});

const sideOf = (period: Period, days: number): Side =>
  sideFrom(
    period,
    days,
    funnelConversion(period.gets, period.uniqueImpressions),
  );

const pageViewConversion = (side: Side): number | null =>
  funnelConversion(side.gets, side.pageViews);

function evidenceOf(
  app: ActionContextApp,
  before: Side,
  after: Side,
): ConversionInvestigateDropEvidence {
  return {
    rule: 'conversion.investigate_drop',
    country: app.country,
    windowDays: CONVERSION_WINDOW_DAYS,
    baselineDays: CONVERSION_BASELINE_DAYS,
    completeThrough: app.funnel.completeThrough,
    pageViewsBefore: round1(before.pageViews),
    pageViewsAfter: round1(after.pageViews),
    getsBefore: round1(before.gets),
    getsAfter: round1(after.gets),
    conversionBefore: before.conversion,
    conversionAfter: after.conversion,
    pageViewConversionBefore: pageViewConversion(before),
    pageViewConversionAfter: pageViewConversion(after),
    baselinePageViews: before.totals.pageViews,
    baselineGets: before.totals.gets,
  };
}

type Judgement = DetectedAction['terms'] | 'hold' | null;

function judge(before: Side, after: Side): Judgement {
  const traffic = relativeChange(after.pageViews, before.pageViews);
  if (traffic < -CONVERSION_PAGE_VIEW_TOLERANCE) {
    return 'hold';
  }
  const rateBefore = before.gets / before.pageViews;
  const rateAfter = after.gets / after.pageViews;
  const drop = round(1 - rateAfter / rateBefore);
  const lost = round(
    after.pageViews * CONVERSION_WINDOW_DAYS * (rateBefore - rateAfter),
  );
  if (drop < CONVERSION_MIN_DROP || lost < CONVERSION_MIN_GETS) return null;
  if (traffic > CONVERSION_PAGE_VIEW_TOLERANCE && after.gets >= before.gets) {
    return null;
  }
  return {
    reach: clampUnit(drop),
    severity: clampUnit(drop / CONVERSION_SEVERE_DROP),
    confidence: clampUnit(
      (before.gets * CONVERSION_WINDOW_DAYS) / CONVERSION_CONFIDENCE_GETS,
    ),
  };
}

const subjectOf = (app: ActionContextApp) => ({
  rule: 'conversion.investigate_drop' as const,
  appId: app.id,
  store: app.store,
  country: app.country,
  keywordId: null,
  discriminator: null,
});

function detection(
  app: ActionContextApp,
  evidence: ConversionInvestigateDropEvidence,
  judgement: Exclude<Judgement, null>,
  since: string,
): DetectedAction {
  return judgement === 'hold'
    ? { ...subjectOf(app), terms: NO_TERMS, evidence, withheld: true }
    : { ...subjectOf(app), terms: judgement, evidence: { ...evidence, since } };
}

const positive = (value: unknown): value is number =>
  typeof value === 'number' && value > 0;

function storedSide(evidence: unknown): Side | null {
  if (typeof evidence !== 'object' || evidence === null) return null;
  const {
    pageViewsBefore,
    getsBefore,
    conversionBefore,
    baselinePageViews,
    baselineGets,
  } = evidence as Record<string, unknown>;
  const conversion =
    typeof conversionBefore === 'number' ? conversionBefore : null;
  if (positive(baselinePageViews) && positive(baselineGets)) {
    return sideFrom(
      { pageViews: baselinePageViews, gets: baselineGets },
      CONVERSION_BASELINE_DAYS,
      conversion,
    );
  }
  if (!positive(pageViewsBefore) || !positive(getsBefore)) return null;
  return sideFrom(
    {
      pageViews: pageViewsBefore * CONVERSION_BASELINE_DAYS,
      gets: getsBefore * CONVERSION_BASELINE_DAYS,
    },
    CONVERSION_BASELINE_DAYS,
    conversion,
  );
}

function anchoredJudgement(
  app: ActionContextApp,
  now: Date,
): DetectedAction | null | undefined {
  if (!app.funnel.reporting) return undefined;
  const anchor = anchorOf(app, subjectOf(app), now, ANCHOR_MAX_DAYS);
  const before = anchor === null ? null : storedSide(anchor.evidence);
  const days = calendarDays(app, CONVERSION_WINDOW_DAYS);
  if (anchor === null || before === null || days === null) return undefined;
  const after = sideOf(periodOf(days), CONVERSION_WINDOW_DAYS);
  const judgement = judge(before, after);
  return judgement === null
    ? null
    : detection(app, evidenceOf(app, before, after), judgement, anchor.since);
}

function slidingJudgement(
  app: ActionContextApp,
  now: Date,
): DetectedAction | null {
  const days = app.funnel.reporting ? calendarDays(app, SPAN) : null;
  const baseline = periodOf(days?.slice(0, CONVERSION_BASELINE_DAYS) ?? []);
  const recent = periodOf(days?.slice(CONVERSION_BASELINE_DAYS) ?? []);
  const before = sideOf(baseline, CONVERSION_BASELINE_DAYS);
  const after = sideOf(recent, CONVERSION_WINDOW_DAYS);
  const evidence = evidenceOf(app, before, after);
  const judgement =
    !days || baseline.pageViews === 0 || baseline.gets === 0
      ? 'hold'
      : judge(before, after);
  return judgement === null
    ? null
    : detection(app, evidence, judgement, utcDayOf(now));
}

function detectForApp(app: ActionContextApp, now: Date) {
  const anchored = anchoredJudgement(app, now);
  return anchored === undefined ? slidingJudgement(app, now) : anchored;
}

export function detectConversionInvestigateDrop(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  return context.apps
    .map((app) => detectForApp(app, now))
    .filter((detection): detection is DetectedAction => detection !== null);
}

export const conversionInvestigateDropDetector: ActionDetector = {
  rule: 'conversion.investigate_drop',
  detect: detectConversionInvestigateDrop,
};
