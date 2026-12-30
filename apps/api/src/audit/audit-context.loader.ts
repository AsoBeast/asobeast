import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppSnapshot, Prisma, Store } from '@prisma/client';
import { tokenize, TrackedKeywordItem } from '@asobeast/shared';
import { storeOwnNames } from '../metadata/own-names';
import { AnalyticsService } from '../analytics/analytics.service';
import { Env } from '../config/env';
import { defaultListingLanguages } from '../keywords/listing-languages';
import { KeywordFieldService } from '../keywords/keyword-field.service';
import { KeywordsService } from '../keywords/keywords.service';
import { MissingListingError } from '../apps/missing-listing';
import { MetadataService } from '../metadata/metadata.service';
import type { KeywordPlacements } from '../metadata/keyword-placements';
import { PrismaService } from '../prisma/prisma.service';
import { ScreenshotsService } from '../screenshots/screenshots.service';
import { pageExtractFacts } from '../store-providers/page-extract-facts';
import { extractRawFacts, showsNoAds } from '../store-providers/raw-facts';
import { effectiveRun } from './audit-run-state';
import { AuditAiService } from './audit-ai.service';
import { readCaptionTexts } from './screenshot-captions';
import {
  AuditCompetitor,
  AuditContext,
  AuditCreativeState,
  AuditExtract,
  AuditKeyword,
  AuditVisibility,
  DAY_MS,
  FeaturingReads,
} from './audit-scoring';
import {
  CompetitorIcon,
  CreativeInputs,
  creativeFingerprint,
  MAX_COMPETITOR_ICONS,
  readStoredCreative,
} from './creative/creative-observations';
import {
  HOME_LISTING,
  LATEST_HOME_LISTING,
  NEWEST_FIRST,
} from '../apps/listing';

export interface AuditApp {
  id: string;
  store: Store;
  country: string;
  defaultLocalization: string | null;
  name: string | null;
  isCompetitor: boolean;
  storeAppId: string;
}

export const REVIEW_WINDOW_DAYS = 90;
export const VISIBILITY_WINDOW_DAYS = 8;
export const VISIBILITY_TREND_DAYS = 7;

const iconCompetitors = (
  competitors: { id: string; iconUrl: string | null }[],
): CompetitorIcon[] =>
  competitors
    .flatMap(({ id, iconUrl }) =>
      iconUrl === null ? [] : [{ appId: id, iconUrl }],
    )
    .slice(0, MAX_COMPETITOR_ICONS);

const extractOf = (
  snapshot: AppSnapshot | null,
  fallback: boolean,
): AuditExtract | null => {
  if (snapshot === null) {
    return null;
  }
  const facts = pageExtractFacts(snapshot.raw);
  return facts === null
    ? null
    : { facts, asOf: snapshot.capturedAt.toISOString().slice(0, 10), fallback };
};

@Injectable()
export class AuditContextLoader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly keywords: KeywordsService,
    private readonly keywordFields: KeywordFieldService,
    private readonly auditAi: AuditAiService,
    private readonly analytics: AnalyticsService,
    private readonly config: ConfigService<Env, true>,
    private readonly screenshots: ScreenshotsService,
    private readonly metadata: MetadataService,
  ) {}

  async app(appId: string): Promise<AuditApp> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        store: true,
        country: true,
        defaultLocalization: true,
        name: true,
        isCompetitor: true,
        storeAppId: true,
      },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    return app;
  }

  private async keywordField(app: AuditApp): Promise<string | null> {
    if (app.store !== Store.APP_STORE) {
      return null;
    }
    const { phrases } = await this.keywordFields.getKeywordField(app.id);
    return phrases.join(',') || null;
  }

  private async placements(
    app: AuditApp,
    tracked: readonly TrackedKeywordItem[],
  ): Promise<KeywordPlacements> {
    try {
      const { placements } = await this.metadata.auditForActions(
        app.id,
        app.country,
        await this.metadata.listingsOf(app.id, tracked),
      );
      return placements;
    } catch (error) {
      if (error instanceof MissingListingError) return new Map();
      throw error;
    }
  }

  private async screenshotCaptions(app: AuditApp): Promise<string[] | null> {
    if (app.store !== Store.APP_STORE) {
      return null;
    }
    const { screenshots } = await this.screenshots.forApp(app.id);
    return readCaptionTexts(screenshots);
  }

  private async featuring(app: AuditApp): Promise<FeaturingReads | null> {
    if (app.store !== Store.APP_STORE) {
      return null;
    }
    const connection = await this.prisma.storeConnection.findFirst({
      where: { store: Store.APP_STORE },
      select: { status: true },
    });
    if (!connection || connection.status === 'rejected') {
      return null;
    }
    const row = await this.prisma.featuringSync.findFirst({
      where: { appId: app.id },
    });
    if (!row?.readAt) {
      return null;
    }
    return {
      draftNominations: row.draftNominations,
      submittedNominations: row.submittedNominations,
      submittedDate: row.submittedDate,
      publishStartDate: row.publishStartDate,
      publishEndDate: row.publishEndDate,
      promoFilled: row.promoFilled,
      promoTotal: row.promoTotal,
      roleRefused: row.roleRefused,
      nominationsError: row.nominationsError,
      promoError: row.promoError,
      events: row.eventsReadAt
        ? {
            nextStart: row.eventsNextStart,
            nextEnd: row.eventsNextEnd,
            lastEnd: row.lastEventEnd,
            inReview: row.eventsInReview,
            drafts: row.eventsDraft,
          }
        : null,
      eventsError: row.eventsError,
      readAt: row.readAt,
      eventsReadAt: row.eventsReadAt,
    };
  }

  private async visibility(appId: string): Promise<AuditVisibility> {
    const from = new Date(Date.now() - VISIBILITY_WINDOW_DAYS * DAY_MS);
    const { points } = await this.analytics.history(appId, {
      from: from.toISOString().slice(0, 10),
    });
    const latest = points.at(-1) ?? null;
    if (latest === null) {
      return { latest: null, latestDate: null, weekAgo: null };
    }
    const cutoff = new Date(
      new Date(latest.date).getTime() - VISIBILITY_TREND_DAYS * DAY_MS,
    );
    const earlier = points.filter(
      (point) => new Date(point.date).getTime() <= cutoff.getTime(),
    );
    return {
      latest: latest.visibility,
      latestDate: latest.date,
      weekAgo: earlier.at(-1)?.visibility ?? null,
    };
  }

  async creativeInputs(appId: string): Promise<CreativeInputs> {
    const app = await this.app(appId);
    const [latest, competitors] = await Promise.all([
      this.prisma.appSnapshot.findFirst({
        where: { appId, ...HOME_LISTING },
        orderBy: NEWEST_FIRST,
      }),
      this.prisma.app.findMany({
        where: { primaryAppId: appId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          store: true,
          snapshots: {
            ...LATEST_HOME_LISTING,
            select: { raw: true },
          },
        },
      }),
    ]);
    const facts = extractRawFacts(app.store, latest?.raw);
    return {
      store: app.store,
      country: app.country,
      title: latest?.title ?? '',
      iconUrl: facts.iconUrl,
      screenshotUrls: facts.screenshotUrls,
      competitorIcons: iconCompetitors(
        competitors.map((competitor) => ({
          id: competitor.id,
          iconUrl: extractRawFacts(
            competitor.store,
            competitor.snapshots[0]?.raw,
          ).iconUrl,
        })),
      ),
    };
  }

  private creativeState(
    inputs: CreativeInputs,
    insight: {
      observations: unknown;
      inputHash: string | null;
      generatedAt: Date | null;
      model: string;
    } | null,
  ): AuditCreativeState {
    const analysis = readStoredCreative(insight?.observations ?? null);
    const observations = analysis?.observations ?? null;
    const model = this.auditAi.model ?? insight?.model ?? null;
    return {
      observations,
      media: analysis?.media ?? null,
      inputs,
      analyzedAt: insight?.generatedAt ?? null,
      model: insight?.model ?? null,
      stale:
        observations !== null &&
        model !== null &&
        insight?.inputHash !== creativeFingerprint(inputs, model),
    };
  }

  private async extractSource(
    store: Store,
    appId: string,
    latest: AppSnapshot | null,
  ): Promise<{ snapshot: AppSnapshot | null; fallback: boolean }> {
    if (store !== Store.APP_STORE || latest === null) {
      return { snapshot: null, fallback: false };
    }
    if (pageExtractFacts(latest.raw) !== null) {
      return { snapshot: latest, fallback: false };
    }
    return {
      snapshot: await this.prisma.appSnapshot.findFirst({
        where: {
          appId,
          ...HOME_LISTING,
          raw: { path: ['pageExtract'], not: Prisma.AnyNull },
        },
        orderBy: NEWEST_FIRST,
      }),
      fallback: true,
    };
  }

  async load(appId: string): Promise<AuditContext> {
    const app = await this.app(appId);
    const reviewCutoff = new Date(Date.now() - REVIEW_WINDOW_DAYS * DAY_MS);
    const trackedKeywords = this.keywords.listTracked(
      appId,
      undefined,
      undefined,
      { brandFacts: true, coverageFacts: true },
    );

    const [
      latest,
      tracked,
      comparison,
      competitors,
      reviews,
      insight,
      keywordField,
      visibility,
      screenshotCaptions,
      featuring,
      placements,
    ] = await Promise.all([
      this.prisma.appSnapshot.findFirst({
        where: { appId, ...HOME_LISTING },
        orderBy: NEWEST_FIRST,
      }),
      trackedKeywords,
      this.keywords.compare(appId, false),
      this.prisma.app.findMany({
        where: { primaryAppId: appId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          store: true,
          snapshots: {
            ...LATEST_HOME_LISTING,
            select: {
              title: true,
              subtitle: true,
              ratingAvg: true,
              ratingCount: true,
              storeUpdatedAt: true,
              raw: true,
            },
          },
        },
      }),
      this.prisma.review.findMany({
        where: { appId, reviewedAt: { gte: reviewCutoff } },
        orderBy: { reviewedAt: 'desc' },
        select: {
          score: true,
          title: true,
          text: true,
          reviewedAt: true,
          repliedAt: true,
          replyCheckedAt: true,
        },
      }),
      this.prisma.auditInsight.findUnique({ where: { appId } }),
      this.keywordField(app),
      this.visibility(appId),
      this.screenshotCaptions(app),
      this.featuring(app),
      trackedKeywords.then((tracked) => this.placements(app, tracked)),
    ]);

    const active = tracked.filter(
      (item) => item.active && item.country === app.country,
    );
    const facts = extractRawFacts(app.store, latest?.raw);
    const { snapshot: extractSource, fallback } = await this.extractSource(
      app.store,
      appId,
      latest,
    );
    const extract = extractOf(extractSource, fallback);
    const mapped = competitors.map(toAuditCompetitor);
    const creative = this.creativeState(
      {
        store: app.store,
        country: app.country,
        title: latest?.title ?? '',
        iconUrl: facts.iconUrl,
        screenshotUrls: facts.screenshotUrls,
        competitorIcons: iconCompetitors(mapped),
      },
      insight,
    );

    return {
      appId,
      store: app.store,
      country: app.country,
      title: latest?.title ?? '',
      subtitle: latest?.subtitle ?? null,
      subtitleUnread: latest?.subtitleUnread ?? false,
      summary: latest?.summary ?? null,
      description: latest?.description ?? '',
      keywordField,
      ratingAvg: latest?.ratingAvg ?? null,
      ratingCount: latest?.ratingCount ?? null,
      storeUpdatedAt: latest?.storeUpdatedAt ?? null,
      paid: (latest?.price ?? 0) > 0,
      adFree: showsNoAds(latest?.raw),
      now: new Date(),
      rawFacts: facts,
      extract,
      featuring,
      keywords: active.map(toAuditKeyword),
      placements,
      visibility,
      comparison,
      competitors: mapped,
      reviews: reviews.map((review) => ({
        score: review.score,
        title: review.title,
        text: review.text,
        reviewedAt: review.reviewedAt,
        repliedAt: review.repliedAt,
        replyCheckedAt: review.replyCheckedAt,
      })),
      reviewScoreMax: this.config.get('ALERT_REVIEW_SCORE_MAX', {
        infer: true,
      }),
      brandTokens: tokenize(app.name ?? ''),
      ownNames: storeOwnNames(app.store, facts.developerName, app.storeAppId),
      languages: defaultListingLanguages(app),
      creative,
      screenshotCaptions,
      run: effectiveRun(insight, new Date()),
      aiStatus: {
        configured: this.auditAi.configured,
        model: insight?.model ?? this.auditAi.model,
        provider: this.auditAi.provider,
        generatedAt: insight?.generatedAt?.toISOString() ?? null,
        stale: creative.stale,
      },
    };
  }
}

const toAuditKeyword = (item: TrackedKeywordItem): AuditKeyword => ({
  id: item.keywordId,
  text: item.text,
  source: item.source,
  bucket: item.bucket,
  keywordClass: item.keywordClass ?? null,
  possibleBrand: item.possibleBrand,
  relevance: item.relevance ?? 0,
  position: item.latestPosition,
  traffic: item.traffic,
  volume: item.volume,
  opportunity: item.opportunity,
  uncovered: item.uncovered === true,
});

const toAuditCompetitor = (row: {
  id: string;
  name: string | null;
  store: Store;
  snapshots: {
    title: string | null;
    subtitle: string | null;
    ratingAvg: number | null;
    ratingCount: number | null;
    storeUpdatedAt: Date | null;
    raw: unknown;
  }[];
}): AuditCompetitor => {
  const snapshot = row.snapshots[0];
  const facts = extractRawFacts(row.store, snapshot?.raw);
  return {
    id: row.id,
    name: row.name,
    title: snapshot?.title ?? null,
    subtitle: snapshot?.subtitle ?? null,
    ratingAvg: snapshot?.ratingAvg ?? null,
    ratingCount: snapshot?.ratingCount ?? null,
    screenshotCount: facts.screenshotCount,
    hasVideo: facts.videoUrl !== null,
    iconUrl: facts.iconUrl,
    storeUpdatedAt: snapshot?.storeUpdatedAt ?? null,
  };
};
