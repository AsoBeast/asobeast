import type { Store } from '../index';
import type {
  ReviewNegativePayload,
  ReviewNewPayload,
  ReviewSpikePayload,
} from './reviews';
import type {
  AppAvailabilityPayload,
  AppDelistedPayload,
  AppUnlistedMarketPayload,
  CompetitorRatingSpikePayload,
  RatingDroppedPayload,
} from './listing-alerts';
import type { DigestWeeklyPayload } from './portfolio';
import type { KeywordScope } from './keywords';
import type { SerpEntrantPayload } from './serp';
import type { ActionOpenedPayload } from './actions';
import type { ChartMovePayload } from './charts';
import { FUNNEL_SPIKE_EVENTS, type FunnelSpikePayload } from './funnel-spikes';
import {
  RANK_DEPTH,
  type RankMilestoneDirection,
  type RankMilestoneTier,
} from '../rank';
import type { WebhookChannel } from '../webhook-channel';

export const CHANGE_FIELDS = [
  'title',
  'subtitle',
  'summary',
  'description',
  'version',
  'price',
  'screenshots',
  'screenshotImages',
  'screenshotCaptions',
  'icon',
  'whatsNew',
  'inAppEvents',
  'featuring',
  'editorsChoice',
] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];

export const CHANGE_FIELD_LABELS: Record<ChangeField, string> = {
  title: 'Title',
  subtitle: 'Subtitle',
  summary: 'Short description',
  description: 'Description',
  version: 'Version',
  price: 'Price',
  screenshots: 'Screenshots',
  screenshotImages: 'Screenshot images',
  screenshotCaptions: 'Screenshot captions',
  icon: 'Icon',
  whatsNew: "What's new",
  inAppEvents: 'In-app events',
  featuring: 'Featuring',
  editorsChoice: "Editors' Choice",
};

export function isChangeField(value: string): value is ChangeField {
  return CHANGE_FIELDS.some((field) => field === value);
}

export const STORE_CHANGE_FIELDS = [
  'inAppEvents',
  'featuring',
  'editorsChoice',
] as const satisfies readonly ChangeField[];

export function isStoreField(field: ChangeField): boolean {
  return STORE_CHANGE_FIELDS.some((value) => value === field);
}

export interface ScreenshotRef {
  position: number;
  url: string;
}

export interface ScreenshotImagesDetail {
  kind: 'images';
  before: ScreenshotRef[];
  after: ScreenshotRef[];
  added: number[];
  removed: number[];
  reordered: boolean;
}

export interface ScreenshotCaptionsDetail {
  kind: 'captions';
  added: string[];
  removed: string[];
}

export interface AppEventRef {
  appEventId: string;
  title: string | null;
  kind: string | null;
  badge: string | null;
  startsAt: string | null;
  endsAt: string | null;
}

export interface StoryRef {
  storyId: string;
  heading: string | null;
  title: string | null;
}

export interface AppEventsDetail {
  kind: 'events';
  added: AppEventRef[];
  removed: AppEventRef[];
}

export interface FeaturingDetail {
  kind: 'featuring';
  added: StoryRef[];
  removed: StoryRef[];
}

export interface EditorsChoiceDetail {
  kind: 'editorsChoice';
  showsBadge: boolean;
  notes: string | null;
}

export type ChangeDetail =
  | ScreenshotImagesDetail
  | ScreenshotCaptionsDetail
  | AppEventsDetail
  | FeaturingDetail
  | EditorsChoiceDetail;

export interface ChangeEventItem {
  id: string;
  appId: string;
  appName: string | null;
  iconUrl?: string | null;
  isCompetitor: boolean;
  field: ChangeField;
  before: string | null;
  after: string | null;
  currency?: string | null;
  capturedAt: string;
  detail?: ChangeDetail | null;
  country?: string;
  localization?: string;
  storedText?: ChangeStoredText;
}

export type ChangeStoredText = 'after' | 'both';

export interface ChangeTimeline {
  events: ChangeEventItem[];
}

export const CHANGE_OWNERS = ['all', 'yours', 'competitors'] as const;
export type ChangeOwner = (typeof CHANGE_OWNERS)[number];

export interface ChangeTimelineFilter {
  owner?: ChangeOwner;
  fields?: ChangeField[];
}

export const WEBHOOK_EVENTS = [
  'metadata.changed',
  'rank.dropped',
  'rank.improved',
  'rank.milestone',
  'rank.first',
  'rank.overtaken',
  'review.negative',
  'digest.weekly',
  'serp.entrant',
  'action.opened',
  'chart.entered',
  'chart.left',
  'chart.milestone',
  'review.new',
  'rating.dropped',
  'review.spike',
  'app.delisted',
  'app.unlisted_market',
  ...FUNNEL_SPIKE_EVENTS,
  'competitor.rating_spike',
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const ESSENTIAL_ALERT_EVENTS = [
  'rank.dropped',
  'rank.milestone',
  'rank.first',
  'metadata.changed',
  'chart.entered',
  'chart.left',
  'rating.dropped',
  'review.spike',
  'review.negative',
  'app.delisted',
  'app.unlisted_market',
] as const satisfies readonly WebhookEvent[];

export const RANK_DROP_THRESHOLD_MIN = 1;
export const RANK_DROP_THRESHOLD_MAX = RANK_DEPTH;

export interface WebhookItem {
  id: string;
  url: string;
  events: WebhookEvent[];
  reviewScores?: number[];
  active: boolean;
  hasSecret: boolean;
  createdAt: string;
  channel?: WebhookChannel;
  confirmDrops?: boolean;
  ratingDropTenths?: number;
  rankDropThreshold?: number | null;
}

export interface WebhookCreateRequest {
  url: string;
  events: WebhookEvent[];
  reviewScores?: number[];
  secret?: string;
  confirmDrops?: boolean;
  ratingDropTenths?: number;
  rankDropThreshold?: number | null;
}

export interface WebhookUpdateRequest {
  url?: string;
  events?: WebhookEvent[];
  reviewScores?: number[];
  secret?: string;
  active?: boolean;
  confirmDrops?: boolean;
  ratingDropTenths?: number;
  rankDropThreshold?: number | null;
}

export interface EmailAlertCreateRequest {
  email: string;
  events: WebhookEvent[];
  reviewScores?: number[];
  confirmDrops?: boolean;
  ratingDropTenths?: number;
  rankDropThreshold?: number | null;
}

export interface EmailAlertUpdateRequest {
  email?: string;
  events?: WebhookEvent[];
  reviewScores?: number[];
  active?: boolean;
  confirmDrops?: boolean;
  ratingDropTenths?: number;
  rankDropThreshold?: number | null;
}

export interface WebhookTestResult {
  delivered: boolean;
  status: number | null;
}

export interface EmailAlertItem {
  id: string;
  email: string;
  events: WebhookEvent[];
  reviewScores?: number[];
  active: boolean;
  confirmed?: boolean;
  unsubscribed?: boolean;
  confirmationSent?: boolean;
  createdAt: string;
  confirmDrops?: boolean;
  ratingDropTenths?: number;
  rankDropThreshold?: number | null;
  essential?: boolean;
}

export type AlertChannel = 'webhook' | 'email';
export type DeliveryStatus = 'success' | 'failed';

export interface AlertDeliveryItem {
  id: string;
  channel: AlertChannel;
  event: WebhookEvent;
  status: DeliveryStatus;
  detail: string | null;
  attempt: number;
  createdAt: string;
}

export type EssentialAlertsNeed = 'smtp' | 'https';

export interface AlertsConfig {
  emailEnabled: boolean;
  rankDropThreshold?: number;
  essentialAlertsNeed?: EssentialAlertsNeed | null;
  essentialAlertsPending?: boolean;
}

export interface AlertFlushResult {
  flushed: number;
  channels: number;
  notifications: number;
}

export type AlertDeliveryMode = 'batched' | 'instant';

export interface AlertDeliveryStatus {
  mode: AlertDeliveryMode;
  pipelineCron: string;
  trigger: 'daily_pipeline_completion';
  lastFlushAt: string | null;
  pending: number;
  claimed: number;
}

export interface MetadataChangedPayload {
  event: 'metadata.changed';
  occurredAt: string;
  app: {
    id: string;
    name: string | null;
    isCompetitor: boolean;
  } & AlertAppIdentity;
  changes: Array<{
    field: ChangeField;
    before: string | null;
    after: string | null;
  }>;
}

export interface RankDroppedPayload {
  event: 'rank.dropped';
  occurredAt: string;
  app: { id: string; name: string | null } & AlertAppIdentity;
  keyword: KeywordScope;
  from: number;
  to: number | null;
  fromDate?: string;
  fromDepth: number;
  toDepth: number;
  toResultCount?: number | null;
  threshold: number;
  confirmed?: boolean;
}

export interface RankImprovedPayload {
  event: 'rank.improved';
  occurredAt: string;
  app: { id: string; name: string | null } & AlertAppIdentity;
  keyword: KeywordScope;
  from: number | null;
  to: number;
  fromDate?: string;
  fromDepth: number;
  toDepth: number;
  fromResultCount?: number | null;
  threshold: number;
  undoesDrop?: boolean;
}

export interface RankMilestonePayload {
  event: 'rank.milestone';
  occurredAt: string;
  app: { id: string; name: string | null } & AlertAppIdentity;
  keyword: KeywordScope;
  tier: RankMilestoneTier;
  direction: RankMilestoneDirection;
  from: number | null;
  to: number | null;
  fromDate?: string;
  fromDepth: number;
  toDepth: number;
  fromResultCount?: number | null;
  toResultCount?: number | null;
  confirmed?: boolean;
  undoesDrop?: boolean;
}

export interface RankFirstPayload {
  event: 'rank.first';
  occurredAt: string;
  app: { id: string; name: string | null } & AlertAppIdentity;
  keyword: KeywordScope;
  position: number;
  depth: number;
}

export interface RankOvertakenPayload {
  event: 'rank.overtaken';
  occurredAt: string;
  app: { id: string; name: string | null } & AlertAppIdentity;
  keyword: KeywordScope;
  competitor: {
    id: string;
    name: string | null;
    from: number | null;
    to: number;
  };
  from: number;
  to: number | null;
  fromDate?: string;
  fromDepth: number;
  toDepth: number;
}

export interface AlertAppIdentity {
  iconUrl?: string | null;
  store?: Store;
  country?: string;
}

export interface AlertBatchApp extends AlertAppIdentity {
  id: string;
  name: string | null;
  store: Store;
  country: string;
}

export interface AlertBatchCompetitorSection {
  app: AlertBatchApp;
  changes: MetadataChangedPayload[];
  availability?: AppAvailabilityPayload[];
  ratingSpikes?: CompetitorRatingSpikePayload[];
}

export interface AlertBatchAppSection {
  app: AlertBatchApp;
  availability?: AppAvailabilityPayload[];
  rankDrops: RankDroppedPayload[];
  rankImprovements: RankImprovedPayload[];
  rankMilestones: RankMilestonePayload[];
  firstRankings: RankFirstPayload[];
  overtakes: RankOvertakenPayload[];
  chartMoves?: ChartMovePayload[];
  serpEntrants: SerpEntrantPayload[];
  changes: MetadataChangedPayload[];
  ratingDrops?: RatingDroppedPayload[];
  negativeReviews: ReviewNegativePayload[];
  newReviews?: ReviewNewPayload[];
  reviewSpikes?: ReviewSpikePayload[];
  funnelSpikes?: FunnelSpikePayload[];
  actions: ActionOpenedPayload[];
  competitors: AlertBatchCompetitorSection[];
}

export type GranularAlertPayload =
  | MetadataChangedPayload
  | RankDroppedPayload
  | RankImprovedPayload
  | RankMilestonePayload
  | RankFirstPayload
  | RankOvertakenPayload
  | ReviewNegativePayload
  | ReviewNewPayload
  | RatingDroppedPayload
  | ReviewSpikePayload
  | AppDelistedPayload
  | AppUnlistedMarketPayload
  | DigestWeeklyPayload
  | SerpEntrantPayload
  | ActionOpenedPayload
  | ChartMovePayload
  | FunnelSpikePayload
  | CompetitorRatingSpikePayload;

export type AlertBatchScope = 'owned_apps' | 'competitors';

export interface AlertBatchPayload {
  event: 'alerts.batch';
  scope: AlertBatchScope;
  occurredAt: string;
  window: { from: string; to: string };
  totals: { events: number; apps: number };
  apps: AlertBatchAppSection[];
  events: GranularAlertPayload[];
}

export type AlertPayload = GranularAlertPayload | AlertBatchPayload;
