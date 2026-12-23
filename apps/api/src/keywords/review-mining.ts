import {
  KeywordSuggestion,
  listingSegments,
  reviewWordTest,
  tokenize,
  type TokenTest,
} from '@asobeast/shared';
import { type Negations, negationsOf } from '../common/negations';
import { usableIn } from './extraction';

export interface MinableReview {
  title: string | null;
  text: string;
}

export const REVIEW_THEME_MIN_MENTIONS = 3;

const MAX_NGRAM = 3;
const MIN_PHRASE_LENGTH = 3;
const MIN_SHORT_SCRIPT_LENGTH = 2;
const SHORT_WORD_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const REVIEW_FILLERS: ReadonlySet<string> = new Set([
  'just',
  'really',
  'actually',
  'even',
  'still',
  'please',
  'now',
  'every',
  'much',
  'ever',
  'also',
]);

export interface PhraseOptions {
  maxWords?: number;
  ignored?: ReadonlySet<string>;
}

const NOTHING_IGNORED: ReadonlySet<string> = new Set();

interface Gram {
  text: string;
  start: number;
  end: number;
}

const minLengthOf = (text: string): number =>
  SHORT_WORD_SCRIPT.test(text) ? MIN_SHORT_SCRIPT_LENGTH : MIN_PHRASE_LENGTH;

function* gramsOf(tokens: readonly string[], maxWords: number) {
  for (let n = 1; n <= maxWords; n += 1) {
    for (let start = 0; start + n <= tokens.length; start += 1) {
      const text = tokens.slice(start, start + n).join(' ');
      const gram: Gram = { text, start, end: start + n - 1 };
      if (text.length >= minLengthOf(text)) yield gram;
    }
  }
}

const segmentsOf = ({ title, text }: MinableReview): string[] =>
  [title ?? '', text].flatMap(listingSegments);

function phrasesOf(
  review: MinableReview,
  isUsable: TokenTest,
  maxWords = MAX_NGRAM,
): Set<string> {
  const phrases = new Set<string>();
  for (const segment of segmentsOf(review)) {
    const tokens = tokenize(segment);
    for (const { text, start, end } of gramsOf(tokens, maxWords)) {
      if (isUsable(tokens[start]) && isUsable(tokens[end])) phrases.add(text);
    }
  }
  return phrases;
}

function usableFor(
  languages: readonly string[],
  ignored: ReadonlySet<string> = NOTHING_IGNORED,
): TokenTest {
  const usable = usableIn(reviewWordTest(languages));
  return (token) =>
    usable(token) && !REVIEW_FILLERS.has(token) && !ignored.has(token);
}

export function reviewPhrases(
  review: MinableReview,
  languages: readonly string[],
  { maxWords = MAX_NGRAM, ignored }: PhraseOptions = {},
): Set<string> {
  return phrasesOf(review, usableFor(languages, ignored), maxWords);
}

const MAX_WORDS_TO_NEGATION = 2;

function isNegated(
  tokens: readonly string[],
  start: number,
  end: number,
  { before, after }: Negations,
  isUsable: TokenTest,
): boolean {
  const reaches = (from: number, step: 1 | -1, words: ReadonlySet<string>) => {
    for (let crossed = 0; crossed <= MAX_WORDS_TO_NEGATION; crossed += 1) {
      const token = tokens[from + crossed * step];
      if (token === undefined) return false;
      if (words.has(token)) return true;
      if (isUsable(token)) return false;
    }
    return false;
  };
  return reaches(start - 1, -1, before) || reaches(end + 1, 1, after);
}

export function negatablePhrases(
  review: MinableReview,
  languages: readonly string[],
  { maxWords = MAX_NGRAM, ignored = NOTHING_IGNORED }: PhraseOptions = {},
): Map<string, boolean> {
  const negations = negationsOf(languages);
  const { before, after } = negations;
  const isContent = usableFor(languages);
  const isUsable: TokenTest = (token) =>
    isContent(token) &&
    !ignored.has(token) &&
    !before.has(token) &&
    !after.has(token);
  const phrases = new Map<string, boolean>();
  for (const segment of segmentsOf(review)) {
    const tokens = tokenize(segment);
    for (const { text, start, end } of gramsOf(tokens, maxWords)) {
      const opens = isUsable(tokens[start]) || before.has(tokens[start]);
      const closes = isUsable(tokens[end]) || after.has(tokens[end]);
      if (!opens || !closes || !tokens.slice(start, end + 1).some(isUsable)) {
        continue;
      }
      const negated = isNegated(tokens, start, end, negations, isContent);
      phrases.set(text, negated && phrases.get(text) !== false);
    }
  }
  return phrases;
}

export function mineReviewPhrases(
  reviews: MinableReview[],
  tracked: Set<string>,
  languages: readonly string[],
): KeywordSuggestion[] {
  const isUsable = usableFor(languages);
  const counts = new Map<string, number>();
  for (const review of reviews) {
    for (const phrase of phrasesOf(review, isUsable)) {
      if (tracked.has(phrase)) {
        continue;
      }
      counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort(([textA, a], [textB, b]) => b - a || textA.localeCompare(textB))
    .map(([text, usedByCount]) => ({
      text,
      strategy: 'reviews' as const,
      usedByCount,
    }));
}
