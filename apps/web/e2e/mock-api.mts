import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import {
  ALERT_EVENT_ITEMS,
  ALERT_EVENTS_COOKIE,
  ALERT_EVENTS_SLOW_MS,
  ALERT_EVENTS_UNREADABLE,
  ALERT_EVENTS_ZONES,
  filterAlertEvents,
  unreadableAlertEvents,
  zoneAlertEvents,
} from "./alert-feed-fixtures.mts";
import {
  API_TOKENS,
  API_TOKENS_COOKIE,
  LONG_ALERT,
  LONG_ALERT_COOKIE,
  SOLO_TEAM,
  SOLO_TEAM_COOKIE,
} from "./settings-fixtures.mts";
import { DEEP_CHART_COOKIE, deepChartPage } from "./top-charts-fixtures.mts";
import {
  CHANGE_TEXT_FAIL_COOKIE,
  CHANGES_STATE_COOKIE,
  changesState,
  changeTextFor,
  filteredChanges,
} from "./changes-fixtures.mts";
import {
  METADATA_AUDIT_COOKIE,
  metadataAuditVariant,
  SUBTITLE_UNREAD_VARIANT,
} from "./metadata-fixtures.mts";
import {
  COMPARED_THEMES_COOKIE,
  comparedThemesOf,
  HISTOGRAM_FAILING_COOKIE,
  RATINGS_HISTORY_COOKIE,
  RATINGS_HISTORY_SETS,
  RIVALS_FAILING_COOKIE,
} from "./reviews-fixtures.mts";
import {
  auditHistoryFor,
  withUnreadSubtitleFactor,
} from "./audit-fixtures.mts";
import { BREAKDOWNS } from "./keyword-breakdowns.mts";
import {
  FAIL_CHANGES_COOKIE,
  SHELF_STATE_COOKIE,
  shelfPresenceOf,
  withDiscoveryIcons,
} from "./competitors-fixtures.mts";
import { analysisOf, visibilityComparedFor } from "./gap-mock.mts";
import {
  COMPETITOR_MOVES_STATE_COOKIE,
  competitorMovesOf,
} from "./competitor-moves.mts";
import {
  PEERS_STATE_COOKIE,
  peerComparisonFor,
  peersStateOf,
} from "./peer-comparison.mts";
import {
  SERP_HISTORY,
  SERP_STALE_HISTORY,
  serpOnDay,
} from "./serp-history.mts";
import "./keyword-map.mts";
import "./keyword-insights.mts";
import { planMockImport } from "./keyword-import.mts";
import {
  AUDIT_ACTIONS,
  AUDIT_ACTIONS_COOKIE,
  PRIVATE_ACTIONS,
  PRIVATE_METADATA_AUDIT,
  PRIVATE_REPORT_COOKIE,
  withPrivateParts,
} from "./report-fixtures.mts";
import { summarizeActions } from "./actions-summary.mts";
import { echoRequest } from "./echo-request.mts";
import {
  AUTH_ME_LATENCY_COOKIE,
  storedTimeOf,
  TIME_PREFERENCE_COOKIE,
  TIME_PREFERENCE_FAIL_COOKIE,
  updatedTimePreference,
} from "./time-preference.mts";
import {
  discoveriesFor,
  DISCOVERY_COMPETITOR_REFUSAL,
  DISCOVERY_FAIL_WRITE_COOKIE,
  DISCOVERY_NONE_COOKIE,
  DISCOVERY_PENDING_COOKIE,
  DISCOVERY_REFUSE_COOKIE,
  DISCOVERY_SPENT_COOKIE,
  DISCOVERY_UNFIT_COOKIE,
  dismissDiscoveries,
  refreshDiscoveries,
  resetDiscoveries,
  setDiscoverySettings,
  spiderRefusedEnvelope,
  trackDiscoveries,
} from "./keyword-discoveries.mts";
import {
  deleteInspection,
  listInspections,
  readInspection,
  releaseQueuedInspections,
  requestInspection,
  resetInspections,
  seedInspections,
} from "./keyword-inspections-mock.mts";
import { seededInspections } from "./keyword-inspection-fixtures.mts";
import { funnelFor, funnelSpikesFor } from "./store-funnel.mts";
import { dailyRunsOf, withoutMissedDay } from "./daily-runs.mts";
import {
  COVERAGE_PREVIEW_FAIL_COOKIE,
  COVERAGE_PREVIEW_MARKETS_COOKIE,
  mockCoveragePreview,
  previewMarketsOf,
} from "./coverage-preview.mts";
import {
  listingTargetsOf,
  resetListingTargets,
  saveListingTargetsOf,
  seedListingTargets,
  storedTargetSlots,
  TARGETS_FULL_COOKIE,
} from "./listing-targets.mts";
import {
  STORE_CONNECT_OFF_COOKIE,
  STORE_CONNECTION_ACTIVE,
  REVIEW_ACCESS_COOKIE,
  STORE_CONNECTION_COOKIE,
  PLAY_BUCKET,
  PLAY_CONNECTION_ACTIVE,
  GOOGLE_SIGN_IN_COOKIE,
  PLAY_CONNECTION_COOKIE,
  PLAY_CONNECTION_GOOGLE,
  PLAY_SIGN_IN_EXPIRED,
  PLAY_SIGN_IN_STATE,
  playConnectionCookie,
  storeConnectionCookie,
  REPLY_ACCESS_COOKIE,
  storeConnectionOf,
  storeConnectionState,
  withReplyAccess,
  withReviewAccess,
} from "./store-connections.mts";
import {
  discardReply,
  draftReply,
  translateReviewIn,
  findReview,
  guidelinesOf,
  listReviews,
  markReplies,
  patchReply,
  postReply,
  REPLY_POST_COOKIE,
  REPLY_STATS_COOKIE,
  ReplyRefusal,
  replyStatsOf,
  resetReviewReplies,
  setGuidelines,
  withdrawReply,
  withReply,
} from "./review-replies.mts";
import { REPLY_TEMPLATES_COOKIE, templateShelfOf } from "./reply-templates.mts";
import {
  listWorkspaceReviews,
  workspaceReplyStats,
  queueStateOf,
  resetWorkspaceReviews,
  REVIEW_QUEUE_COOKIE,
} from "./workspace-reviews.mts";
import {
  ACTION_ACTIVITY,
  EMPTY_ACTION_ACTIVITY,
  initialActionEvents,
  outcomeFor,
  trendFor,
} from "./action-details.mts";
import {
  CROWDED_ACTIONS,
  CROWDED_COOKIE,
  PLACED_ACTIONS,
  PLACED_COOKIE,
  SPARSE_ACTION_ACTIVITY,
} from "./actions-fixtures.mts";
import {
  ACTIONS,
  ACTION_SUMMARY,
  APP_1_KEYWORDS,
  BUSY_ACTIONS_COOKIE,
  BUSY_ONCE_COOKIE,
  BUSY_SUMMARY_COOKIE,
  MISSED_TURNS_COOKIE,
  SLOW_PORTFOLIO_COOKIE,
  APP_1_MARKET_SUMMARIES,
  APP_AUDIT,
  LONG_AUDIT,
  APP_GP_CHANGE_IMPACT,
  PLAY_AUDIT,
  PLAY_CHANGE_IMPACT_COOKIE,
  RANKINGS_FAIL_COOKIE,
  PL_HISTORY_COOKIE,
  PL_HISTORY_KEYWORD,
  PL_HISTORY_SERIES,
  NO_APPS_COOKIE,
  DAILY_RUNS_COOKIE,
  STALE_CAPTURE_COOKIE,
  NO_APPS_KEYWORD_ID,
  NO_APPS_DISCOVERY_KEYWORD_ID,
  NO_APPS_SERIES,
  PROVISIONAL_AUDIT,
  METADATA_AUDIT,
  APP_1_PL_SCREENSHOTS,
  APP_1_PL_LOCALIZED_SCREENSHOTS,
  METADATA_AUDIT_PL,
  METADATA_AUDIT_PL_LOCALIZED,
  MARKET_BUDGET,
  METADATA_AUDITS,
  UNREAD_MARKET_COOKIE,
  UNREAD_MARKET_COVERAGE_ROW,
  WORDS_SPLIT_COOKIE,
  WORDS_SPLIT_COVERAGE_ROW,
  APP_1_LISTING_MARKETS,
  APP_1_UNCAPTURED_LISTING_MARKETS,
  APP_1_WIDE_LISTING_MARKETS,
  APP_1_PL_CHANGES,
  APP_1_PL_DETAIL,
  METADATA_DRAFTS,
  APP_LONG_METADATA_DRAFTS,
  PLAY_METADATA_DRAFTS,
  APP_1_KEYWORD_COUNTRIES,
  APP_TICKS_DETAIL,
  APP_TICKS_MARKETS,
  INITIAL_LOCALIZATION_SEEDS,
  DETECTABLE_LOCALIZATIONS,
  DETECT_REFUSED_MESSAGE,
  marketWasteOf,
  type LocalizationSeed,
  BUDGET,
  DATASETS,
  SUGGESTIONS,
  AWAITING_ALERT,
  AWAITING_ALERT_COOKIE,
  ESSENTIAL_ALERT,
  ESSENTIAL_ALERT_COOKIE,
  EMAIL_ALERTS,
  EMAIL_DELIVERIES,
  FIRST_RUN_COMPLETE,
  FIRST_RUN_MID,
  APP_RUN_COMPLETE,
  APP_RUN_DELAYED,
  APP_RUN_PAUSED,
  APP_RUN_IDLE,
  APP_RUN_RUNNING,
  FIRST_RUN_UNSCHEDULED,
  HEALTH,
  RUN_STATUS,
  EMPTY_PORTFOLIO_VISIBILITY,
  RUN_STATUS_DELAYED,
  RUN_STATUS_RUNNING,
  STORE_HEALTH_BROKEN,
  STORE_HEALTH_OK,
  IMPORTED_APP,
  IMPORTED_APP_DETAIL,
  IMPORTED_PORTFOLIO_APP,
  MANY_PORTFOLIO_APPS,
  PENDING_PORTFOLIO_APP,
  INITIAL_APPS,
  REVIEW_REPLY_DRAFT,
  REVIEW_REPLY_DRAFT_PLAY,
  REVIEW_TRANSLATION_EN,
  HOT_BUDGET,
  LAPSED_BUDGET,
  METRICS_SCRAPE,
  OPERATOR_TOKEN,
  VALID_UNSUBSCRIBE_TOKEN,
  VALID_CONFIRM_TOKEN,
  EXPIRED_CONFIRM_TOKEN,
  TRUSTED_RECIPIENT,
  UNSENT_RECIPIENT_PREFIX,
  UNSUBSCRIBED_RECIPIENT,
  OVER_LIMIT_BUDGET,
  PORTFOLIO,
  UNDISCOVERED_BUDGET,
  RATE_LIMIT_RESET_SECONDS,
  RECENT_CHANGES,
  VARIED_RECENT_CHANGES,
  SCREENSHOTS,
  SERP_SNAPSHOTS,
  WEBHOOK_PAIR,
  WEBHOOK_PAIR_COOKIE,
  WEBHOOKS,
  emptyScreenshots,
  DATABASE_DOWN_RETRY_SECONDS,
  databaseDownAnswer,
  errorEnvelope,
  DAY_BUDGET_SPENT_COOKIE,
  dayBudgetEnvelope,
  rateLimitedEnvelope,
  SIMILAR_APPS,
  STORE_SEARCH,
  storeLookupRefusedEnvelope,
  chartCaptureSpent,
  TOP_CHART_DATES,
  TOP_CHART_PAGE_EMPTY,
  TOP_CHART_PAGE_UNCAPTURED,
  topChartPage,
  utcDaysAgo,
  MARKET_SUGGESTIONS,
  DEFAULT_SEED_TEXTS,
  SEED_REFUSED_MESSAGE,
  SEED_TEXTS,
  SEED_UNLISTED_MARKET,
  EMPTY_REVIEW_THEMES,
  UPDATE_REVIEW_THEMES,
  UPDATE_THEME_REVIEWS,
  TWIN_REVIEWS,
  RTL_REVIEWS,
  EMOJI_REVIEWS,
  CROWDED_COMPARISON,
  UNCHECKED_COMPARISON,
  UNCHECKED_COMPARISON_COOKIE,
  SCALE_COMPARISON,
  SCALE_COMPARISON_COOKIE,
  GAP_STATE_COOKIE,
  FAIL_ANALYSIS_COOKIE,
  CROWDED_COMPETITORS,
  CROWDED_COMPETITORS_COOKIE,
  DELISTED_AT,
  DELISTED_COOKIE,
  PRICED_REFRESHES,
  manualKeyword,
  BENCHMARK_ID_PREFIX,
} from "./fixtures.mts";
import { portfolioHistoryFor } from "./portfolio-history.mts";
import {
  EMPTY_PORTFOLIO_INSIGHTS,
  FRESH_PORTFOLIO_INSIGHTS,
  MANY_PORTFOLIO_INSIGHTS,
  PORTFOLIO_INSIGHTS,
  QUIET_PORTFOLIO_INSIGHTS,
  UNRANKED_PORTFOLIO_INSIGHTS,
} from "./portfolio-insights.mts";
import type {
  KeywordInspectionRequest,
  AccountPlan,
  KeywordDiscoveryDismissRequest,
  KeywordDiscoverySettingsRequest,
  KeywordDiscoveryTrackRequest,
  AppAnnotationCreateRequest,
  AppAnnotationItem,
  AppDetail,
  ReviewReplyBulkMarkRequest,
  ReviewReplyDraftRequest,
  ReviewTranslationRequest,
  ReviewReplyGuidelines,
  ReviewReplyPatchRequest,
  ReviewReplyPostRequest,
  KeywordSuggestionStrategy,
  AddAppLocalizationRequest,
  ListingTargetsRequest,
  AppLocalizationItem,
  AppLocalizationOrigin,
  AppLocalizationsResult,
  KeywordFieldPreviewRequest,
  KeywordFieldSavePreview,
  ListingMarket,
  LocalizationDetectionResult,
  LocalizedKeywordFieldRequest,
  LocalizedKeywordFieldResult,
  MarketKeywordFields,
  MarketLocalizationRead,
  MarketSeedRequest,
  MarketSeedResult,
  MarketSuggestionsResult,
  ActionBulkUpdateResult,
  ActionDetail,
  ActionDismissReason,
  ActionEventItem,
  ActionEventType,
  ActionItem,
  ActionSummary,
  ActionUpdateStatus,
  AppAuditResult,
  AppScreenshots,
  WorkspaceTeam,
  ActionStatus,
  AuthUser,
  CompetitorAddRequest,
  CompetitorSuggestion,
  CompetitorSuggestions,
  CompetitorItem,
  DailyBudget,
  EmailAlertCreateRequest,
  EmailAlertUpdateRequest,
  EmailAlertItem,
  FirstRunStatus,
  AppRunStatus,
  KeywordFieldRequest,
  KeywordAddRequest,
  KeywordFieldResult,
  KeywordImportRequest,
  CoveragePreviewRequest,
  MetadataAssistantRequest,
  MetadataAssistantResult,
  MetadataAuditResult,
  KeywordSort,
  ParsedStoreUrl,
  StoreHealthReport,
  WorkspaceRunStatus,
  PortfolioHistory,
  PortfolioInsights,
  PortfolioSummary,
  AuthStatus,
  RankingSeries,
  RankingsComparison,
  KeywordBulkRequest,
  KeywordBulkResult,
  KeywordClass,
  KeywordUpdateRequest,
  TrackedKeywordItem,
  VisibilityHistory,
  WebhookCreateRequest,
  WebhookItem,
  WebhookUpdateRequest,
  WorkspaceDeletionStatus,
  AppSetupState,
  AppSetupUpdateRequest,
  WorkspaceChecklistUpdateRequest,
  KeywordComparison,
  KeywordDiscoveryList,
  SerpEntryItem,
  SerpSnapshot,
  StoreImportState,
  AppFolder,
  CreateAppFolderRequest,
  CreateReviewReplyTemplateRequest,
  UpdateAppFolderRequest,
  UpdateReviewReplyTemplateRequest,
  AssignAppFolderRequest,
} from "@asobeast/shared";
import {
  QUERY_BOUNDS,
  WORKSPACE_GOALS,
  COUNTRY_PATTERN,
  DELETION_CONFIRMATION,
  DELETION_REASONS,
  KEYWORD_BULK_ADD_LIMIT,
  KEYWORD_IMPORT_LIMIT,
  isKeywordClass,
  isKeywordTag,
  isKeywordTagAction,
  KEYWORD_FIELD_CHAR_LIMIT,
  KEYWORD_TAGS_MAX,
  RANK_DEPTH,
  normalizeKeywordNote,
  normalizeKeywordTags,
  keywordFieldChars,
  parseKeywordField,
  keywordFieldLocalizations,
  defaultLocalizationIn,
  APP_STORE_LOCALIZATIONS,
  type AppStoreLocalization,
  type LocalizationReadRole,
  isAppStoreLocalization,
  SESSION_COOKIE,
  DEFAULT_PORTFOLIO_HISTORY_DAYS,
  PORTFOLIO_HISTORY_DAYS,
  SELF_HOSTED_LIMITS,
  UPGRADE_PATH,
  parseStoreUrl,
  isStorefront,
  countMaxLengthChars,
  STORE_SEARCH_QUERY_MAX_LENGTH,
  UnknownStorefrontError,
  setupSummary,
  chartGenreName,
  isChartGenre,
  STORES,
  type ChartFollowItem,
  type ChartKey,
  type ChartPage,
  isRatingDropTenths,
  type AlertsConfig,
  RANK_DROP_THRESHOLD_MAX,
  RANK_DROP_THRESHOLD_MIN,
  normalizeReviewScores,
  RATING_DROP_DEFAULT_TENTHS,
  type Store,
  SUPPORT_REASON_MAX_LENGTH,
  SUPPORT_REASON_MIN_LENGTH,
  type SupportActionResult,
  webhookChannelOf,
  coveragePreviewOverflow,
} from "@asobeast/shared";
import { SETUP_SESSION_COOKIE } from "./setup-session.mts";
import {
  CHECKLIST_COOKIE,
  CHECKLIST_FAIL_COOKIE,
  CHECKLIST_READ_FAIL_COOKIE,
  checklistOf,
  HIDDEN_BY_DEFAULT,
  isChecklistScenario,
  VISIBLE,
  type ChecklistPreferences,
} from "./workspace-checklist.mts";
import {
  ALL_VIEWERS,
  OWNER_ID,
  VIEWER_COOKIE,
  type Viewer,
} from "./viewer.mts";
import {
  ADMIN_OVERVIEW,
  ADMIN_OVERVIEW_NOBODY_PAYING,
  ADMIN_OVERVIEW_SELF_HOSTED,
  CAPACITY_REPORT,
  PROXY_POOL_OFF,
  PROXY_POOL_ON,
  SUPPORT_WORKSPACES,
  supportWorkspaceDetail,
  adminAppList,
  adminUserList,
} from "./admin-fixtures.mts";
import {
  adminConversion,
  adminDepartureList,
} from "./admin-conversion-fixtures.mts";

import {
  app1RankingsComparison,
  edgeSerpMovers,
  emptyRankingsComparison,
  RANKINGS_EDGE_COOKIE,
  windowAnnotations,
} from "./rankings-fixtures.mts";
const BENCHMARK_RIVAL_PATH = new RegExp(`^/apps/${BENCHMARK_ID_PREFIX}[^/]+/`);

const PORT = Number(process.env.MOCK_API_PORT ?? 4100);
const ERROR_ID = "err-app";
const MCP_STREAM_MS = 3_000;
const apps = [...INITIAL_APPS];
const PENDING_SERVED = new Map<string, number>();
const KEYWORD_QUOTA_COOKIE = "e2e_keyword_quota";
const COMPARISON_MARKET_COOKIE = "e2e-comparison-market";
const initialKeywords = new Map(
  Object.entries(DATASETS).map(([id, dataset]) => [
    id,
    structuredClone(dataset.keywords),
  ]),
);

const initialCompetitors = new Map(
  Object.entries(DATASETS).map(([id, dataset]) => [
    id,
    structuredClone(dataset.competitors),
  ]),
);

function resetCompetitors(id: string): void {
  const competitors = initialCompetitors.get(id);
  if (competitors) DATASETS[id].competitors = structuredClone(competitors);
}

function resetKeywords(only?: string): void {
  for (const [id, keywords] of initialKeywords) {
    if (only === undefined || id === only) {
      DATASETS[id].keywords = structuredClone(keywords);
    }
  }
}

function takesTag(
  { tags = [] }: TrackedKeywordItem,
  { action, tag = "" }: KeywordBulkRequest,
): boolean {
  return action === "untag"
    ? tags.includes(tag)
    : !tags.includes(tag) && tags.length < KEYWORD_TAGS_MAX;
}

function applyTag(
  appId: string,
  touched: readonly TrackedKeywordItem[],
  { action, tag = "" }: KeywordBulkRequest,
): void {
  const appAnnotations = annotations.get(appId) ?? new Map();
  for (const { keywordId, tags = [], note } of touched) {
    appAnnotations.set(keywordId, {
      note,
      ...appAnnotations.get(keywordId),
      tags:
        action === "tag" ? [...tags, tag] : tags.filter((held) => held !== tag),
    });
  }
  annotations.set(appId, appAnnotations);
}

function applyBulkChange(
  appId: string,
  dataset: (typeof DATASETS)[string],
  request: KeywordBulkRequest,
): KeywordBulkResult {
  const ids = [...new Set(request.keywordIds)];
  const tracked = dataset.keywords.filter((row) => ids.includes(row.keywordId));
  const found = new Set(tracked.map((row) => row.keywordId));
  const touched = tracked.filter((row) => {
    if (request.action === "pause") return row.active;
    if (request.action === "resume") return !row.active;
    if (request.action === "untrack") return true;
    return takesTag(annotated(appId, row), request);
  });
  if (request.action === "untrack") {
    dataset.keywords = dataset.keywords.filter(
      (row) => !found.has(row.keywordId),
    );
  } else if (isKeywordTagAction(request.action)) {
    applyTag(
      appId,
      touched.map((row) => annotated(appId, row)),
      request,
    );
  } else {
    touched.forEach((row) => {
      row.active = request.action === "resume";
    });
  }
  return {
    action: request.action,
    requested: ids.length,
    changed: touched.length,
    unchanged: tracked.length - touched.length,
    missing: ids.filter((id) => !found.has(id)),
  };
}

interface KeywordAnnotation extends Pick<TrackedKeywordItem, "tags" | "note"> {
  keywordClassOverride?: KeywordClass | null;
}

const annotations = new Map<string, Map<string, KeywordAnnotation>>();

function annotated(
  appId: string,
  keyword: TrackedKeywordItem,
): TrackedKeywordItem {
  const { keywordClassOverride, ...stored } =
    annotations.get(appId)?.get(keyword.keywordId) ?? {};
  return {
    ...keyword,
    ...stored,
    ...(keywordClassOverride
      ? { keywordClass: keywordClassOverride, keywordClassSource: "owner" }
      : {}),
  };
}

const APP_ANNOTATION_SEED: AppAnnotationItem[] = [
  {
    id: "annotation-1",
    appId: "app-1",
    date: "2030-01-01",
    label: "Release 5.20.0",
    market: null,
    tag: "release",
    createdAt: "2026-10-01T09:00:00.000Z",
  },
  {
    id: "annotation-2",
    appId: "app-1",
    date: "2030-01-05",
    label: "Autumn campaign",
    market: "de",
    tag: null,
    createdAt: "2026-10-05T09:00:00.000Z",
  },
  {
    id: "annotation-3",
    appId: "app-1",
    date: "2030-01-10",
    label: "Keyword field rewrite",
    market: null,
    tag: null,
    createdAt: "2026-10-10T09:00:00.000Z",
  },
];

let appAnnotations: AppAnnotationItem[] = structuredClone(APP_ANNOTATION_SEED);
let appAnnotationIds = APP_ANNOTATION_SEED.length;

const actions: ActionItem[] = ACTIONS.map((action) => structuredClone(action));
const crowdedActions: ActionItem[] = CROWDED_ACTIONS.map((action) =>
  structuredClone(action),
);
const placedActions: ActionItem[] = PLACED_ACTIONS.map((action) =>
  structuredClone(action),
);
const SEEDED_ACTIONS = [...ACTIONS, ...CROWDED_ACTIONS, ...PLACED_ACTIONS];
const actionEvents: Record<string, ActionEventItem[]> =
  initialActionEvents(SEEDED_ACTIONS);
const portfolioApps = [...PORTFOLIO.apps, PENDING_PORTFOLIO_APP];

let appFolders: AppFolder[] = [];

function resetAppFolders(): void {
  appFolders = [];
  for (const app of apps) {
    app.folderId = null;
  }
  for (const app of portfolioApps) {
    app.folderId = null;
  }
  for (const dataset of Object.values(DATASETS)) {
    dataset.detail.folderId = null;
  }
}

const setupSessions = new Map<string, Map<string, AppSetupState>>();

function setupSession(req: IncomingMessage): Map<string, AppSetupState> {
  const session = cookieValue(req, SETUP_SESSION_COOKIE) ?? "";
  const setups = setupSessions.get(session) ?? new Map();
  setupSessions.set(session, setups);
  return setups;
}

const checklistSessions = new Map<string, ChecklistPreferences>();

const checklistSessionOf = (req: IncomingMessage): string =>
  cookieValue(req, SETUP_SESSION_COOKIE) ?? "";

function checklistPreferencesOf(req: IncomingMessage): ChecklistPreferences {
  return checklistSessions.get(checklistSessionOf(req)) ?? VISIBLE;
}

function workspaceChecklistAnswer(req: IncomingMessage) {
  const scenario = cookieValue(req, CHECKLIST_COOKIE);
  return isChecklistScenario(scenario)
    ? checklistOf(scenario, checklistPreferencesOf(req))
    : checklistOf("partial", HIDDEN_BY_DEFAULT);
}

function refusesChecklistPatch(
  patch: WorkspaceChecklistUpdateRequest,
): boolean {
  const goal: unknown = patch.goal;
  const dismissed: unknown = patch.dismissed;
  const knownGoal =
    goal === undefined ||
    goal === null ||
    WORKSPACE_GOALS.some((candidate) => candidate === goal);
  const knownDismissal =
    dismissed === undefined || typeof dismissed === "boolean";
  return !knownGoal || !knownDismissal;
}

function patchChecklistPreferences(
  current: ChecklistPreferences,
  patch: WorkspaceChecklistUpdateRequest,
): ChecklistPreferences {
  const goal = patch.goal === undefined ? current.goal : patch.goal;
  if (patch.dismissed === undefined) return { ...current, goal };
  const dismissedAt = patch.dismissed
    ? (current.dismissedAt ?? new Date().toISOString())
    : null;
  return { goal, dismissedAt };
}

function setupOf(
  req: IncomingMessage,
  app: { id: string; country: string },
): AppSetupState {
  return (
    setupSession(req).get(app.id) ?? {
      appId: app.id,
      status: "not_started",
      skipped: [],
      countriesReviewed: false,
      selectedMarkets: [app.country],
      completedAt: null,
      updatedAt: null,
    }
  );
}

function patchSetup(
  current: AppSetupState,
  patch: AppSetupUpdateRequest,
): AppSetupState {
  const now = new Date().toISOString();
  const next = { ...current, ...patch, updatedAt: now };
  if (patch.status === undefined) return next;
  return {
    ...next,
    completedAt:
      patch.status === "completed" ? (current.completedAt ?? now) : null,
  };
}

function withSetup(
  req: IncomingMessage,
  app: PortfolioSummary["apps"][number],
): PortfolioSummary["apps"][number] {
  const dataset = DATASETS[app.id];
  const counts = dataset
    ? {
        competitors: dataset.competitors.length,
        keywords: dataset.keywords.filter(
          (row) => row.active && row.country === app.country,
        ).length,
      }
    : { competitors: app.competitors, keywords: app.trackedKeywords };
  return { ...app, setup: setupSummary(setupOf(req, app), counts) };
}
const webhooks = [...WEBHOOKS];
const emailAlerts = [...EMAIL_ALERTS];
const UNSUBSCRIBED_ALERT: EmailAlertItem = {
  id: "email-unsubscribed",
  email: UNSUBSCRIBED_RECIPIENT,
  events: ["metadata.changed"],
  active: false,
  confirmed: false,
  unsubscribed: true,
  createdAt: "2026-07-01T00:00:00.000Z",
};
const keywordFields = new Map<string, string[]>();
const keywordFieldTracked = new Map<string, Set<string>>();
const fieldKey = (id: string, localization: string) => `${id}:${localization}`;
const trackedKey = (id: string, country: string) => `${id}:${country}`;
const KEYWORD_FIELD_UPDATED_AT = "2026-10-12T00:00:00.000Z";
const DAILY_REQUESTS_PER_KEYWORD_MARKET = 1;
const AUTH_USER: AuthUser = {
  id: OWNER_ID,
  email: "owner@example.com",
  emailVerified: true,
  name: "Owner",
  role: "owner",
  plan: "premium",
  trialEndsAt: null,
  planExpiresAt: null,
  entitled: true,
  platformOperator: true,
};
const VIEWER_USERS: Record<Viewer, Partial<AuthUser>> = {
  customer: {
    id: "u2",
    email: "customer@example.com",
    name: "Customer",
    platformOperator: false,
  },
  member: {
    id: "u3",
    email: "member@example.com",
    name: "Member",
    role: "member",
    platformOperator: false,
  },
  "lapsed-member": {
    id: "u4",
    email: "lapsed-member@example.com",
    name: "Lapsed member",
    role: "member",
    plan: "free",
    entitled: false,
    platformOperator: false,
  },
  "lapsed-operator": { plan: "free", entitled: false },
  "unconfirmed-operator": {
    plan: "free",
    entitled: false,
    emailVerified: false,
    trialAwaitsConfirmation: true,
    trialAwaitsCheckout: true,
    entryStep: "confirm-email",
  },
  "checkout-pending": {
    plan: "free",
    entitled: false,
    platformOperator: false,
    trialAwaitsConfirmation: false,
    trialAwaitsCheckout: true,
    entryStep: "choose-plan",
  },
  "checkout-pending-unconfirmed": {
    plan: "free",
    entitled: false,
    platformOperator: false,
    emailVerified: false,
    trialAwaitsConfirmation: true,
    trialAwaitsCheckout: true,
    entryStep: "confirm-email",
  },
  trialing: {
    plan: "indie",
    entitled: true,
    platformOperator: false,
    trialing: true,
    trialEndsAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
    planExpiresAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
  },
};
const ACCOUNT_PLAN: AccountPlan = {
  plan: "indie",
  displayName: "Indie",
  billing: false,
  entitled: true,
  hasBillingAccount: false,
  subscribed: false,
  cancelAtPeriodEnd: false,
  trialEndsAt: null,
  renewsAt: null,
  scheduledPlan: null,
  upgradeTo: null,
  upgradePath: UPGRADE_PATH,
  limits: SELF_HOSTED_LIMITS,
  usage: {
    apps: { used: 2, limit: null },
    keywordMarkets: { used: 12, limit: null },
    aiCalls: { used: 4, limit: null, resetsAt: "2026-11-01T00:00:00.000Z" },
  },
};
const BILLING_COOKIE = "e2e_billing";
const ACCOUNT_DOWN_COOKIE = "e2e_account_down";
const METADATA_AI_COOKIE = "e2e_metadata_ai";
const DRAFTS_LATENCY_COOKIE = "e2e_drafts_latency_ms";
const METADATA_AI_MODEL = "gpt-test";
const REPLY_TRUNCATED_COOKIE = "e2e_reply_truncated";

const aiStatusFor = (req: IncomingMessage) =>
  hasCookie(req, METADATA_AI_COOKIE, "1")
    ? { configured: true, model: METADATA_AI_MODEL }
    : { configured: false, model: null };
const BILLING_ACCOUNT_PLAN: AccountPlan = { ...ACCOUNT_PLAN, billing: true };
const PLAN_COOKIE = "e2e_plan";

function accountPlanFor(req: IncomingMessage): AccountPlan {
  const seeded = cookieValue(req, PLAN_COOKIE);
  if (seeded) {
    return JSON.parse(
      Buffer.from(seeded, "base64url").toString("utf8"),
    ) as AccountPlan;
  }
  return hasCookie(req, BILLING_COOKIE, "1")
    ? BILLING_ACCOUNT_PLAN
    : ACCOUNT_PLAN;
}

const TEAM: WorkspaceTeam = {
  members: [
    {
      id: "u1",
      email: "owner@example.com",
      name: "Owner",
      role: "owner",
      createdAt: "2026-07-01T00:00:00.000Z",
    },
    {
      id: "u2",
      email: "teammate@example.com",
      name: null,
      role: "member",
      createdAt: "2026-07-15T00:00:00.000Z",
    },
  ],
  invites: [
    {
      id: "inv1",
      email: "pending@example.com",
      role: "member",
      expiresAt: "2026-08-20T00:00:00.000Z",
      createdAt: "2026-08-01T00:00:00.000Z",
    },
  ],
};

type Handler = (
  params: string[],
  req: IncomingMessage,
  res: ServerResponse,
) => void | Promise<void>;

interface Route {
  method: string;
  pattern: RegExp;
  handler: Handler;
}

function resetActions(): void {
  actions.splice(
    0,
    actions.length,
    ...ACTIONS.map((action) => structuredClone(action)),
  );
  crowdedActions.splice(
    0,
    crowdedActions.length,
    ...CROWDED_ACTIONS.map((action) => structuredClone(action)),
  );
  placedActions.splice(
    0,
    placedActions.length,
    ...PLACED_ACTIONS.map((action) => structuredClone(action)),
  );
  for (const id of Object.keys(actionEvents)) delete actionEvents[id];
  Object.assign(actionEvents, initialActionEvents(SEEDED_ACTIONS));
}

interface ActionTransitionBody {
  status: ActionUpdateStatus;
  snoozedUntil?: string;
  note?: string;
  reason?: ActionDismissReason;
  revert?: boolean;
}

function transitionEvent(
  previous: ActionStatus,
  target: ActionUpdateStatus,
): ActionEventType | null {
  if (target === "DONE") return "done";
  if (target === "DISMISSED") return "dismissed";
  if (target === "SNOOZED") return "snoozed";
  if (previous === "OPEN") return null;
  return previous === "SNOOZED" ? "woke" : "reopened";
}

function noteOnly(action: ActionItem, body: ActionTransitionBody): boolean {
  if (body.revert || body.status !== action.status) return false;
  if (body.status === "SNOOZED") {
    return body.snoozedUntil === action.snoozedUntil;
  }
  return body.status === "DONE" || body.status === "DISMISSED";
}

function transition(action: ActionItem, body: ActionTransitionBody): void {
  if (body.note !== undefined) action.note = body.note.trim();
  if (noteOnly(action, body)) return;
  const previous = action.status;
  const events = (actionEvents[action.id] ??= []);
  action.status = body.status;
  action.snoozedUntil =
    body.status === "SNOOZED" ? (body.snoozedUntil ?? null) : null;
  action.closedAt =
    body.status === "DONE" || body.status === "DISMISSED"
      ? new Date().toISOString()
      : null;
  action.verifiedAt = null;
  if (body.revert) {
    const undone = events.findLastIndex((entry) => entry.actor === "user");
    if (undone >= 0) events.splice(undone, 1);
    return;
  }
  const type = transitionEvent(previous, body.status);
  if (type === "reopened") action.reopenCount += 1;
  if (!type) return;
  events.push({
    id: `${action.id}-${events.length}`,
    type,
    actor: "user",
    actorName: "You",
    occurredAt: new Date().toISOString(),
    status: body.status,
    priority: action.priority,
    impact: action.impact,
    snoozedUntil: action.snoozedUntil,
    reason: body.reason ?? null,
  });
}

function actionDetail(action: ActionItem): ActionDetail {
  const home =
    DATASETS[action.scope.appId]?.detail.country ?? action.scope.country;
  const trend = trendFor(action, home);
  return {
    ...action,
    events: actionEvents[action.id] ?? [],
    trend,
    outcome: outcomeFor(action, trend),
  };
}

function cookieValue(req: IncomingMessage, name: string): string | undefined {
  for (const pair of (req.headers.cookie ?? "").split(";")) {
    const separator = pair.indexOf("=");
    if (separator > 0 && pair.slice(0, separator).trim() === name) {
      return pair.slice(separator + 1).trim();
    }
  }
  return undefined;
}

function viewerOf(req: IncomingMessage): AuthUser {
  const viewer = ALL_VIEWERS.find(
    (candidate) => candidate === cookieValue(req, VIEWER_COOKIE),
  );
  const stored = storedTimeOf(cookieValue(req, TIME_PREFERENCE_COOKIE));
  return viewer
    ? { ...AUTH_USER, ...VIEWER_USERS[viewer], ...stored }
    : { ...AUTH_USER, ...stored };
}

async function delayFromCookie(
  req: IncomingMessage,
  name: string,
): Promise<void> {
  const ms = Number(cookieValue(req, name));
  if (ms > 0) await delay(ms);
}

function replyAnswer(
  res: ServerResponse,
  path: string,
  status: number,
  answer: () => unknown,
): void {
  try {
    json(res, status, answer());
  } catch (error) {
    if (!(error instanceof ReplyRefusal)) throw error;
    json(res, error.status, {
      ...errorEnvelope(error.status, path, error.message),
      ...(error.storeReply ? { storeReply: error.storeReply } : {}),
      ...(error.keptReply ? { keptReply: error.keptReply } : {}),
    });
  }
}

const replyTemplatesOf = (req: IncomingMessage) =>
  templateShelfOf(
    cookieValue(req, SETUP_SESSION_COOKIE) ?? "",
    cookieValue(req, REPLY_TEMPLATES_COOKIE),
  );

function refuseMember(req: IncomingMessage): void {
  if (viewerOf(req).role !== "owner") {
    throw new ReplyRefusal("Only the workspace owner can do this", 403);
  }
}

const REPLY_POST_DELAY_MS = 300;

function storeConnectionFor(req: IncomingMessage, store: Store) {
  return storeConnectionState(
    cookieValue(req, STORE_CONNECTION_COOKIE),
    hasCookie(req, STORE_CONNECT_OFF_COOKIE, "1"),
    cookieValue(req, PLAY_CONNECTION_COOKIE),
    false,
  ).connections.find((item) => item.store === store);
}

function withoutMissedPortfolioDay(
  history: PortfolioHistory,
  missed: boolean,
): PortfolioHistory {
  return {
    ...history,
    points: withoutMissedDay(history.points, missed),
    previous: withoutMissedDay(history.previous, missed, history.days),
    bands: history.bands && withoutMissedDay(history.bands, missed),
    apps: history.apps?.map((app) => ({
      ...app,
      points: withoutMissedDay(app.points, missed),
    })),
  };
}

function hasCookie(
  req: IncomingMessage,
  name: string,
  value?: string,
): boolean {
  const actual = cookieValue(req, name);
  return actual !== undefined && (value === undefined || actual === value);
}

function comparisonOf(
  req: IncomingMessage,
  fallback: KeywordComparison,
): KeywordComparison {
  if (hasCookie(req, UNCHECKED_COMPARISON_COOKIE, "1")) {
    return UNCHECKED_COMPARISON;
  }
  if (hasCookie(req, CROWDED_COMPETITORS_COOKIE, "1")) {
    return CROWDED_COMPARISON;
  }
  if (hasCookie(req, SCALE_COMPARISON_COOKIE, "1")) {
    return SCALE_COMPARISON;
  }
  return fallback;
}

function withDelisted<T extends { id: string; delistedAt?: string | null }>(
  req: IncomingMessage,
  item: T,
): T {
  return hasCookie(req, DELISTED_COOKIE, item.id)
    ? { ...item, delistedAt: DELISTED_AT }
    : item;
}

function delistedDetail(req: IncomingMessage, detail: AppDetail): AppDetail {
  return withDelisted(req, {
    ...detail,
    competitors: detail.competitors.map((rival) => withDelisted(req, rival)),
  });
}

const STALE_SESSION = "stale";
const ANSWERED_WITHOUT_A_SESSION = /^\/(health|auth\/(status|login|register))$/;

const signedIn = (req: IncomingMessage) =>
  hasCookie(req, SESSION_COOKIE) &&
  !hasCookie(req, SESSION_COOKIE, STALE_SESSION);

function json(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string | string[]> = {},
): void {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

function scoreForSort(
  keyword: TrackedKeywordItem,
  sort: KeywordSort,
): number | null {
  if (sort === "traffic") return keyword.volume;
  if (sort === "difficulty") return keyword.difficulty;
  if (sort === "opportunity") return keyword.opportunity;
  return null;
}

function sortKeywords(
  list: TrackedKeywordItem[],
  sort: string | null,
): TrackedKeywordItem[] {
  if (sort === "position") {
    return [...list].sort(
      (a, b) => (a.latestPosition ?? Infinity) - (b.latestPosition ?? Infinity),
    );
  }
  if (sort === "traffic" || sort === "difficulty" || sort === "opportunity") {
    return [...list].sort(
      (a, b) =>
        (scoreForSort(b, sort) ?? -Infinity) -
        (scoreForSort(a, sort) ?? -Infinity),
    );
  }
  return list;
}

function withoutScreenshotText<T extends { screenshotText?: unknown }>(
  value: T,
): T {
  const copy = { ...value };
  delete copy.screenshotText;
  return copy;
}

function withScreenshotText(
  req: IncomingMessage,
  result: MetadataAuditResult,
): MetadataAuditResult {
  const coverage = result.coverage.map(withoutScreenshotText);
  if (result.store === "GOOGLE_PLAY") {
    return withoutScreenshotText({ ...result, coverage });
  }
  if (hasCookie(req, "e2e_screenshots_off", "1") && result.screenshotText) {
    return {
      ...result,
      coverage,
      screenshotText: { ...result.screenshotText, status: "off", read: 0 },
    };
  }
  return result;
}

const updateReviews = (req: IncomingMessage) =>
  hasCookie(req, "e2e_reviews", "update");

const REVIEW_SETS: Record<string, typeof UPDATE_THEME_REVIEWS> = {
  update: UPDATE_THEME_REVIEWS,
  twins: TWIN_REVIEWS,
  rtl: RTL_REVIEWS,
  emoji: EMOJI_REVIEWS,
};

const hasPolishHistory = (req: IncomingMessage) =>
  hasCookie(req, PL_HISTORY_COOKIE, "1");

const hasNoApps = (req: IncomingMessage) => hasCookie(req, NO_APPS_COOKIE, "1");

function withNoAppsDiscovery(list: KeywordDiscoveryList): KeywordDiscoveryList {
  return {
    ...list,
    items: list.items.map((item) =>
      item.keywordId === NO_APPS_DISCOVERY_KEYWORD_ID
        ? { ...item, resultCount: 0 }
        : item,
    ),
  };
}

function rankingsIn(
  rankings: RankingSeries,
  query: URLSearchParams,
): RankingSeries {
  const ids = query.get("keywordIds")?.split(",").filter(Boolean) ?? [];
  const from = query.get("from");
  const to = query.get("to");
  const country = query.get("country");
  return {
    series: rankings.series
      .filter((item) => ids.length === 0 || ids.includes(item.keywordId))
      .filter((item) => !country || item.country === country)
      .map((item) => ({
        ...item,
        points: item.points.filter(
          (point) => (!from || point.date >= from) && (!to || point.date <= to),
        ),
      })),
  };
}

const reviewQueueIn = (req: IncomingMessage) =>
  queueStateOf(cookieValue(req, REVIEW_QUEUE_COOKIE));

const reviewSetOf = (req: IncomingMessage) =>
  REVIEW_SETS[cookieValue(req, "e2e_reviews") ?? ""];

function appRoute(
  pattern: RegExp,
  pick: (
    dataset: (typeof DATASETS)[string],
    query: URLSearchParams,
    req: IncomingMessage,
  ) => unknown,
  refuses: (req: IncomingMessage) => boolean = () => false,
): Route {
  return {
    method: "GET",
    pattern,
    handler: (params, req, res) => {
      const [id] = params;
      const path = req.url ?? "/";
      if (
        id === ERROR_ID ||
        hasCookie(req, "e2e-fail-app", "1") ||
        refuses(req)
      ) {
        return json(res, 500, errorEnvelope(500, path));
      }
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      json(
        res,
        200,
        pick(dataset, new URL(path, "http://localhost").searchParams, req),
      );
    },
  };
}

function whileBusy(cookie: string, route: Route): Route {
  return {
    ...route,
    handler: (params, req, res) => {
      const wait = cookieValue(req, cookie);
      if (wait === undefined) return route.handler(params, req, res);
      const retryAfterSeconds = Number(wait);
      json(
        res,
        503,
        { ...errorEnvelope(503, req.url ?? "/"), retryAfterSeconds },
        { "retry-after": wait },
      );
    },
  };
}

const busyAnswersGiven = new Set<string>();

function busyOnce(req: IncomingMessage, pathname: string): boolean {
  const asked = cookieValue(req, BUSY_ONCE_COOKIE);
  if (asked === undefined || !asked.endsWith(`:${pathname}`)) return false;
  if (busyAnswersGiven.has(asked)) return false;
  busyAnswersGiven.add(asked);
  return true;
}

const LOADS_A_KEYWORD_LIST =
  /^\/apps\/[^/]+\/(summary|visibility-history|rankings|audit|metadata\/audit|keywords|keywords\/compare|competitors\/(analysis|discovery|since-yesterday))$/;

const turnsMissed = new Map<string, number>();

function missesTurn(req: IncomingMessage, pathname: string): boolean {
  const asked = cookieValue(req, MISSED_TURNS_COOKIE);
  if (asked === undefined || !LOADS_A_KEYWORD_LIST.test(pathname)) return false;
  const [, times] = asked.split(":");
  const read = `${asked} ${req.url}`;
  const missed = turnsMissed.get(read) ?? 0;
  turnsMissed.set(read, missed + 1);
  return missed < Number(times);
}

const SERVED_PAST_THE_DAY =
  /^(GET \/(health|auth\/(status|me|plan|tokens)|billing\/catalog|workspace\/team)|POST \/(auth\/(logout|password)|billing\/(checkout|portal|reconcile))|DELETE \/(auth\/tokens|workspace\/members)\/[^/]+)$/;

function refusedByTheDay(req: IncomingMessage, pathname: string): boolean {
  return (
    hasCookie(req, DAY_BUDGET_SPENT_COOKIE, "1") &&
    !SERVED_PAST_THE_DAY.test(`${req.method} ${pathname}`)
  );
}

const LATE_ANSWER_MS = 500;

function answeringLate(
  route: Route,
  delayOf: (req: IncomingMessage) => number,
): Route {
  return {
    ...route,
    handler: (params, req, res) => {
      const delay = delayOf(req);
      if (delay === 0) return route.handler(params, req, res);
      setTimeout(() => void route.handler(params, req, res), delay);
    },
  };
}

function logged(kind: string, route: Route): Route {
  return {
    ...route,
    handler: (params, req, res) => {
      countLoggedRequest(kind, req);
      return route.handler(params, req, res);
    },
  };
}

const actionList = (pattern: RegExp): Route =>
  logged(
    "actions",
    answeringLate(
      whileBusy(BUSY_ACTIONS_COOKIE, {
        method: "GET",
        pattern,
        handler: ([appId], req, res) =>
          json(res, 200, actionListFor(req, appId)),
      }),
      (req) =>
        cookieValue(req, BUSY_ACTIONS_COOKIE) === undefined
          ? 0
          : LATE_ANSWER_MS,
    ),
  );

function withinHistoryRange(
  route: Route,
  maxDaysOf: (query: URLSearchParams) => number,
): Route {
  return {
    ...route,
    handler: (params, req, res) => {
      const path = req.url ?? "/";
      const query = new URL(path, "http://localhost").searchParams;
      const from = query.get("from");
      const to = query.get("to") ?? new Date().toISOString().slice(0, 10);
      const maxDays = maxDaysOf(query);
      if (from && Date.parse(to) - Date.parse(from) > maxDays * DAY_MS) {
        const message = `Range must not exceed ${maxDays} days`;
        return json(res, 400, errorEnvelope(400, path, message));
      }
      return route.handler(params, req, res);
    },
  };
}

function refusingBadQuery(
  route: Route,
  refusalOf: (query: URLSearchParams) => string | null,
): Route {
  return {
    ...route,
    handler: (params, req, res) => {
      const path = req.url ?? "/";
      const refusal = refusalOf(new URL(path, "http://localhost").searchParams);
      if (refusal) return json(res, 400, errorEnvelope(400, path, refusal));
      return route.handler(params, req, res);
    },
  };
}

function comparisonRefusal(query: URLSearchParams): string | null {
  const from = query.get("from");
  const to = query.get("to");
  if (!from || !to) return null;
  if (from > to) return "from must not be after to";
  const maxDays = QUERY_BOUNDS.historyDays.max;
  return Date.parse(to) - Date.parse(from) > maxDays * DAY_MS
    ? `Range must not exceed ${maxDays} days`
    : null;
}

const PEER_COMPARISON_OF_COMPETITOR =
  "Peer comparison reads a primary app: ask for its primary app, which lists this competitor among its peers";

const isIsoDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

function peerWindowRefusal(query: URLSearchParams): string | null {
  for (const name of ["from", "to"]) {
    const value = query.get(name);
    if (value !== null && !isIsoDay(value)) {
      return `${name} must be a valid ISO 8601 date string`;
    }
  }
  const to = query.get("to") ?? new Date().toISOString().slice(0, 10);
  const from = query.get("from");
  if (!from) return null;
  if (from > to) return "from must not be after to";
  const maxDays = QUERY_BOUNDS.peerComparisonDays.max;
  return Date.parse(to) - Date.parse(from) > maxDays * DAY_MS
    ? `Range must not exceed ${maxDays} days`
    : null;
}

const peerComparisonRoute: Route = {
  method: "GET",
  pattern: /^\/apps\/([^/]+)\/peer-comparison$/,
  handler: (params, req, res) => {
    const [id] = params;
    const path = req.url ?? "/";
    const query = new URL(path, "http://localhost").searchParams;
    const country = query.get("country");
    if (country !== null && !COUNTRY_PATTERN.test(country)) {
      const message = `country must match ${COUNTRY_PATTERN} regular expression`;
      return json(res, 400, errorEnvelope(400, path, message));
    }
    if (id === ERROR_ID || hasCookie(req, "e2e-fail-app", "1")) {
      return json(res, 500, errorEnvelope(500, path));
    }
    const dataset = DATASETS[id];
    if (!dataset) return json(res, 404, errorEnvelope(404, path));
    const refusal = dataset.detail.isCompetitor
      ? PEER_COMPARISON_OF_COMPETITOR
      : peerWindowRefusal(query);
    if (refusal) return json(res, 400, errorEnvelope(400, path, refusal));
    json(
      res,
      200,
      peerComparisonFor(
        query,
        dataset.detail.country,
        peersStateOf(cookieValue(req, PEERS_STATE_COOKIE)),
      ),
    );
  },
};

function rankingsComparisonIn(
  comparison: RankingsComparison,
  query: URLSearchParams,
): RankingsComparison {
  const resolve = (
    side: RankingsComparison["from"],
    asked: string | null,
  ): RankingsComparison["from"] =>
    asked === null
      ? side
      : {
          ...side,
          requested: asked,
          day: comparison.checkDays.find((day) => day <= asked) ?? null,
        };
  const from = resolve(comparison.from, query.get("from"));
  const to = resolve(comparison.to, query.get("to"));
  const compared = { ...comparison, from, to };
  if (from.day !== to.day) return compared;
  return {
    ...compared,
    from: { ...to, requested: from.requested },
    newKeywords: 0,
    enteredTopTen: [],
    leftTopTen: [],
    newlyRanked: [],
    noLongerRanked: [],
  };
}

function withAnnotationsBetween(
  comparison: RankingsComparison,
  appId: string,
  country: string | null,
): RankingsComparison {
  const start = comparison.from.day ?? comparison.from.requested;
  const end = comparison.to.day ?? comparison.to.requested;
  return {
    ...comparison,
    annotations: [...comparison.annotations, ...appAnnotations].filter(
      (row) =>
        row.appId === appId &&
        row.date >= start &&
        row.date <= end &&
        (!country || row.market === null || row.market === country),
    ),
  };
}

const visibilityHistoryDays = (query: URLSearchParams) =>
  query.get("compare") === "competitors"
    ? QUERY_BOUNDS.snapshotHistoryDays.max
    : QUERY_BOUNDS.historyDays.max;

function discoveryWrite<T>(
  method: "POST" | "PATCH",
  pattern: RegExp,
  handle: (
    id: string,
    req: IncomingMessage,
    res: ServerResponse,
    body: T,
  ) => void,
): Route {
  return {
    method,
    pattern,
    handler: ([id], req, res) => {
      withBody<T>(req, res, (body) => {
        const path = req.url ?? "/";
        if (!DATASETS[id]) return json(res, 404, errorEnvelope(404, path));
        if (hasCookie(req, DISCOVERY_FAIL_WRITE_COOKIE, "1")) {
          return json(res, 500, errorEnvelope(500, path));
        }
        handle(id, req, res, body);
      });
    },
  };
}

function isPolishListingOf(
  dataset: (typeof DATASETS)[string],
  query: URLSearchParams,
): boolean {
  return dataset.detail.id === "app-1" && query.get("country") === "pl";
}

class Refusal {
  readonly status: number;
  readonly message: string | undefined;

  constructor(status: number, message?: string) {
    this.status = status;
    this.message = message;
  }
}

type GatedReply = (
  req: IncomingMessage,
  query: URLSearchParams,
  params: string[],
) => unknown;

function gatedRoute(
  method: "GET" | "POST" | "PUT",
  pattern: RegExp,
  reply: GatedReply,
  admits: (req: IncomingMessage) => boolean,
): Route {
  return {
    method,
    pattern,
    handler: async (params, req, res) => {
      const path = req.url ?? "/";
      if (!admits(req)) return json(res, 404, errorEnvelope(404, path));
      const answer = await reply(
        req,
        new URL(path, "http://localhost").searchParams,
        params,
      );
      if (answer instanceof Refusal) {
        return json(
          res,
          answer.status,
          errorEnvelope(answer.status, path, answer.message),
        );
      }
      json(res, method === "POST" ? 201 : 200, answer);
    },
  };
}

function operatorRoute(pattern: RegExp, reply: GatedReply): Route {
  return gatedRoute(
    "GET",
    pattern,
    reply,
    (req) => viewerOf(req).platformOperator,
  );
}

interface MockAiSettingsState {
  provider: "openai" | "compatible";
  apiKeySet: boolean;
  baseUrl: string | null;
  model: string | null;
  configured: boolean;
  lockedByEnv: boolean;
  encryptionAvailable: boolean;
  updatedAt: string | null;
}

const adminAiStates = new Map<string, MockAiSettingsState>();

function adminAiKey(req: IncomingMessage): string {
  const match = /e2e_ai_session=([^;\s]+)/.exec(req.headers.cookie ?? "");
  return match?.[1] ?? "default";
}

function adminAiStateFor(req: IncomingMessage): MockAiSettingsState {
  return (
    adminAiStates.get(adminAiKey(req)) ?? {
      provider: "openai",
      apiKeySet: false,
      baseUrl: null,
      model: "gpt-5.6-luna",
      configured: false,
      lockedByEnv: false,
      encryptionAvailable: true,
      updatedAt: null,
    }
  );
}

function admitsSupport(req: IncomingMessage): boolean {
  const viewer = viewerOf(req);
  return (
    viewer.platformOperator &&
    viewer.entitled &&
    !hasCookie(req, "e2e_admin_refused", "1")
  );
}

function supportRoute(
  pattern: RegExp,
  reply: GatedReply,
  method: "GET" | "POST" = "GET",
): Route {
  return gatedRoute(method, pattern, reply, admitsSupport);
}

const OPERATOR_WORKSPACE_NOT_SUSPENDABLE =
  "The operator workspace cannot be suspended, because the operator would lose the surfaces that restore it";

const NOTHING_QUEUED = "queued 0 apps, 0 keywords, 0 categories, 0 reviews";

const SUPPORT_ACTION_ANSWERS: Record<
  string,
  { detail: string; unknownWorkspace: Refusal | string }
> = {
  suspend: {
    detail: "every write and on-demand action is now refused",
    unknownWorkspace: new Refusal(404, "Resource not found"),
  },
  restore: {
    detail: "the workspace may write again",
    unknownWorkspace: new Refusal(404, "Resource not found"),
  },
  "run-daily": {
    detail: "queued 2 apps, 14 keywords, 1 categories, 2 reviews",
    unknownWorkspace: NOTHING_QUEUED,
  },
  reconcile: {
    detail: "checked 1, corrected 0",
    unknownWorkspace: new Refusal(404, "Workspace not found"),
  },
};

function supportActionRefusal(raw: string): Refusal | null {
  let body: unknown;
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return new Refusal(400, "The request body is not valid JSON");
  }
  const { confirm, reason, ...extra } = (body ?? {}) as Record<string, unknown>;
  if (Object.keys(extra).length > 0) {
    return new Refusal(
      400,
      `property ${Object.keys(extra)[0]} should not exist`,
    );
  }
  if (confirm !== true)
    return new Refusal(400, "confirm must be equal to true");
  if (
    typeof reason !== "string" ||
    reason.length < SUPPORT_REASON_MIN_LENGTH ||
    reason.length > SUPPORT_REASON_MAX_LENGTH
  ) {
    return new Refusal(
      400,
      `reason must be longer than or equal to ${SUPPORT_REASON_MIN_LENGTH} and shorter than or equal to ${SUPPORT_REASON_MAX_LENGTH} characters`,
    );
  }
  return null;
}

async function supportAction(
  req: IncomingMessage,
  [rawId, action]: string[],
): Promise<SupportActionResult | Refusal> {
  const refused = supportActionRefusal(await readBody(req));
  if (refused) return refused;
  const workspaceId = decodeURIComponent(rawId);
  const answer = SUPPORT_ACTION_ANSWERS[action];
  const known = SUPPORT_WORKSPACES.some(
    (row) => row.workspaceId === workspaceId,
  );
  if (action === "suspend" && workspaceId === "ws_default") {
    return new Refusal(409, OPERATOR_WORKSPACE_NOT_SUSPENDABLE);
  }
  const detail = known ? answer.detail : answer.unknownWorkspace;
  if (detail instanceof Refusal) return detail;
  return {
    action: action as SupportActionResult["action"],
    workspaceId,
    detail,
  };
}

function splitValues(value: string | null): string[] {
  return value ? value.split(",").filter(Boolean) : [];
}

function filterActions(
  url: URL,
  appId?: string,
  rows: readonly ActionItem[] = actions,
): ActionItem[] {
  const statuses = splitValues(url.searchParams.get("status"));
  const priorities = splitValues(url.searchParams.get("priority"));
  const rules = splitValues(url.searchParams.get("rule"));
  const wanted = statuses.length > 0 ? statuses : ["OPEN", "SNOOZED"];

  return rows
    .filter((action) => wanted.includes(action.status))
    .filter(
      (action) =>
        priorities.length === 0 || priorities.includes(action.priority),
    )
    .filter((action) => rules.length === 0 || rules.includes(action.rule))
    .filter((action) => !appId || action.scope.appId === appId)
    .sort(
      (left, right) =>
        right.impact - left.impact ||
        left.firstSeenAt.localeCompare(right.firstSeenAt) ||
        left.id.localeCompare(right.id),
    );
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += String(chunk);
    });
    req.on("end", () => resolve(raw));
  });
}

function withBody<T>(
  req: IncomingMessage,
  res: ServerResponse,
  handle: (body: T) => void,
): void {
  void readBody(req)
    .then((raw) => {
      let body: T;
      try {
        body = JSON.parse(raw || "{}") as T;
      } catch {
        return json(
          res,
          400,
          errorEnvelope(400, req.url ?? "/", "Malformed JSON body"),
        );
      }
      handle(body);
    })
    .catch(() => {
      if (!res.writableEnded) {
        json(res, 500, errorEnvelope(500, req.url ?? "/"));
      }
    });
}

function refusesEvents(events: unknown): boolean {
  return events !== undefined && !(Array.isArray(events) && events.length > 0);
}

function refusesRatingDropTenths(tenths: unknown): boolean {
  return tenths !== undefined && !isRatingDropTenths(tenths);
}

function alertsConfigOf(req: IncomingMessage): AlertsConfig {
  const emailEnabled = !hasCookie(req, "e2e_smtp_off", "1");
  return {
    emailEnabled,
    rankDropThreshold: 5,
    essentialAlertsNeed: !emailEnabled
      ? "smtp"
      : hasCookie(req, "e2e_https_needed", "1")
        ? "https"
        : null,
    essentialAlertsPending: !hasCookie(req, "e2e_essentials_settled", "1"),
  };
}

function refusesThreshold(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  return !(
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= RANK_DROP_THRESHOLD_MIN &&
    value <= RANK_DROP_THRESHOLD_MAX
  );
}

const thresholdEnvelope = (path: string) =>
  errorEnvelope(
    400,
    path,
    `rankDropThreshold must be an integer between ${RANK_DROP_THRESHOLD_MIN} and ${RANK_DROP_THRESHOLD_MAX}`,
  );

const ratingDropTenthsEnvelope = (path: string) =>
  errorEnvelope(
    400,
    path,
    "ratingDropTenths must be an integer between 1 and 10",
  );

function trackedFromKeywordField(
  text: string,
  country: string,
): TrackedKeywordItem {
  return {
    keywordId: `kw-field-${text.replace(/ /g, "-")}`,
    text,
    country,
    serpVolatility7d: null,
    source: "KEYWORD_FIELD",
    active: true,
    latestPosition: null,
    latestDepth: null,
    latestCheckedOn: null,
    previousPosition: null,
    positionDelta1d: null,
    positionDelta7d: null,
    traffic: null,
    difficulty: null,
    volume: null,
    relevance: null,
    opportunity: null,
    bucket: null,
    scoredAt: null,
    scoreProvenance: null,
  };
}

interface KeywordFieldTarget {
  country: string;
  localization: AppStoreLocalization;
}

function keywordFieldResult(
  id: string,
  target: KeywordFieldTarget,
  duplicatesRemoved: number,
): KeywordFieldResult {
  const phrases = keywordFields.get(fieldKey(id, target.localization)) ?? [];
  const tracked =
    keywordFieldTracked.get(trackedKey(id, target.country)) ?? new Set();

  return {
    tracked: phrases
      .filter((phrase) => tracked.has(phrase))
      .map((phrase) => trackedFromKeywordField(phrase, target.country)),
    charactersUsed: keywordFieldChars(phrases),
    charactersLimit: KEYWORD_FIELD_CHAR_LIMIT,
    duplicatesRemoved,
    country: target.country,
    localization: target.localization,
    phrases,
  };
}

function keywordFieldTarget(
  dataset: (typeof DATASETS)[string],
  req: IncomingMessage,
  res: ServerResponse,
): KeywordFieldTarget | undefined {
  const path = req.url ?? "/";
  const query = new URL(path, "http://localhost").searchParams;
  const country = query.get("country") ?? dataset.detail.country;
  if (!isStorefront("APP_STORE", country)) {
    json(
      res,
      400,
      errorEnvelope(400, path, `${country} is not an App Store storefront`),
    );
    return undefined;
  }
  const read = storefrontReadsOf(
    dataset.detail.id,
    dataset.detail.country,
    country,
  ).map((entry) => entry.localization);
  const requested =
    query.get("localization") ?? defaultLocalizationIn(dataset.detail, country);
  const localization = read.find((tag) => tag === requested);
  if (!localization) {
    const names = read.map((tag) => APP_STORE_LOCALIZATIONS[tag]).join(", ");
    json(
      res,
      400,
      errorEnvelope(
        400,
        path,
        `The ${country.toUpperCase()} storefront reads ${names}, not ${
          isAppStoreLocalization(requested)
            ? APP_STORE_LOCALIZATIONS[requested]
            : requested
        }`,
      ),
    );
    return undefined;
  }
  return { country, localization };
}

function trackedMarketsOf(id: string): string[] {
  return [...keywordFieldTracked.keys()]
    .filter((key) => key.startsWith(`${id}:`))
    .map((key) => key.slice(id.length + 1));
}

function storefrontReadsOf(
  id: string,
  home: string,
  country: string,
): { localization: AppStoreLocalization; role: LocalizationReadRole }[] {
  const listed = keywordFieldLocalizations(country).map(
    (localization, index) => ({
      localization,
      role: index === 0 ? ("default" as const) : ("additional" as const),
    }),
  );
  const own = country === home ? homeTagOf(id, home) : listed[0].localization;
  return listed.some((read) => read.localization === own)
    ? listed
    : [{ localization: own, role: "default" as const }, ...listed];
}

const readerRoleOf = (
  id: string,
  home: string,
  country: string,
  localization: AppStoreLocalization,
): LocalizationReadRole | null =>
  storefrontReadsOf(id, home, country).find(
    (read) => read.localization === localization,
  )?.role ?? null;

const homeOf = (id: string): string => DATASETS[id]?.detail.country ?? "us";

const readsTag = (
  id: string,
  country: string,
  localization: AppStoreLocalization,
): boolean => readerRoleOf(id, homeOf(id), country, localization) !== null;

function heldByAnotherField(
  id: string,
  country: string,
  phrase: string,
): boolean {
  return storefrontReadsOf(id, homeOf(id), country).some(({ localization }) =>
    keywordFields.get(fieldKey(id, localization))?.includes(phrase),
  );
}

function storeKeywordField(
  id: string,
  localization: AppStoreLocalization,
  phrases: string[],
  trackIn: readonly string[],
): void {
  const key = fieldKey(id, localization);
  const dropped = (keywordFields.get(key) ?? []).filter(
    (phrase) => !phrases.includes(phrase),
  );
  if (phrases.length === 0) keywordFields.delete(key);
  else keywordFields.set(key, phrases);
  for (const country of trackIn) {
    const tracked =
      keywordFieldTracked.get(trackedKey(id, country)) ?? new Set<string>();
    for (const phrase of phrases) tracked.add(phrase);
    keywordFieldTracked.set(trackedKey(id, country), tracked);
  }
  for (const country of trackedMarketsOf(id)) {
    if (!readsTag(id, country, localization)) continue;
    for (const phrase of dropped) {
      if (!heldByAnotherField(id, country, phrase)) {
        keywordFieldTracked.get(trackedKey(id, country))?.delete(phrase);
      }
    }
  }
}

function keywordFieldDataset(
  id: string,
  req: IncomingMessage,
  res: ServerResponse,
): (typeof DATASETS)[string] | undefined {
  const path = req.url ?? "/";
  const dataset = DATASETS[id];
  if (!dataset) {
    json(res, 404, errorEnvelope(404, path, `App ${id} not found`));
    return undefined;
  }
  if (dataset.detail.store !== "APP_STORE") {
    json(
      res,
      400,
      errorEnvelope(
        400,
        path,
        "The keyword field is only available for App Store apps",
      ),
    );
    return undefined;
  }
  return dataset;
}

type ShippedOrigin = "manual" | "detected";

const shippedLocalizations = new Map<
  string,
  Map<AppStoreLocalization, ShippedOrigin>
>();
const storeManagedFields = new Map<string, string | null>();
const storeImportStates = new Map<string, StoreImportState>();
const pendingLocalizationReads = new Set<string>();
const seededMarkets = new Map<string, string[]>();
const fieldRequests = new Map<string, string[]>();
const loggedRequests = new Map<string, number>();
const REQUEST_LOG_COOKIE = "e2e_request_log";

function countLoggedRequest(kind: string, req: IncomingMessage): void {
  const token = cookieValue(req, REQUEST_LOG_COOKIE);
  if (token === undefined) return;
  const key = `${kind}:${token}`;
  loggedRequests.set(key, (loggedRequests.get(key) ?? 0) + 1);
}

function targetsRefusal(
  dataset: (typeof DATASETS)[string],
  localization: string,
): string | null {
  if (dataset.detail.isCompetitor) {
    return "A competitor app has no localizations or keyword fields; use its primary app";
  }
  if (dataset.detail.store !== "APP_STORE") {
    return "Target keywords are picked per App Store localization; Google Play has no localizations here";
  }
  if (!isAppStoreLocalization(localization)) {
    return `Unknown App Store localization: ${localization}`;
  }
  return null;
}

function targetsDataset(
  id: string,
  localization: string,
  req: IncomingMessage,
  res: ServerResponse,
): (typeof DATASETS)[string] | undefined {
  const path = req.url ?? "/";
  const dataset = DATASETS[id];
  if (!dataset) {
    json(res, 404, errorEnvelope(404, path, `App ${id} not found`));
    return undefined;
  }
  const refusal = targetsRefusal(dataset, localization);
  if (refusal !== null) {
    json(res, 400, errorEnvelope(400, path, refusal));
    return undefined;
  }
  return dataset;
}

function logFieldRequest(id: string, req: IncomingMessage): void {
  const url = new URL(req.url ?? "/", "http://localhost");
  fieldRequests.set(id, [
    ...(fieldRequests.get(id) ?? []),
    `${req.method} ${url.pathname}${url.search}`,
  ]);
}

function seedLocalizations(id: string, seed: LocalizationSeed): void {
  for (const key of [...keywordFields.keys()]) {
    if (key.startsWith(`${id}:`)) keywordFields.delete(key);
  }
  for (const key of [...keywordFieldTracked.keys()]) {
    if (key.startsWith(`${id}:`)) keywordFieldTracked.delete(key);
  }
  for (const [tag, phrases] of Object.entries(seed.fields ?? {})) {
    if (isAppStoreLocalization(tag)) {
      keywordFields.set(fieldKey(id, tag), phrases);
    }
  }
  for (const [country, phrases] of Object.entries(seed.tracked ?? {})) {
    keywordFieldTracked.set(trackedKey(id, country), new Set(phrases));
  }
  shippedLocalizations.set(
    id,
    new Map((seed.shipped ?? []).map((row) => [row.localization, row.origin])),
  );
  const followsStore =
    seed.storeManaged === true ||
    seed.storeImport === "following" ||
    seed.storeImport === "paused";
  if (followsStore) {
    storeManagedFields.set(
      id,
      seed.storeSyncAt === undefined
        ? KEYWORD_FIELD_UPDATED_AT
        : seed.storeSyncAt,
    );
  } else {
    storeManagedFields.delete(id);
  }
  storeImportStates.set(
    id,
    seed.storeImport ?? (followsStore ? "following" : "available"),
  );
  seededMarkets.set(id, seed.markets ?? []);
  if (seed.pending === true) {
    pendingLocalizationReads.add(id);
  } else {
    pendingLocalizationReads.delete(id);
  }
  fieldRequests.delete(id);
}

for (const [id, seed] of Object.entries(INITIAL_LOCALIZATION_SEEDS)) {
  seedLocalizations(id, seed);
}

function appMarketsOf(id: string, home: string): string[] {
  const known =
    id === "app-1" ? APP_1_KEYWORD_COUNTRIES.map((entry) => entry.country) : [];
  const tracked = trackedMarketsOf(id).filter(
    (country) =>
      (keywordFieldTracked.get(trackedKey(id, country))?.size ?? 0) > 0,
  );
  const others = [
    ...new Set([...known, ...(seededMarkets.get(id) ?? []), ...tracked]),
  ]
    .filter((country) => country !== home)
    .sort();
  return [home, ...others];
}

function marketSuggestionsOf(
  dataset: (typeof DATASETS)[string],
): MarketSuggestionsResult {
  const { id, country: home } = dataset.detail;
  const result = MARKET_SUGGESTIONS[id];
  if (!result) return { home, languages: ["en"], suggestions: [] };
  const tracked = new Set([
    ...appMarketsOf(id, home),
    ...dataset.keywords.map((keyword) => keyword.country),
  ]);
  return {
    ...result,
    suggestions: result.suggestions.map((suggestion) => ({
      ...suggestion,
      tracked: tracked.has(suggestion.country),
    })),
  };
}

const seededKeywordId = (id: string, country: string, text: string) =>
  `kw-${id}-seeded-${country}-${text.replaceAll(" ", "-")}`;

function seedMockMarket(
  dataset: (typeof DATASETS)[string],
  country: string,
  req: IncomingMessage,
): MarketSeedResult {
  const store = dataset.detail.store;
  const answer = (seeded: number, skipped: number): MarketSeedResult => ({
    country,
    status: "seeded",
    seeded,
    skipped,
    cost: {
      store,
      keywordMarkets: seeded,
      dailyRequests: seeded === 0 ? 0 : seeded + 1,
    },
  });
  if (country === SEED_UNLISTED_MARKET) {
    return { ...answer(0, 0), status: "unavailable" };
  }
  const fresh = (SEED_TEXTS[country] ?? DEFAULT_SEED_TEXTS).filter(
    (text) =>
      !dataset.keywords.some(
        (row) => row.text === text && row.country === country,
      ),
  );
  const room = cookieValue(req, "e2e_seed_room");
  const chosen = fresh.slice(
    0,
    room === undefined ? fresh.length : Number(room),
  );
  chosen.forEach((text, index) =>
    dataset.keywords.push({
      ...manualKeyword(dataset.detail.id, text, country, 0),
      keywordId: seededKeywordId(dataset.detail.id, country, text),
      source: index === 0 ? "TITLE" : "SUBTITLE",
    }),
  );
  return answer(chosen.length, fresh.length - chosen.length);
}

function localizationItemOf(
  id: string,
  home: string,
  localization: AppStoreLocalization,
  markets: readonly string[],
): AppLocalizationItem {
  const phrases = keywordFields.get(fieldKey(id, localization)) ?? [];
  const origin: AppLocalizationOrigin =
    localization === homeTagOf(id, home)
      ? "home"
      : (shippedLocalizations.get(id)?.get(localization) ?? "manual");
  return {
    localization,
    origin,
    phrases,
    charactersUsed: keywordFieldChars(phrases),
    charactersLimit: KEYWORD_FIELD_CHAR_LIMIT,
    readBy: markets.flatMap((country) => {
      const role = readerRoleOf(id, home, country, localization);
      return role === null ? [] : [{ country, role, home: country === home }];
    }),
    updatedAt: phrases.length > 0 ? KEYWORD_FIELD_UPDATED_AT : null,
  };
}

const homeTagOf = (id: string, home: string): AppStoreLocalization =>
  defaultLocalizationIn(
    {
      country: home,
      defaultLocalization: DATASETS[id]?.detail.defaultLocalization,
    },
    home,
  );

function shippedTags(id: string, home: string): AppStoreLocalization[] {
  const saved = [...keywordFields.keys()]
    .filter((key) => key.startsWith(`${id}:`))
    .map((key) => key.slice(id.length + 1))
    .filter(isAppStoreLocalization);
  return [
    ...new Set([
      homeTagOf(id, home),
      ...(shippedLocalizations.get(id)?.keys() ?? []),
      ...saved,
    ]),
  ];
}

function localizationsOf(id: string, home: string): AppLocalizationsResult {
  const markets = appMarketsOf(id, home);
  const items = shippedTags(id, home).map((tag) =>
    localizationItemOf(id, home, tag, markets),
  );
  const syncedAt = storeManagedFields.get(id);
  const storeImport = storeImportStates.get(id) ?? "available";
  return {
    home,
    markets,
    storeManaged: storeImport === "following",
    storeSync:
      syncedAt === undefined
        ? null
        : { at: syncedAt, version: "2.4.1", error: null },
    storeImport,
    pending: pendingLocalizationReads.has(id),
    localizations: items.sort(
      (left, right) =>
        Number(right.origin === "home") - Number(left.origin === "home") ||
        APP_STORE_LOCALIZATIONS[left.localization].localeCompare(
          APP_STORE_LOCALIZATIONS[right.localization],
          "en",
        ),
    ),
  };
}

function marketReadsOf(
  id: string,
  home: string,
  country: string,
): MarketKeywordFields {
  const shipped = new Map(
    localizationsOf(id, home).localizations.map((item) => [
      item.localization,
      item,
    ]),
  );
  return {
    country,
    home: country === home,
    localizations: storefrontReadsOf(id, home, country).map(
      ({ localization, role }): MarketLocalizationRead => {
        const item = shipped.get(localization);
        return {
          localization,
          role,
          shipped: item !== undefined,
          origin: item?.origin ?? null,
          phrases: item?.phrases ?? [],
          charactersUsed: item?.charactersUsed ?? 0,
          charactersLimit: KEYWORD_FIELD_CHAR_LIMIT,
        };
      },
    ),
    ...marketWasteOf(id, country),
  };
}

const detectedToday = new Set<string>();

function detectLocalizations(
  id: string,
  home: string,
): LocalizationDetectionResult {
  const candidates = DETECTABLE_LOCALIZATIONS[id] ?? [];
  const shipped = shippedTags(id, home);
  const fresh = detectedToday.has(id)
    ? []
    : candidates.filter((tag) => !shipped.includes(tag));
  detectedToday.add(id);
  const stored =
    shippedLocalizations.get(id) ??
    new Map<AppStoreLocalization, ShippedOrigin>();
  for (const tag of fresh) stored.set(tag, "detected");
  shippedLocalizations.set(id, stored);
  return { queued: fresh.length, candidates };
}

function recordShipped(id: string, localization: AppStoreLocalization): void {
  const home = DATASETS[id]?.detail.country;
  if (home === undefined || localization === homeTagOf(id, home)) {
    return;
  }
  if (!keywordFields.has(fieldKey(id, localization))) return;
  const shipped =
    shippedLocalizations.get(id) ??
    new Map<AppStoreLocalization, ShippedOrigin>();
  if (!shipped.has(localization)) shipped.set(localization, "manual");
  shippedLocalizations.set(id, shipped);
}

function keywordQuotaRefusal(
  path: string,
  used: number,
  limit: number,
  requested: number,
) {
  return {
    ...errorEnvelope(
      403,
      path,
      `Keyword markets limit reached: ${used} of ${limit} used on the indie plan, ${requested} more requested`,
    ),
    quota: {
      resource: "keywordMarkets",
      plan: "indie",
      limit,
      used,
      requested,
      upgradeTo: "ultimate",
    },
  };
}

function trackedKeywordCount(id: string): number {
  const fromFields = [...keywordFieldTracked.entries()]
    .filter(([key]) => key.startsWith(`${id}:`))
    .reduce((sum, [, tracked]) => sum + tracked.size, 0);
  return DATASETS[id].keywords.filter((row) => row.active).length + fromFields;
}

function isTrackedIn(id: string, country: string, phrase: string): boolean {
  return (
    keywordFieldTracked.get(trackedKey(id, country))?.has(phrase) === true ||
    DATASETS[id].keywords.some(
      (row) => row.active && row.country === country && row.text === phrase,
    )
  );
}

function trackInRefusal(
  id: string,
  home: string,
  localization: AppStoreLocalization,
  trackIn: readonly string[],
): string | null {
  const markets = appMarketsOf(id, home);
  for (const country of trackIn) {
    if (!markets.includes(country)) {
      return `${country.toUpperCase()} is not one of this app's markets`;
    }
    if (!readsTag(id, country, localization)) {
      return `The ${country.toUpperCase()} storefront does not read ${APP_STORE_LOCALIZATIONS[localization]}`;
    }
  }
  return null;
}

function fieldAppFor(
  id: string,
  localization: string | undefined,
  req: IncomingMessage,
  res: ServerResponse,
):
  | {
      dataset: (typeof DATASETS)[string];
      tag: AppStoreLocalization | undefined;
    }
  | undefined {
  logFieldRequest(id, req);
  const dataset = keywordFieldDataset(id, req, res);
  if (!dataset) return undefined;
  if (dataset.detail.isCompetitor) {
    json(
      res,
      400,
      errorEnvelope(
        400,
        req.url ?? "/",
        "A competitor app has no localizations or keyword fields; use its primary app",
      ),
    );
    return undefined;
  }
  if (localization === undefined) return { dataset, tag: undefined };
  if (!isAppStoreLocalization(localization)) {
    json(
      res,
      400,
      errorEnvelope(
        400,
        req.url ?? "/",
        `Unknown App Store localization: ${localization}`,
      ),
    );
    return undefined;
  }
  return { dataset, tag: localization };
}

const CAPTURED_SUBTITLE = "Focus timer and planner";
const CAPTURED_SHORT_DESCRIPTION =
  "Focus timer and planner for deep work, study blocks and real breaks";

function capturedCompetitor(
  dataset: (typeof DATASETS)[string],
  parsed: ParsedStoreUrl,
): CompetitorItem {
  const discovered = dataset.discovery.items.find(
    (item) => item.storeAppId === parsed.storeAppId,
  );
  const searched = STORE_SEARCH[parsed.store].find(
    (item) => item.storeAppId === parsed.storeAppId,
  );
  const similar = Object.values(SIMILAR_APPS)
    .flatMap((entry) => entry.items)
    .find((item) => item.storeAppId === parsed.storeAppId);
  const ranked = Object.values(SERP_HISTORY)
    .flatMap((history) => history.flatMap((snapshot) => snapshot.entries))
    .find((entry) => entry.storeAppId === parsed.storeAppId);
  const title =
    discovered?.title ??
    searched?.title ??
    similar?.title ??
    ranked?.title ??
    parsed.storeAppId;

  return {
    id: `comp-${parsed.storeAppId}`,
    store: parsed.store,
    name: title,
    iconUrl: null,
    latestSnapshot: {
      id: `snap-comp-${parsed.storeAppId}`,
      title,
      subtitle: parsed.store === "APP_STORE" ? CAPTURED_SUBTITLE : null,
      summary:
        parsed.store === "GOOGLE_PLAY" ? CAPTURED_SHORT_DESCRIPTION : null,
      ratingAvg: discovered?.ratingAvg ?? searched?.ratingAvg ?? null,
      ratingCount: discovered?.ratingCount ?? searched?.ratingCount ?? null,
      installs: null,
      price: 0,
      version: "1.0.0",
      capturedAt: new Date().toISOString(),
    },
  };
}

function serpDatasetOf(keywordId: string) {
  return Object.values(DATASETS).find((dataset) =>
    dataset.keywords.some((keyword) => keyword.keywordId === keywordId),
  );
}

function withTrackedCompetitors(
  keywordId: string,
  snapshot: SerpSnapshot,
): SerpSnapshot {
  const tracked = new Set(
    serpDatasetOf(keywordId)?.competitors.map((row) => row.id) ?? [],
  );
  const annotate = <
    T extends Pick<SerpEntryItem, "storeAppId" | "appId" | "isCompetitor">,
  >(
    row: T,
  ): T =>
    tracked.has(`comp-${row.storeAppId}`)
      ? { ...row, appId: `comp-${row.storeAppId}`, isCompetitor: true }
      : row;
  return {
    ...snapshot,
    entries: snapshot.entries.map(annotate),
    exits: snapshot.exits?.map(annotate),
  };
}

const SUGGESTIONS_LIMIT = 10;

function competitorSuggestionsOf(
  id: string,
  dataset: (typeof DATASETS)[string],
  req: IncomingMessage,
): CompetitorSuggestions {
  const fixture = hasCookie(req, "e2e_similar_unavailable", "1")
    ? { similar: "unavailable" as const, items: [] }
    : (SIMILAR_APPS[id] ?? { similar: "ok" as const, items: [] });
  const tracked = new Set(dataset.competitors.map((row) => row.id));
  const serp: CompetitorSuggestion[] = dataset.discovery.items.map((item) => ({
    storeAppId: item.storeAppId,
    title: item.title,
    developer: item.developer,
    iconUrl: null,
    source: "serp",
    appearances: item.appearances,
    bestPosition: item.bestPosition,
  }));
  return {
    store: dataset.detail.store,
    country: dataset.detail.country,
    similar: fixture.similar,
    items: [...serp, ...fixture.items]
      .filter((item) => !tracked.has(`comp-${item.storeAppId}`))
      .slice(0, SUGGESTIONS_LIMIT),
  };
}

function storeHealthFor(req: IncomingMessage): StoreHealthReport {
  return hasCookie(req, "e2e_store_broken", "1")
    ? STORE_HEALTH_BROKEN
    : STORE_HEALTH_OK;
}

const RUN_FAILURE = "OpenAI rejected the API key. Check OPENAI_API_KEY.";

const RUN_REQUESTED_AT_COOKIE = "e2e_ai_requested_at";
const RUN_AGE_MS = 4_000;

const runRequestedAt = (req: IncomingMessage): string =>
  cookieValue(req, RUN_REQUESTED_AT_COOKIE) ??
  new Date(Date.now() - RUN_AGE_MS).toISOString();

const runState = (
  req: IncomingMessage,
  state: "queued" | "running" | "completed" | "failed",
  error: string | null = null,
): NonNullable<AppAuditResult["ai"]["run"]> => ({
  state,
  requestedAt: runRequestedAt(req),
  finishedAt: state === "completed" ? new Date().toISOString() : null,
  error,
});

const printsPrivateReport = (req: IncomingMessage): boolean =>
  hasCookie(req, PRIVATE_REPORT_COOKIE, "1");

const subtitleUnread = (req: IncomingMessage): boolean =>
  cookieValue(req, METADATA_AUDIT_COOKIE) === SUBTITLE_UNREAD_VARIANT;

function auditBase(id: string, req: IncomingMessage): AppAuditResult {
  if (id === "app-gp") return PLAY_AUDIT;
  if (id === "app-long") return LONG_AUDIT;
  if (id === "app-2") return { ...APP_AUDIT, appId: id, benchmarks: null };
  if (hasCookie(req, "e2e_audit", "provisional")) {
    return { ...PROVISIONAL_AUDIT, appId: id };
  }
  if (printsPrivateReport(req)) return withPrivateParts(APP_AUDIT);
  if (subtitleUnread(req)) return withUnreadSubtitleFactor(APP_AUDIT);
  return { ...APP_AUDIT, appId: id };
}

function fromKeywordField(
  keywords: TrackedKeywordItem[],
  req: IncomingMessage,
): TrackedKeywordItem[] {
  const named = cookieValue(req, "e2e_field_keywords");
  if (named === undefined) return keywords;
  const texts = decodeURIComponent(named).split(",");
  return keywords.map((keyword) =>
    named === "all" || texts.includes(keyword.text)
      ? { ...keyword, source: "KEYWORD_FIELD" }
      : keyword,
  );
}

const AUDIT_SLOW_MS = 1_500;
const AUDIT_SLOWER_MS = 4_000;

const hasListing = (id: string): boolean =>
  id === IMPORTED_APP.id || apps.some((app) => app.id === id);

function auditFor(id: string, req: IncomingMessage, res: ServerResponse): void {
  const base = auditBase(id, req);
  if (hasCookie(req, "e2e_ai_unconfigured", "1")) {
    json(res, 200, {
      ...base,
      creative: null,
      ai: {
        ...base.ai,
        configured: false,
        model: null,
        provider: null,
        run: null,
      },
    });
    return;
  }
  const configured = {
    ...base.ai,
    configured: true,
    model: "gpt-5.6-luna",
    provider: hasCookie(req, "e2e_ai_provider", "compatible")
      ? ("compatible" as const)
      : ("openai" as const),
  };
  if (hasCookie(req, "e2e_ai_stale", "1")) {
    json(res, 200, {
      ...base,
      creative: base.creative ? { ...base.creative, stale: true } : null,
      ai: { ...configured, stale: true, run: runState(req, "completed") },
    });
    return;
  }
  const run = cookieValue(req, "e2e_ai_run");
  if (run === "queued") {
    json(
      res,
      200,
      {
        ...base,
        creative: null,
        ai: { ...configured, generatedAt: null, run: runState(req, "running") },
      },
      { "set-cookie": "e2e_ai_run=running; Path=/" },
    );
    return;
  }
  if (run === "running") {
    const failing = hasCookie(req, "e2e_ai_fail", "1");
    json(
      res,
      200,
      failing
        ? {
            ...base,
            creative: null,
            ai: {
              ...configured,
              generatedAt: null,
              run: runState(req, "failed", RUN_FAILURE),
            },
          }
        : {
            ...base,
            overall: (base.overall ?? 0) + 3,
            creative: APP_AUDIT.creative,
            ai: {
              ...configured,
              generatedAt: new Date().toISOString(),
              run: runState(req, "completed"),
            },
          },
      {
        "set-cookie": [
          "e2e_ai_run=; Path=/; Max-Age=0",
          failing ? "e2e_ai_failed=1; Path=/" : "e2e_ai_done=1; Path=/",
        ],
      },
    );
    return;
  }
  if (hasCookie(req, "e2e_ai_failed", "1")) {
    json(res, 200, {
      ...base,
      creative: null,
      ai: {
        ...configured,
        generatedAt: null,
        run: runState(req, "failed", RUN_FAILURE),
      },
    });
    return;
  }
  if (hasCookie(req, "e2e_ai_done", "1")) {
    json(res, 200, {
      ...base,
      overall: (base.overall ?? 0) + 3,
      creative: APP_AUDIT.creative,
      ai: {
        ...configured,
        generatedAt: new Date().toISOString(),
        run: runState(req, "completed"),
      },
    });
    return;
  }
  json(res, 200, {
    ...base,
    ai: {
      ...configured,
      run: base.creative ? runState(req, "completed") : null,
    },
  });
}

function requestAuditRun(req: IncomingMessage, res: ServerResponse): void {
  if (hasCookie(req, "e2e_ai_unconfigured", "1")) {
    json(
      res,
      409,
      errorEnvelope(409, req.url ?? "/", "AI features require OPENAI_API_KEY"),
    );
    return;
  }
  if (hasCookie(req, "e2e_ai_reused", "1")) {
    json(res, 202, { ...runState(req, "completed"), reused: true });
    return;
  }
  const requestedAt = new Date(Date.now() - RUN_AGE_MS).toISOString();
  json(
    res,
    202,
    {
      state: "queued",
      requestedAt,
      finishedAt: null,
      error: null,
      reused: false,
    },
    {
      "set-cookie": [
        `${RUN_REQUESTED_AT_COOKIE}=${requestedAt}; Path=/`,
        "e2e_ai_run=queued; Path=/",
        "e2e_ai_done=; Path=/; Max-Age=0",
        "e2e_ai_failed=; Path=/; Max-Age=0",
      ],
    },
  );
}

function actionsCrowded(req: IncomingMessage): boolean {
  return hasCookie(req, CROWDED_COOKIE, "1");
}

function actionRows(req: IncomingMessage): ActionItem[] {
  if (printsPrivateReport(req)) return PRIVATE_ACTIONS;
  if (hasCookie(req, AUDIT_ACTIONS_COOKIE, "1")) return AUDIT_ACTIONS;
  if (hasCookie(req, PLACED_COOKIE, "1")) return placedActions;
  return actionsCrowded(req) ? crowdedActions : actions;
}

function actionsUngenerated(req: IncomingMessage): boolean {
  return hasCookie(req, "e2e_actions_ungenerated", "1");
}

function actionsGeneratedAt(req: IncomingMessage): string | null {
  return (
    cookieValue(req, "actions_generated_at") ??
    (actionsUngenerated(req) ? null : ACTION_SUMMARY.generatedAt)
  );
}

function actionSummaryFor(req: IncomingMessage): ActionSummary {
  const url = new URL(req.url ?? "/", "http://localhost");
  const appId = url.searchParams.get("appId");
  const store = url.searchParams.get("store");
  const country = url.searchParams.get("country");
  const scoped = actionsUngenerated(req)
    ? []
    : actionRows(req).filter(
        (action) =>
          (!appId || action.scope.appId === appId) &&
          (!store || action.scope.store === store) &&
          (!country || action.scope.country === country),
      );
  return summarizeActions(scoped, {
    generatedAt: actionsGeneratedAt(req),
    suppressedByCap: ACTION_SUMMARY.suppressedByCap,
  });
}

function followActionRun(req: IncomingMessage, res: ServerResponse): void {
  const finishing = cookieValue(req, "actions_run_finishing");
  if (finishing === undefined) {
    json(res, 200, actionSummaryFor(req));
    return;
  }
  if (!hasCookie(req, "actions_run_polled", "1")) {
    json(res, 200, actionSummaryFor(req), {
      "set-cookie": "actions_run_polled=1; Path=/",
    });
    return;
  }
  const summary = actionSummaryFor(req);
  json(
    res,
    200,
    { ...summary, generatedAt: finishing },
    {
      "set-cookie": [
        `actions_generated_at=${finishing}; Path=/`,
        "actions_run_finishing=; Path=/; Max-Age=0",
        "actions_run_polled=; Path=/; Max-Age=0",
      ],
    },
  );
}

function actionListFor(
  req: IncomingMessage,
  appId?: string,
): { items: ActionItem[]; total: number; generatedAt: string | null } {
  const url = new URL(req.url ?? "/", "http://localhost");
  const items = actionsUngenerated(req)
    ? []
    : filterActions(url, appId, actionRows(req));
  const limit = Number(
    url.searchParams.get("limit") ?? QUERY_BOUNDS.actionsLimit.default,
  );
  return {
    items: items.slice(0, limit),
    total: items.length,
    generatedAt: actionsGeneratedAt(req),
  };
}

const DELETION_COOKIE = "workspace_deletion_requested";
const DELETION_GRACE_DAYS = 7;
const UNSCHEDULED_DELETION: WorkspaceDeletionStatus = {
  scheduled: false,
  requestedAt: null,
  requestedBy: null,
  dueAt: null,
  graceDays: DELETION_GRACE_DAYS,
};

function scheduledDeletion(requestedAt: string): WorkspaceDeletionStatus {
  const due = new Date(requestedAt);
  due.setUTCDate(due.getUTCDate() + DELETION_GRACE_DAYS);
  return {
    scheduled: true,
    requestedAt,
    requestedBy: AUTH_USER.email,
    dueAt: due.toISOString(),
    graceDays: DELETION_GRACE_DAYS,
  };
}

function deletionStatusFor(req: IncomingMessage): WorkspaceDeletionStatus {
  const requestedAt = cookieValue(req, DELETION_COOKIE);
  return requestedAt ? scheduledDeletion(requestedAt) : UNSCHEDULED_DELETION;
}

function insightsFor(req: IncomingMessage): PortfolioInsights {
  if (hasCookie(req, "portfolio_empty", "1")) return EMPTY_PORTFOLIO_INSIGHTS;
  if (hasCookie(req, "portfolio_many", "1")) return MANY_PORTFOLIO_INSIGHTS;
  if (hasCookie(req, "portfolio_insights_quiet", "1")) {
    return QUIET_PORTFOLIO_INSIGHTS;
  }
  if (hasCookie(req, "portfolio_insights_unranked", "1")) {
    return UNRANKED_PORTFOLIO_INSIGHTS;
  }
  return hasCookie(req, "portfolio_insights_fresh", "1")
    ? FRESH_PORTFOLIO_INSIGHTS
    : PORTFOLIO_INSIGHTS;
}

function runStatusFor(req: IncomingMessage): WorkspaceRunStatus {
  if (hasCookie(req, "e2e_run_running", "1")) return RUN_STATUS_RUNNING;
  return hasCookie(req, "e2e_run_delayed", "1")
    ? RUN_STATUS_DELAYED
    : RUN_STATUS;
}

const FIRST_RUN_FAIL_COOKIE = "e2e_first_run_fail";
const FIRST_RUN_LATENCY_COOKIE = "e2e_first_run_latency";

const HISTORY_DAYS_COOKIE = "e2e_history_days";

function withHistoryDays(
  status: FirstRunStatus,
  req: IncomingMessage,
): FirstRunStatus {
  const days = cookieValue(req, HISTORY_DAYS_COOKIE);
  if (days === undefined) return status;
  return {
    ...status,
    stages: status.stages.map((row) =>
      row.stage === "history"
        ? { ...row, ready: Number(days), complete: false }
        : row,
    ),
  };
}

function firstRunFor(appId: string, req: IncomingMessage): FirstRunStatus {
  if (appId === "app-new") return FIRST_RUN_MID;
  if (appId === "app-2") return FIRST_RUN_UNSCHEDULED;
  return withHistoryDays({ ...FIRST_RUN_COMPLETE, appId }, req);
}

const appRunAdvances = new Map<string, number>();

function appRunFor(appId: string, req: IncomingMessage): AppRunStatus {
  const paused = hasCookie(req, "e2e_app_run_paused", "1");
  if (appId === "app-2") return APP_RUN_IDLE;
  if (appId !== "app-new") return { ...APP_RUN_COMPLETE, appId, paused };
  if (paused) return APP_RUN_PAUSED;
  if (hasCookie(req, "e2e_app_run_delayed", "1")) return APP_RUN_DELAYED;
  const token = cookieValue(req, "e2e_app_run_advance");
  if (token === undefined) return APP_RUN_RUNNING;
  const calls = appRunAdvances.get(token) ?? 0;
  appRunAdvances.set(token, calls + 1);
  return calls === 0 ? APP_RUN_RUNNING : { ...APP_RUN_COMPLETE, appId };
}

const API_LATENCY_COOKIE = "e2e_api_latency";
const BUDGET_HOLD_COOKIE = "e2e_budget_hold";
const BUDGET_QUOTA_COOKIE = "e2e_budget_quota";
const STALE_MARKET_COOKIE = "e2e_stale_market";
const RATINGS_MARKETS_COOKIE = "e2e_ratings_markets";

const DAY_MS = 86_400_000;
const EARLIER_RANGE_DROP = 8;

function visibilityThrough(
  history: VisibilityHistory,
  to: string | null,
): VisibilityHistory {
  const newest = history.points.at(-1)?.date;
  if (!to || !newest || to >= newest) return history;
  const shift = Date.parse(newest) - Date.parse(to);
  return {
    points: history.points.map((point) => ({
      date: new Date(Date.parse(point.date) - shift).toISOString().slice(0, 10),
      visibility: Math.max(0, point.visibility - EARLIER_RANGE_DROP),
    })),
  };
}

function listingMarketsOf(req: IncomingMessage): ListingMarket[] {
  if (hasCookie(req, RATINGS_MARKETS_COOKIE, "wide")) {
    return APP_1_WIDE_LISTING_MARKETS;
  }
  if (hasCookie(req, RATINGS_MARKETS_COOKIE, "uncaptured")) {
    return APP_1_UNCAPTURED_LISTING_MARKETS;
  }
  return APP_1_LISTING_MARKETS;
}
const BUDGET_HOT_COOKIE = "e2e_budget_hot";
const HEALTH_COOKIE = "e2e_health";
const PROXY_DEADLINE_OVERRUN_MS = 3_000;
const BUDGETS_BY_QUOTA = new Map<string | undefined, DailyBudget>([
  ["lapsed", LAPSED_BUDGET],
  ["over", OVER_LIMIT_BUDGET],
  ["markets", MARKET_BUDGET],
  ["undiscovered", UNDISCOVERED_BUDGET],
]);
const INSIGHTS_HOLD_COOKIE = "e2e_insights_hold";

type Holds = Map<string, PromiseWithResolvers<void>>;

const budgetHolds: Holds = new Map();
const insightsHolds: Holds = new Map();

function holdFor(holds: Holds, token: string): PromiseWithResolvers<void> {
  const existing = holds.get(token);
  if (existing) return existing;
  const hold = Promise.withResolvers<void>();
  holds.set(token, hold);
  return hold;
}

const budgetHold = (token: string) => holdFor(budgetHolds, token);
const insightsHold = (token: string) => holdFor(insightsHolds, token);
const activityHolds: Holds = new Map();
const activityHold = (token: string) => holdFor(activityHolds, token);

const firstCheckCalls = new Map<string, number>();

function firstCheckRows(req: IncomingMessage): TrackedKeywordItem[] {
  const token = cookieValue(req, "e2e_first_check");
  if (token === undefined) return [];
  const calls = firstCheckCalls.get(token) ?? 0;
  firstCheckCalls.set(token, calls + 1);
  const checked = calls > 0;
  const unchecked = {
    latestPosition: null,
    latestDepth: null,
    latestCheckedOn: null,
    previousPosition: null,
    positionDelta1d: null,
    positionDelta7d: null,
    serpVolatility7d: null,
  };
  return [
    {
      ...APP_1_KEYWORDS[0],
      ...unchecked,
      keywordId: "kw-fresh",
      text: "fresh phrase",
      ...(checked
        ? {
            latestPosition: 7,
            latestDepth: RANK_DEPTH,
            latestCheckedOn: utcDaysAgo(0),
          }
        : {}),
    },
    {
      ...APP_1_KEYWORDS[0],
      ...unchecked,
      keywordId: "kw-dormant",
      text: "dormant phrase",
      active: false,
    },
  ];
}

const unsubscribeCalls = new Map<string, number>();
const confirmCalls = new Map<string, number>();
const resendCalls = new Map<string, number>();

const chartFollows: ChartFollowItem[] = [];
let chartFollowIds = 0;
const CHART_FOLLOW_LIMIT_COOKIE = "e2e_chart_follow_limit";
const CHART_FOLLOW_LIMIT = 10;
const chartCaptures: ChartKey[] = [];

function chartKeyOf(source: URLSearchParams | ChartKey): ChartKey {
  const read = (name: keyof ChartKey) =>
    source instanceof URLSearchParams ? (source.get(name) ?? "") : source[name];
  return {
    store: read("store") as ChartKey["store"],
    country: read("country"),
    collection: read("collection") as ChartKey["collection"],
    genre: read("genre"),
    device: read("device") as ChartKey["device"],
  };
}

const sameChart = (a: ChartKey, b: ChartKey) =>
  (Object.keys(a) as (keyof ChartKey)[]).every((name) => a[name] === b[name]);

function pageWithoutApps(): ChartPage {
  const today = utcDaysAgo(0);
  return {
    ...TOP_CHART_PAGE_EMPTY,
    capture: { date: today, depth: 200, capturedAt: `${today}T03:10:00.000Z` },
    dates: [today, ...TOP_CHART_DATES],
  };
}

const listsNoApps = (
  req: IncomingMessage,
  cookie: string,
  collection: ChartKey["collection"],
) => collection === "paid" && hasCookie(req, cookie, "1");

function capturedTodayPage(
  collection: ChartKey["collection"],
  withoutApps = false,
): ChartPage {
  const today = utcDaysAgo(0);
  if (withoutApps) return pageWithoutApps();
  return {
    ...topChartPage(TOP_CHART_DATES[0], collection),
    capture: { date: today, depth: 100, capturedAt: `${today}T09:00:00.000Z` },
    dates: [today, ...TOP_CHART_DATES],
  };
}

function chartPageFor(
  req: IncomingMessage,
  key: ChartKey,
  date: string | null,
): ChartPage {
  if (hasCookie(req, "e2e_chart_uncaptured", "1")) {
    return TOP_CHART_PAGE_UNCAPTURED;
  }
  if (listsNoApps(req, "e2e_chart_lists_no_apps", key.collection)) {
    return pageWithoutApps();
  }
  if (hasCookie(req, DEEP_CHART_COOKIE, "1")) {
    return deepChartPage(date, key.collection) ?? TOP_CHART_PAGE_EMPTY;
  }
  const captured = chartCaptures.some((body) => sameChart(body, key));
  if (captured && (!date || date === utcDaysAgo(0))) {
    return capturedTodayPage(
      key.collection,
      listsNoApps(req, "e2e_chart_capture_lists_no_apps", key.collection),
    );
  }
  if (!date) return topChartPage(TOP_CHART_DATES[0], key.collection);
  return TOP_CHART_DATES.includes(date)
    ? topChartPage(date, key.collection)
    : TOP_CHART_PAGE_EMPTY;
}

function withComparison(
  page: ChartPage,
  compare: ChartPage["compare"],
): ChartPage {
  if (compare !== "30d") return { ...page, compare };
  return {
    ...page,
    compare,
    comparison: null,
    entries: page.entries.map((entry) => ({
      ...entry,
      previous: null,
      delta: null,
      movement: "none",
    })),
    trending: { climbers: [], fallers: [], entries: [], exits: [] },
  };
}

function asListedBy(store: Store, page: ChartPage): ChartPage {
  if (store !== "GOOGLE_PLAY") return page;
  return {
    ...page,
    entries: page.entries.map((entry) => ({
      ...entry,
      genreId: null,
      genreName: null,
    })),
  };
}

function chartAnswer(req: IncomingMessage): [number, unknown] {
  const path = req.url ?? "/charts";
  const query = new URL(path, "http://localhost").searchParams;
  const store = query.get("store") ?? "";
  const genre = query.get("genre") ?? "";
  if (
    !STORES.includes(store as Store) ||
    !isChartGenre(store as Store, genre)
  ) {
    return [400, errorEnvelope(400, path)];
  }
  const compare = (query.get("compare") ?? "1d") as ChartPage["compare"];
  const key = chartKeyOf(query);
  const page = asListedBy(
    key.store,
    withComparison(chartPageFor(req, key, query.get("date")), compare),
  );
  const followed =
    chartFollows.find((follow) => sameChart(chartKeyOf(follow), key)) ?? null;
  return [
    200,
    {
      ...page,
      today: cookieValue(req, "e2e_chart_api_day") ?? page.today,
      followed,
      chart: { ...key, genreName: chartGenreName(key.store, genre) ?? genre },
    },
  ];
}

const routes: Route[] = [
  {
    method: "POST",
    pattern: /^\/keyword-inspections$/,
    handler: (_p, req, res) =>
      withBody<KeywordInspectionRequest>(req, res, (body) =>
        json(res, 202, requestInspection(body)),
      ),
  },
  {
    method: "GET",
    pattern: /^\/keyword-inspections$/,
    handler: (_p, _req, res) => json(res, 200, listInspections()),
  },
  {
    method: "GET",
    pattern: /^\/keyword-inspections\/([^/]+)$/,
    handler: ([id], req, res) => {
      const inspection = readInspection(id);
      if (!inspection)
        return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      json(res, 200, inspection);
    },
  },
  {
    method: "DELETE",
    pattern: /^\/keyword-inspections\/([^/]+)$/,
    handler: ([id], req, res) => {
      if (!deleteInspection(id))
        return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      res.writeHead(204).end();
    },
  },
  {
    method: "GET",
    pattern: /^\/__reset-keyword-inspections$/,
    handler: (_p, _req, res) => {
      resetInspections();
      json(res, 200, { ok: true });
    },
  },
  {
    method: "GET",
    pattern: /^\/__seed-keyword-inspections$/,
    handler: (_p, _req, res) => {
      seedInspections(seededInspections());
      json(res, 200, { ok: true });
    },
  },
  {
    method: "GET",
    pattern: /^\/__release-keyword-inspections$/,
    handler: (_p, _req, res) => {
      releaseQueuedInspections();
      json(res, 200, { ok: true });
    },
  },
  {
    method: "GET",
    pattern: /^\/charts$/,
    handler: (_p, req, res) => json(res, ...chartAnswer(req)),
  },
  {
    method: "POST",
    pattern: /^\/charts\/capture$/,
    handler: (_p, req, res) =>
      withBody<ChartKey>(req, res, (body) => {
        if (hasCookie(req, "e2e_chart_capture_spent", "1")) {
          return json(
            res,
            429,
            chartCaptureSpent(req.url ?? "/charts/capture"),
          );
        }
        const key = chartKeyOf(body);
        const chart = {
          ...key,
          genreName: chartGenreName(body.store, body.genre) ?? body.genre,
        };
        if (
          listsNoApps(req, "e2e_chart_capture_answers_no_apps", key.collection)
        ) {
          return json(res, 200, {
            ...TOP_CHART_PAGE_EMPTY,
            dates: TOP_CHART_DATES,
            answeredNoApps: true,
            chart,
          });
        }
        chartCaptures.push(key);
        json(res, 200, {
          ...capturedTodayPage(
            key.collection,
            listsNoApps(req, "e2e_chart_capture_lists_no_apps", key.collection),
          ),
          chart,
        });
      }),
  },
  {
    method: "GET",
    pattern: /^\/charts\/follows$/,
    handler: (_p, _req, res) => json(res, 200, chartFollows),
  },
  {
    method: "POST",
    pattern: /^\/charts\/follows$/,
    handler: (_p, req, res) =>
      withBody<ChartKey>(req, res, (body) => {
        const key = chartKeyOf(body);
        const existing = chartFollows.find((follow) =>
          sameChart(chartKeyOf(follow), key),
        );
        if (existing) return json(res, 200, existing);
        const inFollowedCategory = chartFollows.some((follow) =>
          sameChart(chartKeyOf(follow), {
            ...key,
            collection: follow.collection,
          }),
        );
        if (
          hasCookie(req, CHART_FOLLOW_LIMIT_COOKIE, "1") &&
          !inFollowedCategory
        ) {
          return json(res, 403, {
            ...errorEnvelope(
              403,
              req.url ?? "/",
              `Followed chart categories limit reached: ${CHART_FOLLOW_LIMIT} of ${CHART_FOLLOW_LIMIT} used on the indie plan, 1 more requested`,
            ),
            quota: {
              resource: "chartFollows",
              plan: "indie",
              limit: CHART_FOLLOW_LIMIT,
              used: CHART_FOLLOW_LIMIT,
              requested: 1,
              upgradeTo: "ultimate",
            },
          });
        }
        chartFollowIds += 1;
        const follow: ChartFollowItem = {
          ...key,
          id: `follow-${chartFollowIds}`,
          genreName: chartGenreName(key.store, key.genre) ?? key.genre,
          createdAt: new Date().toISOString(),
        };
        chartFollows.push(follow);
        json(res, 201, follow);
      }),
  },
  {
    method: "DELETE",
    pattern: /^\/charts\/follows\/([^/]+)$/,
    handler: ([id], req, res) => {
      const index = chartFollows.findIndex((follow) => follow.id === id);
      if (index < 0) return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      chartFollows.splice(index, 1);
      res.writeHead(204).end();
    },
  },
  {
    method: "GET",
    pattern: /^\/__chart-follows$/,
    handler: (_p, _req, res) => json(res, 200, chartFollows),
  },
  {
    method: "GET",
    pattern: /^\/__reset-chart-follows$/,
    handler: (_p, _req, res) => {
      chartFollows.splice(0, chartFollows.length);
      json(res, 200, { reset: true });
    },
  },
  {
    method: "GET",
    pattern: /^\/__forget-chart-captures\/([^/]+)$/,
    handler: ([genre], _req, res) => {
      const kept = chartCaptures.filter((key) => key.genre !== genre);
      chartCaptures.splice(0, chartCaptures.length, ...kept);
      json(res, 200, { forgotten: genre });
    },
  },
  {
    method: "GET",
    pattern: /^\/__chart-captures$/,
    handler: (_p, _req, res) => json(res, 200, chartCaptures),
  },
  {
    method: "GET",
    pattern: /^\/__unsubscribes\/([^/]+)$/,
    handler: ([id], _req, res) =>
      json(res, 200, { calls: unsubscribeCalls.get(id) ?? 0 }),
  },
  {
    method: "GET",
    pattern: /^\/__confirmations\/([^/]+)$/,
    handler: ([id], _req, res) =>
      json(res, 200, {
        confirms: confirmCalls.get(id) ?? 0,
        resends: resendCalls.get(id) ?? 0,
      }),
  },
  {
    method: "POST",
    pattern: /^\/email-alerts\/([^/]+)\/confirm$/,
    handler: ([id], req, res) => {
      confirmCalls.set(id, (confirmCalls.get(id) ?? 0) + 1);
      const token = new URL(
        req.url ?? "/",
        "http://localhost",
      ).searchParams.get("token");
      if (token === EXPIRED_CONFIRM_TOKEN) {
        json(
          res,
          410,
          errorEnvelope(
            410,
            req.url ?? "/",
            "That confirmation link has expired",
          ),
        );
        return;
      }
      if (token !== VALID_CONFIRM_TOKEN) {
        json(
          res,
          404,
          errorEnvelope(
            404,
            req.url ?? "/",
            "That confirmation link is not valid",
          ),
        );
        return;
      }
      res.writeHead(204);
      res.end();
    },
  },
  {
    method: "POST",
    pattern: /^\/email-alerts\/([^/]+)\/resend-confirmation$/,
    handler: ([id], _req, res) => {
      resendCalls.set(id, (resendCalls.get(id) ?? 0) + 1);
      res.writeHead(204);
      res.end();
    },
  },
  {
    method: "POST",
    pattern: /^\/email-alerts\/([^/]+)\/unsubscribe$/,
    handler: ([id], req, res) => {
      unsubscribeCalls.set(id, (unsubscribeCalls.get(id) ?? 0) + 1);
      const token = new URL(
        req.url ?? "/",
        "http://localhost",
      ).searchParams.get("token");
      if (token !== VALID_UNSUBSCRIBE_TOKEN) {
        json(
          res,
          404,
          errorEnvelope(404, req.url ?? "/", "Email alert not found"),
        );
        return;
      }
      res.writeHead(204);
      res.end();
    },
  },
  supportRoute(/^\/admin\/support\/overview$/, (req) => {
    if (hasCookie(req, "e2e_admin_self_hosted", "1")) {
      return ADMIN_OVERVIEW_SELF_HOSTED;
    }
    return hasCookie(req, "e2e_admin_nobody_paying", "1")
      ? ADMIN_OVERVIEW_NOBODY_PAYING
      : ADMIN_OVERVIEW;
  }),
  operatorRoute(/^\/admin\/capacity$/, () => CAPACITY_REPORT),
  {
    method: "GET",
    pattern: /^\/metrics$/,
    handler: (_p, req, res) => {
      if (req.headers.authorization !== `Bearer ${OPERATOR_TOKEN}`) {
        json(res, 404, errorEnvelope(404, req.url ?? "/metrics"));
        return;
      }
      res.writeHead(200, { "content-type": "text/plain; version=0.0.4" });
      res.end(METRICS_SCRAPE);
    },
  },
  operatorRoute(/^\/admin\/proxy-pool$/, (req) =>
    hasCookie(req, "e2e_proxy_pool", "1") ? PROXY_POOL_ON : PROXY_POOL_OFF,
  ),
  operatorRoute(/^\/admin\/ai$/, (req) => {
    const lockedByEnv = hasCookie(req, "e2e_ai_env_locked", "1");
    const encryptionAvailable = !hasCookie(req, "e2e_ai_no_encryption", "1");
    if (lockedByEnv) {
      return {
        provider: "openai",
        apiKeySet: true,
        baseUrl: null,
        model: "gpt-4o",
        configured: true,
        lockedByEnv: true,
        encryptionAvailable,
        updatedAt: null,
      };
    }
    return { ...adminAiStateFor(req), encryptionAvailable };
  }),
  gatedRoute(
    "PUT",
    /^\/admin\/ai$/,
    async (req) => {
      if (hasCookie(req, "e2e_ai_env_locked", "1")) {
        return new Refusal(
          409,
          "AI settings are locked by environment variables.",
        );
      }
      if (hasCookie(req, "e2e_ai_no_encryption", "1")) {
        return new Refusal(
          409,
          "AI settings require STORE_CONNECT_ENCRYPTION_KEY.",
        );
      }
      const body = JSON.parse((await readBody(req)) || "{}") as {
        provider?: "openai" | "compatible";
        apiKey?: string | null;
        baseUrl?: string | null;
        model?: string | null;
      };
      const current = adminAiStateFor(req);
      const nextBaseUrl =
        body.baseUrl === undefined
          ? current.baseUrl
          : body.baseUrl?.trim() || null;
      const baseUrlChanged = nextBaseUrl !== current.baseUrl;
      const apiKeySet =
        body.apiKey === undefined
          ? baseUrlChanged
            ? false
            : current.apiKeySet
          : Boolean(body.apiKey?.trim());
      const parsedHost = nextBaseUrl ? URL.parse(nextBaseUrl)?.hostname : null;
      const nextProvider =
        parsedHost &&
        parsedHost !== "openai.com" &&
        !parsedHost.endsWith(".openai.com")
          ? "compatible"
          : "openai";
      const next: MockAiSettingsState = {
        provider: nextProvider,
        apiKeySet,
        baseUrl: nextBaseUrl,
        model:
          body.model === undefined
            ? current.model
            : body.model?.trim() || "gpt-5.6-luna",
        configured: apiKeySet,
        lockedByEnv: false,
        encryptionAvailable: true,
        updatedAt: "2026-12-20T18:00:00.000Z",
      };
      adminAiStates.set(adminAiKey(req), next);
      return next;
    },
    (req) => viewerOf(req).platformOperator,
  ),
  gatedRoute(
    "POST",
    /^\/admin\/ai\/test$/,
    (req) => {
      const state = hasCookie(req, "e2e_ai_env_locked", "1")
        ? { provider: "openai" as const, model: "gpt-4o", configured: true }
        : adminAiStateFor(req);
      if (!state.configured) {
        return {
          ok: false,
          provider: null,
          model: null,
          error: "AI is not configured.",
        };
      }
      return {
        ok: true,
        provider: state.provider,
        model: state.model,
        error: null,
      };
    },
    (req) => viewerOf(req).platformOperator,
  ),
  supportRoute(/^\/admin\/support\/conversion$/, (req, query) =>
    adminConversion(
      query.get("days") === "90" ? 90 : 30,
      !hasCookie(req, "e2e_admin_self_hosted", "1"),
      hasCookie(req, "e2e_admin_conversion_empty", "1"),
    ),
  ),
  supportRoute(/^\/admin\/support\/departures$/, (req) =>
    adminDepartureList(hasCookie(req, "e2e_admin_conversion_empty", "1")),
  ),
  supportRoute(/^\/admin\/support\/workspaces$/, () => SUPPORT_WORKSPACES),
  supportRoute(
    /^\/admin\/support\/workspaces\/([^/]+)$/,
    (_req, _query, [workspaceId]) =>
      supportWorkspaceDetail(decodeURIComponent(workspaceId)) ??
      new Refusal(404, "Workspace not found"),
  ),
  supportRoute(
    /^\/admin\/support\/workspaces\/([^/]+)\/(suspend|restore|run-daily|reconcile)$/,
    (req, _query, params) => supportAction(req, params),
    "POST",
  ),
  supportRoute(/^\/admin\/support\/users$/, (req, query) =>
    adminUserList(
      query.get("workspaceId"),
      hasCookie(req, "e2e_admin_truncated", "1"),
    ),
  ),
  supportRoute(/^\/admin\/support\/apps$/, (req, query) =>
    adminAppList(
      query.get("workspaceId"),
      hasCookie(req, "e2e_admin_truncated", "1"),
    ),
  ),
  {
    method: "POST",
    pattern: /^\/__reset\/keywords(?:\/([^/]+))?$/,
    handler: ([id], _req, res) => {
      resetKeywords(id);
      json(res, 200, { reset: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/competitors\/([^/]+)$/,
    handler: ([id], _req, res) => {
      resetCompetitors(id);
      json(res, 200, { reset: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/market-seed\/([^/]+)\/([^/]+)$/,
    handler: ([id, country], _req, res) => {
      const dataset = DATASETS[id];
      if (dataset) {
        const prefix = seededKeywordId(id, country, "");
        dataset.keywords = dataset.keywords.filter(
          (row) => !row.keywordId.startsWith(prefix),
        );
      }
      json(res, 200, { reset: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/keyword-annotations\/([^/]+)$/,
    handler: ([id], _req, res) => {
      annotations.delete(id);
      json(res, 200, { reset: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/actions$/,
    handler: (_p, _req, res) => {
      resetActions();
      json(res, 200, { reset: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/__budget-holds\/([^/]+)\/release$/,
    handler: ([token], _req, res) => {
      budgetHold(token).resolve();
      json(res, 200, { released: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/__activity-holds\/([^/]+)\/release$/,
    handler: ([token], _req, res) => {
      activityHold(token).resolve();
      json(res, 200, { released: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/__insights-holds\/([^/]+)\/release$/,
    handler: ([token], _req, res) => {
      insightsHold(token).resolve();
      json(res, 200, { released: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/auth\/(register|verify)$/,
    handler: ([entry], req, res) =>
      withBody<unknown>(req, res, () =>
        json(res, entry === "register" ? 201 : 200, viewerOf(req), {
          "set-cookie": `${SESSION_COOKIE}=e2e; Path=/`,
        }),
      ),
  },
  {
    method: "POST",
    pattern: /^\/auth\/logout$/,
    handler: (_p, _req, res) => {
      res.writeHead(204, {
        "set-cookie": `${SESSION_COOKIE}=; Path=/; Max-Age=0`,
      });
      res.end();
    },
  },
  {
    method: "POST",
    pattern: /^\/mcp$/,
    handler: (_p, req, res) => {
      if (!req.headers.authorization) {
        json(res, 401, errorEnvelope(401, req.url ?? "/mcp"), {
          "www-authenticate": 'Bearer realm="asobeast"',
        });
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(": open\n\n");
      setTimeout(() => {
        res.end(
          'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"tools":[]}}\n\n',
        );
      }, MCP_STREAM_MS);
    },
  },
  {
    method: "GET",
    pattern: /^\/mcp$/,
    handler: (_p, _req, res) =>
      json(
        res,
        405,
        {
          jsonrpc: "2.0",
          error: { code: -32000, message: "Method not allowed." },
          id: null,
        },
        { allow: "POST" },
      ),
  },
  {
    method: "GET",
    pattern: /^\/health$/,
    handler: async (_p, req, res) => {
      const outage = cookieValue(req, HEALTH_COOKIE);
      if (outage === "refused") {
        req.socket.destroy();
        return;
      }
      if (outage === "silent") {
        await delay(PROXY_DEADLINE_OVERRUN_MS);
        return;
      }
      if (outage === "database") {
        return json(res, 503, databaseDownAnswer("/health"), {
          "retry-after": String(DATABASE_DOWN_RETRY_SECONDS),
        });
      }
      json(res, 200, HEALTH);
    },
  },
  {
    method: "GET",
    pattern: /^\/jobs\/run-status$/,
    handler: (_p, req, res) => json(res, 200, runStatusFor(req)),
  },
  {
    method: "GET",
    pattern: /^\/jobs\/daily-runs$/,
    handler: (_p, req, res) =>
      json(
        res,
        200,
        hasCookie(req, DAILY_RUNS_COOKIE)
          ? dailyRunsOf(
              new URL(req.url ?? "/", "http://localhost").searchParams,
            )
          : { days: [] },
      ),
  },
  {
    method: "GET",
    pattern: /^\/jobs\/store-health$/,
    handler: (_p, req, res) => json(res, 200, storeHealthFor(req)),
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/run-status$/,
    handler: (params, req, res) => json(res, 200, appRunFor(params[0], req)),
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/first-run$/,
    handler: async (params, req, res) => {
      await delayFromCookie(req, FIRST_RUN_LATENCY_COOKIE);
      if (hasCookie(req, FIRST_RUN_FAIL_COOKIE, "1")) {
        return json(res, 500, errorEnvelope(500, req.url ?? "/"));
      }
      json(res, 200, firstRunFor(params[0], req));
    },
  },
  {
    method: "GET",
    pattern: /^\/auth\/status$/,
    handler: (_p, req, res) => {
      const setupRequired = hasCookie(req, "e2e_setup_required", "1");
      const authenticated = signedIn(req);
      const billing = hasCookie(req, BILLING_COOKIE, "1");
      json(res, 200, {
        billing,
        confirmsEmail: billing && !hasCookie(req, "e2e_smtp_off", "1"),
        registrationOpen: setupRequired,
        setupRequired,
        authenticated,
      } satisfies AuthStatus);
    },
  },
  {
    method: "GET",
    pattern: /^\/auth\/me$/,
    handler: async (_p, req, res) => {
      if (hasCookie(req, ACCOUNT_DOWN_COOKIE, "1")) {
        return json(res, 503, errorEnvelope(503, req.url ?? "/auth/me"));
      }
      await delayFromCookie(req, AUTH_ME_LATENCY_COOKIE);
      countLoggedRequest("auth-me", req);
      if (!signedIn(req)) {
        return json(res, 401, errorEnvelope(401, req.url ?? "/auth/me"));
      }
      json(res, 200, viewerOf(req));
    },
  },
  {
    method: "PATCH",
    pattern: /^\/auth\/me\/preferences$/,
    handler: (_p, req, res) => {
      const path = "/auth/me/preferences";
      if (!signedIn(req)) return json(res, 401, errorEnvelope(401, path));
      if (hasCookie(req, TIME_PREFERENCE_FAIL_COOKIE, "1")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      withBody<unknown>(req, res, (body) => {
        const current = storedTimeOf(cookieValue(req, TIME_PREFERENCE_COOKIE));
        const update = updatedTimePreference(current, body);
        if ("refusal" in update) {
          return json(res, 400, errorEnvelope(400, path, update.refusal));
        }
        json(
          res,
          200,
          { ...viewerOf(req), ...update.stored },
          { "set-cookie": update.cookie },
        );
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/auth\/password\/forgot$/,
    handler: (_p, _req, res) => {
      res.writeHead(204).end();
    },
  },
  {
    method: "POST",
    pattern: /^\/auth\/password\/reset$/,
    handler: (_p, _req, res) => {
      res.writeHead(204).end();
    },
  },
  {
    method: "GET",
    pattern: /^\/billing\/catalog$/,
    handler: (_p, req, res) => {
      if (!signedIn(req)) {
        return json(
          res,
          401,
          errorEnvelope(401, req.url ?? "/billing/catalog"),
        );
      }
      json(res, 200, { enabled: false, prices: [] });
    },
  },
  {
    method: "GET",
    pattern: /^\/workspace\/team$/,
    handler: (_p, req, res) => {
      if (!hasCookie(req, SESSION_COOKIE)) {
        return json(res, 401, errorEnvelope(401, req.url ?? "/workspace/team"));
      }
      json(
        res,
        200,
        hasCookie(req, SOLO_TEAM_COOKIE, "solo") ? SOLO_TEAM : TEAM,
      );
    },
  },
  {
    method: "GET",
    pattern: /^\/auth\/tokens$/,
    handler: (_p, req, res) =>
      json(
        res,
        200,
        hasCookie(req, API_TOKENS_COOKIE, "many") ? API_TOKENS : [],
      ),
  },
  {
    method: "DELETE",
    pattern: /^\/(auth\/tokens|workspace\/members)\/[^/]+$/,
    handler: (_p, _req, res) => {
      res.writeHead(204);
      res.end();
    },
  },
  {
    method: "POST",
    pattern: /^\/auth\/password$/,
    handler: (_p, req, res) =>
      withBody<unknown>(req, res, () => json(res, 200, viewerOf(req))),
  },
  {
    method: "GET",
    pattern: /^\/store-connections$/,
    handler: (_p, req, res) =>
      json(
        res,
        200,
        withReviewAccess(
          withReplyAccess(
            storeConnectionState(
              cookieValue(req, STORE_CONNECTION_COOKIE),
              hasCookie(req, STORE_CONNECT_OFF_COOKIE, "1"),
              cookieValue(req, PLAY_CONNECTION_COOKIE),
              hasCookie(req, GOOGLE_SIGN_IN_COOKIE, "1"),
            ),
            cookieValue(req, REPLY_ACCESS_COOKIE),
          ),
          cookieValue(req, REVIEW_ACCESS_COOKIE),
        ),
      ),
  },
  {
    method: "PUT",
    pattern: /^\/store-connections\/GOOGLE_PLAY$/,
    handler: (_p, req, res) =>
      withBody<{ bucket?: string; serviceAccountJson?: string }>(
        req,
        res,
        (body) => {
          const path = req.url ?? "/store-connections/GOOGLE_PLAY";
          if (!body.serviceAccountJson?.includes("private_key")) {
            return json(
              res,
              400,
              errorEnvelope(
                400,
                path,
                "The service account key has no private_key. Choose the JSON key file Google Cloud downloaded.",
              ),
            );
          }
          if (body.bucket !== PLAY_BUCKET) {
            return json(
              res,
              422,
              errorEnvelope(
                422,
                path,
                `Google Cloud Storage has no bucket ${body.bucket ?? ""}. Copy the Cloud Storage URI from Download reports in Play Console: the bucket id is the part after gs:// that starts with pubsite_prod.`,
              ),
            );
          }
          json(res, 200, PLAY_CONNECTION_ACTIVE, {
            "set-cookie": playConnectionCookie("active"),
          });
        },
      ),
  },
  {
    method: "POST",
    pattern: /^\/store-connections\/GOOGLE_PLAY\/sign-in$/,
    handler: (_p, _req, res) =>
      json(res, 200, {
        url: `/integrations/google-play?${new URLSearchParams({
          code: "4/e2e-code",
          state: PLAY_SIGN_IN_STATE,
        }).toString()}`,
      }),
  },
  {
    method: "POST",
    pattern: /^\/store-connections\/GOOGLE_PLAY\/sign-in\/complete$/,
    handler: (_p, req, res) =>
      withBody<{ code?: string; state?: string }>(req, res, (body) => {
        if (body.state !== PLAY_SIGN_IN_STATE) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              "/store-connections/GOOGLE_PLAY/sign-in/complete",
              PLAY_SIGN_IN_EXPIRED,
            ),
          );
        }
        json(res, 200, PLAY_CONNECTION_GOOGLE, {
          "set-cookie": playConnectionCookie("google"),
        });
      }),
  },
  {
    method: "DELETE",
    pattern: /^\/store-connections\/GOOGLE_PLAY$/,
    handler: (_p, _req, res) => {
      res.writeHead(204, { "set-cookie": playConnectionCookie(null) });
      res.end();
    },
  },
  {
    method: "PUT",
    pattern: /^\/store-connections\/APP_STORE$/,
    handler: (_p, req, res) =>
      withBody<{ privateKey?: string }>(req, res, (body) => {
        if (!body.privateKey?.includes("BEGIN PRIVATE KEY")) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              req.url ?? "/store-connections/APP_STORE",
              "The private key is not a PEM encoded PKCS8 key. Paste the whole contents of the .p8 file.",
            ),
          );
        }
        json(res, 200, STORE_CONNECTION_ACTIVE, {
          "set-cookie": storeConnectionCookie("active"),
        });
      }),
  },
  {
    method: "POST",
    pattern: /^\/store-connections\/APP_STORE\/verify$/,
    handler: (_p, req, res) => {
      const current = storeConnectionOf(
        cookieValue(req, STORE_CONNECTION_COOKIE),
      );
      if (!current) {
        return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      }
      json(res, 200, STORE_CONNECTION_ACTIVE, {
        "set-cookie": storeConnectionCookie("active"),
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/store-connections\/APP_STORE\/sync$/,
    handler: (_p, req, res) => {
      const current = storeConnectionOf(
        cookieValue(req, STORE_CONNECTION_COOKIE),
      );
      if (!current) {
        return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      }
      if (current.status === "rejected") {
        return json(res, 409, errorEnvelope(409, req.url ?? "/"));
      }
      json(res, 202, { outcome: "queued" });
    },
  },
  {
    method: "DELETE",
    pattern: /^\/store-connections\/APP_STORE$/,
    handler: (_p, _req, res) => {
      res.writeHead(204, { "set-cookie": storeConnectionCookie(null) });
      res.end();
    },
  },
  {
    method: "GET",
    pattern: /^\/account\/deletion$/,
    handler: (_p, req, res) => json(res, 200, deletionStatusFor(req)),
  },
  {
    method: "POST",
    pattern: /^\/account\/deletion$/,
    handler: (_p, req, res) =>
      withBody<{ confirm?: string; reason?: unknown }>(req, res, (body) => {
        const reasonRefused =
          body.reason !== undefined &&
          !DELETION_REASONS.some((reason) => reason === body.reason);
        if (body.confirm !== DELETION_CONFIRMATION || reasonRefused) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              req.url ?? "/account/deletion",
              reasonRefused
                ? `reason must be one of the following values: ${DELETION_REASONS.join(", ")}`
                : `confirm must be equal to ${DELETION_CONFIRMATION}`,
            ),
          );
        }
        const requestedAt = new Date().toISOString();
        json(res, 201, scheduledDeletion(requestedAt), {
          "set-cookie": `${DELETION_COOKIE}=${requestedAt}; Path=/`,
        });
      }),
  },
  {
    method: "DELETE",
    pattern: /^\/account\/deletion$/,
    handler: (_p, _req, res) =>
      json(res, 200, UNSCHEDULED_DELETION, {
        "set-cookie": `${DELETION_COOKIE}=; Path=/; Max-Age=0`,
      }),
  },
  {
    method: "GET",
    pattern: /^\/auth\/plan$/,
    handler: (_p, req, res) => {
      if (!signedIn(req)) {
        return json(res, 401, errorEnvelope(401, req.url ?? "/auth/plan"));
      }
      json(res, 200, accountPlanFor(req));
    },
  },
  {
    method: "GET",
    pattern: /^\/apps$/,
    handler: (_p, req, res) =>
      json(res, 200, reviewQueueIn(req)?.apps.map(({ item }) => item) ?? apps),
  },
  {
    method: "GET",
    pattern: /^\/app-folders$/,
    handler: (_p, req, res) =>
      json(
        res,
        200,
        reviewQueueIn(req)?.folders ??
          appFolders.map((f) => ({
            ...f,
            appCount: apps.filter((a) => a.folderId === f.id).length,
          })),
      ),
  },
  {
    method: "POST",
    pattern: /^\/app-folders$/,
    handler: (_p, req, res) =>
      withBody<CreateAppFolderRequest>(req, res, (body) => {
        const name = body.name?.trim();
        if (!name || name.length > 100) {
          return json(
            res,
            400,
            errorEnvelope(400, req.url ?? "/", "Invalid folder name"),
          );
        }
        if (appFolders.some((f) => f.name === name)) {
          return json(
            res,
            409,
            errorEnvelope(409, req.url ?? "/", "Folder name already exists"),
          );
        }
        const folder: AppFolder = {
          id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name,
          createdAt: new Date().toISOString(),
          appCount: 0,
        };
        appFolders.push(folder);
        json(res, 201, folder);
      }),
  },
  {
    method: "PATCH",
    pattern: /^\/app-folders\/([^/]+)$/,
    handler: ([id], req, res) =>
      withBody<UpdateAppFolderRequest>(req, res, (body) => {
        const folder = appFolders.find((f) => f.id === id);
        if (!folder) {
          return json(
            res,
            404,
            errorEnvelope(404, req.url ?? "/", "Folder not found"),
          );
        }
        const name = body.name?.trim();
        if (!name || name.length > 100) {
          return json(
            res,
            400,
            errorEnvelope(400, req.url ?? "/", "Invalid folder name"),
          );
        }
        if (appFolders.some((f) => f.id !== id && f.name === name)) {
          return json(
            res,
            409,
            errorEnvelope(409, req.url ?? "/", "Folder name already exists"),
          );
        }
        folder.name = name;
        json(res, 200, {
          ...folder,
          appCount: apps.filter((a) => a.folderId === folder.id).length,
        });
      }),
  },
  {
    method: "DELETE",
    pattern: /^\/app-folders\/([^/]+)$/,
    handler: ([id], req, res) => {
      const index = appFolders.findIndex((f) => f.id === id);
      if (index === -1) {
        return json(
          res,
          404,
          errorEnvelope(404, req.url ?? "/", "Folder not found"),
        );
      }
      appFolders.splice(index, 1);
      for (const app of apps) {
        if (app.folderId === id) app.folderId = null;
      }
      for (const app of portfolioApps) {
        if (app.folderId === id) app.folderId = null;
      }
      for (const dataset of Object.values(DATASETS)) {
        if (dataset.detail.folderId === id) dataset.detail.folderId = null;
      }
      res.writeHead(204).end();
    },
  },
  {
    method: "PUT",
    pattern: /^\/apps\/([^/]+)\/folder$/,
    handler: ([id], req, res) =>
      withBody<AssignAppFolderRequest>(req, res, (body) => {
        const dataset = DATASETS[id];
        if (!dataset) {
          return json(
            res,
            404,
            errorEnvelope(404, req.url ?? "/", "App not found"),
          );
        }
        if (dataset.detail.isCompetitor) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              req.url ?? "/",
              "Competitors cannot be assigned to folders",
            ),
          );
        }
        const folderId = body.folderId ?? null;
        if (folderId !== null && !appFolders.some((f) => f.id === folderId)) {
          return json(
            res,
            404,
            errorEnvelope(404, req.url ?? "/", "Folder not found"),
          );
        }
        dataset.detail.folderId = folderId;
        for (const app of apps) {
          if (app.id === id) app.folderId = folderId;
        }
        for (const app of portfolioApps) {
          if (app.id === id) app.folderId = folderId;
        }
        json(res, 200, dataset.detail);
      }),
  },
  {
    method: "GET",
    pattern: /^\/__reset\/app-folders$/,
    handler: (_p, _req, res) => {
      resetAppFolders();
      json(res, 200, { reset: true });
    },
  },
  {
    method: "GET",
    pattern: /^\/store\/search$/,
    handler: (_p, req, res) => {
      const path = req.url ?? "/";
      const query = new URL(path, "http://localhost").searchParams;
      const store = query.get("store");
      const country = query.get("country");
      const q = query.get("q")?.trim().toLowerCase();
      if (
        (store !== "APP_STORE" && store !== "GOOGLE_PLAY") ||
        !country ||
        !q
      ) {
        return json(res, 400, errorEnvelope(400, path));
      }
      if (countMaxLengthChars(q) > STORE_SEARCH_QUERY_MAX_LENGTH) {
        return json(
          res,
          400,
          errorEnvelope(
            400,
            path,
            `q must be shorter than or equal to ${STORE_SEARCH_QUERY_MAX_LENGTH} characters`,
          ),
        );
      }
      if (hasCookie(req, "e2e_store_search_spent", "1")) {
        return json(res, 429, storeLookupRefusedEnvelope(path), {
          "retry-after": String(RATE_LIMIT_RESET_SECONDS),
        });
      }
      if (hasCookie(req, "e2e_store_search_fail", "1")) {
        return json(res, 502, errorEnvelope(502, path));
      }
      const limit = Number(query.get("limit") ?? 10);
      json(
        res,
        200,
        STORE_SEARCH[store]
          .filter((result) => result.title.toLowerCase().includes(q))
          .slice(0, limit),
      );
    },
  },
  answeringLate(
    {
      method: "GET",
      pattern: /^\/portfolio$/,
      handler: (_p, req, res) => {
        const path = req.url ?? "/portfolio";
        if (hasCookie(req, "portfolio_rate_limited", "1")) {
          return json(res, 429, rateLimitedEnvelope(path), {
            "retry-after": String(RATE_LIMIT_RESET_SECONDS),
          });
        }
        const empty = hasCookie(req, "portfolio_empty", "1");
        const listed = hasCookie(req, "portfolio_many", "1")
          ? [...portfolioApps, ...MANY_PORTFOLIO_APPS]
          : portfolioApps;
        json(res, 200, {
          ...PORTFOLIO,
          apps: empty
            ? []
            : listed.map((app) => withDelisted(req, withSetup(req, app))),
          groups: empty ? [] : PORTFOLIO.groups,
          visibility: empty ? EMPTY_PORTFOLIO_VISIBILITY : PORTFOLIO.visibility,
          totals: {
            ...PORTFOLIO.totals,
            apps: empty ? 0 : listed.length,
          },
        } satisfies PortfolioSummary);
      },
    },
    (req) => Number(cookieValue(req, SLOW_PORTFOLIO_COOKIE) ?? 0),
  ),
  {
    method: "GET",
    pattern: /^\/portfolio\/history$/,
    handler: (_p, req, res) => {
      const path = req.url ?? "/portfolio/history";
      const requested = Number(
        new URL(path, "http://localhost").searchParams.get("days") ??
          DEFAULT_PORTFOLIO_HISTORY_DAYS,
      );
      const days = PORTFOLIO_HISTORY_DAYS.find((each) => each === requested);
      if (days === undefined) {
        return json(res, 400, errorEnvelope(400, path));
      }
      const query = new URL(path, "http://localhost").searchParams;
      const store = STORES.find((each) => each === query.get("store"));
      if (query.has("store") && store === undefined) {
        return json(res, 400, errorEnvelope(400, path));
      }
      const listed = hasCookie(req, "portfolio_many", "1")
        ? [...portfolioApps, ...MANY_PORTFOLIO_APPS]
        : portfolioApps;
      const history = withoutMissedPortfolioDay(
        portfolioHistoryFor(
          days,
          hasCookie(req, "portfolio_empty", "1") ? [] : listed,
          insightsFor(req),
          { appId: query.get("appId") ?? undefined, store },
        ),
        hasCookie(req, DAILY_RUNS_COOKIE),
      );
      const token = cookieValue(req, INSIGHTS_HOLD_COOKIE);
      if (!token) return json(res, 200, history);
      void insightsHold(token).promise.then(() => json(res, 200, history));
    },
  },
  {
    method: "GET",
    pattern: /^\/portfolio\/insights$/,
    handler: (_p, req, res) => {
      const insights = insightsFor(req);
      const token = cookieValue(req, INSIGHTS_HOLD_COOKIE);
      if (!token) return json(res, 200, insights);
      void insightsHold(token).promise.then(() => json(res, 200, insights));
    },
  },
  {
    method: "GET",
    pattern: /^\/changes\/recent$/,
    handler: (_p, req, res) =>
      json(
        res,
        200,
        hasCookie(req, "recent_changes_varied", "1")
          ? VARIED_RECENT_CHANGES
          : RECENT_CHANGES,
      ),
  },
  {
    method: "GET",
    pattern: /^\/webhooks$/,
    handler: (_p, req, res) =>
      json(
        res,
        200,
        hasCookie(req, "e2e-empty-alerts", "1")
          ? []
          : hasCookie(req, WEBHOOK_PAIR_COOKIE, "1")
            ? WEBHOOK_PAIR
            : webhooks,
      ),
  },
  {
    method: "POST",
    pattern: /^\/webhooks$/,
    handler: (_p, req, res) => {
      withBody<WebhookCreateRequest>(req, res, (body) => {
        if (refusesRatingDropTenths(body.ratingDropTenths)) {
          return json(res, 400, ratingDropTenthsEnvelope(req.url ?? "/"));
        }
        if (refusesThreshold(body.rankDropThreshold)) {
          return json(res, 400, thresholdEnvelope(req.url ?? "/"));
        }
        const webhook: WebhookItem = {
          id: `hook-${webhooks.length + 1}`,
          url: body.url,
          events: body.events,
          reviewScores: normalizeReviewScores(body.reviewScores ?? []),
          active: true,
          hasSecret: Boolean(body.secret),
          createdAt: new Date().toISOString(),
          channel: webhookChannelOf(body.url),
          confirmDrops: body.confirmDrops === true,
          ratingDropTenths: body.ratingDropTenths ?? RATING_DROP_DEFAULT_TENTHS,
          rankDropThreshold: body.rankDropThreshold ?? null,
        };
        webhooks.unshift(webhook);
        json(res, 201, webhook);
      });
    },
  },
  {
    method: "PATCH",
    pattern: /^\/webhooks\/([^/]+)$/,
    handler: (params, req, res) => {
      withBody<WebhookUpdateRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const webhook = webhooks.find((row) => row.id === params[0]);
        if (!webhook) return json(res, 404, errorEnvelope(404, path));
        if (refusesEvents(body.events)) {
          return json(
            res,
            400,
            errorEnvelope(400, path, "events should not be empty"),
          );
        }
        if (refusesRatingDropTenths(body.ratingDropTenths)) {
          return json(res, 400, ratingDropTenthsEnvelope(path));
        }
        if (refusesThreshold(body.rankDropThreshold)) {
          return json(res, 400, thresholdEnvelope(path));
        }
        if (body.url !== undefined) {
          webhook.url = body.url;
          webhook.channel = webhookChannelOf(body.url);
        }
        if (body.events !== undefined) webhook.events = body.events;
        if (body.reviewScores !== undefined) {
          webhook.reviewScores = normalizeReviewScores(body.reviewScores);
        }
        if (body.active !== undefined) webhook.active = body.active;
        if (body.secret !== undefined) webhook.hasSecret = body.secret !== "";
        if (body.confirmDrops !== undefined) {
          webhook.confirmDrops = body.confirmDrops;
        }
        if (body.ratingDropTenths !== undefined) {
          webhook.ratingDropTenths = body.ratingDropTenths;
        }
        if (body.rankDropThreshold !== undefined) {
          webhook.rankDropThreshold = body.rankDropThreshold;
        }
        json(res, 200, webhook);
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/alerts\/config$/,
    handler: (_p, req, res) => json(res, 200, alertsConfigOf(req)),
  },
  {
    method: "GET",
    pattern: /^\/alerts\/delivery$/,
    handler: (_p, req, res) => {
      const instant = hasCookie(req, "delivery_status", "instant");
      json(
        res,
        200,
        instant
          ? {
              mode: "instant",
              pipelineCron: "15 2 * * *",
              trigger: "daily_pipeline_completion",
              lastFlushAt: null,
              pending: 0,
              claimed: 2,
            }
          : {
              mode: "batched",
              pipelineCron: "0 3 * * *",
              trigger: "daily_pipeline_completion",
              lastFlushAt: "2026-07-22T07:00:00.000Z",
              pending: 3,
              claimed: 1,
            },
      );
    },
  },
  {
    method: "POST",
    pattern: /^\/alerts\/flush$/,
    handler: (_p, _q, res) =>
      json(res, 200, { flushed: 7, channels: 2, notifications: 4 }),
  },
  {
    method: "GET",
    pattern: /^\/email-alerts$/,
    handler: (_p, req, res) =>
      json(
        res,
        200,
        hasCookie(req, "e2e-empty-alerts", "1")
          ? []
          : hasCookie(req, ESSENTIAL_ALERT_COOKIE, "1")
            ? [ESSENTIAL_ALERT]
            : hasCookie(req, "e2e-unsubscribed-alert", "1")
              ? [UNSUBSCRIBED_ALERT, ...emailAlerts]
              : hasCookie(req, AWAITING_ALERT_COOKIE, "1")
                ? [AWAITING_ALERT]
                : hasCookie(req, LONG_ALERT_COOKIE, "1")
                  ? [LONG_ALERT, ...emailAlerts]
                  : emailAlerts,
      ),
  },
  {
    method: "POST",
    pattern: /^\/email-alerts$/,
    handler: (_p, req, res) => {
      withBody<EmailAlertCreateRequest>(req, res, (body) => {
        if (refusesRatingDropTenths(body.ratingDropTenths)) {
          return json(res, 400, ratingDropTenthsEnvelope(req.url ?? "/"));
        }
        if (refusesThreshold(body.rankDropThreshold)) {
          return json(res, 400, thresholdEnvelope(req.url ?? "/"));
        }
        const trusted = body.email === TRUSTED_RECIPIENT;
        const alert: EmailAlertItem = {
          id: `email-${emailAlerts.length + 1}`,
          email: body.email,
          events: body.events,
          reviewScores: normalizeReviewScores(body.reviewScores ?? []),
          active: true,
          confirmed: trusted,
          createdAt: new Date().toISOString(),
          confirmDrops: body.confirmDrops === true,
          ratingDropTenths: body.ratingDropTenths ?? RATING_DROP_DEFAULT_TENTHS,
          rankDropThreshold: body.rankDropThreshold ?? null,
        };
        emailAlerts.unshift(alert);
        json(
          res,
          201,
          trusted
            ? alert
            : {
                ...alert,
                confirmationSent: !body.email.startsWith(
                  UNSENT_RECIPIENT_PREFIX,
                ),
              },
        );
      });
    },
  },
  {
    method: "PATCH",
    pattern: /^\/email-alerts\/([^/]+)$/,
    handler: (params, req, res) => {
      withBody<EmailAlertUpdateRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const alert = emailAlerts.find((row) => row.id === params[0]);
        if (!alert) return json(res, 404, errorEnvelope(404, path));
        if (refusesEvents(body.events)) {
          return json(
            res,
            400,
            errorEnvelope(400, path, "events should not be empty"),
          );
        }
        if (refusesRatingDropTenths(body.ratingDropTenths)) {
          return json(res, 400, ratingDropTenthsEnvelope(path));
        }
        if (refusesThreshold(body.rankDropThreshold)) {
          return json(res, 400, thresholdEnvelope(path));
        }
        if (body.email !== undefined) alert.email = body.email;
        if (body.events !== undefined) alert.events = body.events;
        if (body.reviewScores !== undefined) {
          alert.reviewScores = normalizeReviewScores(body.reviewScores);
        }
        if (body.active !== undefined) alert.active = body.active;
        if (body.confirmDrops !== undefined) {
          alert.confirmDrops = body.confirmDrops;
        }
        if (body.ratingDropTenths !== undefined) {
          alert.ratingDropTenths = body.ratingDropTenths;
        }
        if (body.rankDropThreshold !== undefined) {
          alert.rankDropThreshold = body.rankDropThreshold;
        }
        json(res, 200, alert);
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/alerts\/events$/,
    handler: async (_p, req, res) => {
      const path = req.url ?? "/";
      const state = cookieValue(req, ALERT_EVENTS_COOKIE);
      if (state === "error") return json(res, 500, errorEnvelope(500, path));
      if (state === "slow") await delay(ALERT_EVENTS_SLOW_MS);
      if (state === "empty") {
        return json(res, 200, { events: [], nextCursor: null });
      }
      if (state === ALERT_EVENTS_ZONES) {
        return json(res, 200, {
          events: zoneAlertEvents(Date.now()),
          nextCursor: null,
        });
      }
      if (state === ALERT_EVENTS_UNREADABLE) {
        return json(res, 200, {
          events: unreadableAlertEvents(Date.now()),
          nextCursor: null,
        });
      }
      const answer = filterAlertEvents(
        ALERT_EVENT_ITEMS,
        new URL(path, "http://localhost").searchParams,
      );
      if (answer.status !== 200) {
        return json(
          res,
          answer.status,
          errorEnvelope(answer.status, path, answer.message),
        );
      }
      json(res, 200, answer.body);
    },
  },
  {
    method: "GET",
    pattern: /^\/alerts\/deliveries$/,
    handler: (_p, req, res) => {
      const query = new URL(req.url ?? "/", "http://localhost").searchParams;
      json(res, 200, query.get("emailAlertId") ? EMAIL_DELIVERIES : []);
    },
  },
  {
    method: "POST",
    pattern: /^\/keywords\/([^/]+)\/score$/,
    handler: (_p, _q, res) => json(res, 202, { enqueued: 1 }),
  },
  {
    method: "GET",
    pattern: /^\/keywords\/([^/]+)\/serp$/,
    handler: ([keywordId], req, res) => {
      const history =
        keywordId === NO_APPS_KEYWORD_ID &&
        hasCookie(req, STALE_CAPTURE_COOKIE, "1")
          ? SERP_STALE_HISTORY
          : SERP_HISTORY;
      const days = history[keywordId];
      if (days) {
        const date = new URL(req.url ?? "/", "http://mock").searchParams.get(
          "date",
        );
        return json(
          res,
          200,
          withTrackedCompetitors(keywordId, serpOnDay(days, date)),
        );
      }
      const snapshot = SERP_SNAPSHOTS[keywordId];
      if (!snapshot) {
        return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      }
      json(res, 200, snapshot);
    },
  },
  {
    method: "GET",
    pattern: /^\/jobs\/budget$/,
    handler: (_p, req, res) => {
      const budget =
        BUDGETS_BY_QUOTA.get(cookieValue(req, BUDGET_QUOTA_COOKIE)) ??
        (hasCookie(req, BUDGET_HOT_COOKIE, "1") ? HOT_BUDGET : BUDGET);
      const token = cookieValue(req, BUDGET_HOLD_COOKIE);
      if (!token) {
        json(res, 200, budget);
        return;
      }
      void budgetHold(token).promise.then(() => json(res, 200, budget));
    },
  },
  {
    method: "POST",
    pattern: /^\/apps$/,
    handler: (_p, req, res) => {
      if (!apps.some((app) => app.id === IMPORTED_APP.id)) {
        apps.push(IMPORTED_APP);
        portfolioApps.push(IMPORTED_PORTFOLIO_APP);
      }
      const setups = setupSession(req);
      if (!setups.has(IMPORTED_APP.id)) {
        setups.set(
          IMPORTED_APP.id,
          patchSetup(setupOf(req, IMPORTED_APP), { status: "in_progress" }),
        );
      }
      json(res, 201, IMPORTED_APP_DETAIL);
    },
  },
  appRoute(/^\/apps\/([^/]+)$/, (dataset, query, req) =>
    delistedDetail(
      req,
      isPolishListingOf(dataset, query) ? APP_1_PL_DETAIL : dataset.detail,
    ),
  ),
  {
    method: "GET",
    pattern: /^\/workspace\/checklist$/,
    handler: (_p, req, res) => {
      if (hasCookie(req, CHECKLIST_READ_FAIL_COOKIE, "1")) {
        return json(res, 500, errorEnvelope(500, req.url ?? "/"));
      }
      json(res, 200, workspaceChecklistAnswer(req));
    },
  },
  {
    method: "PATCH",
    pattern: /^\/workspace\/checklist$/,
    handler: (_p, req, res) => {
      const path = req.url ?? "/";
      withBody<WorkspaceChecklistUpdateRequest>(req, res, (patch) => {
        if (refusesChecklistPatch(patch)) {
          return json(res, 400, errorEnvelope(400, path));
        }
        if (hasCookie(req, CHECKLIST_FAIL_COOKIE, "1")) {
          return json(res, 500, errorEnvelope(500, path));
        }
        const scenario = cookieValue(req, CHECKLIST_COOKIE);
        if (!isChecklistScenario(scenario)) {
          return json(res, 200, checklistOf("partial", HIDDEN_BY_DEFAULT));
        }
        const next = patchChecklistPreferences(
          checklistPreferencesOf(req),
          patch,
        );
        checklistSessions.set(checklistSessionOf(req), next);
        json(res, 200, checklistOf(scenario, next));
      });
    },
  },
  appRoute(/^\/apps\/([^/]+)\/setup$/, (dataset, _query, req) =>
    setupOf(req, dataset.detail),
  ),
  {
    method: "PATCH",
    pattern: /^\/apps\/([^/]+)\/setup$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      withBody<AppSetupUpdateRequest>(req, res, (patch) => {
        if (hasCookie(req, "e2e_setup_fail", "1")) {
          return json(res, 500, errorEnvelope(500, path));
        }
        const next = patchSetup(setupOf(req, dataset.detail), patch);
        setupSession(req).set(id, next);
        json(res, 200, next);
      });
    },
  },
  appRoute(/^\/apps\/([^/]+)\/market-suggestions$/, (dataset) =>
    marketSuggestionsOf(dataset),
  ),
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/market-seed$/,
    handler: ([id], req, res) => {
      withBody<MarketSeedRequest>(req, res, ({ country }) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        if (!dataset) return json(res, 404, errorEnvelope(404, path));
        if (hasCookie(req, "e2e_seed_refused", "1")) {
          return json(res, 429, errorEnvelope(429, path, SEED_REFUSED_MESSAGE));
        }
        json(res, 200, seedMockMarket(dataset, country, req));
      });
    },
  },
  appRoute(/^\/apps\/([^/]+)\/listing-markets$/, (dataset, _query, req) =>
    dataset.detail.id === "app-1"
      ? listingMarketsOf(req).map((market) => ({
          ...market,
          tracked:
            market.home || !hasCookie(req, STALE_MARKET_COOKIE, market.country),
        }))
      : [
          {
            country: dataset.detail.country,
            home: true,
            capturedAt: dataset.detail.latestSnapshot?.capturedAt ?? null,
            tracked: true,
            ...(dataset.detail.defaultLocalization
              ? { localizations: [dataset.detail.defaultLocalization] }
              : {}),
          },
        ],
  ),
  {
    method: "DELETE",
    pattern: /^\/apps\/([^/]+)$/,
    handler: ([id], req, res) => {
      if (!DATASETS[id]) {
        return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      }
      res.writeHead(204).end();
    },
  },
  appRoute(/^\/apps\/([^/]+)\/funnel$/, (dataset, query) =>
    funnelFor(dataset.detail.id, query.get("country")),
  ),
  appRoute(/^\/apps\/([^/]+)\/funnel\/spikes$/, (dataset, query) =>
    funnelSpikesFor(dataset.detail.id, query.get("country")),
  ),
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/keyword-discoveries$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      if (id === ERROR_ID || hasCookie(req, "e2e-fail-app", "1")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      if (dataset.detail.isCompetitor) {
        return json(
          res,
          400,
          errorEnvelope(400, path, DISCOVERY_COMPETITOR_REFUSAL),
        );
      }
      const discoveries = discoveriesFor(
        id,
        dataset.detail.store,
        new URL(path, "http://localhost").searchParams.get("country"),
        {
          pending: hasCookie(req, DISCOVERY_PENDING_COOKIE, "1"),
          none: hasCookie(req, DISCOVERY_NONE_COOKIE, "1"),
          unfit: hasCookie(req, DISCOVERY_UNFIT_COOKIE, "1"),
        },
      );
      json(
        res,
        200,
        id === "app-1" && hasNoApps(req)
          ? withNoAppsDiscovery(discoveries)
          : discoveries,
      );
    },
  },
  discoveryWrite(
    "POST",
    /^\/apps\/([^/]+)\/keyword-discoveries\/track$/,
    (id, req, res, body: KeywordDiscoveryTrackRequest) =>
      json(
        res,
        200,
        trackDiscoveries(id, body, hasCookie(req, DISCOVERY_UNFIT_COOKIE, "1")),
      ),
  ),
  discoveryWrite(
    "POST",
    /^\/apps\/([^/]+)\/keyword-discoveries\/dismiss$/,
    (id, _req, res, body: KeywordDiscoveryDismissRequest) =>
      json(res, 200, dismissDiscoveries(id, body.keywordIds)),
  ),
  discoveryWrite(
    "POST",
    /^\/apps\/([^/]+)\/keyword-discoveries\/refresh$/,
    (id, req, res) =>
      hasCookie(req, DISCOVERY_REFUSE_COOKIE, "1")
        ? json(res, 429, spiderRefusedEnvelope(req.url ?? "/"), {
            "retry-after": "4",
          })
        : json(
            res,
            202,
            refreshDiscoveries(id, hasCookie(req, DISCOVERY_SPENT_COOKIE, "1")),
          ),
  ),
  discoveryWrite(
    "PATCH",
    /^\/apps\/([^/]+)\/keyword-discoveries\/settings$/,
    (id, _req, res, body: KeywordDiscoverySettingsRequest) =>
      json(res, 200, setDiscoverySettings(id, body.autoTrackRanked)),
  ),
  {
    method: "POST",
    pattern: /^\/__reset\/keyword-discoveries(?:\/([^/]+))?$/,
    handler: ([id], _req, res) => {
      resetDiscoveries(id);
      json(res, 200, { reset: true });
    },
  },
  whileBusy(
    BUSY_SUMMARY_COOKIE,
    appRoute(/^\/apps\/([^/]+)\/summary$/, (dataset, query, req) => {
      const summary =
        dataset.detail.id === "app-1"
          ? (APP_1_MARKET_SUMMARIES[query.get("country") ?? ""] ??
            dataset.summary)
          : dataset.summary;
      return subtitleUnread(req)
        ? {
            ...summary,
            coverage: {
              ...summary.coverage,
              inSubtitle: 0,
              subtitleUnread: true,
              uncoveredHighOpportunity: [],
            },
          }
        : summary;
    }),
  ),
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/keywords$/,
    handler: ([id], req, res) => {
      withBody<KeywordAddRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        if (!dataset) return json(res, 404, errorEnvelope(404, path));
        if (body.keywords.length > KEYWORD_BULK_ADD_LIMIT) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              `keywords must contain no more than ${KEYWORD_BULK_ADD_LIMIT} elements`,
            ),
          );
        }
        const country = body.country ?? dataset.detail.country;
        const inMarket = (text: string) =>
          dataset.keywords.find(
            (row) => row.text === text && row.country === country,
          );
        const activating = body.keywords.filter(
          (text) => !inMarket(text)?.active,
        );
        const used = dataset.keywords.filter((row) => row.active).length;
        const limit = Number(cookieValue(req, KEYWORD_QUOTA_COOKIE));
        if (limit > 0 && used + activating.length > limit) {
          return json(res, 403, {
            ...errorEnvelope(
              403,
              path,
              `Keyword markets limit reached: ${used} of ${limit} used on the indie plan, ${activating.length} more requested`,
            ),
            quota: {
              resource: "keywordMarkets",
              plan: "indie",
              limit,
              used,
              requested: activating.length,
              upgradeTo: "ultimate",
            },
          });
        }
        for (const text of activating) {
          const existing = inMarket(text);
          if (existing) {
            existing.active = true;
          } else {
            dataset.keywords.push(
              manualKeyword(id, text, country, dataset.keywords.length + 1),
            );
          }
        }
        json(
          res,
          201,
          dataset.keywords.filter((row) => row.country === country),
        );
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/keywords\/bulk$/,
    handler: ([id], req, res) => {
      withBody<KeywordBulkRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        if (!dataset) return json(res, 404, errorEnvelope(404, path));
        if (hasCookie(req, "e2e-fail-keyword-bulk", "1")) {
          return json(res, 500, errorEnvelope(500, path));
        }
        if (
          body.action === "resume" &&
          hasCookie(req, "e2e-bulk-over-quota", "1")
        ) {
          return json(
            res,
            403,
            errorEnvelope(
              403,
              path,
              "Keyword markets limit reached: 1,000 of 1,000 used on the indie plan, 3 more requested",
            ),
          );
        }
        json(res, 200, applyBulkChange(id, dataset, body));
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/keywords\/import(\/preview)?$/,
    handler: ([id, preview], req, res) => {
      withBody<KeywordImportRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        if (!dataset) return json(res, 404, errorEnvelope(404, path));
        if (body.rows.length > KEYWORD_IMPORT_LIMIT) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              `rows must contain no more than ${KEYWORD_IMPORT_LIMIT} elements`,
            ),
          );
        }
        const limit = Number(cookieValue(req, KEYWORD_QUOTA_COOKIE)) || null;
        const { result, additions } = planMockImport(
          dataset.keywords,
          dataset.detail.store,
          dataset.detail.country,
          body,
          limit,
        );
        if (preview) return json(res, 200, result);
        if (hasCookie(req, "e2e_import_race", "1")) {
          return json(res, 403, {
            ...errorEnvelope(
              403,
              path,
              "Keyword markets limit reached: 998 of 1000 used on the indie plan, 5 more requested",
            ),
            quota: {
              resource: "keywordMarkets",
              plan: "indie",
              limit: 1000,
              used: 998,
              requested: 5,
              upgradeTo: "ultimate",
            },
          });
        }
        for (const addition of additions) {
          const existing = dataset.keywords.find(
            (row) =>
              row.text === addition.text && row.country === addition.country,
          );
          if (existing) {
            existing.active = true;
          } else {
            dataset.keywords.push({
              ...manualKeyword(
                id,
                addition.text,
                addition.country,
                dataset.keywords.length + 1,
              ),
              tags: addition.tags,
              note: addition.note,
            });
          }
        }
        json(res, 200, {
          ...result,
          dryRun: false,
          imported: additions.length,
          quota: result.quota && {
            ...result.quota,
            used: result.quota.used + additions.length,
          },
        });
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/keywords$/,
    handler: (params, req, res) => {
      const [id] = params;
      const path = req.url ?? "/";
      if (id === ERROR_ID) return json(res, 500, errorEnvelope(500, path));
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      const query = new URL(path, "http://localhost").searchParams;
      const country = query.get("country");
      if (country !== null && !COUNTRY_PATTERN.test(country)) {
        return json(
          res,
          400,
          errorEnvelope(
            400,
            path,
            `country must match ${COUNTRY_PATTERN} regular expression`,
          ),
        );
      }
      const scoped = country
        ? dataset.keywords.filter((keyword) => keyword.country === country)
        : dataset.keywords;
      const fielded = fromKeywordField(scoped, req);
      const noAppsScoped =
        id === "app-1" && hasNoApps(req)
          ? fielded.map((keyword) =>
              keyword.keywordId === NO_APPS_KEYWORD_ID
                ? { ...keyword, latestResultCount: 0 }
                : keyword,
            )
          : fielded;
      const polishHistory =
        id === "app-1" && country === "pl" && hasPolishHistory(req)
          ? [PL_HISTORY_KEYWORD]
          : [];
      json(
        res,
        200,
        sortKeywords(
          [
            ...[...noAppsScoped, ...polishHistory].map((keyword) =>
              annotated(id, keyword),
            ),
            ...(id === "app-1" ? firstCheckRows(req) : []),
          ],
          query.get("sort"),
        ),
      );
    },
  },
  {
    method: "PATCH",
    pattern: /^\/apps\/([^/]+)\/keywords\/([^/]+)$/,
    handler: ([id, keywordId], req, res) => {
      withBody<KeywordUpdateRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        if (hasCookie(req, "e2e-fail-keyword-patch", "1")) {
          return json(res, 500, errorEnvelope(500, path));
        }
        const keyword = DATASETS[id]?.keywords.find(
          (row) => row.keywordId === keywordId,
        );
        if (!keyword) return json(res, 404, errorEnvelope(404, path));
        const tags =
          body.tags === undefined ? undefined : normalizeKeywordTags(body.tags);
        if (
          tags !== undefined &&
          (tags.length > KEYWORD_TAGS_MAX || !tags.every(isKeywordTag))
        ) {
          return json(res, 400, errorEnvelope(400, path, "invalid tags"));
        }
        if (
          body.keywordClass !== undefined &&
          body.keywordClass !== null &&
          !isKeywordClass(body.keywordClass)
        ) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              "keywordClass must be one of the following values: ownBrand, competitorBrand, generic",
            ),
          );
        }
        const current = annotated(id, keyword);
        const appAnnotations = annotations.get(id) ?? new Map();
        const previous: KeywordAnnotation | undefined =
          appAnnotations.get(keywordId);
        appAnnotations.set(keywordId, {
          tags: tags ?? current.tags ?? [],
          note:
            body.note === undefined
              ? (current.note ?? null)
              : normalizeKeywordNote(body.note),
          keywordClassOverride:
            body.keywordClass === undefined
              ? previous?.keywordClassOverride
              : body.keywordClass,
        });
        annotations.set(id, appAnnotations);
        json(res, 200, {
          ...annotated(id, keyword),
          active: body.active ?? current.active,
        });
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/metadata\/audit$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      if (!hasListing(id) && !Object.hasOwn(METADATA_AUDITS, id)) {
        return json(res, 404, errorEnvelope(404, path, "App not found"));
      }
      const query = new URL(path, "http://localhost").searchParams;
      const market = query.get("country");
      if (id === "app-1" && market === "pl") {
        return json(
          res,
          200,
          withScreenshotText(
            req,
            query.get("localization") === "pl"
              ? METADATA_AUDIT_PL_LOCALIZED
              : METADATA_AUDIT_PL,
          ),
        );
      }
      if (market !== null && market !== DATASETS[id]?.detail.country) {
        return json(
          res,
          404,
          errorEnvelope(404, path, `No listing captured for ${market}`),
        );
      }
      const audit = metadataAuditVariant(
        cookieValue(req, METADATA_AUDIT_COOKIE),
        printsPrivateReport(req)
          ? PRIVATE_METADATA_AUDIT
          : (METADATA_AUDITS[id] ?? METADATA_AUDIT),
      );
      const home = DATASETS[id]?.detail.country;
      json(
        res,
        200,
        withScreenshotText(req, {
          ...audit,
          appId: id,
          store: DATASETS[id]?.detail.store ?? METADATA_AUDIT.store,
          coverage:
            market === null
              ? [
                  ...audit.coverage,
                  ...(hasCookie(req, UNREAD_MARKET_COOKIE, "1")
                    ? [UNREAD_MARKET_COVERAGE_ROW]
                    : []),
                  ...(hasCookie(req, WORDS_SPLIT_COOKIE, "1")
                    ? [WORDS_SPLIT_COVERAGE_ROW]
                    : []),
                ]
              : audit.coverage.filter((row) => (row.country ?? home) === home),
        }),
      );
    },
  },
  {
    method: "GET",
    pattern: /^\/metadata\/assistant$/,
    handler: (_p, req, res) => json(res, 200, aiStatusFor(req)),
  },
  {
    method: "GET",
    pattern: /^\/ai\/status$/,
    handler: (_p, req, res) => json(res, 200, aiStatusFor(req)),
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/metadata\/assistant$/,
    handler: async ([id], req, res) => {
      await delayFromCookie(req, DRAFTS_LATENCY_COOKIE);
      withBody<MetadataAssistantRequest>(req, res, (body) => {
        if (!hasListing(id)) {
          return json(
            res,
            404,
            errorEnvelope(404, req.url ?? "/", "App not found"),
          );
        }
        const fields =
          body.fields ?? METADATA_DRAFTS.map((draft) => draft.field);
        const result: MetadataAssistantResult = {
          model: METADATA_AI_MODEL,
          localization: body.localization ?? null,
          drafts: (id === "app-long"
            ? APP_LONG_METADATA_DRAFTS
            : id === "app-gp"
              ? PLAY_METADATA_DRAFTS
              : METADATA_DRAFTS
          ).filter((draft) => fields.includes(draft.field)),
        };
        json(res, 201, result);
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/metadata\/coverage-preview$/,
    handler: ([id], req, res) => {
      withBody<CoveragePreviewRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        if (!dataset) {
          return json(res, 404, errorEnvelope(404, path, "App not found"));
        }
        if (dataset.detail.isCompetitor) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              "A competitor app has no draft; draft its primary app instead",
            ),
          );
        }
        const store = dataset.detail.store;
        if (
          store === "GOOGLE_PLAY" &&
          (body.subtitle !== undefined || body.keywordField !== undefined)
        ) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              "Google Play has no subtitle or keyword field; draft the short description instead",
            ),
          );
        }
        const overflow = coveragePreviewOverflow(body);
        if (overflow) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              `${overflow.field} must be at most ${overflow.limit} characters`,
            ),
          );
        }
        if (hasCookie(req, COVERAGE_PREVIEW_FAIL_COOKIE, "1")) {
          return json(res, 500, errorEnvelope(500, path));
        }
        const audit = METADATA_AUDITS[id] ?? METADATA_AUDIT;
        json(
          res,
          200,
          mockCoveragePreview(
            { ...audit, appId: id, store },
            dataset.detail.country,
            body,
            {
              previewMarkets: previewMarketsOf(
                cookieValue(req, COVERAGE_PREVIEW_MARKETS_COOKIE),
              ),
              targetSlots:
                store === "APP_STORE"
                  ? storedTargetSlots(id, body.localization ?? "en-US")
                  : [],
              openActions: actionRows(req).filter(
                (action) =>
                  action.scope.appId === id &&
                  (action.status === "OPEN" || action.status === "SNOOZED"),
              ),
              subtitleUnread: store === "APP_STORE" && subtitleUnread(req),
            },
          ),
        );
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/audit$/,
    handler: ([id], req, res) => {
      if (!hasListing(id)) {
        json(res, 404, errorEnvelope(404, req.url ?? "/", "App not found"));
        return;
      }
      if (hasCookie(req, "e2e_audit_fail", "1")) {
        json(res, 500, errorEnvelope(500, req.url ?? "/"));
        return;
      }
      if (hasCookie(req, "e2e_audit_slow", "1")) {
        setTimeout(() => auditFor(id, req, res), AUDIT_SLOW_MS);
        return;
      }
      if (hasCookie(req, "e2e_audit_slow", "slower")) {
        setTimeout(() => auditFor(id, req, res), AUDIT_SLOWER_MS);
        return;
      }
      auditFor(id, req, res);
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/audit\/ai\/runs$/,
    handler: ([id], req, res) => {
      if (!hasListing(id)) {
        json(res, 404, errorEnvelope(404, req.url ?? "/", "App not found"));
        return;
      }
      requestAuditRun(req, res);
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/audit\/history$/,
    handler: ([id], req, res) =>
      hasListing(id)
        ? json(res, 200, {
            points: auditHistoryFor(
              id,
              hasCookie(req, "e2e_audit", "provisional"),
            ),
          })
        : json(res, 404, errorEnvelope(404, req.url ?? "/", "App not found")),
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/keyword-countries$/,
    handler: (params, req, res) => {
      const [id] = params;
      const path = req.url ?? "/";
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      if (hasCookie(req, "e2e-keyword-countries-error", "1")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      if (id === "app-1") return json(res, 200, APP_1_KEYWORD_COUNTRIES);
      if (id === APP_TICKS_DETAIL.id) {
        return json(
          res,
          200,
          APP_TICKS_MARKETS.map((country) => ({
            country,
            keywordCount: dataset.keywords.filter(
              (keyword) => keyword.country === country,
            ).length,
          })),
        );
      }
      json(res, 200, [
        {
          country: dataset.detail.country,
          keywordCount: dataset.keywords.length,
        },
      ]);
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/screenshots$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      const query = new URL(path, "http://localhost").searchParams;
      const market = query.get("country");
      if (isPolishListingOf(dataset, query)) {
        return json(
          res,
          200,
          query.get("localization") === "pl"
            ? APP_1_PL_LOCALIZED_SCREENSHOTS
            : APP_1_PL_SCREENSHOTS,
        );
      }
      if (market !== null && !isStorefront(dataset.detail.store, market)) {
        return json(
          res,
          400,
          errorEnvelope(
            400,
            path,
            new UnknownStorefrontError(dataset.detail.store, market).message,
          ),
        );
      }
      if (market !== null && market !== dataset.detail.country) {
        return json(
          res,
          404,
          errorEnvelope(404, path, `No listing captured for ${market}`),
        );
      }
      const base: AppScreenshots = {
        ...(SCREENSHOTS[id] ?? emptyScreenshots(id, dataset.detail.store)),
        country: dataset.detail.country,
      };
      if (hasCookie(req, "e2e_screenshots_off", "1")) {
        return json(res, 200, {
          ...base,
          reading: "off",
          screenshots: base.screenshots.map((item) => ({
            ...item,
            caption: null,
            status: "skipped",
          })),
        });
      }
      const pending = cookieValue(req, "e2e_screenshots_pending");
      if (pending !== undefined) {
        const served = PENDING_SERVED.get(pending) ?? 0;
        PENDING_SERVED.set(pending, served + 1);
        if (served === 0) {
          return json(res, 200, {
            ...base,
            screenshots: base.screenshots.map((item) =>
              item.position > 1
                ? { ...item, caption: null, status: "pending" }
                : item,
            ),
          });
        }
      }
      json(res, 200, base);
    },
  },
  appRoute(
    /^\/apps\/([^/]+)\/changes$/,
    (dataset, query, req) =>
      filteredChanges(
        changesState(cookieValue(req, CHANGES_STATE_COOKIE)) ??
          (isPolishListingOf(dataset, query)
            ? APP_1_PL_CHANGES
            : dataset.changes),
        query,
      ),
    (req) => hasCookie(req, FAIL_CHANGES_COOKIE, "1"),
  ),
  appRoute(/^\/apps\/([^/]+)\/changes\/impact$/, (dataset, _query, req) =>
    dataset.detail.id === APP_GP_CHANGE_IMPACT.appId &&
    hasCookie(req, PLAY_CHANGE_IMPACT_COOKIE, "1")
      ? APP_GP_CHANGE_IMPACT
      : dataset.changeImpact,
  ),
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/changes\/([^/]+)\/text$/,
    handler: ([id, eventId], req, res) => {
      const path = req.url ?? "/";
      const failMode = cookieValue(req, CHANGE_TEXT_FAIL_COOKIE);
      if (failMode === "once") {
        return json(res, 500, errorEnvelope(500, path), {
          "set-cookie": `${CHANGE_TEXT_FAIL_COOKIE}=; Path=/; Max-Age=0`,
        });
      }
      if (failMode === "1") {
        return json(res, 500, errorEnvelope(500, path));
      }
      if (!DATASETS[id]) {
        return json(res, 404, errorEnvelope(404, path, `App ${id} not found`));
      }
      const comparison = changeTextFor(id, eventId);
      if (!comparison) {
        return json(
          res,
          404,
          errorEnvelope(404, path, `Stored text for ${eventId} not found`),
        );
      }
      json(res, 200, comparison);
    },
  },
  appRoute(
    /^\/apps\/([^/]+)\/competitors\/discovery$/,
    (dataset, _query, req) => {
      countLoggedRequest("discovery", req);
      return hasCookie(req, CROWDED_COMPETITORS_COOKIE, "1")
        ? withDiscoveryIcons(dataset.discovery)
        : dataset.discovery;
    },
  ),
  {
    method: "GET",
    pattern:
      /^\/__log\/(actions|discovery|compare|analysis|moves|auth-me)-requests\/([^/]+)$/,
    handler: ([kind, token], _req, res) =>
      json(res, 200, { count: loggedRequests.get(`${kind}:${token}`) ?? 0 }),
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/keywords\/suggestions$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      if (hasCookie(req, "e2e_suggestions_fail", "1")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      if (!DATASETS[id]) return json(res, 404, errorEnvelope(404, path));
      const strategy = (new URL(path, "http://localhost").searchParams.get(
        "strategy",
      ) ?? "metadata") as KeywordSuggestionStrategy;
      json(res, 200, SUGGESTIONS[id]?.[strategy] ?? []);
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/keywords\/([^/]+)\/breakdown$/,
    handler: ([id, keywordId], req, res) => {
      const path = req.url ?? "/";
      if (hasCookie(req, "e2e-fail-breakdown", "1")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      const breakdown = BREAKDOWNS[id]?.[keywordId];
      if (!breakdown) {
        return json(
          res,
          404,
          errorEnvelope(404, path, `Keyword ${keywordId} is not tracked`),
        );
      }
      json(
        res,
        200,
        id === "app-1" && keywordId === NO_APPS_KEYWORD_ID && hasNoApps(req)
          ? {
              ...breakdown,
              apps: breakdown.apps.map((entry) =>
                entry.ranking && entry.ranking.position === null
                  ? {
                      ...entry,
                      ranking: { ...entry.ranking, resultCount: 0 },
                    }
                  : entry,
              ),
            }
          : breakdown,
      );
    },
  },
  appRoute(/^\/apps\/([^/]+)\/keywords\/compare$/, (dataset, query, req) => {
    countLoggedRequest("compare", req);
    const market = cookieValue(req, COMPARISON_MARKET_COOKIE);
    const comparison = comparisonOf(req, dataset.comparison);
    return {
      ...comparison,
      rows: comparison.rows.filter(
        (row) =>
          (query.get("onlyGaps") !== "true" || row.gap) &&
          (market === undefined || row.country === market),
      ),
    };
  }),

  appRoute(
    /^\/apps\/([^/]+)\/rankings$/,
    (dataset, query, req) => {
      const base =
        dataset.detail.id === "app-1" && hasPolishHistory(req)
          ? { series: [...dataset.rankings.series, PL_HISTORY_SERIES] }
          : dataset.rankings;
      return rankingsIn(
        dataset.detail.id === "app-1" && hasNoApps(req)
          ? {
              series: base.series.map((item) =>
                item.keywordId === NO_APPS_KEYWORD_ID ? NO_APPS_SERIES : item,
              ),
            }
          : base,
        query,
      );
    },
    (req) => hasCookie(req, RANKINGS_FAIL_COOKIE, "1"),
  ),
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/serp-movers$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      if (id === ERROR_ID || hasCookie(req, "e2e-fail-app", "1")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      if (hasCookie(req, RANKINGS_EDGE_COOKIE, "1")) {
        return json(res, 200, edgeSerpMovers());
      }
      const query = new URL(path, "http://localhost").searchParams;
      const market = query.get("country");
      if (market === null) return json(res, 200, dataset.serpMovers);
      const inMarket = new Set(
        dataset.keywords
          .filter((item) => item.country === market && item.active)
          .map((item) => item.keywordId),
      );
      return json(res, 200, {
        windowDays: dataset.serpMovers.windowDays,
        items: dataset.serpMovers.items.filter((item) =>
          inMarket.has(item.keywordId),
        ),
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/annotations$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      if (id === ERROR_ID) return json(res, 500, errorEnvelope(500, path));
      if (!DATASETS[id]) return json(res, 404, errorEnvelope(404, path));
      if (hasCookie(req, RANKINGS_EDGE_COOKIE, "1")) {
        return json(res, 200, { annotations: windowAnnotations() });
      }
      json(res, 200, {
        annotations: appAnnotations.filter((row) => row.appId === id),
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/annotations$/,
    handler: ([id], req, res) => {
      withBody<AppAnnotationCreateRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        if (!DATASETS[id]) return json(res, 404, errorEnvelope(404, path));
        const created: AppAnnotationItem = {
          id: `annotation-${++appAnnotationIds}`,
          appId: id,
          date: body.date,
          label: body.label,
          market: body.market ?? null,
          tag: body.tag ?? null,
          createdAt: new Date().toISOString(),
        };
        appAnnotations.push(created);
        json(res, 201, created);
      });
    },
  },
  {
    method: "DELETE",
    pattern: /^\/apps\/([^/]+)\/annotations\/([^/]+)$/,
    handler: ([id, annotationId], req, res) => {
      const path = req.url ?? "/";
      if (!DATASETS[id]) return json(res, 404, errorEnvelope(404, path));
      const index = appAnnotations.findIndex(
        (row) => row.id === annotationId && row.appId === id,
      );
      if (index < 0) return json(res, 404, errorEnvelope(404, path));
      appAnnotations.splice(index, 1);
      res.writeHead(204).end();
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/app-annotations$/,
    handler: (_p, _req, res) => {
      appAnnotations = structuredClone(APP_ANNOTATION_SEED);
      appAnnotationIds = APP_ANNOTATION_SEED.length;
      json(res, 200, { reset: true });
    },
  },
  withinHistoryRange(
    appRoute(/^\/apps\/([^/]+)\/visibility-history$/, (dataset, query, req) => {
      if (query.get("compare") === "competitors") {
        return visibilityComparedFor(dataset, query);
      }
      const history = visibilityThrough(dataset.visibility, query.get("to"));
      return {
        ...history,
        points: withoutMissedDay(
          history.points,
          hasCookie(req, DAILY_RUNS_COOKIE),
        ),
      };
    }),
    visibilityHistoryDays,
  ),
  appRoute(
    /^\/apps\/([^/]+)\/competitors\/analysis$/,
    (dataset, _query, req) => {
      countLoggedRequest("analysis", req);
      return analysisOf(
        dataset,
        cookieValue(req, GAP_STATE_COOKIE),
        hasCookie(req, CROWDED_COMPETITORS_COOKIE, "1"),
      );
    },
    (req) => hasCookie(req, FAIL_ANALYSIS_COOKIE, "1"),
  ),
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/competitors\/shelf-presence$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      if (hasCookie(req, SHELF_STATE_COOKIE, "fail")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      if (dataset.detail.store !== "APP_STORE") {
        return json(res, 400, errorEnvelope(400, path));
      }
      json(res, 200, shelfPresenceOf(cookieValue(req, SHELF_STATE_COOKIE)));
    },
  },
  appRoute(
    /^\/apps\/([^/]+)\/competitors\/since-yesterday$/,
    (dataset, _query, req) => {
      countLoggedRequest("moves", req);
      return competitorMovesOf(
        dataset.detail.id,
        cookieValue(req, COMPETITOR_MOVES_STATE_COOKIE),
      );
    },
    (req) => hasCookie(req, COMPETITOR_MOVES_STATE_COOKIE, "fail"),
  ),
  peerComparisonRoute,
  withinHistoryRange(
    appRoute(
      /^\/apps\/([^/]+)\/rank-distribution-history$/,
      (dataset) => dataset.rankDistributionHistory,
    ),
    () => QUERY_BOUNDS.historyDays.max,
  ),
  refusingBadQuery(
    appRoute(/^\/apps\/([^/]+)\/rankings\/compare$/, (dataset, query) =>
      withAnnotationsBetween(
        rankingsComparisonIn(
          dataset.detail.id === "app-1"
            ? app1RankingsComparison()
            : emptyRankingsComparison(),
          query,
        ),
        dataset.detail.id,
        query.get("country"),
      ),
    ),
    comparisonRefusal,
  ),
  appRoute(
    /^\/apps\/([^/]+)\/category-ranks$/,
    (dataset) => dataset.categoryRanks,
  ),
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/competitors$/,
    handler: (params, req, res) => {
      const [id] = params;
      const path = req.url ?? "/";
      if (hasCookie(req, "e2e-fail-competitors", "1")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      if (id === ERROR_ID) return json(res, 500, errorEnvelope(500, path));
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      json(
        res,
        200,
        hasCookie(req, CROWDED_COMPETITORS_COOKIE, "1")
          ? CROWDED_COMPETITORS
          : dataset.competitors.map((rival) => withDelisted(req, rival)),
      );
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/competitors\/suggestions$/,
    handler: ([id], req, res) => {
      const path = req.url ?? "/";
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      if (hasCookie(req, "e2e_suggestions_fail", "1")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      json(res, 200, competitorSuggestionsOf(id, dataset, req));
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/competitors$/,
    handler: ([id], req, res) => {
      withBody<CompetitorAddRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        if (!dataset) {
          return json(
            res,
            404,
            errorEnvelope(404, path, `App ${id} not found`),
          );
        }

        let parsed: ParsedStoreUrl;
        try {
          parsed = parseStoreUrl(body.url ?? "");
        } catch (error) {
          return json(
            res,
            400,
            errorEnvelope(400, path, (error as Error).message),
          );
        }

        if (parsed.store !== dataset.detail.store) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              "Competitor must be on the same store as the primary app",
            ),
          );
        }

        const captured = capturedCompetitor(dataset, parsed);
        const existing = dataset.competitors.find(
          (row) => row.id === captured.id,
        );
        if (!existing) dataset.competitors.push(captured);
        json(res, 201, existing ?? captured);
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/keyword-field$/,
    handler: ([id], req, res) => {
      logFieldRequest(id, req);
      const dataset = keywordFieldDataset(id, req, res);
      if (!dataset) return;
      const target = keywordFieldTarget(dataset, req, res);
      if (!target) return;
      json(res, 200, keywordFieldResult(id, target, 0));
    },
  },
  {
    method: "PUT",
    pattern: /^\/apps\/([^/]+)\/keyword-field$/,
    handler: ([id], req, res) => {
      withBody<KeywordFieldRequest>(req, res, (body) => {
        const dataset = keywordFieldDataset(id, req, res);
        if (!dataset) return;
        const target = keywordFieldTarget(dataset, req, res);
        if (!target) return;
        const { phrases, duplicatesRemoved } = parseKeywordField(
          body.text ?? "",
        );
        storeKeywordField(id, target.localization, phrases, [target.country]);
        recordShipped(id, target.localization);
        json(res, 200, keywordFieldResult(id, target, duplicatesRemoved));
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/localizations$/,
    handler: ([id], req, res) => {
      const app = fieldAppFor(id, undefined, req, res);
      if (!app) return;
      if (hasCookie(req, "e2e-localizations-error", "1")) {
        return json(res, 500, errorEnvelope(500, req.url ?? "/"));
      }
      json(res, 200, localizationsOf(id, app.dataset.detail.country));
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/localizations$/,
    handler: ([id], req, res) => {
      withBody<AddAppLocalizationRequest>(req, res, (body) => {
        const app = fieldAppFor(id, undefined, req, res);
        if (!app) return;
        const path = req.url ?? "/";
        const home = app.dataset.detail.country;
        const { localization } = body;
        if (!isAppStoreLocalization(localization)) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              "localization must be one of the App Store localizations",
            ),
          );
        }
        if (shippedTags(id, home).includes(localization)) {
          return json(
            res,
            409,
            errorEnvelope(
              409,
              path,
              `${APP_STORE_LOCALIZATIONS[localization]} is already one of this app's localizations`,
            ),
          );
        }
        const shipped =
          shippedLocalizations.get(id) ??
          new Map<AppStoreLocalization, ShippedOrigin>();
        shipped.set(localization, "manual");
        shippedLocalizations.set(id, shipped);
        json(
          res,
          201,
          localizationItemOf(id, home, localization, appMarketsOf(id, home)),
        );
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/localizations\/detect$/,
    handler: ([id], req, res) => {
      const app = fieldAppFor(id, undefined, req, res);
      if (!app) return;
      if (hasCookie(req, DELISTED_COOKIE, id)) {
        return json(res, 202, { queued: 0, candidates: [] });
      }
      if (hasCookie(req, "detect_refused", "1")) {
        return json(
          res,
          429,
          errorEnvelope(429, req.url ?? "/", DETECT_REFUSED_MESSAGE),
        );
      }
      json(res, 202, detectLocalizations(id, app.dataset.detail.country));
    },
  },
  {
    method: "DELETE",
    pattern: /^\/apps\/([^/]+)\/localizations\/([^/]+)$/,
    handler: ([id, localization], req, res) => {
      const app = fieldAppFor(id, localization, req, res);
      if (!app?.tag) return;
      const path = req.url ?? "/";
      const home = app.dataset.detail.country;
      const name = APP_STORE_LOCALIZATIONS[app.tag];
      if (app.tag === homeTagOf(id, home)) {
        return json(
          res,
          409,
          errorEnvelope(
            409,
            path,
            `${name} is the default localization of the ${home.toUpperCase()} storefront and cannot be removed`,
          ),
        );
      }
      if (!shippedTags(id, home).includes(app.tag)) {
        return json(
          res,
          404,
          errorEnvelope(
            404,
            path,
            `${name} is not one of this app's localizations`,
          ),
        );
      }
      storeKeywordField(id, app.tag, [], []);
      shippedLocalizations.get(id)?.delete(app.tag);
      res.writeHead(204).end();
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/keyword-fields\/import$/,
    handler: ([id], req, res) => {
      const app = fieldAppFor(id, undefined, req, res);
      if (!app) return;
      const path = req.url ?? "/";
      const home = app.dataset.detail.country;
      const state = storeImportStates.get(id) ?? "available";
      if (state === "following") {
        return json(
          res,
          409,
          errorEnvelope(
            409,
            path,
            "App Store Connect already imports the keyword fields of this app. Stop importing to edit them here again.",
          ),
        );
      }
      if (state !== "available") {
        return json(
          res,
          409,
          errorEnvelope(
            409,
            path,
            "Importing the keyword fields needs an active App Store Connect connection. Connect or verify the key in Integrations first.",
          ),
        );
      }
      storeManagedFields.set(id, KEYWORD_FIELD_UPDATED_AT);
      storeImportStates.set(id, "following");
      json(res, 200, localizationsOf(id, home));
    },
  },
  {
    method: "DELETE",
    pattern: /^\/apps\/([^/]+)\/keyword-fields\/import$/,
    handler: ([id], req, res) => {
      const app = fieldAppFor(id, undefined, req, res);
      if (!app) return;
      const path = req.url ?? "/";
      const state = storeImportStates.get(id) ?? "available";
      if (state !== "following" && state !== "paused") {
        return json(
          res,
          404,
          errorEnvelope(
            404,
            path,
            "This app does not follow App Store Connect",
          ),
        );
      }
      storeManagedFields.delete(id);
      storeImportStates.set(id, "available");
      res.writeHead(204).end();
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/keyword-fields\/market$/,
    handler: ([id], req, res) => {
      const app = fieldAppFor(id, undefined, req, res);
      if (!app) return;
      const path = req.url ?? "/";
      const home = app.dataset.detail.country;
      const country =
        new URL(path, "http://localhost").searchParams.get("country") ?? home;
      if (country !== home && !isStorefront("APP_STORE", country)) {
        return json(
          res,
          400,
          errorEnvelope(400, path, `${country} is not an App Store storefront`),
        );
      }
      json(res, 200, marketReadsOf(id, home, country));
    },
  },
  {
    method: "PUT",
    pattern: /^\/apps\/([^/]+)\/keyword-fields\/([^/]+)$/,
    handler: ([id, localization], req, res) => {
      withBody<LocalizedKeywordFieldRequest>(req, res, (body) => {
        const app = fieldAppFor(id, localization, req, res);
        if (!app?.tag) return;
        const path = req.url ?? "/";
        const home = app.dataset.detail.country;
        const { phrases, duplicatesRemoved } = parseKeywordField(
          body.text ?? "",
        );
        if (keywordFieldChars(phrases) > KEYWORD_FIELD_CHAR_LIMIT) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              path,
              `Keyword field exceeds ${KEYWORD_FIELD_CHAR_LIMIT} characters`,
            ),
          );
        }
        const trackIn = body.trackIn ?? [];
        const refusal = trackInRefusal(id, home, app.tag, trackIn);
        if (refusal) return json(res, 400, errorEnvelope(400, path, refusal));
        if (hasCookie(req, "e2e_field_race", "1")) {
          return json(res, 403, keywordQuotaRefusal(path, 998, 1000, 5));
        }
        const limit = Number(cookieValue(req, KEYWORD_QUOTA_COOKIE)) || null;
        const requested = trackIn.reduce(
          (sum, country) =>
            sum +
            phrases.filter((phrase) => !isTrackedIn(id, country, phrase))
              .length,
          0,
        );
        const used = trackedKeywordCount(id);
        if (limit !== null && used + requested > limit) {
          return json(
            res,
            403,
            keywordQuotaRefusal(path, used, limit, requested),
          );
        }
        storeKeywordField(id, app.tag, phrases, trackIn);
        recordShipped(id, app.tag);
        const result: LocalizedKeywordFieldResult = {
          localization: localizationItemOf(
            id,
            home,
            app.tag,
            appMarketsOf(id, home),
          ),
          duplicatesRemoved,
          trackedIn: phrases.length > 0 ? [...trackIn] : [],
        };
        json(res, 200, result);
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/keyword-fields\/([^/]+)\/preview$/,
    handler: ([id, localization], req, res) => {
      withBody<KeywordFieldPreviewRequest>(req, res, (body) => {
        const app = fieldAppFor(id, localization, req, res);
        if (!app?.tag) return;
        const home = app.dataset.detail.country;
        const { phrases, duplicatesRemoved } = parseKeywordField(
          body.text ?? "",
        );
        if (keywordFieldChars(phrases) > KEYWORD_FIELD_CHAR_LIMIT) {
          return json(
            res,
            400,
            errorEnvelope(
              400,
              req.url ?? "/",
              `Keyword field exceeds ${KEYWORD_FIELD_CHAR_LIMIT} characters`,
            ),
          );
        }
        const stored = keywordFields.get(fieldKey(id, app.tag)) ?? [];
        const limit = Number(cookieValue(req, KEYWORD_QUOTA_COOKIE)) || null;
        const result: KeywordFieldSavePreview = {
          localization: app.tag,
          phrases,
          added: phrases.filter((phrase) => !stored.includes(phrase)),
          dropped: stored.filter((phrase) => !phrases.includes(phrase)),
          duplicatesRemoved,
          charactersUsed: keywordFieldChars(phrases),
          charactersLimit: KEYWORD_FIELD_CHAR_LIMIT,
          markets: localizationItemOf(
            id,
            home,
            app.tag,
            appMarketsOf(id, home),
          ).readBy.map((reader) => {
            const newPhrases = phrases.filter(
              (phrase) => !isTrackedIn(id, reader.country, phrase),
            );
            return {
              ...reader,
              newPhrases,
              keywordMarkets: newPhrases.length,
              dailyRequests:
                newPhrases.length * DAILY_REQUESTS_PER_KEYWORD_MARKET,
            };
          }),
          quota:
            limit === null
              ? null
              : { used: trackedKeywordCount(id), limit, upgradeTo: "ultimate" },
        };
        json(res, 200, result);
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/localizations\/([^/]+)\/targets$/,
    handler: ([id, localization], req, res) => {
      const dataset = targetsDataset(id, localization, req, res);
      if (!dataset) return;
      json(
        res,
        200,
        listingTargetsOf({
          id,
          localization,
          home: dataset.detail.country,
          keywords: dataset.keywords,
        }),
      );
    },
  },
  {
    method: "PUT",
    pattern: /^\/apps\/([^/]+)\/localizations\/([^/]+)\/targets$/,
    handler: ([id, localization], req, res) => {
      withBody<ListingTargetsRequest>(req, res, (body) => {
        const dataset = targetsDataset(id, localization, req, res);
        if (!dataset) return;
        const answer = saveListingTargetsOf(
          {
            id,
            localization,
            home: dataset.detail.country,
            keywords: dataset.keywords,
          },
          body,
          hasCookie(req, TARGETS_FULL_COOKIE, "1"),
        );
        if (answer.status === 400) {
          return json(
            res,
            400,
            errorEnvelope(400, req.url ?? "/", answer.message),
          );
        }
        json(res, 200, answer.body);
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/__seed\/listing-targets\/([^/]+)\/([^/]+)$/,
    handler: ([id, localization], req, res) => {
      withBody<{ slots: string[] }>(req, res, ({ slots }) => {
        seedListingTargets(id, localization, slots);
        json(res, 200, { seeded: true });
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/listing-targets\/([^/]+)$/,
    handler: ([id], _req, res) => {
      resetListingTargets(id);
      json(res, 200, { reset: true });
    },
  },
  {
    method: "POST",
    pattern: /^\/__seed\/localizations\/([^/]+)$/,
    handler: ([id], req, res) => {
      withBody<LocalizationSeed>(req, res, (seed) => {
        seedLocalizations(id, seed);
        json(res, 200, { seeded: true });
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/localization-detection\/([^/]+)$/,
    handler: ([id], _req, res) => {
      detectedToday.delete(id);
      for (const tag of DETECTABLE_LOCALIZATIONS[id] ?? []) {
        shippedLocalizations.get(id)?.delete(tag);
      }
      json(res, 200, { reset: true });
    },
  },
  {
    method: "GET",
    pattern: /^\/__log\/field-requests\/([^/]+)$/,
    handler: ([id], _req, res) => json(res, 200, fieldRequests.get(id) ?? []),
  },
  withinHistoryRange(
    appRoute(
      /^\/apps\/([^/]+)\/ratings-history$/,
      (dataset, _query, req) =>
        RATINGS_HISTORY_SETS[cookieValue(req, RATINGS_HISTORY_COOKIE) ?? ""] ??
        dataset.ratingsHistory,
      (req) =>
        hasCookie(req, RIVALS_FAILING_COOKIE, "1") &&
        BENCHMARK_RIVAL_PATH.test(req.url ?? ""),
    ),
    () => QUERY_BOUNDS.snapshotHistoryDays.max,
  ),
  appRoute(
    /^\/apps\/([^/]+)\/reviews\/histogram$/,
    (dataset) => dataset.ratingsHistogram,
    (req) => hasCookie(req, HISTOGRAM_FAILING_COOKIE, "1"),
  ),
  appRoute(
    /^\/apps\/([^/]+)\/reviews\/themes$/,
    ({ reviewThemes = EMPTY_REVIEW_THEMES }, query, req) => {
      if (updateReviews(req)) return UPDATE_REVIEW_THEMES;
      return query.has("compare") && reviewThemes.themes.length > 0
        ? comparedThemesOf(
            reviewThemes,
            cookieValue(req, COMPARED_THEMES_COOKIE),
          )
        : reviewThemes;
    },
    (req) => hasCookie(req, "e2e_themes_failing", "1"),
  ),
  appRoute(
    /^\/apps\/([^/]+)\/reviews\/reply-stats$/,
    ({ detail, reviews }, query, req) =>
      replyStatsOf(
        reviews.reviews.map((review) => withReply(detail.id, review)),
        query,
        cookieValue(req, REPLY_STATS_COOKIE),
      ),
    (req) => hasCookie(req, REPLY_STATS_COOKIE, "failing"),
  ),
  {
    method: "GET",
    pattern: /^\/reviews$/,
    handler: (_p, req, res) => {
      const path = req.url ?? "/";
      if (hasCookie(req, REVIEW_QUEUE_COOKIE, "failing")) {
        return json(res, 500, errorEnvelope(500, path));
      }
      json(
        res,
        200,
        listWorkspaceReviews(
          reviewQueueIn(req),
          new URL(path, "http://localhost").searchParams,
        ),
      );
    },
  },
  {
    method: "GET",
    pattern: /^\/reviews\/reply-stats$/,
    handler: (_p, req, res) => {
      const path = req.url ?? "/";
      const times = cookieValue(req, REPLY_STATS_COOKIE);
      if (times === "failing") {
        return json(res, 500, errorEnvelope(500, path));
      }
      json(
        res,
        200,
        workspaceReplyStats(
          reviewQueueIn(req),
          new URL(path, "http://localhost").searchParams,
          times,
        ),
      );
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/workspace-reviews$/,
    handler: (_p, _req, res) => {
      resetWorkspaceReviews();
      json(res, 200, { reset: true });
    },
  },
  {
    method: "GET",
    pattern: /^\/review-reply-templates$/,
    handler: (_p, req, res) => {
      if (hasCookie(req, REPLY_TEMPLATES_COOKIE, "failing")) {
        return json(res, 500, errorEnvelope(500, req.url ?? "/"));
      }
      json(res, 200, replyTemplatesOf(req).list());
    },
  },
  {
    method: "POST",
    pattern: /^\/review-reply-templates$/,
    handler: (_p, req, res) =>
      withBody<CreateReviewReplyTemplateRequest>(req, res, (body) =>
        replyAnswer(res, req.url ?? "/", 201, () => {
          refuseMember(req);
          return replyTemplatesOf(req).create(body);
        }),
      ),
  },
  {
    method: "PATCH",
    pattern: /^\/review-reply-templates\/([^/]+)$/,
    handler: ([id], req, res) =>
      withBody<UpdateReviewReplyTemplateRequest>(req, res, (body) =>
        replyAnswer(res, req.url ?? "/", 200, () => {
          refuseMember(req);
          return replyTemplatesOf(req).update(id, body);
        }),
      ),
  },
  {
    method: "DELETE",
    pattern: /^\/review-reply-templates\/([^/]+)$/,
    handler: ([id], req, res) => {
      const removed = () => {
        refuseMember(req);
        replyTemplatesOf(req).remove(id);
      };
      replyAnswer(res, req.url ?? "/", 204, removed);
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/reviews$/,
    handler: (params, req, res) => {
      const [id] = params;
      const path = req.url ?? "/";
      if (id === ERROR_ID) return json(res, 500, errorEnvelope(500, path));
      const dataset = DATASETS[id];
      if (!dataset) return json(res, 404, errorEnvelope(404, path));
      const query = new URL(path, "http://localhost").searchParams;
      const reviews = reviewSetOf(req) ?? dataset.reviews;
      json(res, 200, listReviews(id, reviews, query));
    },
  },
  {
    method: "GET",
    pattern: /^\/apps\/([^/]+)\/reviews\/reply-guidelines$/,
    handler: ([id], req, res) => {
      if (!DATASETS[id]) {
        return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      }
      json(res, 200, { guidelines: guidelinesOf(id) });
    },
  },
  {
    method: "PUT",
    pattern: /^\/apps\/([^/]+)\/reviews\/reply-guidelines$/,
    handler: ([id], req, res) => {
      withBody<ReviewReplyGuidelines>(req, res, (body) => {
        const path = req.url ?? "/";
        if (!DATASETS[id]) return json(res, 404, errorEnvelope(404, path));
        replyAnswer(res, path, 200, () => ({
          guidelines: setGuidelines(id, body.guidelines ?? ""),
        }));
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/reviews\/replied$/,
    handler: ([id], req, res) => {
      withBody<ReviewReplyBulkMarkRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        if (!dataset) return json(res, 404, errorEnvelope(404, path));
        replyAnswer(res, path, 200, () =>
          markReplies(id, dataset.detail.store, dataset.reviews, body),
        );
      });
    },
  },
  {
    method: "PATCH",
    pattern: /^\/apps\/([^/]+)\/reviews\/([^/]+)\/reply$/,
    handler: ([id, reviewId], req, res) => {
      withBody<ReviewReplyPatchRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        const review = dataset && findReview(id, dataset.reviews, reviewId);
        if (!review) return json(res, 404, errorEnvelope(404, path));
        replyAnswer(res, path, 200, () =>
          patchReply(id, dataset.detail.store, review, body),
        );
      });
    },
  },
  {
    method: "DELETE",
    pattern: /^\/apps\/([^/]+)\/reviews\/([^/]+)\/reply$/,
    handler: ([id, reviewId], req, res) => {
      if (!DATASETS[id]) {
        return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      }
      discardReply(id, reviewId);
      res.writeHead(204).end();
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/reviews\/([^/]+)\/reply\/post$/,
    handler: ([id, reviewId], req, res) => {
      const path = req.url ?? "/";
      const dataset = DATASETS[id];
      const review = dataset && findReview(id, dataset.reviews, reviewId);
      if (!review) return json(res, 404, errorEnvelope(404, path));
      const store = dataset.detail.store;
      if (!storeConnectionFor(req, store)) {
        return json(
          res,
          409,
          errorEnvelope(
            409,
            path,
            `Connect ${store === "APP_STORE" ? "App Store Connect" : "Google Play"} in Integrations, Store connections, to post replies from here.`,
          ),
        );
      }
      withBody<ReviewReplyPostRequest>(req, res, (body) => {
        const outcome = cookieValue(req, REPLY_POST_COOKIE);
        setTimeout(
          () =>
            replyAnswer(res, path, 200, () =>
              postReply(id, store, review, { ...body, outcome }),
            ),
          REPLY_POST_DELAY_MS,
        );
      });
    },
  },
  {
    method: "DELETE",
    pattern: /^\/apps\/([^/]+)\/reviews\/([^/]+)\/reply\/post$/,
    handler: ([id, reviewId], req, res) => {
      const path = req.url ?? "/";
      const dataset = DATASETS[id];
      const review = dataset && findReview(id, dataset.reviews, reviewId);
      if (!review) return json(res, 404, errorEnvelope(404, path));
      replyAnswer(res, path, 200, () =>
        withdrawReply(id, dataset.detail.store, review),
      );
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/reviews\/([^/]+)\/reply\/draft$/,
    handler: ([id, reviewId], req, res) => {
      withBody<ReviewReplyDraftRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        if (!hasCookie(req, METADATA_AI_COOKIE, "1")) {
          return json(
            res,
            409,
            errorEnvelope(409, path, "AI features require OPENAI_API_KEY"),
          );
        }
        const dataset = DATASETS[id];
        const review = dataset && findReview(id, dataset.reviews, reviewId);
        if (!review) return json(res, 404, errorEnvelope(404, path));
        const draft =
          dataset.detail.store === "GOOGLE_PLAY"
            ? REVIEW_REPLY_DRAFT_PLAY
            : REVIEW_REPLY_DRAFT;
        json(
          res,
          201,
          draftReply(id, review, body, draft, {
            model: METADATA_AI_MODEL,
            truncated: hasCookie(req, REPLY_TRUNCATED_COOKIE, "1"),
          }),
        );
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/reviews\/([^/]+)\/translation$/,
    handler: ([id, reviewId], req, res) => {
      withBody<ReviewTranslationRequest>(req, res, (body) => {
        const path = req.url ?? "/";
        const dataset = DATASETS[id];
        const review = dataset && findReview(id, dataset.reviews, reviewId);
        if (!review) return json(res, 404, errorEnvelope(404, path));
        if (review.translation?.language === body.language) {
          return json(res, 201, review.translation);
        }
        if (!hasCookie(req, METADATA_AI_COOKIE, "1")) {
          return json(
            res,
            409,
            errorEnvelope(409, path, "AI features require OPENAI_API_KEY"),
          );
        }
        json(
          res,
          201,
          translateReviewIn(id, review, body.language, REVIEW_TRANSLATION_EN),
        );
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/__reset\/review-replies\/([^/]+)$/,
    handler: ([id], _req, res) => {
      resetReviewReplies(id);
      json(res, 200, { reset: true });
    },
  },
  actionList(/^\/actions$/),
  {
    method: "GET",
    pattern: /^\/actions\/activity$/,
    handler: (_p, req, res) => {
      const activity = actionsUngenerated(req)
        ? EMPTY_ACTION_ACTIVITY
        : actionsCrowded(req)
          ? SPARSE_ACTION_ACTIVITY
          : ACTION_ACTIVITY;
      const token = cookieValue(req, "e2e_activity_hold");
      if (!token) return json(res, 200, activity);
      void activityHold(token).promise.then(() => json(res, 200, activity));
    },
  },
  {
    method: "GET",
    pattern: /^\/actions\/summary$/,
    handler: (_p, req, res) => followActionRun(req, res),
  },
  {
    method: "GET",
    pattern: /^\/actions\/ai-status$/,
    handler: (_p, _req, res) =>
      json(res, 200, { configured: false, model: null }),
  },
  actionList(/^\/apps\/([^/]+)\/actions$/),
  {
    method: "POST",
    pattern: /^\/actions\/run$/,
    handler: (_p, _req, res) =>
      json(
        res,
        202,
        { queued: true, jobId: "actions~ws_default" },
        {
          "set-cookie": `actions_run_finishing=${new Date().toISOString()}; Path=/`,
        },
      ),
  },
  {
    method: "GET",
    pattern: /^\/actions\/([^/]+)$/,
    handler: (params, req, res) => {
      const action = actionRows(req).find((row) => row.id === params[0]);
      if (!action) return json(res, 404, errorEnvelope(404, req.url ?? "/"));
      json(res, 200, actionDetail(action));
    },
  },
  {
    method: "PATCH",
    pattern: /^\/actions$/,
    handler: (_params, req, res) => {
      withBody<ActionTransitionBody & { ids: string[] }>(req, res, (body) => {
        if (body.ids.includes("act-degraded")) {
          return json(res, 500, errorEnvelope(500, req.url ?? "/"));
        }
        const result: ActionBulkUpdateResult = {
          items: [],
          missing: [],
          conflicts: [],
        };
        for (const id of body.ids) {
          const action = actionRows(req).find((row) => row.id === id);
          if (!action) {
            result.missing.push(id);
          } else if (action.status === "RESOLVED" && body.status !== "OPEN") {
            result.conflicts.push(id);
          } else {
            transition(action, body);
            result.items.push(action);
          }
        }
        json(res, 200, result);
      });
    },
  },
  {
    method: "PATCH",
    pattern: /^\/actions\/([^/]+)$/,
    handler: (params, req, res) => {
      withBody<ActionTransitionBody>(req, res, (body) => {
        const path = req.url ?? "/";
        const action = actionRows(req).find((row) => row.id === params[0]);
        if (!action) return json(res, 404, errorEnvelope(404, path));
        if (action.id === "act-degraded") {
          return json(res, 500, errorEnvelope(500, path));
        }
        transition(action, body);
        json(res, 200, action);
      });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/refresh$/,
    handler: (params, req, res) => {
      const detail = DATASETS[params[0]]?.detail;
      if (detail && hasCookie(req, DELISTED_COOKIE, detail.id)) {
        return json(
          res,
          404,
          errorEnvelope(
            404,
            req.url ?? "/",
            `The App Store has no app ${detail.storeAppId}.`,
          ),
        );
      }
      const country = new URL(
        req.url ?? "/",
        "http://localhost",
      ).searchParams.get("country");
      if (country === "pl") {
        return json(res, 200, {
          snapshotId: "snap-pl",
          changes: [{ field: "title", before: 8, after: 18 }],
          country: "pl",
        });
      }
      const pricedRefresh = PRICED_REFRESHES.get(params[0]);
      if (pricedRefresh) {
        return json(res, 200, {
          snapshotId: `snap-${params[0]}`,
          changes: [
            { field: "price", before: "0", after: pricedRefresh.price },
          ],
          country: "us",
          currency: pricedRefresh.currency,
        });
      }
      if (params[0] === "app-gp") {
        return json(res, 200, {
          snapshotId: "snap-gp",
          changes: [
            { field: "ratingAvg", before: 3.1, after: 4.31881 },
            { field: "ratingCount", before: 100, after: 66487 },
            { field: "installs", before: 1000, after: 1200000 },
            { field: "version", before: "1.0.0", after: "9.1.0" },
            { field: "price", before: "1.99", after: "0" },
          ],
          country: "us",
          currency: "USD",
        });
      }
      if (params[0] === "app-2") {
        return json(res, 200, {
          snapshotId: "snap-2",
          changes: [
            {
              field: "icon",
              before: "https://is1-ssl.mzstatic.com/image/thumb/a/icon.png",
              after: "https://is1-ssl.mzstatic.com/image/thumb/b/icon.png",
            },
            {
              field: "screenshotImages",
              before: "8 screenshots",
              after: "8 screenshots, reordered",
            },
            {
              field: "inAppEvents",
              before: null,
              after: null,
              detail: {
                kind: "events",
                added: [
                  {
                    appEventId: "e1",
                    title: "Double XP weekend",
                    kind: "SPECIAL_EVENT",
                    badge: "AVAILABLE",
                    startsAt: "2026-11-20T00:00:00.000Z",
                    endsAt: "2026-11-27T00:00:00.000Z",
                  },
                ],
                removed: [],
              },
            },
          ],
          country: "us",
        });
      }
      return json(res, 200, { snapshotId: "snap-1", changes: [] });
    },
  },
  {
    method: "POST",
    pattern: /^\/apps\/([^/]+)\/run-daily$/,
    handler: (_p, _q, res) =>
      json(res, 202, {
        enqueued: { apps: 1, keywords: 5, categories: 1, reviews: 1 },
      }),
  },
  {
    method: "POST",
    pattern: /^\/__echo\/request$/,
    handler: (_p, req, res) => echoRequest(req, res),
  },
];

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
  await delayFromCookie(req, API_LATENCY_COOKIE);
  if (
    hasCookie(req, SESSION_COOKIE, STALE_SESSION) &&
    !ANSWERED_WITHOUT_A_SESSION.test(pathname)
  ) {
    return json(
      res,
      401,
      errorEnvelope(401, req.url ?? "/", "Not authenticated"),
    );
  }
  if (refusedByTheDay(req, pathname)) {
    return json(res, 429, dayBudgetEnvelope(req.url ?? "/"));
  }
  if (busyOnce(req, pathname)) {
    return json(
      res,
      503,
      { ...errorEnvelope(503, req.url ?? "/"), retryAfterSeconds: 1 },
      { "retry-after": "1" },
    );
  }
  if (req.method === "GET" && missesTurn(req, pathname)) {
    return json(
      res,
      503,
      {
        ...errorEnvelope(503, req.url ?? "/"),
        retryAfterSeconds: 1,
        notStarted: true,
      },
      { "retry-after": "1" },
    );
  }
  for (const route of routes) {
    if (route.method !== req.method) continue;
    const match = pathname.match(route.pattern);
    if (match) return route.handler(match.slice(1), req, res);
  }
  json(res, 404, errorEnvelope(404, req.url ?? "/"));
});

server.listen(PORT, () => {
  process.stdout.write(`mock-api listening on ${PORT}\n`);
});
