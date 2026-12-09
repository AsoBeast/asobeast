import {
  type FallenMarketRating,
  type RatingDeclineRelease,
  ReviewsInvestigateRatingDeclineEvidence,
} from '@asobeast/shared';
import {
  attributedRelease,
  fallenMarkets,
  type Release,
  releaseDayOf,
} from '../../apps/release-attribution';
import type {
  ActionContext,
  ActionContextApp,
  ActionReview,
} from '../action-context';
import { clampUnit, NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { detectReviewsInvestigateTheme } from './reviews-investigate-theme';

export const RATING_DECLINE_RECENT_DAYS = 14;
export const RATING_DECLINE_BASELINE_DAYS = 21;
export const RATING_DECLINE_MIN_REVIEWS = 5;
export const RATING_DECLINE_MIN_DROP = 0.5;
export const RATING_DECLINE_SEVERITY_DROP = 1.5;
export const RATING_DECLINE_CONFIDENCE_REVIEWS = 20;
export const RATING_DECLINE_MAX_SAMPLES = 5;

type DatedReview = ActionReview & { reviewedAt: Date };

const round2 = (value: number): number => Math.round(value * 100) / 100;

const average = (reviews: DatedReview[]): number =>
  round2(
    reviews.reduce((sum, review) => sum + review.score, 0) / reviews.length,
  );

export const recentStart = (now: Date): Date =>
  new Date(now.getTime() - RATING_DECLINE_RECENT_DAYS * 86_400_000);

function split(
  reviews: ActionReview[],
  now: Date,
): { recent: DatedReview[]; baseline: DatedReview[] } {
  const recentFrom = recentStart(now).getTime();
  const baselineFrom = recentFrom - RATING_DECLINE_BASELINE_DAYS * 86_400_000;
  const dated = reviews.filter(
    (review): review is DatedReview => review.reviewedAt !== null,
  );
  return {
    recent: dated.filter((review) => review.reviewedAt.getTime() >= recentFrom),
    baseline: dated.filter(
      (review) =>
        review.reviewedAt.getTime() < recentFrom &&
        review.reviewedAt.getTime() >= baselineFrom,
    ),
  };
}

function releaseOf(
  releases: readonly Release[],
  recent: DatedReview[],
  baselineAverage: number,
  reviewScoreMax: number,
): RatingDeclineRelease | null {
  const visibleBefore = (releasedAt: Date): boolean => {
    const before = recent.filter((review) => review.reviewedAt < releasedAt);
    return (
      before.length >= RATING_DECLINE_MIN_REVIEWS &&
      round2(baselineAverage - average(before)) >= RATING_DECLINE_MIN_DROP
    );
  };
  const release = attributedRelease(releases, visibleBefore);
  if (!release) return null;
  const onVersion = recent.filter(
    (review) => review.version === release.version,
  );
  return {
    ...releaseDayOf(release),
    lowShare:
      onVersion.length < RATING_DECLINE_MIN_REVIEWS
        ? null
        : round2(
            onVersion.filter((review) => review.score <= reviewScoreMax)
              .length / onVersion.length,
          ),
  };
}

function marketsOf(app: ActionContextApp, now: Date): FallenMarketRating[] {
  if (app.store !== 'APP_STORE') return [];
  return fallenMarkets(app.marketRatings, { since: recentStart(now), now });
}

function heldRatingDecline(
  app: ActionContextApp,
  recentReviews: number,
  baselineReviews: number,
): DetectedAction {
  return {
    rule: 'reviews.investigate_rating_decline',
    appId: app.id,
    store: app.store,
    country: app.country,
    keywordId: null,
    discriminator: null,
    terms: NO_TERMS,
    evidence: {
      rule: 'reviews.investigate_rating_decline',
      recentAverage: 0,
      baselineAverage: 0,
      drop: 0,
      recentReviews,
      baselineReviews,
      recentDays: RATING_DECLINE_RECENT_DAYS,
      baselineDays: RATING_DECLINE_BASELINE_DAYS,
      latestVersion: app.latestVersion,
      negativeShare: 0,
      sampleReviewIds: [],
    },
    withheld: true,
  };
}

function detectForApp(
  app: ActionContextApp,
  reviewScoreMax: number,
  themed: ReadonlySet<string>,
  now: Date,
): DetectedAction | null {
  const { recent, baseline } = split(app.reviews, now);
  if (
    recent.length < RATING_DECLINE_MIN_REVIEWS ||
    baseline.length < RATING_DECLINE_MIN_REVIEWS
  ) {
    return heldRatingDecline(app, recent.length, baseline.length);
  }
  const recentAverage = average(recent);
  const baselineAverage = average(baseline);
  const drop = round2(baselineAverage - recentAverage);
  if (drop < RATING_DECLINE_MIN_DROP) return null;

  const negative = recent
    .filter((review) => review.score <= reviewScoreMax)
    .sort(
      (left, right) => right.reviewedAt.getTime() - left.reviewedAt.getTime(),
    );
  const evidence: ReviewsInvestigateRatingDeclineEvidence = {
    rule: 'reviews.investigate_rating_decline',
    recentAverage,
    baselineAverage,
    drop,
    recentReviews: recent.length,
    baselineReviews: baseline.length,
    recentDays: RATING_DECLINE_RECENT_DAYS,
    baselineDays: RATING_DECLINE_BASELINE_DAYS,
    latestVersion: app.latestVersion,
    negativeShare: round2(negative.length / recent.length),
    sampleReviewIds: negative
      .slice(0, RATING_DECLINE_MAX_SAMPLES)
      .map((review) => review.id),
  };
  const recentFrom = recentStart(now);
  const release = releaseOf(
    app.releases.filter((candidate) => candidate.releasedAt >= recentFrom),
    recent,
    baselineAverage,
    reviewScoreMax,
  );
  if (release) evidence.release = release;
  const markets = marketsOf(app, now);
  if (markets.length > 0) evidence.markets = markets;
  return {
    rule: 'reviews.investigate_rating_decline',
    appId: app.id,
    store: app.store,
    country: app.country,
    keywordId: null,
    discriminator: null,
    terms: {
      reach: clampUnit(recent.length / RATING_DECLINE_CONFIDENCE_REVIEWS),
      severity: clampUnit(drop / RATING_DECLINE_SEVERITY_DROP),
      confidence: clampUnit(
        Math.min(recent.length, baseline.length) /
          RATING_DECLINE_CONFIDENCE_REVIEWS,
      ),
    },
    evidence,
    ...(themed.has(app.id) ? { withheld: true as const } : {}),
  };
}

export function detectReviewsInvestigateRatingDecline(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  const themed = new Set(
    detectReviewsInvestigateTheme(context, now).map(
      (detection) => detection.appId,
    ),
  );
  return context.apps
    .map((app) => detectForApp(app, context.reviewScoreMax, themed, now))
    .filter((detection): detection is DetectedAction => detection !== null);
}

export const reviewsInvestigateRatingDeclineDetector: ActionDetector = {
  rule: 'reviews.investigate_rating_decline',
  detect: detectReviewsInvestigateRatingDecline,
};
