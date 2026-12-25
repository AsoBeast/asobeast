import {
  KeywordSuggestion,
  listingSegments,
  negationTests,
  reviewSegments,
  reviewWordTest,
  tokenize,
  type TokenTest,
} from '@asobeast/shared';
import { certainTextLanguage } from '../common/text-language';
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
  '很好',
  '不错',
  '非常好',
  '垃圾',
  '最高',
  '最悪',
  '良い',
  'いい',
  '好き',
  '최고',
  '최악',
  '좋다',
  '좋음',
  '별로',
  '굿',
  '진짜',
]);

export interface PhraseOptions {
  maxWords?: number;
  ignored?: ReadonlySet<string>;
}

const NOTHING_IGNORED: ReadonlySet<string> = new Set();

interface Span {
  start: number;
  end: number;
}

const isLongEnough = (text: string): boolean =>
  text.length >=
  (SHORT_WORD_SCRIPT.test(text) ? MIN_SHORT_SCRIPT_LENGTH : MIN_PHRASE_LENGTH);

interface PhraseLimits {
  maxWords?: number;
  isKeptText?: (text: string) => boolean;
}

function* spansOf(
  length: number,
  maxWords: number,
  isKept: (span: Span) => boolean,
): Generator<Span> {
  for (let n = 1; n <= maxWords; n += 1) {
    for (let start = 0; start + n <= length; start += 1) {
      const span = { start, end: start + n - 1 };
      if (isKept(span)) yield span;
    }
  }
}

const phraseAt = (tokens: readonly string[], { start, end }: Span): string =>
  tokens.slice(start, end + 1).join(' ');

function phrasesOf(
  { title, text }: MinableReview,
  isUsable: TokenTest,
  { maxWords = MAX_NGRAM, isKeptText = isLongEnough }: PhraseLimits = {},
): Set<string> {
  const phrases = new Set<string>();
  for (const segment of [title ?? '', text].flatMap(listingSegments)) {
    const tokens = tokenize(segment);
    const usable = tokens.map(isUsable);
    const isKept = ({ start, end }: Span) => usable[start] && usable[end];
    for (const span of spansOf(tokens.length, maxWords, isKept)) {
      const phrase = phraseAt(tokens, span);
      if (isKeptText(phrase)) phrases.add(phrase);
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

function languagesOf(
  { title, text }: MinableReview,
  market: readonly string[],
): readonly string[] {
  const written = certainTextLanguage(`${title ?? ''} ${text}`);
  return written === null || market.includes(written)
    ? market
    : [...market, written];
}

export function reviewPhrases(
  review: MinableReview,
  languages: readonly string[],
  { maxWords = MAX_NGRAM, ignored }: PhraseOptions = {},
): Set<string> {
  return phrasesOf(review, usableFor(languagesOf(review, languages), ignored), {
    maxWords,
    isKeptText: (text) => text.length >= MIN_PHRASE_LENGTH,
  });
}

const MAX_WORDS_TO_NEGATION = 2;

export interface NegatableOptions {
  maxWords: number;
  ignored: ReadonlySet<string>;
  negatedOnly: ReadonlySet<string>;
  negationLanguages: readonly string[];
  reviewLanguages: readonly string[];
}

interface ReadToken {
  content: boolean;
  usable: boolean;
  negatable: boolean;
  opens: boolean;
  closes: boolean;
}

function tokenReader(
  languages: readonly string[],
  {
    ignored,
    negatedOnly,
    negationLanguages,
    reviewLanguages,
  }: NegatableOptions,
): (token: string) => ReadToken {
  const isContent = usableFor(languages);
  const negation = negationTests(negationLanguages, reviewLanguages);
  return (token) => {
    const opens = negation.opens(token);
    const closes = negation.closes(token);
    const content = !opens && !closes && isContent(token);
    const usable = content && !ignored.has(token);
    return {
      content,
      usable,
      negatable: usable || negatedOnly.has(token),
      opens,
      closes,
    };
  };
}

function reachesNegation(
  read: readonly ReadToken[],
  from: number,
  step: 1 | -1,
  side: 'opens' | 'closes',
): boolean {
  for (let crossed = 0; crossed <= MAX_WORDS_TO_NEGATION; crossed += 1) {
    const token = read[from + crossed * step];
    if (token === undefined || token.content) return false;
    if (token[side]) return true;
  }
  return false;
}

function isNegatablePhrase(
  read: readonly ReadToken[],
  { start, end }: Span,
): boolean {
  const first = read[start];
  const last = read[end];
  if (first.opens) {
    const inner = read.slice(start + 1, end + 1);
    return (
      (last.negatable || last.closes) && inner.some((token) => token.negatable)
    );
  }
  return first.usable && (last.usable || last.closes);
}

export function negatablePhrases(
  { title, text }: MinableReview,
  languages: readonly string[],
  options: NegatableOptions,
): Map<string, boolean> {
  const readToken = tokenReader(languages, options);
  const phrases = new Map<string, boolean>();
  for (const segment of [title ?? '', text].flatMap(reviewSegments)) {
    const tokens = tokenize(segment);
    const read = tokens.map(readToken);
    const isKept = (span: Span) => isNegatablePhrase(read, span);
    for (const span of spansOf(tokens.length, options.maxWords, isKept)) {
      const phrase = phraseAt(tokens, span);
      if (!isLongEnough(phrase)) continue;
      const negated =
        reachesNegation(read, span.start - 1, -1, 'opens') ||
        reachesNegation(read, span.end + 1, 1, 'closes');
      phrases.set(phrase, negated && phrases.get(phrase) !== false);
    }
  }
  return phrases;
}

export function mineReviewPhrases(
  reviews: MinableReview[],
  tracked: Set<string>,
  languages: readonly string[],
): KeywordSuggestion[] {
  const counts = new Map<string, number>();
  for (const review of reviews) {
    const isUsable = usableFor(languagesOf(review, languages));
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
