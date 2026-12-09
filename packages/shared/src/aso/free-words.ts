import { APOSTROPHE } from '../listing-segments';
import { ENGLISH_FUNCTION_WORDS, lowerCase, tokenize } from '../text';
import { isPluralOf } from './plurals';

export const GENERIC_WORDS: ReadonlySet<string> = new Set([
  'app',
  'apps',
  'free',
]);

const APOSTROPHE_FRAGMENT = new RegExp(
  String.raw`\p{L}${APOSTROPHE}(ll|re|ve|\p{L})(?![\p{L}\p{N}])`,
  'giu',
);

const apostropheFragments = (keyword: string): string[] =>
  [...keyword.matchAll(APOSTROPHE_FRAGMENT)].map(([, ending]) =>
    lowerCase(ending),
  );

const CONTRACTION_ENDINGS: ReadonlySet<string> = new Set([
  's',
  'll',
  're',
  've',
]);

const isSplitContraction = (token: string, previous: string | undefined) =>
  previous !== undefined &&
  (CONTRACTION_ENDINGS.has(token) || (token === 't' && previous.endsWith('n')));

export function freeWordsOf(keyword: string): ReadonlySet<string> {
  const fragments = new Set(apostropheFragments(keyword));
  const tokens = tokenize(keyword);
  return new Set(
    tokens.filter(
      (token, index) =>
        ENGLISH_FUNCTION_WORDS.has(token) ||
        GENERIC_WORDS.has(token) ||
        fragments.has(token) ||
        isSplitContraction(token, tokens[index - 1]),
    ),
  );
}

export function contentWordsOf(keyword: string): string[] {
  const free = freeWordsOf(keyword);
  return [...new Set(tokenize(keyword))].filter((token) => !free.has(token));
}

export const isFormOfPresent = (
  word: string,
  present: ReadonlySet<string>,
): boolean =>
  [...present].some(
    (other) => isPluralOf(word, other) || isPluralOf(other, word),
  );

export function wordsToAdd(
  keyword: string,
  present: ReadonlySet<string>,
): string[] {
  return contentWordsOf(keyword).filter(
    (word) => !present.has(word) && !isFormOfPresent(word, present),
  );
}
