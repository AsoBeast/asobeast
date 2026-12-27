import { Store } from '@prisma/client';
import { AuditUnlock } from '@asobeast/shared';
import {
  mineReviewPhrases,
  REVIEW_THEME_MIN_MENTIONS,
} from '../../keywords/review-mining';
import { listingLanguages } from '../../keywords/listing-languages';
import { complaintPhraseTest } from '../../reviews/review-themes';
import { logScale } from '../../scoring/formulas';
import { round1, round2 } from '../audit-engine';
import {
  AuditContext,
  AuditReview,
  check,
  DAY_MS,
  ratingAverageScore,
  RubricCheck,
} from '../audit-scoring';
import { counted, formatCount, formatStars } from '../audit-format';

export const MIN_BENCHMARK_COMPETITORS = 2;
export const RECENT_REVIEW_DAYS = 30;
export const MIN_RECENT_REVIEWS = 5;
export const MIN_CURRENT_VERSION_REVIEWS = 5;
export const GOOD_RATING_AVERAGE = 4.5;
export const FAIR_RATING_AVERAGE = 4;

export const RATING_VOLUME_BANDS = [
  { min: 1, score: 10 },
  { min: 0.5, score: 7 },
  { min: 0.2, score: 4 },
] as const;

export const RECENT_REVIEW_BANDS = [
  { min: 4.3, score: 10 },
  { min: 3.8, score: 7 },
  { min: 3, score: 4 },
] as const;

export const NEGATIVE_REVIEW_MAX_SCORE = 3;
export const RESPONSE_WINDOW_DAYS = 90;
export const MIN_RESPONSE_SAMPLE = 5;

export const RESPONSE_RATE_BANDS = [
  { min: 0.8, score: 10 },
  { min: 0.5, score: 7 },
  { min: 0.2, score: 4 },
] as const;

export const CURRENT_VERSION_BANDS = [
  { min: -0.1, score: 10 },
  { min: -0.3, score: 6 },
] as const;

export const REVIEWS_UNLOCK: AuditUnlock = {
  kind: 'reviews',
  label: `Needs ${MIN_RECENT_REVIEWS} reviews from the last ${RECENT_REVIEW_DAYS} days`,
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
};

const volumeScore = (ratio: number): number =>
  RATING_VOLUME_BANDS.find((band) => ratio >= band.min)?.score ?? 2;

const recentScore = (mean: number): number =>
  RECENT_REVIEW_BANDS.find((band) => mean >= band.min)?.score ?? 1;

const currentVersionScore = (delta: number): number =>
  CURRENT_VERSION_BANDS.find((band) => delta >= band.min)?.score ?? 2;

const recentReviews = (context: AuditContext): AuditReview[] => {
  const cutoff = context.now.getTime() - RECENT_REVIEW_DAYS * DAY_MS;
  return context.reviews.filter(
    (review) =>
      review.reviewedAt !== null && review.reviewedAt.getTime() >= cutoff,
  );
};

export const complaintTheme = (
  reviews: AuditReview[],
  context: AuditContext,
): { text: string; mentions: number } | null => {
  const negative = reviews.filter(
    (review) => review.score <= context.reviewScoreMax,
  );
  const isComplaint = complaintPhraseTest(context.title);
  const top = mineReviewPhrases(
    negative,
    new Set(),
    listingLanguages(context.store, context.country),
  ).find(({ text }) => isComplaint(text));
  const mentions = top?.usedByCount ?? 0;
  return top && mentions >= REVIEW_THEME_MIN_MENTIONS
    ? { text: top.text, mentions }
    : null;
};

const averageCheck = (context: AuditContext, theme: string): RubricCheck => {
  const average = context.ratingAvg;
  const threshold =
    average !== null && average >= FAIR_RATING_AVERAGE
      ? GOOD_RATING_AVERAGE
      : FAIR_RATING_AVERAGE;
  return check({
    id: 'ratings-average',
    label: 'Average rating',
    source: 'store',
    weight: 3,
    score: average === null ? null : ratingAverageScore(average),
    detail:
      average === null
        ? 'No ratings yet.'
        : `Average rating is ${formatStars(average)}.`,
    advice:
      average === null
        ? null
        : {
            title: `Raise your average rating above ${threshold}`,
            fix: `At ${formatStars(average)} stars you convert fewer visitors than an app above ${threshold}. Prompt happy users after a success moment${theme}.`,
          },
  });
};

const volumeSentence = (count: number, middle: number | null): string =>
  middle === null
    ? `You have ${counted(count, 'rating')}. Add competitors to compare against your category.`
    : `You have ${counted(count, 'rating')}; the median competitor has ${formatCount(middle)}.`;

const volumeCheck = (context: AuditContext): RubricCheck => {
  const count = context.ratingCount;
  const counts = context.competitors
    .map((entry) => entry.ratingCount)
    .filter((value): value is number => value !== null);
  const benchmarked = counts.length >= MIN_BENCHMARK_COMPETITORS;
  const middle = benchmarked ? median(counts) : null;
  return check({
    id: 'ratings-volume',
    label: 'Rating volume',
    source: benchmarked ? 'competitors' : 'store',
    weight: 2,
    score:
      count === null
        ? null
        : middle === null || middle === 0
          ? logScale(count, 10, 100_000)
          : volumeScore(count / middle),
    detail: count === null ? 'No ratings yet.' : volumeSentence(count, middle),
    advice:
      count === null
        ? null
        : {
            title: 'Grow your rating count',
            fix: volumeSentence(count, middle),
          },
  });
};

const recentCheck = (context: AuditContext): RubricCheck => {
  const reviews = recentReviews(context);
  const enough = reviews.length >= MIN_RECENT_REVIEWS;
  const mean = enough
    ? reviews.reduce((sum, review) => sum + review.score, 0) / reviews.length
    : null;
  const average = mean === null ? null : round1(mean);
  const theme = complaintTheme(reviews, context);
  const reviewCount = formatCount(reviews.length);
  const themeSentence = theme
    ? ` “${theme.text}” comes up in ${formatCount(theme.mentions)} of them.`
    : '';
  const summary = `Reviews from the last ${RECENT_REVIEW_DAYS} days average ${average} across ${reviewCount}.${themeSentence}`;
  return check({
    id: 'ratings-recent',
    label: 'Recent reviews',
    source: 'reviews',
    weight: 2,
    score: mean === null ? null : recentScore(mean),
    detail: enough
      ? summary
      : `Only ${counted(reviews.length, 'review')} in the last ${RECENT_REVIEW_DAYS} days.`,
    unlock: REVIEWS_UNLOCK,
    advice: {
      title: 'Address what recent reviewers report',
      fix: summary,
    },
  });
};

const currentVersionCheck = (context: AuditContext): RubricCheck | null => {
  const { currentVersionScore: current, currentVersionReviews } =
    context.rawFacts;
  if (
    context.store !== Store.APP_STORE ||
    current === null ||
    context.ratingAvg === null ||
    (currentVersionReviews ?? 0) < MIN_CURRENT_VERSION_REVIEWS
  ) {
    return null;
  }
  const delta = round2(current - context.ratingAvg);
  const sentence = `This version averages ${formatStars(current)} against ${formatStars(context.ratingAvg)} overall.`;
  return check({
    id: 'ratings-current-version',
    label: 'Current version rating',
    source: 'store',
    weight: 1,
    score: currentVersionScore(delta),
    detail: sentence,
    advice: {
      title: 'Find out why this version rates lower',
      fix: sentence,
    },
  });
};

const responseRateCheck = (context: AuditContext): RubricCheck | null => {
  if (context.store !== Store.GOOGLE_PLAY) {
    return null;
  }
  const cutoff = context.now.getTime() - RESPONSE_WINDOW_DAYS * DAY_MS;
  const known = context.reviews.filter(
    (review) =>
      review.score <= NEGATIVE_REVIEW_MAX_SCORE &&
      review.replyCheckedAt !== null &&
      review.reviewedAt !== null &&
      review.reviewedAt.getTime() >= cutoff,
  );
  if (known.length < MIN_RESPONSE_SAMPLE) {
    return null;
  }
  const replied = known.filter((review) => review.repliedAt !== null);
  const share = replied.length / known.length;
  return check({
    id: 'ratings-responses',
    label: 'Replies to negative reviews',
    source: 'reviews',
    weight: 2,
    score: RESPONSE_RATE_BANDS.find((band) => share >= band.min)?.score ?? 1,
    detail: `You replied to ${replied.length} of ${known.length} reviews at ${NEGATIVE_REVIEW_MAX_SCORE} stars or less.`,
    advice: {
      title: 'Reply to negative reviews',
      fix: `You replied to ${replied.length} of ${known.length} reviews at ${NEGATIVE_REVIEW_MAX_SCORE} stars or less. Replies show on Google Play and reviewers can update their rating.`,
    },
  });
};

export const ratingChecks = (context: AuditContext): RubricCheck[] => {
  const theme = complaintTheme(recentReviews(context), context);
  const themeClause = theme
    ? ` and read the reviews that mention “${theme.text}”`
    : '';
  return [
    averageCheck(context, themeClause),
    volumeCheck(context),
    recentCheck(context),
    ...[currentVersionCheck(context), responseRateCheck(context)].filter(
      (item): item is RubricCheck => item !== null,
    ),
  ];
};
