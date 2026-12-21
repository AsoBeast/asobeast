import { Injectable, Logger } from '@nestjs/common';
import {
  ActionFunnelReader,
  emptyFunnel,
  type ActionFunnel,
} from './action-funnel';
import { ConfigService } from '@nestjs/config';
import {
  AuditCheckStatus,
  ChangeField,
  DailyBudget,
  MetadataFieldAudit,
  Store,
  TrackedKeywordItem,
  visibility,
} from '@asobeast/shared';
import type { ActionCoverageRow } from '../metadata/listing-audit-builder';
import { AUDIT_FACTOR_LABELS } from '../audit/rubric';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { KeywordsService } from '../keywords/keywords.service';
import { KeywordPlacements } from '../metadata/keyword-placements';
import { MetadataService } from '../metadata/metadata.service';
import { SerpSnapshotDay } from '../rankings/serp-movers';
import { serpVolatilities } from '../keywords/keyword-volatility';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import {
  ActionCompetitor,
  ActionCompetitorChange,
  competitorContext,
  CompetitorRows,
  homeKeywordIds,
  loadCompetitorRows,
} from './action-competitors';
import { HOME_LISTING } from '../apps/listing';
import {
  ChangeEventRow,
  changeEventsOf,
  loadChangeEventRows,
} from './action-change-events';
import {
  type MarketCapture,
  type Release,
  releasesSince,
} from '../apps/release-attribution';
import { TOP_TEN_ROWS } from '../rankings/top-ten';
import {
  ActionMarketMetadata,
  auditMarkets,
  metadataMarkets,
} from './action-market-metadata';
import { loadHeldFingerprints } from './held-fingerprints';
import {
  KeywordFieldSave,
  loadKeywordFieldSaves,
} from './action-keyword-field-saves';
import { KEYWORD_FIELD_RELEASE_DAYS } from './rules/indexed-changes';
import { AnchorsByFingerprint, loadAnchors } from './action-anchors';
import { loadRepliedNamedReviews } from './action-named-reviews';
import { loadReviewCaptureStarts } from './action-review-capture';
import { loadRevisionChanges } from './action-search-changes';
import { loadMarketRatings } from './action-market-ratings';

export interface ActionAuditCheck {
  id: string;
  label: string;
  status: AuditCheckStatus;
  score: number | null;
}

export interface ActionAuditFactor {
  id: string;
  label: string;
  weight: number;
  score: number | null;
  confidence: number;
  checks: ActionAuditCheck[];
}

export interface ActionAuditSnapshot {
  date: string;
  overall: number | null;
  coveredWeight: number;
  totalWeight: number;
  factors: ActionAuditFactor[];
}

export interface ActionRankingDay {
  date: string;
  position: number | null;
  depth?: number;
  resultCount?: number | null;
}

export interface ActionVisibilityPoint {
  date: string;
  visibility: number;
}

export interface ActionChangeEvent {
  field: ChangeField;
  country: string;
  capturedAt: Date;
}

export interface ActionReview {
  id: string;
  score: number;
  title: string | null;
  text: string;
  version: string | null;
  reviewedAt: Date | null;
  repliedAt: Date | null;
  replyCheckedAt: Date | null;
}

interface DerivedMetadata {
  coverage: ActionCoverageRow[];
  fields: MetadataFieldAudit[];
  placements: KeywordPlacements;
  subtitleUnread: boolean;
  markets: ActionMarketMetadata[];
}

export interface ActionContextApp {
  id: string;
  name: string | null;
  store: Store;
  storeAppId: string;
  country: string;
  defaultLocalization: string | null;
  recordedLocalizations: ReadonlySet<string>;
  delisted: boolean;
  unlistedMarkets: ReadonlySet<string>;
  trackedKeywords: TrackedKeywordItem[];
  keywordsByCountry: Map<string, TrackedKeywordItem[]>;
  coverage: ActionCoverageRow[];
  metadataFields: MetadataFieldAudit[];
  placements: KeywordPlacements;
  subtitleUnread: boolean;
  marketMetadata: ActionMarketMetadata[];
  heldLintFingerprints: ReadonlySet<string>;
  heldCappedFingerprints: ReadonlySet<string>;
  storedThemes: ReadonlySet<string>;
  declinedKeywordFingerprints: ReadonlySet<string>;
  movedKeywordFingerprints: ReadonlySet<string>;
  anchors: AnchorsByFingerprint;
  audit: ActionAuditSnapshot | null;
  changeEvents: ActionChangeEvent[];
  keywordFieldSaves: readonly KeywordFieldSave[];
  visibilityByCountry: Map<string, ActionVisibilityPoint[]>;
  rankingDaysByKeyword: Map<string, ActionRankingDay[]>;
  serpDaysByKeyword: Map<string, SerpSnapshotDay[]>;
  volatilityByKeyword: Map<string, number | null>;
  competitorAppIdsByStoreAppId: Map<string, string>;
  competitors: ActionCompetitor[];
  competitorChanges: ActionCompetitorChange[];
  competitorRankingDays: Map<string, ActionRankingDay[]>;
  reviews: ActionReview[];
  reviewsCapturedSince: Date | null;
  repliedNamedReviews: ReadonlySet<string>;
  latestVersion: string | null;
  previousVersion: string | null;
  latestStoreUpdatedAt: Date | null;
  releases: Release[];
  marketRatings: MarketCapture[];
  competitorUpdatedAt: Date[];
  funnel: ActionFunnel;
}

export interface ActionContext {
  workspaceId: string;
  apps: ActionContextApp[];
  budget: DailyBudget;
  reviewScoreMax: number;
  rankDropThreshold: number;
  searchRevisionChanges: ReadonlyMap<Store, readonly Date[]>;
}

export const CONTEXT_WINDOW_DAYS = 35;
export const CONTEXT_SERP_WINDOW_DAYS = 8;

interface SlimFactor {
  id: string;
  score: number | null;
  weight: number;
  confidence?: unknown;
  checks?: unknown;
}

const AUDIT_CHECK_STATUSES: readonly AuditCheckStatus[] = [
  'pass',
  'warn',
  'fail',
  'unanswered',
];

interface RankingRow {
  appId: string;
  keywordId: string;
  date: Date;
  position: number | null;
  depth: number;
  resultCount?: number | null;
}

const dateKey = (date: Date): string => date.toISOString().slice(0, 10);

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const daysAgo = (now: Date, days: number): Date =>
  new Date(now.getTime() - days * 86_400_000);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function isSlimFactor(value: unknown): value is SlimFactor {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.weight === 'number' &&
    (value.score === null || typeof value.score === 'number')
  );
}

function isSlimCheck(value: unknown): value is ActionAuditCheck {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    AUDIT_CHECK_STATUSES.some((status) => status === value.status) &&
    (value.score === null || typeof value.score === 'number')
  );
}

const slimChecks = (checks: unknown): ActionAuditCheck[] =>
  Array.isArray(checks)
    ? checks
        .filter(isSlimCheck)
        .map(({ id, label, status, score }) => ({ id, label, status, score }))
    : [];

function toAuditSnapshot(
  row: {
    date: Date;
    overall: number | null;
    coveredWeight: number;
    totalWeight: number;
    factors: unknown;
  } | null,
): ActionAuditSnapshot | null {
  if (!row || !Array.isArray(row.factors)) return null;
  return {
    date: dateKey(row.date),
    overall: row.overall,
    coveredWeight: row.coveredWeight,
    totalWeight: row.totalWeight,
    factors: row.factors.filter(isSlimFactor).map((factor) => ({
      id: factor.id,
      label: AUDIT_FACTOR_LABELS[factor.id] ?? factor.id,
      weight: factor.weight,
      score: factor.score,
      confidence: typeof factor.confidence === 'number' ? factor.confidence : 1,
      checks: slimChecks(factor.checks),
    })),
  };
}

function groupBy<T, K>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const grouped = new Map<K, T[]>();
  for (const row of rows) {
    const bucket = grouped.get(key(row));
    if (bucket) {
      bucket.push(row);
    } else {
      grouped.set(key(row), [row]);
    }
  }
  return grouped;
}

export function visibilitySeries(
  keywords: TrackedKeywordItem[],
  rankings: RankingRow[],
): ActionVisibilityPoint[] {
  const traffic = new Map(
    keywords.map((keyword) => [keyword.keywordId, keyword.traffic]),
  );
  const tracked = new Set(keywords.map((keyword) => keyword.keywordId));
  const byDate = groupBy(
    rankings.filter((row) => tracked.has(row.keywordId)),
    (row) => dateKey(row.date),
  );

  return [...byDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, rows]) => ({
      date,
      visibility: visibility(
        rows.map((row) => ({
          traffic: traffic.get(row.keywordId) ?? null,
          position: row.position,
        })),
      ),
    }));
}

interface DerivedApp {
  tracked: TrackedKeywordItem[];
  metadata: DerivedMetadata;
}

@Injectable()
export class ActionContextLoader {
  private readonly logger = new Logger(ActionContextLoader.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly keywords: KeywordsService,
    private readonly metadata: MetadataService,
    private readonly workspace: WorkspaceContext,
    private readonly funnels: ActionFunnelReader,
  ) {}

  async load(
    budget: DailyBudget,
    now: Date,
    onlyAppIds?: readonly string[],
  ): Promise<ActionContext> {
    const apps = await this.prisma.app.findMany({
      where: {
        isCompetitor: false,
        ...(onlyAppIds ? { id: { in: [...onlyAppIds] } } : {}),
      },
      select: {
        id: true,
        name: true,
        store: true,
        storeAppId: true,
        country: true,
        delistedAt: true,
        unlistedMarkets: true,
        defaultLocalization: true,
        appLocalizations: { select: { localization: true } },
        competitors: { select: { id: true, storeAppId: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const base: ActionContext = {
      workspaceId: this.workspace.require('action generation'),
      apps: [],
      budget,
      reviewScoreMax: this.config.get('ALERT_REVIEW_SCORE_MAX', {
        infer: true,
      }),
      rankDropThreshold: this.config.get('ALERT_RANK_DROP_THRESHOLD', {
        infer: true,
      }),
      searchRevisionChanges: new Map(),
    };
    if (apps.length === 0) return base;

    const appIds = apps.map((app) => app.id);
    const from = daysAgo(now, CONTEXT_WINDOW_DAYS);
    const serpFrom = daysAgo(now, CONTEXT_SERP_WINDOW_DAYS);

    const [rankings, changeEvents, reviews] = await Promise.all([
      this.prisma.keywordRanking.findMany({
        where: { appId: { in: appIds }, date: { gte: from } },
        select: {
          appId: true,
          keywordId: true,
          date: true,
          position: true,
          depth: true,
          resultCount: true,
        },
        orderBy: { date: 'asc' },
      }),
      loadChangeEventRows(this.prisma, appIds, from),
      this.prisma.review.findMany({
        where: {
          appId: { in: appIds },
          OR: [
            { reviewedAt: { gte: from } },
            { reviewedAt: null, createdAt: { gte: from } },
          ],
        },
        select: {
          id: true,
          appId: true,
          score: true,
          title: true,
          text: true,
          version: true,
          reviewedAt: true,
          repliedAt: true,
          replyCheckedAt: true,
        },
        orderBy: { reviewedAt: 'desc' },
      }),
    ]);
    const [auditScores, snapshots, marketsByApp] = await Promise.all([
      this.prisma.auditScore.findMany({
        where: { appId: { in: appIds } },
        orderBy: { date: 'desc' },
        distinct: ['appId'],
      }),
      this.prisma.appSnapshot.findMany({
        where: {
          appId: { in: appIds },
          ...HOME_LISTING,
          capturedAt: { gte: from },
        },
        select: {
          appId: true,
          version: true,
          capturedAt: true,
          storeUpdatedAt: true,
        },
        orderBy: { capturedAt: 'desc' },
      }),
      loadMarketRatings(this.prisma, apps, now),
    ]);
    const [held, searchRevisionChanges, keywordFieldSaves] = await Promise.all([
      loadHeldFingerprints(this.prisma, appIds, now),
      loadRevisionChanges(this.prisma),
      loadKeywordFieldSaves(
        this.prisma,
        appIds,
        daysAgo(now, CONTEXT_WINDOW_DAYS + KEYWORD_FIELD_RELEASE_DAYS),
      ),
    ]);
    const [anchors, reviewCaptureStarts, repliedNamedReviews] =
      await Promise.all([
        loadAnchors(this.prisma, appIds),
        loadReviewCaptureStarts(this.prisma, appIds),
        loadRepliedNamedReviews(this.prisma, appIds),
      ]);

    const rankingsByApp = groupBy(rankings, (row) => row.appId);
    const changesByApp = groupBy(changeEvents, (row) => row.appId);
    const reviewsByApp = groupBy(reviews, (row) => row.appId);
    const auditByApp = new Map(auditScores.map((row) => [row.appId, row]));
    const versionsByApp = groupBy(snapshots, (row) => row.appId);

    const live: Array<{ app: (typeof apps)[number] } & DerivedApp> = [];
    for (const app of apps) {
      const rows = await this.derive(app);
      if (rows !== null) live.push({ app, ...rows });
    }
    if (live.length === 0) return base;

    const keywordIds = [
      ...new Set(
        live.flatMap((entry) => entry.tracked.map((item) => item.keywordId)),
      ),
    ];
    const homeIds = homeKeywordIds(live);
    const [serpEntries, volatility, competitorRows] = await Promise.all([
      keywordIds.length === 0
        ? Promise.resolve([])
        : this.prisma.serpEntry.findMany({
            where: {
              keywordId: { in: keywordIds },
              date: { gte: serpFrom },
              ...TOP_TEN_ROWS,
            },
            select: {
              keywordId: true,
              date: true,
              position: true,
              storeAppId: true,
              title: true,
            },
            orderBy: [{ date: 'asc' }, { position: 'asc' }],
          }),
      serpVolatilities(this.prisma, keywordIds),
      loadCompetitorRows(this.prisma, live, rankingsByApp, now),
    ]);

    const serpByKeyword = groupBy(serpEntries, (row) => row.keywordId);
    const funnels = await this.funnels.forApps(
      live.map(({ app }) => app),
      now,
      CONTEXT_WINDOW_DAYS,
    );

    return {
      ...base,
      searchRevisionChanges,
      apps: live.map(({ app, tracked, metadata }) =>
        this.buildApp(
          app,
          tracked,
          metadata,
          {
            rankings: rankingsByApp.get(app.id) ?? [],
            changes: changesByApp.get(app.id) ?? [],
            reviews: reviewsByApp.get(app.id) ?? [],
            reviewsCapturedSince: reviewCaptureStarts.get(app.id) ?? null,
            repliedNamedReviews,
            audit: auditByApp.get(app.id) ?? null,
            versions: versionsByApp.get(app.id) ?? [],
            marketRatings: marketsByApp.get(app.id) ?? [],
            windowFrom: from,
            competitors: competitorRows,
            homeKeywordIds: homeIds.get(app.id) ?? new Set(),
            heldLint: held.lint.get(app.id) ?? new Set(),
            heldCapped: held.capped.get(app.id) ?? new Set(),
            declined: held.declined.get(app.id) ?? new Set(),
            moved: held.moved.get(app.id) ?? new Set(),
            themes: held.themes.get(app.id) ?? new Set(),
            keywordFieldSaves: keywordFieldSaves.get(app.id) ?? [],
            anchors: anchors.get(app.id) ?? new Map(),
          },
          serpByKeyword,
          volatility,
          funnels.get(app.id) ?? emptyFunnel(now),
        ),
      ),
    };
  }

  private async derive(app: {
    id: string;
    country: string;
  }): Promise<DerivedApp | null> {
    try {
      const tracked = await this.keywords.listTracked(
        app.id,
        undefined,
        undefined,
        { brandFacts: true },
      );
      const listings = await this.metadata.listingsOf(app.id, tracked);
      const home = await this.metadata.auditForActions(
        app.id,
        app.country,
        listings,
      );
      const markets = await auditMarkets(
        metadataMarkets(app.country, tracked),
        (country) => this.metadata.auditForActions(app.id, country, listings),
        (country, error) =>
          this.logger.debug(
            `no ${country} metadata for app ${app.id} in this action run: ${messageOf(error)}`,
          ),
      );
      return {
        tracked,
        metadata: {
          coverage: home.coverage,
          fields: home.fields,
          placements: home.placements,
          subtitleUnread: home.subtitleUnread,
          markets,
        },
      };
    } catch (error) {
      this.logger.error(
        `skipping app ${app.id} in this action run: ${messageOf(error)}`,
      );
      return null;
    }
  }

  private buildApp(
    app: {
      id: string;
      name: string | null;
      store: Store;
      storeAppId: string;
      country: string;
      delistedAt: Date | null;
      unlistedMarkets: string[];
      defaultLocalization: string | null;
      appLocalizations: Array<{ localization: string }>;
      competitors: Array<{
        id: string;
        storeAppId: string;
        name: string | null;
      }>;
    },
    trackedKeywords: TrackedKeywordItem[],
    metadata: DerivedMetadata,
    rows: {
      rankings: RankingRow[];
      changes: ChangeEventRow[];
      reviews: ActionReview[];
      reviewsCapturedSince: Date | null;
      repliedNamedReviews: ReadonlySet<string>;
      audit: {
        date: Date;
        overall: number | null;
        coveredWeight: number;
        totalWeight: number;
        factors: unknown;
      } | null;
      versions: Array<{
        version: string | null;
        capturedAt: Date;
        storeUpdatedAt: Date | null;
      }>;
      marketRatings: MarketCapture[];
      windowFrom: Date;
      competitors: CompetitorRows;
      homeKeywordIds: ReadonlySet<string>;
      heldLint: ReadonlySet<string>;
      heldCapped: ReadonlySet<string>;
      declined: ReadonlySet<string>;
      moved: ReadonlySet<string>;
      themes: ReadonlySet<string>;
      keywordFieldSaves: readonly KeywordFieldSave[];
      anchors: AnchorsByFingerprint;
    },
    serpByKeyword: Map<
      string,
      Array<{
        date: Date;
        position: number;
        storeAppId: string;
        title: string;
      }>
    >,
    volatility: Map<string, number | null>,
    funnel: ActionFunnel,
  ): ActionContextApp {
    const keywordsByCountry = groupBy(
      trackedKeywords,
      (keyword) => keyword.country,
    );
    const rankingsByKeyword = groupBy(rows.rankings, (row) => row.keywordId);
    const versions = rows.versions
      .map((row) => row.version)
      .filter((version): version is string => Boolean(version));
    const distinctVersions = [...new Set(versions)];

    const rankingDaysByKeyword = new Map<string, ActionRankingDay[]>();
    const serpDaysByKeyword = new Map<string, SerpSnapshotDay[]>();
    const volatilityByKeyword = new Map<string, number | null>();
    for (const keyword of trackedKeywords) {
      rankingDaysByKeyword.set(
        keyword.keywordId,
        (rankingsByKeyword.get(keyword.keywordId) ?? []).map((row) => ({
          date: dateKey(row.date),
          position: row.position,
          depth: row.depth,
          resultCount: row.resultCount,
        })),
      );
      const entries = groupBy(
        serpByKeyword.get(keyword.keywordId) ?? [],
        (row) => dateKey(row.date),
      );
      serpDaysByKeyword.set(
        keyword.keywordId,
        [...entries.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([date, dayEntries]) => ({
            date,
            entries: dayEntries.map((entry) => ({
              position: entry.position,
              storeAppId: entry.storeAppId,
              title: entry.title,
            })),
          })),
      );
      volatilityByKeyword.set(
        keyword.keywordId,
        volatility.get(keyword.keywordId) ?? null,
      );
    }

    const visibilityByCountry = new Map<string, ActionVisibilityPoint[]>();
    for (const [country, keywords] of keywordsByCountry) {
      visibilityByCountry.set(
        country,
        visibilitySeries(keywords, rows.rankings),
      );
    }

    return {
      id: app.id,
      name: app.name,
      store: app.store,
      storeAppId: app.storeAppId,
      country: app.country,
      defaultLocalization: app.defaultLocalization,
      recordedLocalizations: new Set(
        app.appLocalizations.map((row) => row.localization),
      ),
      delisted: app.delistedAt !== null,
      unlistedMarkets: new Set(app.unlistedMarkets),
      trackedKeywords,
      keywordsByCountry,
      coverage: metadata.coverage,
      metadataFields: metadata.fields,
      placements: metadata.placements,
      subtitleUnread: metadata.subtitleUnread,
      marketMetadata: metadata.markets,
      heldLintFingerprints: rows.heldLint,
      heldCappedFingerprints: rows.heldCapped,
      storedThemes: rows.themes,
      declinedKeywordFingerprints: rows.declined,
      movedKeywordFingerprints: rows.moved,
      anchors: rows.anchors,
      audit: toAuditSnapshot(rows.audit),
      changeEvents: changeEventsOf(rows.changes, app.country),
      keywordFieldSaves: rows.keywordFieldSaves,
      visibilityByCountry,
      rankingDaysByKeyword,
      serpDaysByKeyword,
      volatilityByKeyword,
      competitorAppIdsByStoreAppId: new Map(
        app.competitors.map((competitor) => [
          competitor.storeAppId,
          competitor.id,
        ]),
      ),
      ...competitorContext(
        app.competitors,
        rows.homeKeywordIds,
        rows.competitors,
      ),
      reviews: rows.reviews,
      reviewsCapturedSince: rows.reviewsCapturedSince,
      repliedNamedReviews: rows.repliedNamedReviews,
      latestVersion: distinctVersions[0] ?? null,
      previousVersion: distinctVersions[1] ?? null,
      latestStoreUpdatedAt:
        rows.versions.find((row) => row.storeUpdatedAt !== null)
          ?.storeUpdatedAt ?? null,
      releases: releasesSince(rows.versions, rows.windowFrom),
      marketRatings: rows.marketRatings,
      funnel,
    };
  }
}
