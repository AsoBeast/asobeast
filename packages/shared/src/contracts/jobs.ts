import type { Store } from '../index';
import type { PlanName, QuotaUsage } from './plans';

export interface FanOutSummary {
  apps: number;
  keywords: number;
  categories: number;
  reviews: number;
}

export interface RunDailyResult {
  enqueued: FanOutSummary;
}

export interface ScoreEnqueueResult {
  enqueued: true;
}

export interface DiscoveryBudget {
  checksPerWeek: number;
  requestsPerWeek: number;
}

export interface StoreDailyBudget {
  store: Store;
  apps: number;
  keywords: number;
  categories: number;
  reviews: number;
  total: number;
  capacityPerDay: number;
  utilization: number;
  marketListings?: number;
  localizations?: number;
  discovery?: DiscoveryBudget;
}

export interface BudgetQuota {
  plan: PlanName;
  apps: QuotaUsage;
  keywordMarkets: QuotaUsage;
  overLimitSince: string | null;
}

export interface BudgetCompletion {
  startsAt: string | null;
  completesAt: string | null;
  hours: number | null;
}

export interface DailyBudget {
  apps: number;
  keywords: number;
  categories: number;
  reviews: number;
  total: number;
  capacityPerDay: number;
  utilization: number;
  stores: StoreDailyBudget[];
  quota: BudgetQuota | null;
  completion: BudgetCompletion;
  marketListings?: number;
  localizations?: number;
  discovery?: DiscoveryBudget;
}

export interface StoreDemand {
  store: Store;
  requestsPerDay: number;
  capacityPerDay: number;
  utilization: number;
}

export interface WorkspaceDemand {
  workspaceId: string;
  requests: number;
}

export interface CapacityReport {
  requestsPerDay: number;
  capacityPerDay: number;
  utilization: number;
  workspaces: WorkspaceDemand[];
  stores?: StoreDemand[];
}

export const RUN_STATES = ['idle', 'running', 'complete', 'delayed'] as const;

export type RunState = (typeof RUN_STATES)[number];

export interface StoreRunStatus {
  store: Store;
  tracked: number;
  captured: number;
}

export interface WorkspaceRunStatus {
  state: RunState;
  startedAt: string | null;
  lastCaptureAt: string | null;
  tracked: number;
  captured: number;
  stores: StoreRunStatus[];
}

export const DAILY_RUN_STATES = ['ran', 'missed'] as const;

export type DailyRunState = (typeof DAILY_RUN_STATES)[number];

export interface DailyRunDay {
  date: string;
  state: DailyRunState;
  startedAt: string | null;
  completedAt: string | null;
}

export interface DailyRuns {
  days: DailyRunDay[];
}

export const STORE_HEALTH_STATES = [
  'ok',
  'broken',
  'unreachable',
  'unknown',
] as const;

export type StoreHealthState = (typeof STORE_HEALTH_STATES)[number];

export const STORE_HEALTH_SOURCES = ['canary', 'published'] as const;

export type StoreHealthSource = (typeof STORE_HEALTH_SOURCES)[number];

export interface StoreHealth {
  store: Store;
  state: StoreHealthState;
  source: StoreHealthSource;
  since: string | null;
  checkedAt: string | null;
  detail: string | null;
}

export interface StoreHealthReport {
  stores: StoreHealth[];
  degraded: boolean;
}

export const FIRST_RUN_STAGES = [
  'metadata',
  'keywords',
  'rankings',
  'scores',
  'reviews',
  'history',
] as const;

export type FirstRunStage = (typeof FIRST_RUN_STAGES)[number];

export const FIRST_RUN_HISTORY_DAYS = 7;

export interface FirstRunStageStatus {
  stage: FirstRunStage;
  ready: number;
  total: number;
  complete: boolean;
  expectedBy: string | null;
}

export interface FirstRunStatus {
  appId: string;
  complete: boolean;
  stages: FirstRunStageStatus[];
}

export const APP_RUN_STAGES = ['listings', 'keywords', 'categories'] as const;

export type AppRunStage = (typeof APP_RUN_STAGES)[number];

export interface AppRunStageStatus {
  stage: AppRunStage;
  ready: number;
  total: number;
  complete: boolean;
}

export interface AppRunStatus {
  appId: string;
  date: string;
  state: RunState;
  startedAt: string;
  lastCaptureAt: string | null;
  stages: AppRunStageStatus[];
  paused?: boolean;
}

export interface AppRunTotals {
  ready: number;
  total: number;
}

export const appRunTotals = (
  status: Pick<AppRunStatus, 'stages'>,
): AppRunTotals =>
  status.stages.reduce(
    (sum, stage) => ({
      ready: sum.ready + stage.ready,
      total: sum.total + stage.total,
    }),
    { ready: 0, total: 0 },
  );
