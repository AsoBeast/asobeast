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
import { ANCHOR_MAX_DAYS, anchorOf, utcDayOf } from '../action-anchors';
import { clampUnit, NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { declineStatistic } from './decline-statistic';
import { daysBetween } from './drop-onset';
import { detectReviewsInvestigateTheme } from './reviews-investigate-theme';

export const RATING_DECLINE_RECENT_DAYS = 14;
export const RATING_DECLINE_BASELINE_DAYS = 21;
export const RATING_DECLINE_MIN_REVIEWS = 5;
export const RATING_DECLINE_MIN_DROP = 0.5;
export const RATING_DECLINE_SEVERITY_DROP = 1.5;
export const RATING_DECLINE_CONFIDENCE_REVIEWS = 20;
export const RATING_DECLINE_MAX_SAMPLES = 5;
export const RATING_DECLINE_MIN_BASELINE_SPAN_DAYS = 7;
export const RATING_DECLINE_MIN_STATISTIC = 1.645;
export const RATING_DECLINE_MAX_RATE_RATIO = 8;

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
  const before = (releasedAt: Date): DatedReview[] =>
    recent.filter((review) => review.reviewedAt < releasedAt);
  const judgeable = ({ releasedAt }: Release): boolean => {
    const count = before(releasedAt).length;
    return count === 0 || count >= RATING_DECLINE_MIN_REVIEWS;
  };
  const [newest] = releases;
  if (newest && !judgeable(newest)) return null;
  const visibleBefore = (releasedAt: Date): boolean => {
    const earlier = before(releasedAt);
    return (
      earlier.length >= RATING_DECLINE_MIN_REVIEWS &&
      round2(baselineAverage - average(earlier)) >= RATING_DECLINE_MIN_DROP
    );
  };
  const release = attributedRelease(releases.filter(judgeable), visibleBefore);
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

const subjectOf = (app: ActionContextApp) => ({
  rule: 'reviews.investigate_rating_decline' as const,
  appId: app.id,
  store: app.store,
  country: app.country,
  keywordId: null,
  discriminator: null,
});

function heldRatingDecline(
  app: ActionContextApp,
  recentReviews: number,
  baselineReviews: number,
): DetectedAction {
  return {
    ...subjectOf(app),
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

interface Baseline {
  average: number;
  reviews: number;
}

interface Judged {
  recent: DatedReview[];
  baseline: Baseline;
  since: string;
}

function declineDetection(
  app: ActionContextApp,
  reviewScoreMax: number,
  { recent, baseline, since }: Judged,
  now: Date,
): DetectedAction {
  const recentAverage = average(recent);
  const drop = round2(baseline.average - recentAverage);
  const negative = recent
    .filter((review) => review.score <= reviewScoreMax)
    .sort(
      (left, right) => right.reviewedAt.getTime() - left.reviewedAt.getTime(),
    );
  const evidence: ReviewsInvestigateRatingDeclineEvidence = {
    rule: 'reviews.investigate_rating_decline',
    recentAverage,
    baselineAverage: baseline.average,
    drop,
    recentReviews: recent.length,
    baselineReviews: baseline.reviews,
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
    baseline.average,
    reviewScoreMax,
  );
  if (release) evidence.release = release;
  const markets = marketsOf(app, now);
  if (markets.length > 0) evidence.markets = markets;
  evidence.since = since;
  return {
    ...subjectOf(app),
    terms: {
      reach: clampUnit(recent.length / RATING_DECLINE_CONFIDENCE_REVIEWS),
      severity: clampUnit(drop / RATING_DECLINE_SEVERITY_DROP),
      confidence: clampUnit(
        Math.min(recent.length, baseline.reviews) /
          RATING_DECLINE_CONFIDENCE_REVIEWS,
      ),
    },
    evidence,
  };
}

function storedBaseline(evidence: unknown): Baseline | null {
  if (typeof evidence !== 'object' || evidence === null) return null;
  const { baselineAverage, baselineReviews } = evidence as Record<
    string,
    unknown
  >;
  if (typeof baselineAverage !== 'number' || baselineAverage <= 0) return null;
  return {
    average: baselineAverage,
    reviews: typeof baselineReviews === 'number' ? baselineReviews : 0,
  };
}

function anchoredBaseline(
  app: ActionContextApp,
  now: Date,
): { baseline: Baseline; since: string } | null {
  const anchor = anchorOf(app, subjectOf(app), now, ANCHOR_MAX_DAYS);
  const baseline = anchor === null ? null : storedBaseline(anchor.evidence);
  return anchor === null || baseline === null
    ? null
    : { baseline, since: anchor.since };
}

function spanDays(reviews: readonly DatedReview[]): number {
  if (reviews.length === 0) return 0;
  const times = reviews.map((review) => review.reviewedAt.getTime());
  const [oldest, newest] = times.reduce(
    ([low, high], time) => [Math.min(low, time), Math.max(high, time)],
    [times[0], times[0]],
  );
  return daysBetween(utcDayOf(new Date(oldest)), utcDayOf(new Date(newest)));
}

const shortSpan = (baseline: readonly DatedReview[]): boolean =>
  spanDays(baseline) < RATING_DECLINE_MIN_BASELINE_SPAN_DAYS;

const declined = (baseline: Baseline, recent: DatedReview[]): boolean =>
  round2(baseline.average - average(recent)) >= RATING_DECLINE_MIN_DROP;

const scoresOf = (reviews: readonly DatedReview[]): number[] =>
  reviews.map((review) => review.score);

const beyondChance = (
  baseline: readonly DatedReview[],
  recent: readonly DatedReview[],
): boolean =>
  declineStatistic(scoresOf(baseline), scoresOf(recent)) >=
  RATING_DECLINE_MIN_STATISTIC;

const readAlike = (
  baseline: readonly DatedReview[],
  recent: readonly DatedReview[],
): boolean =>
  (recent.length / RATING_DECLINE_RECENT_DAYS) * RATING_DECLINE_BASELINE_DAYS <=
  RATING_DECLINE_MAX_RATE_RATIO * baseline.length;

const capturedLately = (app: ActionContextApp, now: Date): boolean =>
  app.reviewsCapturedSince !== null &&
  now.getTime() - app.reviewsCapturedSince.getTime() <
    (RATING_DECLINE_RECENT_DAYS + RATING_DECLINE_BASELINE_DAYS) * 86_400_000;

const unevenlyRead = (
  app: ActionContextApp,
  baseline: readonly DatedReview[],
  recent: readonly DatedReview[],
  now: Date,
): boolean => capturedLately(app, now) && !readAlike(baseline, recent);

function detectForApp(
  app: ActionContextApp,
  reviewScoreMax: number,
  themed: ReadonlySet<string>,
  now: Date,
): DetectedAction | null {
  const { recent, baseline } = split(app.reviews, now);
  if (recent.length < RATING_DECLINE_MIN_REVIEWS) {
    return heldRatingDecline(app, recent.length, baseline.length);
  }
  const anchored = anchoredBaseline(app, now);
  if (
    shortSpan(baseline) ||
    (anchored === null &&
      (baseline.length < RATING_DECLINE_MIN_REVIEWS ||
        unevenlyRead(app, baseline, recent, now)))
  ) {
    return heldRatingDecline(app, recent.length, baseline.length);
  }
  const judged: Judged = anchored
    ? { recent, ...anchored }
    : {
        recent,
        baseline: { average: average(baseline), reviews: baseline.length },
        since: utcDayOf(now),
      };
  if (!declined(judged.baseline, recent)) return null;
  if (anchored === null && !beyondChance(baseline, recent)) return null;
  const detection = declineDetection(app, reviewScoreMax, judged, now);
  return themed.has(app.id) ? { ...detection, withheld: true } : detection;
}

export function detectReviewsInvestigateRatingDecline(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  const themed = new Set(
    detectReviewsInvestigateTheme(context, now)
      .filter((detection) => !detection.withheld)
      .map((detection) => detection.appId),
  );
  return context.apps
    .map((app) => detectForApp(app, context.reviewScoreMax, themed, now))
    .filter((detection): detection is DetectedAction => detection !== null);
}

export const reviewsInvestigateRatingDeclineDetector: ActionDetector = {
  rule: 'reviews.investigate_rating_decline',
  detect: detectReviewsInvestigateRatingDecline,
};
