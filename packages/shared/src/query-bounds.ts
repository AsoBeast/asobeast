import {
  STORE_FUNNEL_DEFAULT_DAYS,
  STORE_FUNNEL_MAX_DAYS,
} from './contracts/store-funnel';

export const COUNTRY_PATTERN = /^[a-z]{2}$/;

export const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export const UTC_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isUtcCalendarDate(value: string): boolean {
  if (!UTC_DATE_PATTERN.test(value)) return false;
  const instant = Date.parse(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(instant) && new Date(instant).toISOString().startsWith(value)
  );
}

export interface QueryBound {
  min: number;
  max: number;
  default?: number;
}

const ACTIONS_LIST_MAX = 200;
const REVIEWS_LIST_MAX = 200;

export const QUERY_BOUNDS = {
  actionsLimit: { min: 1, max: ACTIONS_LIST_MAX, default: 100 },
  actionActivityDays: { min: 7, max: 90, default: 30 },
  actionBulkIds: { min: 1, max: ACTIONS_LIST_MAX, default: ACTIONS_LIST_MAX },
  reviewsLimit: { min: 1, max: REVIEWS_LIST_MAX, default: 50 },
  reviewBulkIds: { min: 1, max: REVIEWS_LIST_MAX },
  reviewScore: { min: 1, max: 5 },
  suggestionsLimit: { min: 1, max: 100, default: 30 },
  storeSearchLimit: { min: 1, max: 25, default: 10 },
  recentChangesLimit: { min: 1, max: 50, default: 20 },
  alertEventsLimit: { min: 1, max: 100, default: 50 },
  serpMoverDays: { min: 1, max: 30, default: 7 },
  changeTimelineDays: { min: 1, max: 365, default: 90 },
  chartDates: { min: 1, max: 365, default: 90 },
  historyDays: { min: 1, max: 365 },
  peerComparisonDays: { min: 1, max: 90, default: 30 },
  storeFunnelDays: {
    min: 7,
    max: STORE_FUNNEL_MAX_DAYS,
    default: STORE_FUNNEL_DEFAULT_DAYS,
  },
  snapshotHistoryDays: { min: 1, max: 180 },
} as const satisfies Record<string, QueryBound>;

export type QueryBoundName = keyof typeof QUERY_BOUNDS;
