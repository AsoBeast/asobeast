import { ReviewsInvestigateThemeEvidence } from '@asobeast/shared';
import {
  REVIEW_THEME_MIN_MENTIONS,
  reviewPhrases,
} from '../../keywords/review-mining';
import { listingLanguages } from '../../keywords/listing-languages';
import { complaintPhraseTest } from '../../reviews/review-themes';
import type {
  ActionContext,
  ActionContextApp,
  ActionReview,
} from '../action-context';
import { NO_TERMS } from '../action-impact';
import type { ActionDetector, DetectedAction } from '../action-rule';
import { heldFirstWithin } from './held-first-within';
import { collapseThemes, ThemeCandidate } from './theme-collapse';

export { REVIEW_THEME_MIN_MENTIONS };
export const REVIEW_THEME_GROWTH_FACTOR = 2;
export const REVIEW_THEME_MIN_VERSION_REVIEWS = 5;
export const REVIEW_THEME_MAX_SAMPLES = 5;
export const REVIEW_THEME_WINDOW_DAYS = 30;
export const REVIEW_THEME_MAX_PER_APP = 3;
export const REVIEW_THEME_SEVERITY_CAP = REVIEW_THEME_MIN_MENTIONS * 3;
export const REVIEW_THEME_RATING_DROP_SCALE = 0.5;
export const REVIEW_THEME_RATING_WEIGHT = 0.3;
export const REVIEW_THEME_CONFIDENCE_REVIEWS = 20;
export const REVIEW_THEME_MIN_SHARE_RISE = 0.1;
export const REVIEW_THEME_MANY_MENTIONS = 10;

const NO_VERSION = '';

function withinWindow(reviews: ActionReview[], now: Date): ActionReview[] {
  const cutoff = now.getTime() - REVIEW_THEME_WINDOW_DAYS * 86_400_000;
  return reviews.filter(
    (review) =>
      review.reviewedAt === null || review.reviewedAt.getTime() >= cutoff,
  );
}

function reviewIdsByPhrase(
  reviews: ActionReview[],
  app: ActionContextApp,
): Map<string, string[]> {
  const languages = listingLanguages(app.store, app.country);
  const isComplaint = complaintPhraseTest(app.name);
  const ids = new Map<string, string[]>();
  for (const review of reviews) {
    for (const phrase of reviewPhrases(review, languages)) {
      if (!isComplaint(phrase)) continue;
      ids.set(phrase, [...(ids.get(phrase) ?? []), review.id]);
    }
  }
  return ids;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
const round4 = (value: number): number => Math.round(value * 10_000) / 10_000;

const grew = ({ reviewIds, share, previousShare }: ThemeGrowth): boolean =>
  reviewIds.length >= REVIEW_THEME_MIN_MENTIONS &&
  round4(share) >= round4(REVIEW_THEME_GROWTH_FACTOR * previousShare) &&
  (round4(share - previousShare) >= REVIEW_THEME_MIN_SHARE_RISE ||
    reviewIds.length >= REVIEW_THEME_MANY_MENTIONS);

function averageScore(reviews: ActionReview[]): number | null {
  if (reviews.length === 0) return null;
  return (
    reviews.reduce((sum, review) => sum + review.score, 0) / reviews.length
  );
}

function scoreDelta(
  current: ActionReview[],
  previous: ActionReview[],
): number | null {
  const latest = averageScore(current);
  const before = averageScore(previous);
  return latest === null || before === null
    ? null
    : Math.round((latest - before) * 100) / 100;
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

interface VersionReviews {
  version: string;
  previousVersion: string;
  forVersion: ActionReview[];
  forPrevious: ActionReview[];
  negative: ActionReview[];
  ratingAvgDelta: number | null;
}

interface ThemeGrowth extends ThemeCandidate {
  previousMentions: number;
  share: number;
  previousShare: number;
}

export const themeKey = (theme: string, version: string): string =>
  `${theme}~${version}`;

const subjectOf = (app: ActionContextApp, theme: string, version: string) => ({
  rule: 'reviews.investigate_theme' as const,
  appId: app.id,
  store: app.store,
  country: app.country,
  keywordId: null,
  discriminator: themeKey(theme, version),
});

function heldThemes(
  app: ActionContextApp,
  version: string,
  previousVersion: string,
  [totalReviews, previousTotalReviews]: [number, number],
): DetectedAction[] {
  const suffix = themeKey('', version);
  return [...app.storedThemes]
    .filter((key) => key.endsWith(suffix))
    .map((key) => key.slice(0, -suffix.length))
    .filter(complaintPhraseTest(app.name))
    .sort()
    .map((theme) => ({
      ...subjectOf(app, theme, version),
      terms: NO_TERMS,
      evidence: {
        rule: 'reviews.investigate_theme',
        theme,
        version,
        previousVersion,
        mentions: 0,
        previousMentions: 0,
        negativeReviews: 0,
        totalReviews,
        previousTotalReviews,
        ratingAvgDelta: null,
        sampleReviewIds: [],
      } satisfies ReviewsInvestigateThemeEvidence,
      withheld: true,
    }));
}

function themeDetection(
  app: ActionContextApp,
  reviews: VersionReviews,
  growth: ThemeGrowth,
): DetectedAction {
  const {
    version,
    previousVersion,
    forVersion,
    forPrevious,
    negative,
    ratingAvgDelta,
  } = reviews;
  const mentions = growth.reviewIds.length;
  const evidence: ReviewsInvestigateThemeEvidence = {
    rule: 'reviews.investigate_theme',
    theme: growth.theme,
    version,
    previousVersion,
    mentions,
    previousMentions: growth.previousMentions,
    negativeReviews: negative.length,
    totalReviews: forVersion.length,
    previousTotalReviews: forPrevious.length,
    ratingAvgDelta,
    sampleReviewIds: growth.reviewIds.slice(0, REVIEW_THEME_MAX_SAMPLES),
    share: round2(growth.share),
    previousShare: round2(growth.previousShare),
  };
  const ratingDropTerm = clamp(
    -(ratingAvgDelta ?? 0) / REVIEW_THEME_RATING_DROP_SCALE,
  );
  return {
    ...subjectOf(app, growth.theme, version),
    terms: {
      reach: mentions / Math.max(negative.length, 1),
      severity:
        clamp(mentions / REVIEW_THEME_SEVERITY_CAP) *
          (1 - REVIEW_THEME_RATING_WEIGHT) +
        ratingDropTerm * REVIEW_THEME_RATING_WEIGHT,
      confidence: clamp(forVersion.length / REVIEW_THEME_CONFIDENCE_REVIEWS),
    },
    evidence,
  };
}

function detectForApp(
  app: ActionContextApp,
  reviewScoreMax: number,
  now: Date,
): DetectedAction[] {
  const version = app.latestVersion;
  const previousVersion = app.previousVersion;
  if (version === null || previousVersion === null) return [];

  const windowed = withinWindow(app.reviews, now);
  const ofVersion = (wanted: string) =>
    windowed.filter((review) => (review.version ?? NO_VERSION) === wanted);
  const forVersion = ofVersion(version);
  const forPrevious = ofVersion(previousVersion);
  if (
    forVersion.length < REVIEW_THEME_MIN_VERSION_REVIEWS ||
    forPrevious.length < REVIEW_THEME_MIN_VERSION_REVIEWS
  ) {
    return heldThemes(app, version, previousVersion, [
      forVersion.length,
      forPrevious.length,
    ]);
  }
  const negativeOf = (reviews: ActionReview[]) =>
    reviews.filter((review) => review.score <= reviewScoreMax);
  const negative = negativeOf(forVersion);

  const previous = reviewIdsByPhrase(negativeOf(forPrevious), app);
  const grown = [...reviewIdsByPhrase(negative, app)]
    .map(([theme, reviewIds]): ThemeGrowth => {
      const previousMentions = previous.get(theme)?.length ?? 0;
      return {
        theme,
        reviewIds,
        held: app.storedThemes.has(themeKey(theme, version)),
        previousMentions,
        share: reviewIds.length / forVersion.length,
        previousShare: previousMentions / forPrevious.length,
      };
    })
    .filter(grew);
  const reviews: VersionReviews = {
    version,
    previousVersion,
    forVersion,
    forPrevious,
    negative,
    ratingAvgDelta: scoreDelta(forVersion, forPrevious),
  };
  const ranked = collapseThemes(grown)
    .sort(
      (left, right) =>
        right.reviewIds.length - left.reviewIds.length ||
        left.theme.localeCompare(right.theme),
    )
    .map((growth) => themeDetection(app, reviews, growth));
  return heldFirstWithin(
    ranked,
    app.heldCappedFingerprints,
    REVIEW_THEME_MAX_PER_APP,
  );
}

export function detectReviewsInvestigateTheme(
  context: ActionContext,
  now: Date,
): DetectedAction[] {
  return context.apps.flatMap((app) =>
    detectForApp(app, context.reviewScoreMax, now),
  );
}

export const reviewsInvestigateThemeDetector: ActionDetector = {
  rule: 'reviews.investigate_theme',
  detect: detectReviewsInvestigateTheme,
};
