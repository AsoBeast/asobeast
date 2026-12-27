import { APOSTROPHE } from '../listing-segments';
import { tokenize } from '../text';
import { containsTerm, isUnsegmented } from '../text-scripts';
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

const fragmentPlace = (
  keyword: string,
  { 0: match, 1: ending, index }: RegExpMatchArray,
): number | null => {
  const tokens = tokenize(keyword.slice(0, (index ?? 0) + match.length));
  return tokens.at(-1) === tokenize(ending ?? '')[0] ? tokens.length - 1 : null;
};

const apostropheFragmentPlaces = (keyword: string): ReadonlySet<number> =>
  new Set(
    [...keyword.matchAll(APOSTROPHE_FRAGMENT)]
      .map((match) => fragmentPlace(keyword, match))
      .filter((place): place is number => place !== null),
  );

const CONTRACTION_ENDINGS: ReadonlySet<string> = new Set([
  's',
  'll',
  're',
  've',
]);

const IGNORED_WORDS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'the',
  'and',
  'of',
  'to',
  'in',
  'for',
  'with',
  'from',
]);

const NEGATED_AUXILIARY_STEMS: ReadonlySet<string> = new Set([
  'don',
  'doesn',
  'didn',
  'isn',
  'aren',
  'wasn',
  'weren',
  'hasn',
  'haven',
  'hadn',
  'won',
  'wouldn',
  'shouldn',
  'couldn',
  'can',
  'ain',
  'mustn',
  'needn',
  'shan',
]);

const isSplitContraction = (token: string, previous: string | undefined) =>
  previous !== undefined &&
  (CONTRACTION_ENDINGS.has(token) ||
    (token === 't' && NEGATED_AUXILIARY_STEMS.has(previous)));

function freePlaces(keyword: string): { token: string; free: boolean }[] {
  const fragments = apostropheFragmentPlaces(keyword);
  const tokens = tokenize(keyword);
  return tokens.map((token, index) => ({
    token,
    free:
      IGNORED_WORDS.has(token) ||
      GENERIC_WORDS.has(token) ||
      fragments.has(index) ||
      isSplitContraction(token, tokens[index - 1]),
  }));
}

export function freeWordsOf(keyword: string): ReadonlySet<string> {
  return new Set(
    freePlaces(keyword)
      .filter((place) => place.free)
      .map((place) => place.token),
  );
}

export function contentWordsOf(keyword: string): string[] {
  return [
    ...new Set(
      freePlaces(keyword)
        .filter((place) => !place.free)
        .map((place) => place.token),
    ),
  ];
}

export function readApart(keyword: string, added: readonly string[]): boolean {
  if (added.length < 2) return false;
  const places = freePlaces(keyword).filter(
    ({ token }) => !GENERIC_WORDS.has(token),
  );
  const isAdded = ({ token }: { token: string }) => added.includes(token);
  const marks = places.map(isAdded);
  const first = marks.indexOf(true);
  const last = marks.lastIndexOf(true);
  return places.some(
    (place, index) =>
      !isAdded(place) &&
      index < last &&
      (index > first || (place.free && index === first - 1)),
  );
}

export const containingToken = (
  word: string,
  present: ReadonlySet<string>,
): string | undefined =>
  isUnsegmented(word)
    ? [...present].find((token) => containsTerm(token, word))
    : undefined;

export const isContainedInPresent = (
  word: string,
  present: ReadonlySet<string>,
): boolean => containingToken(word, present) !== undefined;

export const listedFormOf = (
  word: string,
  present: ReadonlySet<string>,
): string | null =>
  containingToken(word, present) ??
  [...present].find(
    (other) => isPluralOf(word, other) || isPluralOf(other, word),
  ) ??
  null;

export const isFormOfPresent = (
  word: string,
  present: ReadonlySet<string>,
): boolean => listedFormOf(word, present) !== null;

export const wordsMissing = (
  words: readonly string[],
  present: ReadonlySet<string>,
): string[] =>
  words.filter((word) => !present.has(word) && !isFormOfPresent(word, present));

export const wordsToAdd = (
  keyword: string,
  present: ReadonlySet<string>,
): string[] => wordsMissing(contentWordsOf(keyword), present);
