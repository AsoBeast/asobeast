import {
  isStopword,
  isUnsegmented,
  listingSegments,
  searchKey,
  tokenize,
} from '@asobeast/shared';
import { sameWord } from '../scoring/plurals';
import { DEVELOPER_SUFFIXES, joinInitialisms } from '../scoring/serp-flags';

export const BRAND_NAME_MAX_WORDS = 3;
export const JOINED_NAME_MIN_CHARS = 4;

const SPACED_DASH = /\s[-–—]\s/u;
const EXCLAMATION_OR_QUESTION = /[!?¡¿！？]/gu;
const WHITESPACE = /\s/u;

export type BrandName = readonly string[];

export const contentWords = (text: string): string[] =>
  tokenize(text)
    .filter((word) => !isStopword(word))
    .map(searchKey);

export const wordMatches = (word: string, brandWord: string): boolean =>
  isUnsegmented(brandWord)
    ? word.includes(brandWord)
    : sameWord(word, brandWord);

const asName = (words: string[]): BrandName | null =>
  words.length > 0 && words.length <= BRAND_NAME_MAX_WORDS ? words : null;

const leadOf = (title: string): string => title.split(SPACED_DASH)[0] ?? '';

const leadSegments = (title: string): string[] =>
  listingSegments(leadOf(title).replace(EXCLAMATION_OR_QUESTION, ' '));

export const leaderBrandWordsOf = (title: string): string[] =>
  contentWords(leadSegments(title)[0] ?? '');

export const titleWordsOf = (title: string): string[] =>
  listingSegments(title).flatMap(contentWords);

export function brandNameOf(title: string): BrandName | null {
  const [first = '', ...rest] = leadSegments(title);
  const separated =
    leadOf(title) !== title ||
    rest.some((segment) => tokenize(segment).length > 0);
  const oneWord =
    !WHITESPACE.test(title.trim()) || tokenize(title).length === 1;
  return separated || oneWord ? asName(contentWords(first)) : null;
}

export function developerWordsOf(developer: string | null): string[] {
  const core = tokenize(joinInitialisms(developer ?? '')).filter(
    (word) => !DEVELOPER_SUFFIXES.has(word),
  );
  return contentWords(core.join(' '));
}

export const developerNameOf = (developer: string | null): BrandName | null =>
  asName(developerWordsOf(developer));

export function spellsJoined(
  words: readonly string[],
  name: readonly string[],
): boolean {
  const joined = name.join('');
  return (
    joined.length >= JOINED_NAME_MIN_CHARS &&
    words.join('') === joined &&
    (words.length > 1 || name.length > 1)
  );
}

const joinedRunLength = (
  haystack: readonly string[],
  start: number,
  target: string,
): number => {
  let joined = '';
  let end = start;
  while (end < haystack.length && joined.length < target.length) {
    joined += haystack[end];
    end += 1;
  }
  return joined === target ? end - start : 0;
};

export function holdsJoined(
  haystack: readonly string[],
  words: readonly string[],
): boolean {
  const target = words.join('');
  if (target.length < JOINED_NAME_MIN_CHARS) return false;
  return haystack.some((_, start) => {
    const length = joinedRunLength(haystack, start, target);
    return length > 1 || (length === 1 && words.length > 1);
  });
}
