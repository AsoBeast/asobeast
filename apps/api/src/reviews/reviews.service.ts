import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Store } from '@prisma/client';
import {
  RatingsHistogram,
  RATING_STARS,
  REVIEW_REPLY_STATES,
  ReviewItem,
  ReviewList,
  ReviewReplyCounts,
  ReviewReplyState,
  ReviewSort,
} from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ImplausibleResultError } from '../store-providers/errors';
import {
  askAgainWhileEmpty,
  EMPTY_ANSWER_RETRIES,
  IMPLAUSIBLE_LOOKBACK_DAYS,
  isImplausiblyEmpty,
  settleOnLastAttempt,
} from '../store-providers/result-plausibility';
import { ratingHistogram } from '../store-providers/raw-facts';
import { REVIEW_PAGES_MAX } from '../store-providers/review-pages';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { ReviewResult, StoreProvider } from '../store-providers/types';
import { SyncReviewsPayload } from '../jobs/jobs.types';
import { sortVersionsNewestFirst } from './version-order';
import { HOME_LISTING, NEWEST_FIRST } from '../apps/listing';
import { reviewOrder, ReviewScope, reviewsWhere } from './review-list-query';
import {
  ReviewReplyRow,
  toReviewReplyItem,
  WITH_POSTER,
} from './review-reply.mapper';
import { ReviewAlerts } from './review-alerts';
import { ReviewInserts } from './review-inserts';
import {
  knownReviewLanguages,
  reviewLanguagesOf,
  sameReviewLanguages,
  unsyncedReviewLanguages,
} from './review-languages';
import type { ReviewSpikeApp } from './review-spike-alerts.service';
import { textLanguage } from '../common/text-language';
import { toReviewTranslation, TranslationColumns } from './review-translation';
import { StoredReview, storedReviewChanges } from './stored-review-changes';

export interface ReviewListFilters extends ReviewScope {
  limit: number;
  replyState?: ReviewReplyState;
  sort: ReviewSort;
}

export const NEW_LANGUAGE_REVIEW_PAGES = REVIEW_PAGES_MAX;

interface ReviewSource {
  id: string;
  store: Store;
  storeAppId: string;
  country: string;
}

type SyncedApp = ReviewSource & ReviewSpikeApp;

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: StoreProviderRegistry,
    private readonly alerts: ReviewAlerts,
    private readonly inserts: ReviewInserts,
  ) {}

  async syncReviews(
    payload: SyncReviewsPayload,
    finalAttempt = false,
  ): Promise<ReviewResult[]> {
    const app = await this.prisma.app.findFirst({
      where: { id: payload.appId },
      select: {
        id: true,
        name: true,
        store: true,
        storeAppId: true,
        country: true,
        iconUrl: true,
        reviewLanguages: true,
      },
    });
    if (!app) {
      return [];
    }

    const provider = this.registry.get(app.store);
    const languages = reviewLanguagesOf(app.store, app.country);
    const expected = await this.expectsReviews(app.id);
    const retries =
      expected || payload.backfill ? EMPTY_ANSWER_RETRIES[app.store] : 0;
    const fetched = await this.fetchPages(
      provider,
      app,
      {
        pages: payload.pages,
        languages: payload.backfill
          ? languages
          : knownReviewLanguages(languages, app.reviewLanguages),
      },
      retries,
    );
    if (fetched.size === 0 && expected) {
      return this.settleEmptyFeed(app, retries, finalAttempt);
    }

    const inserted = await this.storeFetched(app, fetched, payload.backfill);

    if (payload.backfill) {
      await this.recordLanguages(app, languages);
      return inserted;
    }

    await this.alerts.announce({ id: app.id, name: app.name }, inserted);
    await this.recordLanguages(
      app,
      await this.readNewLanguages(provider, app, languages),
    );
    return inserted;
  }

  private async recordLanguages(
    app: { id: string; reviewLanguages: string[] },
    synced: string[],
  ): Promise<void> {
    if (sameReviewLanguages(synced, app.reviewLanguages)) {
      return;
    }
    await this.prisma.app.update({
      where: { id: app.id },
      data: { reviewLanguages: synced },
    });
  }

  private async readNewLanguages(
    provider: StoreProvider,
    app: SyncedApp & { reviewLanguages: string[] },
    languages: string[],
  ): Promise<string[]> {
    const unread: string[] = [];
    for (const language of unsyncedReviewLanguages(
      languages,
      app.reviewLanguages,
    )) {
      const fetched = await this.fetchPages(
        provider,
        app,
        { pages: NEW_LANGUAGE_REVIEW_PAGES, languages: [language] },
        EMPTY_ANSWER_RETRIES[app.store],
      );
      if (fetched.size === 0) {
        unread.push(language);
        continue;
      }
      await this.storeFetched(app, fetched, true);
    }
    return languages.filter((language) => !unread.includes(language));
  }

  private async storeFetched(
    app: SyncedApp,
    fetched: Map<string, ReviewResult>,
    backfill: boolean,
  ): Promise<ReviewResult[]> {
    const existing = await this.prisma.review.findMany({
      where: { appId: app.id, reviewId: { in: [...fetched.keys()] } },
      select: {
        reviewId: true,
        score: true,
        title: true,
        text: true,
        version: true,
        reviewedAt: true,
        repliedAt: true,
        replyText: true,
      },
    });
    const known = new Map(existing.map((row) => [row.reviewId, row]));
    const absent = [...fetched.values()].filter(
      (review) => !known.has(review.reviewId),
    );
    const checkedAt = app.store === Store.GOOGLE_PLAY ? new Date() : null;
    const inserted = await this.inserts.store({
      app,
      absent,
      checkedAt,
      judgesSpikes: !backfill,
    });

    if (checkedAt !== null && known.size > 0) {
      await this.recordUpdates(app.id, fetched, known, checkedAt);
    }
    return inserted;
  }

  private async recordUpdates(
    appId: string,
    fetched: Map<string, ReviewResult>,
    known: Map<string, StoredReview>,
    checkedAt: Date,
  ): Promise<void> {
    await this.prisma.review.updateMany({
      where: { appId, reviewId: { in: [...known.keys()] } },
      data: { replyCheckedAt: checkedAt },
    });
    for (const [reviewId, stored] of known) {
      const data = storedReviewChanges(stored, fetched.get(reviewId));
      if (Object.keys(data).length === 0) continue;
      await this.prisma.review.updateMany({
        where: { appId, reviewId },
        data,
      });
    }
  }

  private settleEmptyFeed(
    app: ReviewSource,
    retries: number,
    finalAttempt: boolean,
  ): ReviewResult[] {
    return settleOnLastAttempt(
      new ImplausibleResultError(
        app.store,
        `the review feed for ${app.storeAppId} came back empty for an app that was receiving reviews within the last ${IMPLAUSIBLE_LOOKBACK_DAYS} days`,
        { retryable: retries > 0 },
      ),
      { finalAttempt, logger: this.logger, next: 'sync', settled: [] },
    );
  }

  private async fetchPages(
    provider: StoreProvider,
    app: ReviewSource,
    { pages, languages }: { pages: number; languages: readonly string[] },
    retries: number,
  ): Promise<Map<string, ReviewResult>> {
    const reviews = await askAgainWhileEmpty(
      () => provider.reviews(app.storeAppId, app.country, pages, languages),
      retries,
    );
    const fetched = new Map<string, ReviewResult>();
    for (const review of reviews) {
      if (!fetched.has(review.reviewId)) fetched.set(review.reviewId, review);
    }
    return fetched;
  }

  private async expectsReviews(appId: string): Promise<boolean> {
    const newest = await this.prisma.review.findFirst({
      where: { appId, reviewedAt: { not: null } },
      orderBy: { reviewedAt: 'desc' },
      select: { reviewedAt: true },
    });
    return isImplausiblyEmpty({
      resultCount: 0,
      lastSeenOn: newest?.reviewedAt ?? null,
      today: new Date(),
    });
  }

  async list(appId: string, filters: ReviewListFilters): Promise<ReviewList> {
    await this.ensureApp(appId);

    const { repliedAt } = this.prisma.review.fields;
    const inState = (state: ReviewReplyState | undefined) =>
      reviewsWhere(appId, filters, state, repliedAt);
    const listed = inState(filters.replyState);

    const [reviews, total, versions, needsReply, drafted, replied, updated] =
      await this.prisma.withTransaction((tx) =>
        Promise.all([
          tx.review.findMany({
            where: listed,
            orderBy: reviewOrder(filters.sort),
            take: filters.limit,
            include: { reply: { include: WITH_POSTER } },
          }),
          tx.review.count({ where: listed }),
          tx.review.findMany({
            where: { appId, version: { not: null } },
            distinct: ['version'],
            select: { version: true },
          }),
          ...REVIEW_REPLY_STATES.map((state) =>
            tx.review.count({ where: inState(state) }),
          ),
        ]),
      );
    const counts: ReviewReplyCounts = {
      needsReply,
      drafted,
      replied,
      updated,
    };

    return {
      reviews: reviews.map((review) => this.toReviewItem(review)),
      total,
      counts,
      versions: sortVersionsNewestFirst(
        versions
          .map((row) => row.version)
          .filter((version): version is string => version !== null),
      ),
    };
  }

  private toReviewItem(
    review: TranslationColumns & {
      id: string;
      reviewId: string;
      userName: string | null;
      score: number;
      title: string | null;
      text: string;
      version: string | null;
      reviewedAt: Date | null;
      repliedAt: Date | null;
      replyText: string | null;
      reply: ReviewReplyRow | null;
    },
  ): ReviewItem {
    return {
      id: review.id,
      reviewId: review.reviewId,
      userName: review.userName,
      score: review.score,
      title: review.title,
      text: review.text,
      version: review.version,
      reviewedAt: review.reviewedAt ? review.reviewedAt.toISOString() : null,
      repliedAt: review.repliedAt ? review.repliedAt.toISOString() : null,
      replyText: review.replyText,
      reply: review.reply ? toReviewReplyItem(review.reply) : null,
      language: textLanguage(`${review.title ?? ''} ${review.text}`),
      translation: toReviewTranslation(review),
    };
  }

  async item(appId: string, reviewId: string): Promise<ReviewItem> {
    const review = await this.prisma.review.findFirst({
      where: { id: reviewId, appId },
      include: { reply: { include: WITH_POSTER } },
    });
    if (!review) {
      throw new NotFoundException(`Review ${reviewId} not found`);
    }
    return this.toReviewItem(review);
  }

  async histogram(appId: string): Promise<RatingsHistogram> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { store: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }

    const snapshot = await this.prisma.appSnapshot.findFirst({
      where: { appId, ...HOME_LISTING },
      orderBy: NEWEST_FIRST,
      select: { raw: true, capturedAt: true },
    });
    const counts = snapshot && ratingHistogram(app.store, snapshot.raw);
    if (!counts) {
      return { available: false, counts: null, total: null, capturedAt: null };
    }

    return {
      available: true,
      counts,
      total: RATING_STARS.reduce((sum, star) => sum + counts[star], 0),
      capturedAt: snapshot.capturedAt.toISOString(),
    };
  }

  private async ensureApp(id: string): Promise<void> {
    const app = await this.prisma.app.findFirst({
      where: { id },
      select: { id: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${id} not found`);
    }
  }
}
