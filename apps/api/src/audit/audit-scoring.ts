import { KeywordSource, Store } from '@prisma/client';
import {
  AuditAiRun,
  AuditAiStatus,
  AuditCheckResult,
  AuditCheckSource,
  AuditCheckStatus,
  AuditUnlock,
  KeywordBucket,
  KeywordClass,
  KeywordComparison,
  LintIssue,
  normalizeText,
  tokenize,
} from '@asobeast/shared';
import { safeToSuggest } from '../keywords/keyword-class';
import { clamp } from '../scoring/formulas';
import { round1 } from './audit-engine';
import { PageExtractFacts } from '../store-providers/page-extract-facts';
import type { EventCalendar } from '../store-connect/app-event-calendar';
import { RawAppFacts } from '../store-providers/raw-facts';
import { backsKeyword } from '../metadata/claim-blocks';
import type { KeywordPlacements } from '../metadata/keyword-placements';
import {
  AnalyzedMedia,
  CreativeInputs,
  CreativeObservations,
} from './creative/creative-observations';

export interface AuditKeyword {
  id: string;
  text: string;
  source: KeywordSource;
  bucket: KeywordBucket | null;
  keywordClass: KeywordClass | null;
  possibleBrand?: boolean;
  relevance: number;
  position: number | null;
  traffic: number | null;
  volume: number | null;
  opportunity: number | null;
  uncovered: boolean;
}

export interface AuditCompetitor {
  id: string;
  name: string | null;
  title: string | null;
  subtitle: string | null;
  ratingAvg: number | null;
  ratingCount: number | null;
  screenshotCount: number | null;
  hasVideo: boolean;
  iconUrl: string | null;
  storeUpdatedAt: Date | null;
}

export interface AuditReview {
  score: number;
  title: string | null;
  text: string;
  reviewedAt: Date | null;
  repliedAt: Date | null;
  replyCheckedAt: Date | null;
}

export interface AuditVisibility {
  latest: number | null;
  latestDate: string | null;
  weekAgo: number | null;
}

export interface AuditCreativeState {
  observations: CreativeObservations | null;
  media: AnalyzedMedia | null;
  inputs: CreativeInputs;
  analyzedAt: Date | null;
  model: string | null;
  stale: boolean;
}

export interface AuditExtract {
  facts: PageExtractFacts;
  asOf: string;
  fallback: boolean;
}

export interface FeaturingReads {
  draftNominations: number;
  submittedNominations: number;
  submittedDate: Date | null;
  publishStartDate: Date | null;
  publishEndDate: Date | null;
  promoFilled: number;
  promoTotal: number;
  roleRefused: boolean;
  nominationsError: string | null;
  promoError: string | null;
  events: EventCalendar | null;
  eventsError: string | null;
  readAt: Date;
  eventsReadAt: Date | null;
}

export interface AuditContext {
  appId: string;
  store: Store;
  country: string;
  title: string;
  subtitle: string | null;
  subtitleUnread: boolean;
  summary: string | null;
  description: string;
  keywordField: string | null;
  ratingAvg: number | null;
  ratingCount: number | null;
  storeUpdatedAt: Date | null;
  paid: boolean;
  adFree: boolean;
  now: Date;
  rawFacts: RawAppFacts;
  extract: AuditExtract | null;
  featuring: FeaturingReads | null;
  keywords: AuditKeyword[];
  placements: KeywordPlacements;
  visibility: AuditVisibility;
  comparison: KeywordComparison;
  competitors: AuditCompetitor[];
  reviews: AuditReview[];
  reviewScoreMax: number;
  brandTokens: string[];
  ownNames: string[];
  languages: readonly string[];
  creative: AuditCreativeState;
  screenshotCaptions: string[] | null;
  aiStatus: AuditAiStatus;
  run: AuditAiRun | null;
}

export type BrandTier = 'dominant' | 'established' | 'challenger';

export const DOMINANT_RATING_COUNT = 1_000_000;
export const ESTABLISHED_RATING_COUNT = 100_000;

export const brandTier = (ratingCount: number | null): BrandTier => {
  if (ratingCount === null) return 'challenger';
  if (ratingCount >= DOMINANT_RATING_COUNT) return 'dominant';
  return ratingCount >= ESTABLISHED_RATING_COUNT ? 'established' : 'challenger';
};

export const TITLE_FULL_CHARS = 27;
export const TITLE_PARTIAL_CHARS = 20;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const FRESH_DAYS = 30;

export const statusFromScore = (score: number | null): AuditCheckStatus => {
  if (score === null) return 'unanswered';
  if (score >= 7) return 'pass';
  if (score >= 4) return 'warn';
  return 'fail';
};

export type AuditCheckId =
  | 'title-keyword'
  | 'title-length'
  | 'title-policy'
  | 'title-uniqueness'
  | 'subtitle-keyword'
  | 'subtitle-no-repetition'
  | 'subtitle-length'
  | 'subtitle-read'
  | 'keyword-field-saved'
  | 'keyword-field-hygiene'
  | 'keyword-field-length'
  | 'keyword-field-relevance'
  | 'short-description-keyword'
  | 'short-description-length'
  | 'short-description-no-repetition'
  | 'short-description-policy'
  | 'description-hook'
  | 'description-cta'
  | 'description-social-proof'
  | 'description-formatting'
  | 'description-keyword-coverage'
  | 'description-keyword-frequency'
  | 'description-above-fold'
  | 'screenshots-count'
  | 'screenshots-ipad'
  | 'screenshots-feature-graphic'
  | 'screenshots-captions'
  | 'screenshots-first-message'
  | 'screenshots-caption-keywords'
  | 'screenshots-consistency'
  | 'screenshots-localized'
  | 'preview-video-present'
  | 'ratings-average'
  | 'ratings-volume'
  | 'ratings-recent'
  | 'ratings-current-version'
  | 'ratings-responses'
  | 'icon-no-text'
  | 'icon-simplicity'
  | 'icon-contrast'
  | 'icon-distinct'
  | 'rankings-visibility'
  | 'rankings-top10'
  | 'rankings-trend'
  | 'rankings-competitor-gap'
  | 'conversion-update-recency'
  | 'conversion-release-notes'
  | 'conversion-localizations'
  | 'conversion-privacy-policy';

export const ALL_AUDIT_CHECK_IDS = [
  'title-keyword',
  'title-length',
  'title-policy',
  'title-uniqueness',
  'subtitle-keyword',
  'subtitle-no-repetition',
  'subtitle-length',
  'subtitle-read',
  'keyword-field-saved',
  'keyword-field-hygiene',
  'keyword-field-length',
  'keyword-field-relevance',
  'short-description-keyword',
  'short-description-length',
  'short-description-no-repetition',
  'short-description-policy',
  'description-hook',
  'description-cta',
  'description-social-proof',
  'description-formatting',
  'description-keyword-coverage',
  'description-keyword-frequency',
  'description-above-fold',
  'screenshots-count',
  'screenshots-ipad',
  'screenshots-feature-graphic',
  'screenshots-captions',
  'screenshots-first-message',
  'screenshots-caption-keywords',
  'screenshots-consistency',
  'screenshots-localized',
  'preview-video-present',
  'ratings-average',
  'ratings-volume',
  'ratings-recent',
  'ratings-current-version',
  'ratings-responses',
  'icon-no-text',
  'icon-simplicity',
  'icon-contrast',
  'icon-distinct',
  'rankings-visibility',
  'rankings-top10',
  'rankings-trend',
  'rankings-competitor-gap',
  'conversion-update-recency',
  'conversion-release-notes',
  'conversion-localizations',
  'conversion-privacy-policy',
] as const satisfies readonly AuditCheckId[];

export interface CheckAdvice {
  title: string;
  fix: string;
}

export interface RubricCheck extends AuditCheckResult {
  id: AuditCheckId;
  weight: number;
  source: AuditCheckSource;
  unlock: AuditUnlock | null;
  advice: CheckAdvice | null;
}

export interface CheckInput {
  id: AuditCheckId;
  label: string;
  source: AuditCheckSource;
  weight: number;
  score: number | null;
  detail: string;
  heuristic?: boolean;
  unlock?: AuditUnlock | null;
  advice?: CheckAdvice | null;
}

export const check = (input: CheckInput): RubricCheck => {
  const score = input.score === null ? null : round1(clamp(input.score, 0, 10));
  const status = statusFromScore(score);
  return {
    id: input.id,
    label: input.label,
    kind: input.source === 'ai' ? 'ai' : input.heuristic ? 'heuristic' : 'auto',
    source: input.source,
    weight: input.weight,
    score,
    status,
    detail: input.detail,
    unlock: score === null ? (input.unlock ?? null) : null,
    advice:
      status === 'warn' || status === 'fail' ? (input.advice ?? null) : null,
  };
};

export const KEYWORDS_UNLOCK: AuditUnlock = {
  kind: 'keywords',
  label: 'Score your tracked keywords to find your primary keywords',
};

export const COMPETITORS_UNLOCK: AuditUnlock = {
  kind: 'competitors',
  label: 'Add competitors to compare titles',
};

export const KEYWORD_FIELD_UNLOCK: AuditUnlock = {
  kind: 'keyword-field',
  label: 'Paste your keyword field from App Store Connect',
};

export const STALE_ANALYSIS_LABEL =
  'Your icon or screenshots changed. Analyze them again.';

export const aiUnlock = (context: AuditContext): AuditUnlock => ({
  kind: 'ai-analysis',
  label: context.creative.stale
    ? STALE_ANALYSIS_LABEL
    : context.aiStatus.configured
      ? 'Run the AI creative analysis'
      : 'Add OPENAI_API_KEY to analyze your icon and screenshots',
});

export const currentObservations = (
  context: AuditContext,
): CreativeObservations | null =>
  context.creative.stale ? null : context.creative.observations;

export const unansweredAiCheck = (
  id: AuditCheckId,
  label: string,
  weight: number,
  context: AuditContext,
): RubricCheck =>
  check({
    id,
    label,
    source: 'ai',
    weight,
    score: null,
    detail: 'No current creative analysis.',
    unlock: aiUnlock(context),
  });

export const lintScore = (issues: LintIssue[]): number => {
  let score = 10;
  for (const issue of issues) {
    if (issue.severity === 'error') score -= 4;
    else if (issue.severity === 'warn') score -= 2;
    else score -= 1;
  }
  return clamp(score, 0, 10);
};

export const charUsageScore = (
  len: number,
  full: number,
  partial: number,
): number => {
  if (len >= full) return 10;
  if (len >= partial) return 7;
  return clamp((len / partial) * 7, 0, 7);
};

export const keywordMatchScore = (
  title: string,
  keywords: string[],
): number => {
  let best = 0;
  for (const keyword of keywords) {
    const words = normalizeText(keyword).split(' ').filter(Boolean);
    if (words.length === 0) continue;
    if (coversPhrase(title, keyword)) return 10;
    const present = words.filter((word) => coversPhrase(title, word)).length;
    if (present === words.length) best = Math.max(best, 7);
    else if (present > 0) best = Math.max(best, 4);
  }
  return best;
};

export const uniquenessScore = (
  title: string,
  competitors: string[],
): number => {
  const mine = new Set(tokenize(title));
  if (competitors.length === 0 || mine.size === 0) return 10;
  let maxOverlap = 0;
  for (const competitor of competitors) {
    const theirs = new Set(tokenize(competitor));
    const shared = [...mine].filter((token) => theirs.has(token)).length;
    maxOverlap = Math.max(maxOverlap, shared / mine.size);
  }
  return clamp((1 - maxOverlap) * 10, 0, 10);
};

export const presenceShare = (fields: string, keywords: string[]): number => {
  if (keywords.length === 0) return 0;
  const haystack = fields.toLowerCase();
  const present = keywords.filter((keyword) =>
    haystack.includes(keyword.toLowerCase()),
  ).length;
  return clamp((present / keywords.length) * 10, 0, 10);
};

export const ratingAverageScore = (avg: number): number => {
  if (avg >= 4.5) return clamp(9 + (avg - 4.5) / 0.5, 9, 10);
  if (avg >= 4.0) return clamp(5 + ((avg - 4.0) / 0.5) * 3, 5, 8);
  return clamp((avg / 4.0) * 4, 0, 4);
};

export const trendScore = (
  delta: number | null,
  goodWhenPositive: boolean,
): number | null => {
  if (delta === null) return null;
  if (delta === 0) return 5;
  const good = goodWhenPositive ? delta > 0 : delta < 0;
  return good ? 10 : 0;
};

export const PRIORITY_BUCKETS = ['primary', 'secondary'] as const;

export const priorityKeywords = (keywords: AuditKeyword[]): AuditKeyword[] =>
  PRIORITY_BUCKETS.flatMap((bucket) =>
    keywords
      .filter((keyword) => keyword.bucket === bucket)
      .sort(
        (a, b) =>
          (b.opportunity ?? 0) - (a.opportunity ?? 0) ||
          a.text.localeCompare(b.text),
      ),
  );

export const safeTargets = ({
  keywords,
}: Pick<AuditContext, 'keywords'>): AuditKeyword[] =>
  priorityKeywords(keywords).filter(safeToSuggest);

export const listingTargets = (
  context: Pick<AuditContext, 'keywords' | 'paid' | 'adFree' | 'ownNames'>,
): AuditKeyword[] =>
  safeTargets(context).filter(({ text }) => backsKeyword(context, text));

export const similarCompetitor = (
  context: AuditContext,
): AuditCompetitor | null => {
  const position =
    context.creative.observations?.icon?.similarCompetitorPosition ?? null;
  if (position === null) return null;
  const id = context.creative.media?.competitorAppIds[position - 1];
  return context.competitors.find((item) => item.id === id) ?? null;
};

export const coversPhrase = (field: string, phrase: string): boolean =>
  ` ${normalizeText(field)} `.includes(` ${normalizeText(phrase)} `);

export const countPhrase = (field: string, phrase: string): number => {
  const tokens = normalizeText(field).split(' ');
  const target = normalizeText(phrase).split(' ').filter(Boolean);
  if (target.length === 0) return 0;
  let count = 0;
  let start = 0;
  while (start + target.length <= tokens.length) {
    if (target.every((word, offset) => tokens[start + offset] === word)) {
      count++;
      start += target.length;
    } else {
      start++;
    }
  }
  return count;
};

export const quoteList = (texts: string[], limit = 3): string =>
  texts
    .slice(0, limit)
    .map((text) => `“${text}”`)
    .join(', ');

export const bucketTexts = (
  keywords: AuditKeyword[],
  bucket: KeywordBucket,
): string[] =>
  keywords.filter((keyword) => keyword.bucket === bucket).map((k) => k.text);

export const competitorTitles = (context: AuditContext): string[] =>
  context.competitors
    .map((entry) => entry.title)
    .filter((title): title is string => Boolean(title));

export const competitorNames = (context: AuditContext): string[] =>
  context.competitors
    .map((entry) => entry.name)
    .filter((name): name is string => Boolean(name));

export const lintContext = (context: AuditContext) => ({
  titleWords: tokenize(context.title),
  subtitleWords: tokenize(context.subtitle ?? ''),
  brandTokens: [
    ...context.brandTokens,
    ...tokenize(context.rawFacts.developerName ?? ''),
  ],
  competitorNames: competitorNames(context),
  trackedKeywords: context.keywords.map((keyword) => keyword.text),
  languages: [...context.languages],
});
