import {
  FadedReviewTheme,
  QUERY_BOUNDS,
  REVIEW_THEME_CHANGE_MENTIONS,
  REVIEW_THEME_COMPARED_REVIEWS,
  REVIEW_THEME_FADED_LIMIT,
  REVIEW_THEME_KINDS,
  REVIEW_THEME_MIN_REVIEWS,
  ReviewTheme,
  ReviewThemeChange,
  ReviewThemeKind,
  normalizeText,
  reviewSegments,
  tokenize,
  withApostrophes,
} from '@asobeast/shared';
import { MinableReview, negatablePhrases } from '../keywords/review-mining';
import { textLanguages } from '../common/text-language';

export const REVIEW_THEMES_CAP = QUERY_BOUNDS.reviewsLimit.max;
export const REVIEW_THEME_LIMITS: Record<ReviewThemeKind, number> = {
  complaint: 6,
  praise: 4,
};
export const REVIEW_THEME_SURPRISE = 2;
export const REVIEW_THEME_CHANGE_RATIO = 2;
export const REVIEW_THEME_CHANGE_SURPRISE = 2;

const THEME_MAX_WORDS = 4;
const SHADOW_SHARE = 0.75;
const HALF = 0.5;

const IGNORED_WORDS = `
  app apps application game games
  good great love loved like liked nice amazing awesome best better cool fun
  bad worse worst hate terrible awful horrible perfect excellent favorite
  favourite beautiful wonderful fantastic enjoy enjoyed recommend thanks thank
  star stars five one fix
  use used using get gets got getting make made makes want wants wanted need
  needs try trying tried said say says know think see seen way thing things
  lot lots many without always never since later time times day days keep
  keeps kept first new back work works
  working worked play played playing plays people everything anything
  something nothing someone everyone experience give gave come came go going
  went take took look looks put let lets able add added help
  cant dont wont doesnt didnt isnt wasnt arent im ive id youre theres thats
`
  .split(/\s+/)
  .filter(Boolean);

const NEGATED_ONLY: ReadonlySet<string> = new Set([
  'work',
  'works',
  'working',
  'worked',
]);

export interface ThemeReview extends MinableReview {
  id: string;
  score: number;
}

export interface DatedThemeReview extends ThemeReview {
  reviewedAt: Date | null;
}

const timeOf = (review: { reviewedAt?: Date | null }): number =>
  review.reviewedAt?.getTime() ?? 0;

export function newestFirst<T extends { reviewedAt?: Date | null }>(
  stored: readonly T[],
  pending: readonly T[],
  take: number,
): T[] {
  return [...pending, ...stored]
    .sort((left, right) => timeOf(right) - timeOf(left))
    .slice(0, take);
}

export interface ThemeOptions {
  languages: readonly string[];
  negativeScoreMax: number;
  ignored: ReadonlySet<string>;
}

interface Counts {
  mentions: number;
  negative: number;
  negated: number;
}

interface Judgement {
  phrase: string;
  kind: ReviewThemeKind;
  surprise: number;
}

interface Candidate extends Judgement, Counts {}

export function themeIgnoredWords(appName: string | null): Set<string> {
  return new Set([...IGNORED_WORDS, ...tokenize(appName ?? '')]);
}

export function complaintPhraseTest(
  appName: string | null,
): (phrase: string) => boolean {
  const ignored = themeIgnoredWords(appName);
  return (phrase) => tokenize(phrase).some((token) => !ignored.has(token));
}

type PhraseReader = (review: ThemeReview) => Map<string, boolean>;

function phraseReader(options: ThemeOptions): PhraseReader {
  const read = new Map<string, Map<string, boolean>>();
  return (review) => {
    const key = JSON.stringify([review.title, review.text]);
    const known = read.get(key);
    if (known) return known;
    const detected = textLanguages(`${review.title ?? ''} ${review.text}`);
    const languages = [...new Set([...options.languages, ...detected])];
    const phrases = negatablePhrases(review, languages, {
      maxWords: THEME_MAX_WORDS,
      ignored: options.ignored,
      negatedOnly: NEGATED_ONLY,
      negationLanguages: detected.length === 1 ? languages : options.languages,
      reviewLanguages: detected,
    });
    read.set(key, phrases);
    return phrases;
  };
}

function countsOf(
  reviews: readonly ThemeReview[],
  negativeScoreMax: number,
  phrasesOf: PhraseReader,
): Map<string, Counts> {
  const counts = new Map<string, Counts>();
  for (const review of reviews) {
    const negative = review.score <= negativeScoreMax ? 1 : 0;
    for (const [phrase, negated] of phrasesOf(review)) {
      const count = counts.get(phrase) ?? {
        mentions: 0,
        negative: 0,
        negated: 0,
      };
      count.mentions += 1;
      count.negated += negated ? 1 : 0;
      count.negative += negative;
      counts.set(phrase, count);
    }
  }
  return counts;
}

function surpriseOf({ mentions, negative }: Counts, rate: number): number {
  return (negative - mentions * rate) / Math.sqrt(mentions * rate * (1 - rate));
}

function kindOf(
  { mentions, negative }: Counts,
  rate: number,
  surprise: number,
): ReviewThemeKind | null {
  const share = negative / mentions;
  const mostlyLow = rate >= HALF;
  const complaint = mostlyLow
    ? share >= rate
    : surprise >= REVIEW_THEME_SURPRISE;
  const praise = mostlyLow ? surprise <= -REVIEW_THEME_SURPRISE : share <= rate;
  if (complaint && negative >= REVIEW_THEME_MIN_REVIEWS) return 'complaint';
  if (praise && mentions - negative >= REVIEW_THEME_MIN_REVIEWS) {
    return 'praise';
  }
  return null;
}

function judgementsOf(
  baseline: readonly ThemeReview[],
  negativeScoreMax: number,
  phrasesOf: PhraseReader,
): Judgement[] {
  const negative = baseline.filter(
    (review) => review.score <= negativeScoreMax,
  ).length;
  const rate = (negative + 1) / (baseline.length + 2);
  return [...countsOf(baseline, negativeScoreMax, phrasesOf)].flatMap(
    ([phrase, counts]) => {
      const surprise = surpriseOf(counts, rate);
      const kind = kindOf(counts, rate, surprise);
      return kind ? [{ phrase, kind, surprise }] : [];
    },
  );
}

function shorterPhrasesOf(phrase: string): string[] {
  const tokens = phrase.split(' ');
  const shorter: string[] = [];
  for (let size = 1; size < tokens.length; size += 1) {
    for (let start = 0; start + size <= tokens.length; start += 1) {
      shorter.push(tokens.slice(start, start + size).join(' '));
    }
  }
  return shorter;
}

const covers = (longer: Counts, shorter: Counts): boolean =>
  longer.mentions >= shorter.mentions * SHADOW_SHARE;

const isMostlyNegated = ({ mentions, negated }: Counts): boolean =>
  negated >= mentions * SHADOW_SHARE;

function withoutShadowed(candidates: Candidate[]): Candidate[] {
  const byPhrase = new Map(candidates.map((theme) => [theme.phrase, theme]));
  const shadowed = new Set<string>();
  for (const longer of candidates) {
    for (const phrase of shorterPhrasesOf(longer.phrase)) {
      const shorter = byPhrase.get(phrase);
      if (shorter && covers(longer, shorter)) shadowed.add(phrase);
    }
  }
  return candidates.filter((theme) => !shadowed.has(theme.phrase));
}

const strongestFirst = (a: Candidate, b: Candidate) =>
  Math.abs(b.surprise) - Math.abs(a.surprise) ||
  b.mentions - a.mentions ||
  a.phrase.localeCompare(b.phrase);

function listedCounts(
  reviews: readonly ThemeReview[],
  negativeScoreMax: number,
): (phrase: string) => Pick<Counts, 'mentions' | 'negative'> {
  const written = reviews.map(({ title, text, score }) => ({
    negative: score <= negativeScoreMax,
    segments: [title ?? '', text]
      .flatMap(reviewSegments)
      .map((segment) => ` ${normalizeText(segment)} `),
  }));
  return (phrase) => {
    const listed = written.filter(({ segments }) =>
      segments.some((segment) => segment.includes(` ${phrase} `)),
    );
    return {
      mentions: listed.length,
      negative: listed.filter(({ negative }) => negative).length,
    };
  };
}

function rankedThemes(
  baseline: readonly ThemeReview[],
  shown: readonly ThemeReview[],
  negativeScoreMax: number,
  phrasesOf: PhraseReader,
): ReviewTheme[] {
  const visible = countsOf(shown, negativeScoreMax, phrasesOf);
  const listedFor = listedCounts(shown, negativeScoreMax);
  const candidates = judgementsOf(
    baseline,
    negativeScoreMax,
    phrasesOf,
  ).flatMap(({ phrase, kind, surprise }) => {
    const counts = visible.get(phrase);
    return counts &&
      counts.mentions >= REVIEW_THEME_MIN_REVIEWS &&
      !isMostlyNegated(counts)
      ? [{ phrase, kind, surprise, ...counts, ...listedFor(phrase) }]
      : [];
  });
  const ranked = withoutShadowed(candidates).sort(strongestFirst);
  return REVIEW_THEME_KINDS.flatMap((kind) =>
    ranked
      .filter((candidate) => candidate.kind === kind)
      .slice(0, REVIEW_THEME_LIMITS[kind])
      .map(({ phrase, mentions, negative }) => ({
        phrase,
        kind,
        mentions,
        negative,
      })),
  );
}

const writtenFor =
  ({ languages }: ThemeOptions) =>
  <T extends { phrase: string }>(theme: T): T => ({
    ...theme,
    phrase: withApostrophes(theme.phrase, languages),
  });

export function reviewThemes(
  baseline: readonly ThemeReview[],
  shown: readonly ThemeReview[],
  options: ThemeOptions,
): ReviewTheme[] {
  return rankedThemes(
    baseline,
    shown,
    options.negativeScoreMax,
    phraseReader(options),
  ).map(writtenFor(options));
}

export interface PhraseShare {
  mentions: number;
  reviews: number;
}

function outgrows(larger: PhraseShare, smaller: PhraseShare): boolean {
  return (
    larger.mentions >= REVIEW_THEME_CHANGE_MENTIONS &&
    larger.mentions * smaller.reviews >=
      smaller.mentions * larger.reviews * REVIEW_THEME_CHANGE_RATIO
  );
}

function isSurprising(period: PhraseShare, previous: PhraseShare): boolean {
  const reviews = period.reviews + previous.reviews;
  const mentions = period.mentions + previous.mentions;
  const difference =
    period.mentions * previous.reviews - previous.mentions * period.reviews;
  return (
    difference ** 2 * reviews >=
    REVIEW_THEME_CHANGE_SURPRISE ** 2 *
      period.reviews *
      previous.reviews *
      mentions *
      (reviews - mentions)
  );
}

export function themeChange(
  period: PhraseShare,
  previous: PhraseShare,
): ReviewThemeChange {
  if (!isSurprising(period, previous)) return 'steady';
  if (outgrows(period, previous)) {
    return previous.mentions === 0 ? 'new' : 'rising';
  }
  return outgrows(previous, period) ? 'fading' : 'steady';
}

export interface ThemeSets {
  period: readonly ThemeReview[];
  shown: readonly ThemeReview[];
  previous: readonly ThemeReview[];
}

export interface ComparedThemes {
  themes: ReviewTheme[];
  faded: FadedReviewTheme[];
}

interface ReadPeriod {
  reviews: number;
  counts: Map<string, Counts>;
}

const shareOf = (phrase: string, { reviews, counts }: ReadPeriod) => ({
  mentions: counts.get(phrase)?.mentions ?? 0,
  reviews,
});

function phrasesStoodFor(phrase: string, counts: Map<string, Counts>) {
  const longer = counts.get(phrase);
  return shorterPhrasesOf(phrase).filter((each) => {
    const shorter = counts.get(each);
    return longer && shorter && covers(longer, shorter);
  });
}

export function comparedThemes(
  { period, shown, previous }: ThemeSets,
  options: ThemeOptions,
): ComparedThemes | null {
  if (
    Math.min(period.length, previous.length) < REVIEW_THEME_COMPARED_REVIEWS
  ) {
    return null;
  }
  const { negativeScoreMax } = options;
  const phrasesOf = phraseReader(options);
  const read = (reviews: readonly ThemeReview[]): ReadPeriod => ({
    reviews: reviews.length,
    counts: countsOf(reviews, negativeScoreMax, phrasesOf),
  });
  const now = read(period);
  const before = read(previous);
  const changeOf = (phrase: string) =>
    themeChange(shareOf(phrase, now), shareOf(phrase, before));
  const mentionsOf = (phrase: string) => ({
    periodMentions: shareOf(phrase, now).mentions,
    previousMentions: shareOf(phrase, before).mentions,
  });
  const hasFaded = (phrase: string) =>
    [phrase, ...phrasesStoodFor(phrase, before.counts)].every(
      (each) => changeOf(each) === 'fading',
    );

  const themes = rankedThemes(period, shown, negativeScoreMax, phrasesOf).map(
    (theme) => ({
      ...theme,
      change: changeOf(theme.phrase),
      ...mentionsOf(theme.phrase),
    }),
  );
  const listed = new Set(themes.map(({ phrase }) => phrase));
  const faded = rankedThemes(previous, previous, negativeScoreMax, phrasesOf)
    .filter(({ phrase }) => !listed.has(phrase) && hasFaded(phrase))
    .slice(0, REVIEW_THEME_FADED_LIMIT)
    .map(({ phrase, kind }) => ({ phrase, kind, ...mentionsOf(phrase) }));
  const asWritten = writtenFor(options);
  return { themes: themes.map(asWritten), faded: faded.map(asWritten) };
}
