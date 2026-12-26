import {
  AlertPayload,
  AppStoreLocalization,
  CategoryCollection,
  FanOutSummary,
  Store,
} from '@asobeast/shared';
import { WorkspaceJobPayload } from './job-workspace';

export const QUEUES = {
  PIPELINE: 'pipeline',
  APP_STORE: 'appstore',
  GPLAY: 'gplay',
  ALERTS: 'alerts',
  BILLING: 'billing',
  AI: 'ai',
  SCREENSHOTS: 'screenshots',
  STORE_CONNECT: 'store-connect',
} as const;

export const FLOW_PRODUCERS = {
  ALERT_DELIVERY: 'alert-delivery',
  DAILY_PIPELINE: 'daily-pipeline',
  FIRST_RUN: 'first-run',
} as const;

export const LAST_DAILY_RUN_KEY = 'asobeast:last-daily-run';

export const LAST_BACKUP_KEY = 'asobeast:last-backup';

export const LAST_BILLING_RECONCILE_KEY = 'asobeast:last-billing-reconcile';

export const PUBLISHED_STATUS_KEY = 'asobeast:store-status:published';

export function storeCanaryKey(store: Store): string {
  return `asobeast:store-canary:${store}`;
}

export function actionsSuppressedKey(workspaceId: string): string {
  return `asobeast:actions-suppressed:${workspaceId}`;
}

export function actionsGeneratedKey(workspaceId: string): string {
  return `asobeast:actions-generated:${workspaceId}`;
}

export function queueNameForStore(store: Store): string {
  return store === 'GOOGLE_PLAY' ? QUEUES.GPLAY : QUEUES.APP_STORE;
}

export const JOBS = {
  DAILY: 'daily-pipeline',
  SCORING: 'weekly-scoring',
  APPLE_POPULARITY: 'apple-popularity-sync',
  RETENTION: 'data-retention',
  DIGEST: 'weekly-digest',
  AUDIT_SNAPSHOT: 'audit-snapshot',
  REFRESH_APP: 'refresh-app',
  RESOLVE_SUBTITLE: 'resolve-subtitle',
  CAPTURE_LOCALIZATIONS: 'capture-localizations',
  CHECK_KEYWORD: 'check-keyword',
  CHECK_CATEGORY: 'check-category',
  SCORE_KEYWORD: 'score-keyword',
  INSPECT_KEYWORD: 'inspect-keyword',
  SPIDER_PROBE: 'spider-probe',
  DISCOVER_KEYWORD: 'discover-keyword',
  KEYWORD_DISCOVERY: 'keyword-discovery',
  STORE_INDEX: 'store-index',
  DETECT_LOCALIZATION: 'detect-localization',
  SYNC_REVIEWS: 'sync-reviews',
  DELIVER_ALERT: 'deliver-alert',
  DELIVER_EMAIL: 'deliver-email',
  RELAY_ALERTS: 'relay-alerts',
  DAILY_COMPLETE: 'daily-pipeline-complete',
  DAILY_HOLD: 'daily-pipeline-hold',
  ALERT_DEADLINE: 'alert-deadline',
  FLUSH_ALERTS: 'flush-alerts',
  ACTIONS: 'generate-actions',
  AUDIT_CREATIVE: 'audit-creative',
  PROXY_SYNC: 'proxy-pool-sync',
  STORE_CANARY: 'store-canary',
  LOCALIZATION_SWEEP: 'localization-sweep',
  STORE_STATUS: 'store-status',
  BILLING_EVENT: 'billing-event',
  BILLING_RECONCILE: 'billing-reconcile',
  TRIAL_NOTICES: 'trial-notices',
  READ_SCREENSHOTS: 'read-screenshots',
  STORE_REPORTS: 'store-reports',
  SYNC_STORE_REPORTS: 'sync-store-reports',
} as const;

export interface BillingEventPayload {
  eventId: string;
}

export interface DailyCompletePayload extends FanOutSummary {
  date: string;
}

export interface AlertDeadlinePayload {
  date: string;
  reported?: boolean;
  final?: boolean;
}

export interface RefreshAppPayload extends WorkspaceJobPayload {
  appId: string;
  country?: string;
}

export interface AuditCreativePayload extends WorkspaceJobPayload {
  appId: string;
  requestedAt: string;
  aiCallId?: string;
}

export interface ReadScreenshotsPayload extends WorkspaceJobPayload {
  appId: string;
  snapshotId: string;
}

export function readScreenshotsJobId(snapshotId: string): string {
  return `screenshots~${snapshotId}`;
}

export function auditCreativeDeduplicationId(
  appId: string,
  requestedAt: Date,
): string {
  return `audit-creative~${appId}~${requestedAt.getTime()}`;
}

export interface ResolveSubtitlePayload extends WorkspaceJobPayload {
  appId: string;
  snapshotId: string;
}

export interface CaptureLocalizationsPayload extends WorkspaceJobPayload {
  appId: string;
  country: string;
}

export interface DeliverAlertPayload extends WorkspaceJobPayload {
  webhookId: string;
  payload: AlertPayload;
}

export interface DeliverEmailPayload extends WorkspaceJobPayload {
  emailAlertId: string;
  payload: AlertPayload;
}

export type CheckOrigin = 'requested' | 'scheduled';

export interface CheckKeywordPayload extends WorkspaceJobPayload {
  keywordId: string;
  origin?: CheckOrigin;
}

export interface InspectKeywordPayload extends WorkspaceJobPayload {
  inspectionId: string;
}

export function inspectKeywordJobId(inspectionId: string): string {
  return `inspect~${inspectionId}`;
}

export interface CheckCategoryPayload extends WorkspaceJobPayload {
  collection: CategoryCollection;
  genre: string;
  country: string;
  store: Store;
}

export interface ScoreKeywordPayload extends WorkspaceJobPayload {
  keywordId: string;
}

export interface SpiderProbePayload extends WorkspaceJobPayload {
  appId: string;
  term: string;
  country?: string;
  probe: string;
}

export interface DetectLocalizationPayload extends WorkspaceJobPayload {
  appId: string;
  localization: AppStoreLocalization;
  country: string;
}

export interface SyncReviewsPayload extends WorkspaceJobPayload {
  appId: string;
  pages: number;
  backfill: boolean;
}

export function refreshJobId(
  appId: string,
  date: string,
  country?: string,
): string {
  return country === undefined
    ? `refresh~${appId}~${date}`
    : `refresh~${appId}~${country}~${date}`;
}

export function utcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function dailyCompleteJobId(date: string): string {
  return `daily-complete~${date}`;
}

export function dailyHoldJobId(date: string): string {
  return `daily-hold~${date}`;
}

export function alertDeadlineJobId(date: string): string {
  return `alert-deadline~${date}`;
}

export function alertCutoffJobId(date: string): string {
  return `${alertDeadlineJobId(date)}~final`;
}

export function dailyRunJobId(date: string): string {
  return `daily-run~${date}`;
}

export interface SyncStoreReportsPayload extends WorkspaceJobPayload {
  store: Store;
}

export function storeReportsDeduplicationId(
  workspaceId: string,
  store: Store,
): string {
  return `store-reports~${workspaceId}~${store}`;
}

export function actionsRunDeduplicationId(workspaceId: string): string {
  return `actions~${workspaceId}`;
}

const ISO_WEEK_BUCKET = /~\d{4}-W\d{2}$/;

export function isoWeekKey(date = new Date()): string {
  const day = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((day.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export interface DiscoverKeywordPayload extends WorkspaceJobPayload {
  appId: string;
  keywordId: string;
}

export function discoverKeywordJobId(
  appId: string,
  keywordId: string,
  week: string,
): string {
  return ['discover', appId, keywordId, week].join('~');
}

export function scoreJobId(keywordId: string, bucket: string): string {
  return `score~${keywordId}~${bucket}`;
}

export function isWeeklyScore({
  name,
  id,
}: {
  name: string;
  id?: string;
}): boolean {
  return name === JOBS.SCORE_KEYWORD && ISO_WEEK_BUCKET.test(id ?? '');
}

export function spiderJobId(
  appId: string,
  term: string,
  country: string,
  probe: string,
  date: string,
): string {
  const slug = `${term}~${country}~${probe || '_'}~${date}`.replace(/:/g, '-');
  return `spider~${appId}~${slug}`;
}

export function detectLocalizationJobId(
  appId: string,
  localization: string,
  date: string,
): string {
  return ['detect-localization', appId, localization, date].join('~');
}

export function reviewsJobId(appId: string, date: string): string {
  return `reviews~${appId}~${date}`;
}

export function reviewsBackfillJobId(appId: string): string {
  return `reviews~${appId}~backfill`;
}

export function resolveSubtitleJobId(appId: string): string {
  return `subtitle~${appId}`;
}

export function captureLocalizationsJobId(
  appId: string,
  country: string,
): string {
  return `localizations~${appId}~${country}`;
}

export function categoryJobId(
  owner: string,
  collection: CategoryCollection,
  genre: string,
  country: string,
  date: string,
): string {
  return `category~${owner}~${collection}~${genre}~${country}~${date}`;
}

export function checkJobId(keywordId: string, date: string): string {
  return `check~${keywordId}~${date}`;
}

export function firstRunCheckJobId(
  appId: string,
  keywordId: string,
  date: string,
): string {
  return `first-run~${appId}~${keywordId}~${date}`;
}
