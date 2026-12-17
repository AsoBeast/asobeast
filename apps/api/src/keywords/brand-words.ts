import {
  isStopword,
  isUnsegmented,
  listingSegments,
  searchKey,
  titleNameOf,
  tokenize,
} from '@asobeast/shared';
import { sameWord } from '../scoring/plurals';
import { DEVELOPER_SUFFIXES, joinInitialisms } from '../scoring/serp-flags';

export const BRAND_NAME_MAX_WORDS = 3;
export const JOINED_NAME_MIN_CHARS = 4;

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

export const leaderBrandWordsOf = (title: string): string[] =>
  contentWords(titleNameOf(title).text);

export const titleWordsOf = (title: string): string[] =>
  listingSegments(title).flatMap(contentWords);

export function brandNameOf(title: string): BrandName | null {
  const { text, standsAlone } = titleNameOf(title);
  return standsAlone ? asName(contentWords(text)) : null;
}

export function developerWordsOf(developer: string | null): string[] {
  const core = tokenize(joinInitialisms(developer ?? '')).filter(
    (word) => !DEVELOPER_SUFFIXES.has(word),
  );
  return contentWords(core.join(' '));
}

export const registeredWordsOf = (developer: string | null): string[] =>
  tokenize(joinInitialisms(developer ?? ''))
    .filter((word) => DEVELOPER_SUFFIXES.has(word) || !isStopword(word))
    .map(searchKey);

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

export const containsName = (
  words: readonly string[],
  name: BrandName,
): boolean =>
  name.every((brandWord) =>
    words.some((word) => wordMatches(word, brandWord)),
  ) || holdsJoined(words, name);
