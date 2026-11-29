import {
  countChars,
  functionWordTest,
  listingSegments,
  type TokenTest,
  WIDE_CHARACTER,
} from '@asobeast/shared';
import { isExtractionStopword } from './extraction-stopwords';
import { isBoundWord, wordGroups } from './word-groups';
import type { WordGroup } from './word-groups';

export interface ExtractionInput {
  title: string;
  subtitle?: string;
  summary?: string;
}

export type CandidateSource = 'TITLE' | 'SUBTITLE' | 'DESCRIPTION';

export interface Candidate {
  text: string;
  source: CandidateSource;
  weight: number;
}

interface Field {
  text: string | undefined;
  source: CandidateSource;
  weight: number;
}

interface RankedCandidate extends Candidate {
  size: number;
}

const MIN_TOKEN_LENGTH = 2;
export const MAX_NGRAM = 3;
const MAX_CANDIDATES = 60;
const SPACELESS_PHRASE_MAX_WIDTH = 20;
const APOSTROPHE = String.raw`['\u2019\u02BC\u00B4\uFF07]`;
const SUFFIX_AFTER_APOSTROPHE = new RegExp(
  String.raw`(?<=\p{L})${APOSTROPHE}\p{Ll}+|(?<=\p{Lu}{2})${APOSTROPHE}\p{Lu}+`,
  'u',
);
const SUFFIX_LANGUAGE = 'tr';

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

const phraseWidth = (text: string): number =>
  [...graphemes.segment(text)].reduce(
    (width, { segment }) => width + (WIDE_CHARACTER.test(segment) ? 2 : 1),
    0,
  );

export const usableIn =
  (isFunctionWord: TokenTest): TokenTest =>
  (token) =>
    countChars(token) >= MIN_TOKEN_LENGTH &&
    !isExtractionStopword(token) &&
    !isFunctionWord(token);

export const usableFor = (languages: readonly string[]): TokenTest =>
  usableIn(functionWordTest(languages));

function usableRuns({ tokens }: WordGroup, isUsable: TokenTest): string[][] {
  const runs: string[][] = [[]];
  for (const token of tokens) {
    if (isUsable(token) || isBoundWord(token)) {
      runs[runs.length - 1].push(token);
    } else {
      runs.push([]);
    }
  }
  return runs;
}

interface Gram {
  text: string;
  size: number;
}

const canStartPhrase = (token: string, asPrefix: boolean): boolean =>
  asPrefix || !isBoundWord(token);

function* ngrams(
  tokens: string[],
  joiner: WordGroup['joiner'],
  leads: boolean,
): Generator<Gram> {
  for (let size = 1; size <= MAX_NGRAM; size += 1) {
    for (let start = 0; start + size <= tokens.length; start += 1) {
      const text = tokens.slice(start, start + size).join(joiner);
      const fits =
        canStartPhrase(tokens[start], leads && start === 0 && size > 1) &&
        (size === 1 ||
          joiner === ' ' ||
          phraseWidth(text) <= SPACELESS_PHRASE_MAX_WIDTH);
      if (fits) {
        yield { text, size };
      }
    }
  }
}

export function phraseSegments(
  text: string,
  languages: readonly string[],
): string[] {
  const segments = listingSegments(text);
  return languages.includes(SUFFIX_LANGUAGE)
    ? segments.flatMap((segment) => segment.split(SUFFIX_AFTER_APOSTROPHE))
    : segments;
}

function* fieldGrams(
  text: string,
  isUsable: TokenTest,
  languages: readonly string[],
): Generator<Gram> {
  for (const segment of phraseSegments(text, languages)) {
    for (const group of wordGroups(segment)) {
      for (const [index, tokens] of usableRuns(group, isUsable).entries()) {
        yield* ngrams(tokens, group.joiner, group.startsChunk && index === 0);
      }
    }
  }
}

export type CandidateTest = (text: string, source: CandidateSource) => boolean;

const acceptsEvery: CandidateTest = () => true;

export function extractCandidates(
  input: ExtractionInput,
  languages: readonly string[] = [],
  accepts: CandidateTest = acceptsEvery,
): Candidate[] {
  const isUsable = usableFor(languages);
  const fields: Field[] = [
    { text: input.title, source: 'TITLE', weight: 3 },
    { text: input.subtitle, source: 'SUBTITLE', weight: 2 },
    { text: input.summary, source: 'DESCRIPTION', weight: 1 },
  ];

  const byText = new Map<string, RankedCandidate>();

  for (const field of fields) {
    if (!field.text) {
      continue;
    }
    for (const { text, size } of fieldGrams(field.text, isUsable, languages)) {
      if (!accepts(text, field.source)) {
        continue;
      }
      const existing = byText.get(text);
      if (!existing || field.weight > existing.weight) {
        byText.set(text, {
          text,
          source: field.source,
          weight: field.weight,
          size,
        });
      }
    }
  }

  return [...byText.values()]
    .sort((a, b) => b.weight - a.weight || b.size - a.size)
    .slice(0, MAX_CANDIDATES)
    .map(({ text, source, weight }) => ({ text, source, weight }));
}
