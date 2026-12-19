import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  addUtcDays,
  REVIEW_THEMES_BASELINE,
  ReviewReplyState,
  ReviewSort,
  ReviewSpikeTheme,
  ReviewThemeComparison,
  ReviewThemes,
  ReviewThemesPeriod,
  type Store,
} from '@asobeast/shared';
import { addDays, toDateKey, utcToday } from '../analytics/days';
import { Env } from '../config/env';
import { listingLanguages } from '../keywords/listing-languages';
import { PrismaService } from '../prisma/prisma.service';
import type { ReviewResult } from '../store-providers/types';
import { previousPeriod } from './previous-period';
import { reviewOrder, ReviewScope, reviewsWhere } from './review-list-query';
import { reviewsOn } from './review-spike';
import {
  comparedThemes,
  newestFirst,
  REVIEW_THEMES_CAP,
  reviewThemes,
  themeIgnoredWords,
  type DatedThemeReview,
  type ThemeOptions,
  type ThemeReview,
} from './review-themes';

export interface ReviewThemeScope extends Omit<ReviewScope, 'before'> {
  replyState?: ReviewReplyState;
  sort?: ReviewSort;
  compare?: ReviewThemeComparison;
}

interface ThemedApp {
  store: Store;
  country: string;
  name: string | null;
}

const THEMED_REVIEW = {
  id: true,
  title: true,
  text: true,
  score: true,
} as const;

const DAY_THEMED_REVIEW = { ...THEMED_REVIEW, reviewedAt: true } as const;

const pendingThemeReview = (review: ReviewResult): DatedThemeReview => ({
  id: `pending~${review.reviewId}`,
  title: review.title ?? null,
  text: review.text,
  score: review.score,
  reviewedAt: review.updatedAt ?? null,
});

const periodOf = (
  from: Date,
  to: Date,
  reviews: readonly ThemeReview[],
): ReviewThemesPeriod => ({
  from: toDateKey(from),
  to: toDateKey(to),
  reviews: reviews.length,
});

@Injectable()
export class ReviewThemesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async themes(
    appId: string,
    { compare, replyState, sort = 'newest', ...scope }: ReviewThemeScope,
  ): Promise<ReviewThemes> {
    const { version, from } = scope;
    if (compare && !from) throw new BadRequestException('compare needs from');
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { store: true, country: true, name: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    const { repliedAt } = this.prisma.review.fields;
    const today = utcToday();
    const earlier = compare && from ? previousPeriod(from, today) : null;
    const before = earlier ? addDays(today, 1) : undefined;
    const [period, shown, previous] = await Promise.all([
      this.newest(appId, { version, from, before }),
      this.read(
        reviewsWhere(appId, { ...scope, before }, replyState, repliedAt),
        sort,
        REVIEW_THEMES_CAP,
      ),
      earlier ? this.newest(appId, { version, ...earlier }) : [],
    ]);
    const options = this.optionsFor(app);
    const counted = {
      reviews: shown.length,
      negativeScoreMax: options.negativeScoreMax,
    };
    const compared =
      from && earlier && comparedThemes({ period, shown, previous }, options);
    if (!compared) {
      return {
        themes: reviewThemes(period, shown, options),
        ...counted,
        ...(compare ? { comparison: null } : {}),
      };
    }
    return {
      themes: compared.themes,
      ...counted,
      comparison: {
        period: periodOf(from, today, period),
        previous: periodOf(earlier.from, addDays(from, -1), previous),
        faded: compared.faded,
      },
    };
  }

  async dayTheme(
    app: ThemedApp & { id: string },
    day: string,
    pending: readonly ReviewResult[] = [],
  ): Promise<ReviewSpikeTheme | null> {
    const [baseline, shown] = await Promise.all([
      this.prisma.review.findMany({
        where: { appId: app.id },
        orderBy: reviewOrder('newest'),
        take: REVIEW_THEMES_BASELINE,
        select: DAY_THEMED_REVIEW,
      }),
      this.prisma.review.findMany({
        where: {
          appId: app.id,
          reviewedAt: {
            gte: new Date(`${day}T00:00:00.000Z`),
            lt: new Date(`${addUtcDays(day, 1)}T00:00:00.000Z`),
          },
        },
        orderBy: reviewOrder('newest'),
        take: REVIEW_THEMES_CAP,
        select: DAY_THEMED_REVIEW,
      }),
    ]);
    const [top] = reviewThemes(
      newestFirst(
        baseline,
        pending.map(pendingThemeReview),
        REVIEW_THEMES_BASELINE,
      ),
      newestFirst(
        shown,
        reviewsOn(pending, day).map(pendingThemeReview),
        REVIEW_THEMES_CAP,
      ),
      this.optionsFor(app),
    );
    return top
      ? { phrase: top.phrase, kind: top.kind, mentions: top.mentions }
      : null;
  }

  private newest(appId: string, scope: ReviewScope): Promise<ThemeReview[]> {
    const { repliedAt } = this.prisma.review.fields;
    return this.read(
      reviewsWhere(appId, scope, undefined, repliedAt),
      'newest',
      REVIEW_THEMES_BASELINE,
    );
  }

  private read(
    where: Prisma.ReviewWhereInput,
    sort: ReviewSort,
    take: number,
  ): Promise<ThemeReview[]> {
    return this.prisma.review.findMany({
      where,
      orderBy: reviewOrder(sort),
      take,
      select: THEMED_REVIEW,
    });
  }

  private optionsFor(app: ThemedApp): ThemeOptions {
    return {
      languages: listingLanguages(app.store, app.country),
      negativeScoreMax: this.config.get('ALERT_REVIEW_SCORE_MAX', {
        infer: true,
      }),
      ignored: themeIgnoredWords(app.name),
    };
  }
}
