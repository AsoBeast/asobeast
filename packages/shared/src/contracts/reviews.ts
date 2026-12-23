import type { Store } from '../index';
import type { AlertAppIdentity } from './changes';

export const REVIEW_REPLY_TONES = ['friendly', 'neutral', 'formal'] as const;
export type ReviewReplyTone = (typeof REVIEW_REPLY_TONES)[number];

export const REVIEW_REPLY_STATES = [
  'needs_reply',
  'drafted',
  'replied',
  'updated',
] as const;
export type ReviewReplyState = (typeof REVIEW_REPLY_STATES)[number];

export const REVIEW_SORTS = ['newest', 'lowest'] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];

export const REVIEW_REPLY_LIMITS: Record<Store, number> = {
  APP_STORE: 2000,
  GOOGLE_PLAY: 350,
};
export const REVIEW_REPLY_MAX_CHARS = Math.max(
  ...Object.values(REVIEW_REPLY_LIMITS),
);
export const REVIEW_REPLY_INSTRUCTIONS_MAX = 500;
export const REVIEW_REPLY_GUIDELINES_MAX = 1000;

export const REVIEW_POST_STATES = ['pending', 'published'] as const;
export type ReviewPostState = (typeof REVIEW_POST_STATES)[number];

export interface ReviewReplyPost {
  postedAt: string;
  postedText: string;
  state: ReviewPostState;
  storeResponseId: string | null;
  postedBy: string | null;
}

export interface ReviewReplyItem {
  text: string;
  tone: ReviewReplyTone | null;
  model: string | null;
  generatedAt: string | null;
  updatedAt: string;
  repliedAt: string | null;
  post?: ReviewReplyPost | null;
}

export interface ReviewReplyCounts {
  needsReply: number;
  drafted: number;
  replied: number;
  updated: number;
}

export interface ReviewReplyDraftRequest {
  tone?: ReviewReplyTone;
  instructions?: string;
}

export interface ReviewReplyDraftResult {
  reply: ReviewReplyItem;
  language: string;
  truncated: boolean;
}

export interface ReviewReplyPatchRequest {
  text?: string;
  replied?: boolean;
  shownText?: string;
}

export interface ReviewReplyBulkMarkRequest {
  reviewIds: string[];
  replied: boolean;
}

export interface ReviewReplyBulkMarkResult {
  changed: string[];
}

export interface ReviewReplyGuidelines {
  guidelines: string;
}

export const REVIEW_TRANSLATION_LANGUAGE = /^[a-z]{2,3}$/;

export const UNKNOWN_LANGUAGE = 'und';

export interface ReviewTranslationRequest {
  language: string;
}

export interface ReviewTranslation {
  language: string;
  sourceLanguage: string;
  title: string | null;
  text: string;
  translatedAt: string;
}

export interface ReviewItem {
  id: string;
  reviewId: string;
  userName: string | null;
  score: number;
  title: string | null;
  text: string;
  version: string | null;
  reviewedAt: string | null;
  repliedAt?: string | null;
  replyText?: string | null;
  reply?: ReviewReplyItem | null;
  language?: string | null;
  translation?: ReviewTranslation | null;
}

export const REPLY_TIME_MIN_REPLIES = 5;

export interface ReviewScoreReplies {
  score: number;
  reviews: number;
  replied: number;
}

export interface ReviewReplyStats {
  reviews: number;
  replied: number;
  byScore: ReviewScoreReplies[];
  timedReplies: number;
  medianReplySeconds: number | null;
}

export interface ReviewReplyPostRequest {
  onlyIfUnchanged?: boolean;
  shownText?: string;
  shownStoreReply?: string | null;
}

export const STORE_REPLY_CHANGED = 'STORE_REPLY_CHANGED';

export interface StoreReplyChangedDetail {
  code: typeof STORE_REPLY_CHANGED;
  text: string | null;
  review: ReviewItem;
}

export const KEPT_REPLY_CHANGED = 'KEPT_REPLY_CHANGED';

export interface KeptReplyChangedDetail {
  code: typeof KEPT_REPLY_CHANGED;
  text: string | null;
  review: ReviewItem;
}

export interface ReviewReplyPostResult {
  review: ReviewItem;
}

export interface ReviewList {
  reviews: ReviewItem[];
  total: number;
  versions: string[];
  counts?: ReviewReplyCounts;
}

export const REVIEW_LIST_APPS_MAX = 100;

export interface WorkspaceReviewApp {
  id: string;
  name: string | null;
  iconUrl: string | null;
  store: Store;
  storeAppId: string;
  country: string;
}

export interface WorkspaceReviewItem extends ReviewItem {
  app: WorkspaceReviewApp;
}

export interface WorkspaceReviewList {
  reviews: WorkspaceReviewItem[];
  nextCursor: string | null;
  counts: ReviewReplyCounts;
}

export interface WorkspaceReviewQuery {
  appId?: string[];
  store?: Store;
  folderId?: string;
  score?: number;
  from?: string;
  replyState?: ReviewReplyState[];
  sort?: ReviewSort;
  cursor?: string;
  limit?: number;
}

export const REVIEW_THEME_KINDS = ['complaint', 'praise'] as const;
export type ReviewThemeKind = (typeof REVIEW_THEME_KINDS)[number];

export const REVIEW_THEME_COMPARISONS = ['previous'] as const;
export type ReviewThemeComparison = (typeof REVIEW_THEME_COMPARISONS)[number];

export const REVIEW_THEME_CHANGES = [
  'new',
  'rising',
  'steady',
  'fading',
] as const;
export type ReviewThemeChange = (typeof REVIEW_THEME_CHANGES)[number];

export interface ReviewTheme {
  phrase: string;
  kind: ReviewThemeKind;
  mentions: number;
  negative: number;
  change?: ReviewThemeChange;
  periodMentions?: number;
  previousMentions?: number;
}

export interface FadedReviewTheme {
  phrase: string;
  kind: ReviewThemeKind;
  periodMentions: number;
  previousMentions: number;
}

export interface ReviewThemesPeriod {
  from: string;
  to: string;
  reviews: number;
}

export interface ReviewThemesComparison {
  period: ReviewThemesPeriod;
  previous: ReviewThemesPeriod;
  faded: FadedReviewTheme[];
}

export interface ReviewThemes {
  themes: ReviewTheme[];
  reviews: number;
  negativeScoreMax: number;
  comparison?: ReviewThemesComparison | null;
}

export const REVIEW_THEMES_BASELINE = 500;
export const REVIEW_THEME_MIN_REVIEWS = 2;
export const REVIEW_THEME_COMPARED_REVIEWS = 20;
export const REVIEW_THEME_CHANGE_MENTIONS = 5;
export const REVIEW_THEME_FADED_LIMIT = 3;

const editedAfter = (
  reviewedAt: string | null | undefined,
  repliedAt: string,
): boolean =>
  typeof reviewedAt === 'string' &&
  Date.parse(reviewedAt) > Date.parse(repliedAt);

export function replyStateOf(
  review: Pick<ReviewItem, 'repliedAt' | 'reply'> &
    Partial<Pick<ReviewItem, 'reviewedAt'>>,
): ReviewReplyState {
  if (review.repliedAt) {
    return editedAfter(review.reviewedAt, review.repliedAt)
      ? 'updated'
      : 'replied';
  }
  if (review.reply?.repliedAt) return 'replied';
  if (review.reply) return 'drafted';
  return 'needs_reply';
}

export const isPostEdited = (
  reply: Pick<ReviewReplyItem, 'text' | 'post'>,
): boolean =>
  reply.post ? reply.text.trim() !== reply.post.postedText.trim() : false;

export interface RatingsPoint {
  date: string;
  ratingAvg: number | null;
  ratingCount: number | null;
  starCounts?: RatingCounts;
}

export interface RatingsHistory {
  points: RatingsPoint[];
}

export const RATING_STARS = ['1', '2', '3', '4', '5'] as const;
export type RatingStar = (typeof RATING_STARS)[number];
export type RatingCounts = Record<RatingStar, number>;

export interface RatingsHistogram {
  available: boolean;
  counts: RatingCounts | null;
  total: number | null;
  capturedAt: string | null;
}

export interface AlertReviewBody {
  score: number;
  title: string | null;
  text: string;
  version: string | null;
  reviewedAt: string | null;
}

export interface ReviewNegativePayload {
  event: 'review.negative';
  occurredAt: string;
  app: { id: string; name: string | null } & AlertAppIdentity;
  review: AlertReviewBody;
}

export interface ReviewNewPayload {
  event: 'review.new';
  occurredAt: string;
  app: { id: string; name: string | null } & AlertAppIdentity;
  review: AlertReviewBody & { author: string | null };
}

export interface ReviewSpikeTheme {
  phrase: string;
  kind: ReviewThemeKind;
  mentions: number;
}

export interface ReviewSpikePayload {
  event: 'review.spike';
  occurredAt: string;
  app: { id: string; name: string | null } & AlertAppIdentity;
  date: string;
  count: number;
  median: number;
  threshold: number;
  lowShare: number;
  lowScoreMax: number;
  topTheme: ReviewSpikeTheme | null;
}
